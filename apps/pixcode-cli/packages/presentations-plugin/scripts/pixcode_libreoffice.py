#!/usr/bin/env python3
"""Unified LibreOffice call boundaries for document plugins."""
from __future__ import annotations

import argparse
import asyncio
from contextlib import asynccontextmanager
from dataclasses import dataclass
import json
import math
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
from typing import Mapping, Optional, Sequence

AVAILABLE_ENV = 'PIXCODE_PREINSTALLED_TOOLS_AVAILABLE'
DESKTOP_GUIDANCE = 'The preinstalled LibreOffice is not ready or is disabled. Ask the user to check Help → Preinstalled tools and choose to wait, enable it, or let the agent install it as described in setup.md, so the same download is not repeated.'
INSTALLATION_GUIDANCE = 'LibreOffice not found. Follow this plugin’s env_setup/setup.md installation guidance, then retry through this unified launcher, not soffice directly. Do not skip recalculation or validation.'
PROFILE_TEMPLATE = Path(__file__).resolve().parent / 'libreoffice-profile'
RECALC_MACRO = 'vnd.sun.star.script:Standard.PixCode.RecalculateAndSave?language=Basic&location=application'


class LibreOfficeUnavailable(RuntimeError):
    code = 'not-ready'
    exit_code = 69


class LibreOfficeInvocationError(RuntimeError):
    code = 'execution-failed'
    exit_code = 70

    def __init__(self, message, *, exit_code=70):
        super().__init__(message)
        self.exit_code = exit_code


@dataclass(frozen=True)
class InvocationResult:
    source: str
    version: str
    executable: str
    stdout: str
    stderr: str
    # Version and "managed version not in use" reasons when using the system version; the caller does not need to split from stderr.
    notice: str = ''


async def _settle(task):
    cancelled = False
    while not task.done():
        try:
            await asyncio.shield(task)
        except asyncio.CancelledError:
            cancelled = True
    return task.result(), cancelled


def _copy_profile(env):
    root = Path(tempfile.mkdtemp(prefix='pixcode-libreoffice-', dir=env.get('TMPDIR') or env.get('TEMP')))
    try:
        shutil.copytree(PROFILE_TEMPLATE, root / 'profile')
        return root / 'profile'
    except BaseException:
        shutil.rmtree(root)
        raise


@asynccontextmanager
async def _private_profile(env: Mapping[str, str]):
    creation = asyncio.create_task(asyncio.to_thread(_copy_profile, env))
    try:
        profile = await asyncio.shield(creation)
        yield profile
    finally:
        # The file thread cannot be canceled; wait until the creation is completed before cleaning up to avoid the emergence of leftover directories after cancellation.
        profile, cancelled_creation = await _settle(creation)
        _unused, cancelled_cleanup = await _settle(asyncio.create_task(asyncio.to_thread(shutil.rmtree, profile.parent)))
        if cancelled_creation or cancelled_cleanup:
            raise asyncio.CancelledError()


@asynccontextmanager
async def conversion_directory(parent: Path):
    # Transform directories follow the same non-cancelable file operation wrap-up rules as configuration directories.
    creation = asyncio.create_task(asyncio.to_thread(tempfile.mkdtemp, prefix='.office-convert-', dir=parent))
    try:
        yield Path(await asyncio.shield(creation))
    finally:
        directory, cancelled_creation = await _settle(creation)
        _unused, cancelled_cleanup = await _settle(asyncio.create_task(asyncio.to_thread(shutil.rmtree, directory)))
        if cancelled_creation or cancelled_cleanup:
            raise asyncio.CancelledError()


async def _system_candidates(env: Mapping[str, str]):
    names = ('soffice.com', 'soffice', 'libreoffice') if sys.platform == 'win32' else ('soffice', 'libreoffice')
    candidates = []
    for name in names:
        found = await asyncio.to_thread(shutil.which, name, path=env.get('PATH', ''))
        if found:
            candidates.append(Path(found))
    home = Path(env.get('HOME') or env.get('USERPROFILE') or str(Path.home()))
    if sys.platform == 'darwin':
        candidates.extend([
            Path('/Applications/LibreOffice.app/Contents/MacOS/soffice'),
            home / 'Applications/LibreOffice.app/Contents/MacOS/soffice',
        ])
    elif sys.platform == 'win32':
        # Windows' os.environ is normalized to uppercase, and the custom installation drive letter cannot be lost.
        for base in (
            env.get('PROGRAMFILES') or env.get('ProgramFiles') or 'C:/Program Files',
            env.get('PROGRAMFILES(X86)') or env.get('ProgramFiles(x86)') or 'C:/Program Files (x86)',
        ):
            candidates.append(Path(base) / 'LibreOffice/program/soffice.com')
    elif sys.platform == 'linux':
        candidates.extend(Path(value) for value in (
            '/usr/bin/soffice', '/usr/local/bin/soffice',
            '/usr/lib/libreoffice/program/soffice', '/snap/bin/libreoffice.soffice',
            '/var/lib/flatpak/exports/bin/org.libreoffice.LibreOffice',
        ))
        candidates.extend(await asyncio.to_thread(lambda: sorted(Path('/opt').glob('libreoffice*/program/soffice'))))
    return list(dict.fromkeys(candidates))


