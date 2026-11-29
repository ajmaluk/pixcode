"""Validates a single fallback, cancellation cleanup, and desktop guidance through the real distribution entry."""
import asyncio
import importlib.util
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import time
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).parent
# Fix cause: the bundled Python does not set PYTHONUTF8, so on Windows read_text/write_text default to the system code page (e.g. 936);
# the tests read and write these JSON files as UTF-8, and paths or messages containing Chinese would decode incorrectly. Files exchanged with the tests always use explicit UTF-8.
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf8"))
DOCS = ROOT / "中文 空格"
PLUGINS = json.loads((ROOT / "plugins.json").read_text(encoding="utf8"))
HELPER = Path(PLUGINS["documents"]["path"]) / "scripts/pixcode_libreoffice.py"
WINDOWS = sys.platform == "win32"


def quoted(value):
    return shlex.quote(str(value))


def fake_soffice(mode):
    """Windows fixture: the entry shim config forwards calls to this script, with paths passed through environment variables."""
    arguments = sys.argv[2:]
    if mode == "managed":
        if "--version" in arguments:
            sys.exit(subprocess.run([os.environ["PIXCODE_FALLBACK_ORIGINAL"], *arguments]).returncode)
        with open(os.environ["PIXCODE_FALLBACK_MANAGED_LOG"], "a", encoding="utf8") as log:
            for argument in arguments:
                if argument.startswith("-env:UserInstallation="):
                    log.write(argument + "\n")
        if os.environ["PIXCODE_FALLBACK_MODE"] == "sleep":
            time.sleep(60)
            sys.exit(0)
        Path(os.environ["PIXCODE_FALLBACK_PARTIAL"]).write_text("failed partial output")
        sys.exit(78)
    actual = os.environ["PIXCODE_FALLBACK_SYSTEM"]
    if "--version" in arguments:
        sys.exit(subprocess.run([actual, *arguments]).returncode)
    with open(os.environ["PIXCODE_FALLBACK_SYSTEM_LOG"], "a", encoding="utf8") as log:
        log.write("run\n")
    if Path(os.environ["PIXCODE_FALLBACK_PARTIAL"]).exists():
        sys.exit(91)
    sys.exit(subprocess.run([actual, *arguments]).returncode)


if __name__ == "__main__" and sys.argv[1:2] in (["managed"], ["system"]):
    fake_soffice(sys.argv[1])

spec = importlib.util.spec_from_file_location("acceptance_libreoffice", HELPER)
helper = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = helper
spec.loader.exec_module(helper)


def shim_config(mode):
    # The shim config accepts only absolute paths; the target is the current interpreter, which runs this script's fake entry branch with the caller arguments appended.
    return json.dumps({
        "schemaVersion": 1, "target": sys.executable,
        "args": [str(Path(__file__).resolve()), mode], "env": [],
    }, ensure_ascii=False)


