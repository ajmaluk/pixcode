import {
  normalizeRemoteArch,
  normalizeRemotePlatform,
  resolveRemotePlatform,
} from "@pixcode/server/remote/detectEnv.js";
import type { IRemoteBackend } from "@pixcode/server/remote/backend.js";
import {
  assertSupportedRemoteEnvironment,
  createUnsupportedRemotePlatformError,
  WINDOWS_NATIVE_REMOTE_UNSUPPORTED_MESSAGE,
} from "@pixcode/server/remote/remotePlatformSupport.js";
import {
  collectCommand,
  readLastJsonLine,
  readUniqueVersion,
  throwIfAborted,
} from "@pixcode/server/source-server/sourceServerTransportRuntime.js";
import type {
  SourceServerProbeOptions,
  SourceServerProbeResult,
  TransportContext,
} from "@pixcode/server/source-server/transportAdapter.js";

const SERVER_ROOT_SHELL = '"$HOME/.pixcode/server"';
const SERVER_BIN_SHELL = '"$HOME/.pixcode/server/bin/pixcode"';
const SERVER_CURRENT_SHELL = `${SERVER_ROOT_SHELL}/current.json`;
const SERVER_STATUS_SHELL = `${SERVER_ROOT_SHELL}/run/status.json`;
const SERVER_DOWNGRADE_SHELL = `${SERVER_ROOT_SHELL}/downgrade.json`;
const SOURCE_SERVER_PROBE_MARKER_PREFIX = "__PIXCODE_PROBE_";

function buildSourceServerProbeCommand(includeReleaseIdentity: boolean): string {
  return [
    "set +e",
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}PLATFORM__\\n'`,
    // Cause: `set +e` with a trailing printf masked uname failures with exit 0, and empty fields were later misreported as unsupported OS.
    // OS and arch are required; only let failures of those two commands abort the probe while optional metadata may still be missing.
    "uname -s || exit $?",
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}ARCH__\\n'`,
    "uname -m || exit $?",
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}ROOT__\\n'`,
    `printf '%s\\n' ${SERVER_ROOT_SHELL}`,
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}KERNEL__\\n'`,
    "if [ -r /proc/sys/kernel/ostype ]; then cat /proc/sys/kernel/ostype; else printf '\\n'; fi",
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}LIBC__\\n'`,
    // Bundled Node requires glibc 2.28. musl has no GNU_LIBC_VERSION so inspect its dynamic linker; check glibc first
    // because glibc systems like Debian may also have /lib/ld-musl-*.so.1 when the musl package is installed. macOS outputs neither.
    "if libc_version=$(getconf GNU_LIBC_VERSION 2>/dev/null); then printf '%s\\n' \"$libc_version\"; else for musl_loader in /lib/ld-musl-*.so.1; do if [ -e \"$musl_loader\" ]; then printf 'musl\\n'; break; fi; done; fi",
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}INSTALLED__\\n'`,
    `if [ -f ${SERVER_BIN_SHELL} ]; then printf '1\\n'; else printf '0\\n'; fi`,
    ...(includeReleaseIdentity
      ? [
          `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}RELEASE__\\n'`,
          `if [ -r ${SERVER_CURRENT_SHELL} ]; then cat ${SERVER_CURRENT_SHELL}; fi`,
        ]
      : []),
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}RELEASEID__\\n'`,
    `if [ -r ${SERVER_CURRENT_SHELL} ]; then sed -n 's/^[[:space:]]*"releaseId"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p' ${SERVER_CURRENT_SHELL} | head -n 1; fi`,
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}DOWNGRADE__\\n'`,
    `if [ -r ${SERVER_DOWNGRADE_SHELL} ]; then tr -d '\\r\\n' < ${SERVER_DOWNGRADE_SHELL}; printf '\\n'; fi`,
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}VERSION__\\n'`,
    `if [ -r ${SERVER_CURRENT_SHELL} ]; then sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p' ${SERVER_CURRENT_SHELL} | head -n 1; fi`,
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}STATUS__\\n'`,
    // Cause: each probe started the full Server CLI twice; on cold cache just reading version/status exhausted the
    // 10s startup budget. current/status are CLI's authoritative persisted files; status is reused only while its PID is alive.
    `if [ -r ${SERVER_STATUS_SHELL} ]; then status_pid=$(sed -n 's/^[[:space:]]*"pid"[[:space:]]*:[[:space:]]*\\([0-9][0-9]*\\).*/\\1/p' ${SERVER_STATUS_SHELL} | head -n 1); if [ -n "$status_pid" ] && kill -0 "$status_pid" 2>/dev/null; then tr -d '\\r\\n' < ${SERVER_STATUS_SHELL}; printf '\\n'; fi; fi`,
    `printf '${SOURCE_SERVER_PROBE_MARKER_PREFIX}END__\\n'`,
  ].join("; ");
}