async def _stop_process(process):
    if os.name == 'nt':
        # taskkill relies on the still-lived root process; the ownership of the Windows subtree that the launcher exited first has not yet been resolved.
        if process.returncode is None:
            stopper = await asyncio.create_subprocess_exec(
                'taskkill', '/PID', str(process.pid), '/T', '/F',
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.DEVNULL,
            )
            await stopper.wait()
        await process.wait()
        return
    else:
        # When the launcher exits first, the child process still belongs to the current process group; the launcher exit code cannot be used to give up ownership.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    # wait() It will be returned directly when the launcher has exited; the configuration can be released only after the pipeline is closed.
    await process.communicate()


async def _execute(
    executable: Path,
    arguments: Sequence[str],
    profile: Path,
    env: Mapping[str, str],
    timeout: float,
    managed: bool = False,
):
    # macOS native plug-in supports system Chinese fonts; existing headless without this plug-in-Only programs cannot be forced to switch.
    process_env = dict(env)
    # The expired pyc of the official package will also rewrite the signature file when loading the macro provider; this call only reads the application directory.
    process_env['PYTHONDONTWRITEBYTECODE'] = '1'
    if sys.platform == 'darwin' and not managed:
        # The pre-installed portal is responsible for the back-end environment; the system portal still detects native font capabilities based on the real program directory.
        # The link name is retained when the call is made, and the back-end files are still detected from the real program directory to prevent the link entry from losing native font capabilities.
        program = await asyncio.to_thread(executable.resolve)
        native_plugin = program.parent.parent / 'Frameworks/libvclplug_osxlo.dylib'
        if await asyncio.to_thread(native_plugin.is_file):
            process_env.setdefault('SAL_USE_VCLPLUGIN', 'osx')
    args = [str(executable), '-env:UserInstallation=' + profile.as_uri()]
    creation = asyncio.create_task(asyncio.create_subprocess_exec(
        *args, '--headless', '--norestore', *arguments,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        env=process_env,
        start_new_session=os.name != 'nt',
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0,
    ))
    process = None
    try:
        # The OS may have created a process but await has not yet returned; cancellation cannot lose the current process handle.
        try:
            process = await asyncio.shield(creation)
        except OSError as error:
            # The real startup reason is retained, and a system rollback is performed by the unified call boundary.
            raise LibreOfficeInvocationError('LibreOffice could not start: ' + str(error)) from error
        stdout, stderr = await asyncio.wait_for(process.communicate(), timeout)
    except (asyncio.TimeoutError, asyncio.CancelledError) as error:
        if process is None:
            process, _cancelled = await _settle(creation)
        cleanup = asyncio.create_task(_stop_process(process))
        # First recover the real process group, and then let the outer layer release the configuration.
        _unused, cancelled_cleanup = await _settle(cleanup)
        # Cancellations that arrive during the timeout period still take priority; otherwise, the stop request will be mistaken for a timeout and the system will be restarted.
        if cancelled_cleanup:
            raise asyncio.CancelledError()
        if isinstance(error, asyncio.TimeoutError):
            raise LibreOfficeInvocationError('LibreOffice timed out; the document was not validated.', exit_code=124) from error
        raise

    return process.returncode, stdout.decode(errors='replace'), stderr.decode(errors='replace')


async def _find_system(
    profile: Path,
    env: Mapping[str, str],
    candidates: Optional[Sequence[Path]],
    timeout: float,
):
    # Root cause: The program exists but the detection failed (timeout, missing shared library). It was originally skipped as "not installed", and finally reported "not found" and guided reinstallation.
    # The real reason is lost. Only non-existent candidates are treated as none; the first detection failure is reported to the caller as it is.
    failure = None
    for candidate in candidates if candidates is not None else await _system_candidates(env):
        try:
            # System entries may be assigned by calling name; the parsed link is only used for verification, and the original entry name is retained during execution.
            executable = await asyncio.to_thread(Path(candidate).absolute)
            resolved = await asyncio.to_thread(executable.resolve, strict=True)
            if not await asyncio.to_thread(resolved.is_file):
                continue
        except OSError:
            continue
        try:
            code, stdout, stderr = await _execute(executable, ['--version'], profile, env, min(timeout, 10))
        except (OSError, LibreOfficeInvocationError) as error:
            failure = failure or f'{executable}: {error}'
            continue
        # The self-tested managed version cannot be a barrier to entry for users' existing programs, and development versions remain available.
        if code == 0:
            reported = re.match(r'^LibreOffice(?:Dev)?\s+(\S+)', stdout.strip())
            return (executable, reported.group(1) if reported else 'unknown'), None
        failure = failure or f'{executable} --version exited with {code}' + (f': {stderr.strip()[:500]}' if stderr.strip() else '')
    return None, failure