async def main():
    bin_dir = Path(CONFIG["root"]) / "bin"
    # The Windows entry is a shim: the exe stays unchanged and rewriting the same-named .shim config switches the target; other platforms replace the sh script.
    entry = bin_dir / ("pixcode-soffice.shim" if WINDOWS else "pixcode-soffice")
    original = entry.read_bytes()
    backup = ROOT / ("original-soffice-entry.exe" if WINDOWS else "original-soffice-entry")
    if WINDOWS:
        # The backup is a complete entry (shim copy plus original config); the config uses absolute paths, so it also runs from the fixture directory.
        shutil.copyfile(bin_dir / "pixcode-soffice.exe", backup)
        backup.with_suffix(".shim").write_bytes(original)
    else:
        backup.write_bytes(original)
        backup.chmod(0o755)
    managed_log, system_log = ROOT / "managed-failure.log", ROOT / "system-retry.log"
    output = DOCS / "Fallback PDF"
    output.mkdir(exist_ok=True)
    partial = output / "中文 字体验收.pdf"
    if WINDOWS:
        actual_system = Path(CONFIG["systemApplication"]) / "program/soffice.com"
    else:
        actual_system = Path(CONFIG["systemApplication"]) / "Contents/MacOS/soffice"
    system_dir = ROOT / "system-probe"
    system_dir.mkdir(exist_ok=True)
    # The system shim only records invocations and delegates to the real system application; it does not modify the official app directory.
    if WINDOWS:
        shutil.copyfile(bin_dir / "pixcode-soffice.exe", system_dir / "soffice.exe")
        (system_dir / "soffice.shim").write_text(shim_config("system"), encoding="utf-8")
    else:
        system_entry = system_dir / "soffice"
        system_entry.write_text(f'''#!/bin/sh
for arg do
  if [ "$arg" = "--version" ]; then exec {quoted(actual_system)} "$@"; fi
done
printf 'run\\n' >> {quoted(system_log)}
if [ -e {quoted(partial)} ]; then exit 91; fi
export SAL_USE_VCLPLUGIN=osx
exec {quoted(actual_system)} "$@"
''')
        system_entry.chmod(0o755)
    env = dict(os.environ, PATH=str(system_dir) + os.pathsep + os.environ["PATH"])
    if WINDOWS:
        env.update({
            "PIXCODE_FALLBACK_ORIGINAL": str(backup),
            "PIXCODE_FALLBACK_MANAGED_LOG": str(managed_log),
            "PIXCODE_FALLBACK_SYSTEM_LOG": str(system_log),
            "PIXCODE_FALLBACK_PARTIAL": str(partial),
            "PIXCODE_FALLBACK_SYSTEM": str(actual_system),
        })
    header = f'''#!/bin/sh
for arg do
  if [ "$arg" = "--version" ]; then exec {quoted(backup)} "$@"; fi
done
for arg do
  case "$arg" in -env:UserInstallation=*) printf '%s\\n' "$arg" >> {quoted(managed_log)};; esac
done
'''

    def install_entry(mode):
        if WINDOWS:
            env["PIXCODE_FALLBACK_MODE"] = mode
            entry.write_text(shim_config("managed"), encoding="utf-8")
        else:
            body = "sleep 60\n" if mode == "sleep" else f"printf 'failed partial output' > {quoted(partial)}\nexit 78\n"
            entry.write_text(header + body)
            entry.chmod(0o755)

    try:
        install_entry("fail")
        result = await helper.run_libreoffice(
            ["--convert-to", "pdf", "--outdir", str(output), str(DOCS / "中文 字体验收.docx")],
            environment=env, temporary_outputs=[partial],
        )
        assert result.source == "system"
        assert system_log.read_text().splitlines() == ["run"]
        from pypdf import PdfReader
        assert "文档转换与中文显示" in PdfReader(partial).pages[0].extract_text()
        profile_urls = [line.split("=", 1)[1] for line in managed_log.read_text().splitlines()]
        assert all(not Path(unquote(urlparse(url).path).lstrip("/" if WINDOWS else "")).exists() for url in profile_urls)
        managed_log.unlink()
        system_log.unlink()
        install_entry("sleep")
        task = asyncio.create_task(helper.run_libreoffice(["--convert-to", "pdf", str(DOCS / "中文 字体验收.docx")], environment=env))
        # Cancel only after the real call writes its config arguments, avoiding a false pass before the child process starts.
        async with asyncio.timeout(30):
            while not managed_log.exists():
                await asyncio.sleep(0.02)
        task.cancel()
        try:
            await task
            raise AssertionError("Cancelled call unexpectedly completed")
        except asyncio.CancelledError:
            pass
        assert not system_log.exists()
        cancelled_profiles = [line.split("=", 1)[1] for line in managed_log.read_text().splitlines()]
        assert all(not Path(unquote(urlparse(url).path).lstrip("/" if WINDOWS else "")).exists() for url in cancelled_profiles)
    finally:
        entry.write_bytes(original)
        entry.chmod(0o755)
    # Isolate system candidates through the normal discovery chain without deleting host installations or injecting candidates to bypass lookup.
    empty_home = ROOT / "no-tools-home"
    empty_home.mkdir(exist_ok=True)
    if WINDOWS:
        system_root = os.environ["SYSTEMROOT"]
        no_tools = dict(os.environ, HOME=str(empty_home), USERPROFILE=str(empty_home),
                        PATH=os.pathsep.join([str(Path(system_root) / "System32"), system_root]))
        # Windows discovers the system version through Program Files; pointing it at an empty directory isolates an installed system LibreOffice.
        for name in ("PROGRAMFILES", "PROGRAMFILES(X86)"):
            no_tools[name] = str(empty_home)
    else:
        assert not Path("/Applications/LibreOffice.app").exists()
        no_tools = dict(os.environ, HOME=str(empty_home), PATH="/usr/bin:/bin")
    try:
        await helper.run_libreoffice(["--version"], environment=no_tools)
        raise AssertionError("Missing tools unexpectedly succeeded")
    except helper.LibreOfficeUnavailable as error:
        guidance = str(error)
        assert "帮助" in guidance and "预装工具" in guidance
    (ROOT / "fallback-results.json").write_text(json.dumps({
        "source": result.source, "fallbackActualRuns": 1, "managedFailureCode": 78,
        "managedProfilesRemoved": profile_urls, "cancelledProfilesRemoved": cancelled_profiles,
        "cancelDidNotRetry": True, "guidance": guidance, "entryRestored": entry.read_bytes() == original,
        "realSystemApplication": str(actual_system),
    }, ensure_ascii=False, indent=2), encoding="utf8")


if __name__ == "__main__":
    asyncio.run(main())