function readSourceServerProbeSections(output: string): Map<string, string> {
  const parts = output.split(/__PIXCODE_PROBE_([A-Z]+)__\r?\n/gu);
  const sections = new Map<string, string>();
  for (let index = 1; index + 1 < parts.length; index += 2) {
    sections.set(parts[index]!, parts[index + 1]!.trim());
  }
  return sections;
}

/** Failure of the remote environment check itself; only this is classified as preflight failure, not transport failures during connect or command exec. */
export class SourceServerProbeEnvironmentError extends Error {
  public override readonly name = "SourceServerProbeEnvironmentError";
}

// English signatures when cmd.exe / PowerShell cannot find `/bin/sh`. uname failures also exit non-zero,
// so classify target unsupported only on explicit Windows shell errors rather than all probe failures.
// Cause: old logic also treated U+FFFD (non-UTF-8 bytes) as GBK Windows errors. Garbled text only indicates lossy decoding:
// POSIX login shell startup scripts can emit local-encoding errors and exit before probe runs, and wsl.exe's localized messages in WSL
// are UTF-16LE — both were misreported as "unsupported Windows native remote host". When only garbled text is seen, keep preflight failure and raw stderr.
const WINDOWS_NATIVE_SHELL_FAILURE_PATTERN =
  /CommandNotFoundException|FullyQualifiedErrorId|is not recognized as (?:an internal or external command|the name of a cmdlet)|The system cannot find the path specified/iu;

// Minimum dynamic-linking floor for the official Linux Node build (SERVER_RUNTIME_NODE_VERSION) bundled in the archive; keep in sync with Node major versions.
const SOURCE_SERVER_MIN_GLIBC_VERSION = [2, 28] as const;

function warnUnsupportedLibc(platform: string, libcText: string, context: TransportContext): void {
  if (platform !== "linux") return;
  // The old implementation used system glibc reports to reject connections, preventing even existing services from being tried.
  // Keep a compatibility risk warning for the bundled runtime; actual viability is determined by install/start, and unknown versions are not guessed.
  let detected: string;
  const match = /^glibc\s+(\d+)\.(\d+)/iu.exec(libcText);
  if (match) {
    const major = Number(match[1]);
    const minor = Number(match[2]);
    const [minMajor, minMinor] = SOURCE_SERVER_MIN_GLIBC_VERSION;
    if (major > minMajor || (major === minMajor && minor >= minMinor)) return;
    detected = `Remote glibc ${major}.${minor} is older than`;
  } else if (libcText === "musl") {
    // Bundled Node was observed to fail on musl (even with gcompat installed: `fcntl64: symbol not found`); still warn only.
    detected = "Remote uses musl libc instead of";
  } else {
    return;
  }
  const required = SOURCE_SERVER_MIN_GLIBC_VERSION.join(".");
  context.onLog?.({
    phase: "probe",
    level: "warn",
    message:
      `${detected} glibc ${required} required by the bundled PixCode Source Server runtime. PixCode Source Server may fail to start. ` +
      "Continuing installation or connection.",
  });
}

function isWindowsNativeShellFailure(stderr: string): boolean {
  return WINDOWS_NATIVE_SHELL_FAILURE_PATTERN.test(stderr);
}