async def _prepare_recalculation(profile: Path, filename: Path):
    source = await asyncio.to_thread(filename.resolve, strict=True)
    if not await asyncio.to_thread(source.is_file):
        raise LibreOfficeInvocationError('Recalculation input is not a file')
    receipt = profile / 'recalculation-result.txt'
    macro = profile / 'user/basic/Standard/PixCode.xba'
    text = await asyncio.to_thread(macro.read_text, encoding='utf-8')
    # The file URL will encode quotes and Chinese characters; the original file name will not be spelled into the Basic code.
    text = text.replace('__PIXCODE_INPUT_URI__', source.as_uri()).replace('__PIXCODE_RECEIPT_URI__', receipt.as_uri())
    await asyncio.to_thread(macro.write_text, text, encoding='utf-8')
    return receipt


async def _invoke_program(executable, arguments, *, source, version, env, timeout, recalculate, managed=False, temporary_outputs=()):
    # Each time an attempt is made to copy a new configuration and a new receipt, the managed failure receipt cannot cause the system to rerun and be misjudged as successful.
    async with _private_profile(env) as profile:
        # Only temporary products owned by the caller are cleaned up; PDFs left behind by failed attempts cannot pretend to be the result of a system rerun.
        for output in temporary_outputs:
            _unused, cancelled = await _settle(asyncio.create_task(asyncio.to_thread(output.unlink, missing_ok=True)))
            if cancelled:
                raise asyncio.CancelledError()
        receipt = await _prepare_recalculation(profile, Path(recalculate)) if recalculate is not None else None
        invocation_args = ['--nodefault', RECALC_MACRO] if receipt is not None else arguments
        code, stdout, stderr = await _execute(executable, invocation_args, profile, env, timeout, managed)
        if code:
            raise LibreOfficeInvocationError(f'LibreOffice exited with {code}.\n' + stderr)
        if receipt is not None:
            try:
                outcome = (await asyncio.to_thread(receipt.read_text, encoding='utf-8-sig')).strip()
            except FileNotFoundError as error:
                raise LibreOfficeInvocationError('Missing recalculation receipt; the workbook was not validated.') from error
            if outcome != 'ok':
                raise LibreOfficeInvocationError('Failed recalculation receipt: ' + outcome)
        return InvocationResult(source, version, str(executable), stdout, stderr)


async def run_libreoffice(
    arguments: Sequence[str],
    *,
    timeout: float = 120,
    environment: Optional[Mapping[str, str]] = None,
    candidate_paths: Optional[Sequence[Path]] = None,
    recalculate: Optional[Path] = None,
    temporary_outputs: Sequence[Path] = (),
) -> InvocationResult:
    env = dict(os.environ if environment is None else environment)
    if not isinstance(timeout, (int, float)) or not math.isfinite(timeout) or timeout <= 0:
        raise LibreOfficeInvocationError('timeout must be a finite number of seconds greater than zero')
    if any(argument.lower().startswith(('-env:userinstallation=', '-env:brand_base_dir=')) for argument in arguments):
        raise LibreOfficeInvocationError('Call parameters cannot override standalone configurations or private font directories')
    if recalculate is not None and not await asyncio.to_thread(Path(recalculate).is_file):
        # Root cause: Missing input originally reported an error during the managed attempt, and was regarded as a managed failure, triggering a system rerun and installation boot.
        # User parameter errors are not rerun according to the contract and are reported directly before searching for the program.
        raise LibreOfficeInvocationError(f'Recalculate input is not a file: {recalculate}')
    outputs = tuple(Path(output) for output in temporary_outputs)
    managed_error = None
    reason = 'not ready or disabled'
    # The Windows entry is shim (pixcode-soffice.exe), search by PATHEXT; other platforms are sh scripts.
    entry = await asyncio.to_thread(shutil.which, 'pixcode-soffice', path=env.get('PATH', ''))
    if entry:
        try:
            executable = Path(entry)
            async with _private_profile(env) as profile:
                code, stdout, stderr = await _execute(executable, ['--version'], profile, env, min(timeout, 10), managed=True)
                if code:
                    raise LibreOfficeInvocationError(f'LibreOffice exited with {code}.\n' + stderr)
                reported = re.match(r'^LibreOffice(?:Dev)?\s+(\S+)', stdout.strip())
                version = reported.group(1) if reported else 'unknown'
            return await _invoke_program(
                executable, arguments, source='managed', version=version,
                env=env, timeout=timeout, recalculate=recalculate, managed=True, temporary_outputs=outputs,
            )
        except (LibreOfficeInvocationError, OSError, ValueError) as error:
            # The entry may be deleted after searching; complete the process and configuration first, and then run again with the system version.
            # CancelledError is not caught here, user cancellation must not start another document operation.
            managed_error = error
            reason = 'managed version failed: ' + str(error)
    async with _private_profile(env) as profile:
        system, system_failure = await _find_system(profile, env, candidate_paths, timeout)
    if system is None:
        message = f'Managed version not in use: {reason}\n'
        if system_failure is not None:
            # When a system program is installed but cannot be run, the reason is reported directly; a "not found" installation boot will lead to repeated installations.
            message += f'System LibreOffice failed to run: {system_failure}\n'
        # The desktop first explains the status and lets the user choose, and then gives the installation steps to avoid repeated downloads with background preparation.
        if env.get(AVAILABLE_ENV):
            message += DESKTOP_GUIDANCE + '\n'
        if system_failure is not None:
            raise LibreOfficeInvocationError(message.rstrip('\n')) from managed_error
        message += INSTALLATION_GUIDANCE
        if managed_error is not None:
            raise LibreOfficeInvocationError(message, exit_code=getattr(managed_error, 'exit_code', 70)) from managed_error
        raise LibreOfficeUnavailable(message)
    executable, version = system
    notice = f'Using system LibreOffice {version}. Managed version not in use: {reason}\n'
    try:
        result = await _invoke_program(
            executable, arguments, source='system', version=version,
            env=env, timeout=timeout, recalculate=recalculate, temporary_outputs=outputs,
        )
    except (LibreOfficeInvocationError, OSError, ValueError) as error:
        # The system executes only once; final errors retain both managed and system causes and do not form a retry loop.
        raise LibreOfficeInvocationError(notice + str(error), exit_code=getattr(error, 'exit_code', 70)) from error
    return InvocationResult(result.source, result.version, result.executable, result.stdout, notice + result.stderr, notice.rstrip('\n'))


async def _with_cli_signals(operation, terminate):
    task = asyncio.current_task()
    loop = asyncio.get_running_loop()
    if os.name != 'nt':
        loop.add_signal_handler(signal.SIGTERM, terminate, task)
    try:
        return await operation
    finally:
        if os.name != 'nt':
            loop.remove_signal_handler(signal.SIGTERM)


def run_cli_operation(operation):
    # The format CLI must also be connected to cancel the ending, otherwise SIGTERM will skip the coroutine finally and leave an independent child process.
    termination_requested = False
    def terminate(task):
        nonlocal termination_requested
        termination_requested = True
        task.cancel()
    try:
        return asyncio.run(_with_cli_signals(operation, terminate))
    except asyncio.CancelledError as error:
        # Python 3.9's task propagation loses cancellation messages; the signal cause is restored by the CLI owner outside the event loop.
        if termination_requested:
            raise asyncio.CancelledError('SIGTERM') from error
        raise


async def _run_cli(options):
    arguments = options.arguments if options.command == 'run' else ['--version']
    if arguments and arguments[0] == '--':
        arguments = arguments[1:]
    result = await run_libreoffice(
        arguments, timeout=options.timeout,
        recalculate=options.file if options.command == 'recalc' else None,
    )
    if result.stderr:
        print(result.stderr, file=sys.stderr, end='' if result.stderr.endswith('\n') else '\n')
    if options.command == 'check':
        print(json.dumps({
            'status': 'ready', 'source': result.source,
            'version': result.version, 'executable': result.executable,
        }, ensure_ascii=False))
    elif result.stdout:
        print(result.stdout, end='' if result.stdout.endswith('\n') else '\n')
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description='Run document operations with an isolated LibreOffice profile.')
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('check', 'run', 'recalc'):
        command = commands.add_parser(name)
        command.add_argument('--timeout', type=float, default=120)
        if name == 'run':
            command.add_argument('arguments', nargs=argparse.REMAINDER)
        if name == 'recalc':
            command.add_argument('file', type=Path)
    options = parser.parse_args(argv)
    try:
        return run_cli_operation(_run_cli(options))
    except (LibreOfficeUnavailable, LibreOfficeInvocationError) as error:
        print(str(error), file=sys.stderr)
        return error.exit_code
    except (OSError, ValueError) as error:
        print('LibreOffice invocation failed: ' + str(error), file=sys.stderr)
        return 70
    except asyncio.CancelledError as error:
        return 143 if error.args == ('SIGTERM',) else 130
    except KeyboardInterrupt:
        return 130


if __name__ == '__main__':
    raise SystemExit(main())