/** Downgrade marker belongs only to the release that wrote it; it is invalidated once current switches to another release. */
function readDowngradedFrom(markerText: string, currentReleaseId: string): string | undefined {
  if (!markerText || !currentReleaseId) return undefined;
  try {
    const marker = JSON.parse(markerText) as { releaseId?: unknown; fromVersion?: unknown };
    return marker.releaseId === currentReleaseId &&
      typeof marker.fromVersion === "string" &&
      marker.fromVersion.trim()
      ? marker.fromVersion.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

export async function probeSourceServer(
  backend: IRemoteBackend,
  context: TransportContext,
  options: SourceServerProbeOptions,
): Promise<SourceServerProbeResult> {
  throwIfAborted(context.signal);
  // Cause: cold start previously created multiple SSH channels serially/concurrently to read env, install, release, version, and status;
  // serial exceeded the 10s budget, while concurrent triggered Bad packet length during initial handshake. One read-only POSIX channel
  // serves all three Backends, preserving the Adapter contract while collapsing probe into a single remote round-trip.
  const result = await collectCommand(
    await backend.exec(buildSourceServerProbeCommand(options.includeReleaseIdentity === true)),
  );
  if (result.exitCode !== 0) {
    // Cause: Docker's `docker exec` also exits with code 1 when the daemon is unavailable, making it indistinguishable from remote script failure;
    // docker CLI errors were treated as remote environment check failures, and socket permission errors were misclassified by message text as "no container write permission".
    // Let the backend confirm transport availability first; if unavailable, throw its transport error instead of a preflight failure.
    await backend.diagnoseExecFailure?.();
    // Cause: Windows OpenSSH defaults to cmd/PowerShell so hardcoded `/bin/sh` fails to launch;
    // old logic only reported "remote environment check failed" with garbled GBK output, hiding that native Windows hosts are unsupported.
    if (isWindowsNativeShellFailure(result.stderr)) {
      throw Object.assign(
        createUnsupportedRemotePlatformError(WINDOWS_NATIVE_REMOTE_UNSUPPORTED_MESSAGE),
        { cause: new Error(result.stderr.trim()) },
      );
    }
    throw new SourceServerProbeEnvironmentError(
      result.stderr.trim() || "Source Server environment probe failed",
    );
  }
  const sections = readSourceServerProbeSections(result.stdout);
  // Cause (ZCT-2114700808714715136): exit 0 does not guarantee the script ran to completion; missing fields defaulted to empty,
  // misreporting unsupported OS and treating missing INSTALLED as uninstalled, overwriting an existing Source's install state.
  // Reject incomplete results at the single probe boundary so upper layers never select packages or mutate install state from unknown values.
  const invalidFields = ["PLATFORM", "ARCH", "ROOT"].filter((field) => !sections.get(field));
  if (!["0", "1"].includes(sections.get("INSTALLED") ?? "")) invalidFields.push("INSTALLED");
  if (!sections.has("END")) invalidFields.push("END");
  if (invalidFields.length) {
    const stderr = result.stderr.trim().slice(0, 2_048);
    throw new SourceServerProbeEnvironmentError(
      `Source Server environment probe returned incomplete or invalid output: ${invalidFields.join(", ")}` +
        (stderr ? `; ${stderr}` : ""),
    );
  }
  const reportedPlatform = sections.get("PLATFORM") ?? "";
  const kernelOstype = sections.get("KERNEL") ?? "";
  const environment = {
    platform: resolveRemotePlatform(normalizeRemotePlatform(reportedPlatform), kernelOstype),
    arch: normalizeRemoteArch(sections.get("ARCH") ?? ""),
    ...(sections.get("ROOT") ? { installPath: sections.get("ROOT") } : {}),
  };
  // Unsupported platforms carry public code remote-platform-unsupported; rethrow directly instead of wrapping as a generic preflight failure.
  assertSupportedRemoteEnvironment(environment);
  warnUnsupportedLibc(environment.platform, sections.get("LIBC") ?? "", context);
  const installed = sections.get("INSTALLED") === "1";
  if (!installed) return { ...environment, installed: false };

  let installedArchiveSha256: string | undefined;
  const releaseText = sections.get("RELEASE");
  if (releaseText) {
    try {
      const current = JSON.parse(releaseText) as { archiveSha256?: unknown };
      if (
        typeof current.archiveSha256 === "string" &&
        /^[a-f0-9]{64}$/iu.test(current.archiveSha256)
      ) {
        installedArchiveSha256 = current.archiveSha256.toLowerCase();
      }
    } catch (error) {
      // Cause: old dev installs of the same version may lack an archive identity; project missing identity as unknown
      // so the dev content-addressable policy triggers a refresh, rather than letting an old Server metadata format block probe.
      context.onLog?.({
        phase: "probe",
        message: `Source Server release identity is unavailable: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  const versionText = sections.get("VERSION") ?? "";
  const statusText = sections.get("STATUS") ?? "";
  let installedVersion: string | undefined;
  let daemonStatus: SourceServerProbeResult["daemonStatus"];
  try {
    if (versionText) installedVersion = readUniqueVersion(versionText);
  } catch {
    installedVersion = undefined;
  }
  try {
    if (statusText) daemonStatus = readLastJsonLine(statusText) as typeof daemonStatus;
  } catch {
    daemonStatus = undefined;
  }
  const downgradedFrom = readDowngradedFrom(
    sections.get("DOWNGRADE") ?? "",
    sections.get("RELEASEID") ?? "",
  );
  return {
    ...environment,
    installed: true,
    ...(installedArchiveSha256 ? { installedArchiveSha256 } : {}),
    ...(installedVersion ? { installedVersion } : {}),
    ...(downgradedFrom ? { downgradedFrom } : {}),
    ...(daemonStatus ? { daemonStatus } : {}),
  };
}
