/**
 * Diagnostics for abnormal Agent runtime process exits: extracts error name, error code, summary,
 * and fingerprint from the exit code and stderr tail.
 * Pure functions with no I/O, shared by desktop stability reporting and Host-side exit prompts;
 * see docs/monitoring/agent-process-crash-arms.md (`perf_agent_crash`) for the behavior contract.
 */
import { createHash } from "node:crypto";

export const AGENT_CRASH_ERROR_DETAIL_MAX_LENGTH = 4_000;

/**
 * Exception code used by Chromium / PartitionAlloc on Windows when terminating a process on allocation failure
 * (`kOomExceptionCode` in base and partition_alloc). Agent runtime runs inside the same Electron binary via
 * ELECTRON_RUN_AS_NODE and exits with this code without writing stderr when system commit memory is exhausted.
 */
export const WINDOWS_NATIVE_OUT_OF_MEMORY_EXIT_CODE = 0xe0000008;

export type AgentProcessExitCause = "native_out_of_memory";

/**
 * Only recognize exit codes that unambiguously identify the cause. Other platforms lack an equally
 * deterministic signature: on Linux/macOS, Chromium allocation failures go through IMMEDIATE_CRASH
 * (SIGTRAP/SIGILL, indistinguishable from any CHECK failure), and kernel OOM killer / macOS jetsam
 * send SIGKILL (indistinguishable from manual kill -9), so OOM is not inferred from signals.
 */
export function classifyAgentProcessExitCause(
  exitCode: number | null | undefined,
): AgentProcessExitCause | undefined {
  if (typeof exitCode !== "number" || !Number.isFinite(exitCode)) return undefined;
  // Windows exit codes are DWORDs; Node reports unsigned values while some channels may pass signed int32, so compare as 32-bit unsigned.
  return exitCode >>> 0 === WINDOWS_NATIVE_OUT_OF_MEMORY_EXIT_CODE
    ? "native_out_of_memory"
    : undefined;
}

export type AgentDiagnosticClass = "oom" | "sqlite" | "errno" | "generic" | "none";

export interface AgentCrashDiagnostic {
  errorName: string;
  errorCode: string;
  errorMessage: string;
  errorStack: string;
  errorFingerprint: string;
  diagnosticClass: AgentDiagnosticClass;
}

export interface AgentProcessExitDiagnosticInput {
  exitCode: number | null;
  signal: string | null;
  stderrTail?: readonly string[];
  workspacePath: string;
}

export interface AgentProcessSpawnDiagnosticInput {
  errorName?: string;
  errorCode?: string;
  errorMessage: string;
  errorStack?: string;
  workspacePath: string;
}

const AGENT_CRASH_SENSITIVE_ASSIGNMENT_PATTERN =
  /(["']?(?:api[-_]?key|authorization|cookie|credential|password|secret|token)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi;
const AGENT_CRASH_AUTH_SCHEME_PATTERN = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
// Cookie values have multiple `a=1; b=2` segments, while assignment matching stops at the first `;`, leaking later segments.
// For quoted values, replace up to the closing quote and keep the quotes (later `"code":"ECONNRESET"` on the same line is still needed for error code extraction); for unquoted values, replace to end of line.
const AGENT_CRASH_COOKIE_PATTERN =
  /(["']?(?:set-)?cookie["']?\s*[:=]\s*)(?:(["'])(?:\\.|(?!\2)[^\\])*\2|[^\r\n]*)/gi;
const AGENT_CRASH_API_KEY_PATTERN = /\b(sk-)[A-Za-z0-9_-]{16,}\b/gi;
const AGENT_CRASH_UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi;
const AGENT_CRASH_STACK_LOCATION_PATTERN = /:\d+:\d+/g;
const AGENT_CRASH_POSIX_HOME_PATTERN = /\/(?:Users|home)\/[^/\s"'`()[\]{}<>]+/g;
const AGENT_CRASH_WINDOWS_HOME_PATTERN = /\b[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`()[\]{}<>]+/gi;
const AGENT_CRASH_WINDOWS_ABSOLUTE_PATH_PATTERN =
  /\b[A-Za-z]:[\\/](?:[^\\/\s"'`()[\]{}<>:]+[\\/])*[^\\/\s"'`()[\]{}<>:]+/g;
const AGENT_CRASH_POSIX_ABSOLUTE_PATH_PATTERN =
  /\/(?:[^/\s"'`()[\]{}<>:]+\/)*[^/\s"'`()[\]{}<>:]+/g;
const AGENT_CRASH_KNOWN_PATH_PLACEHOLDER_PATTERN = /<(?:workspace|home)>[^\s"'`()[\]{}<>]*/g;
const AGENT_OOM_LINE_PATTERN = /\b(?:JavaScript heap out of memory|Reached heap limit)\b/i;
/**
 * Single property line emitted by util.inspect when dumping objects (`server: 'ESA',`, `responseStatus: 429,`).
 * These are object dump contents rather than error summaries; values are restricted to literals so lines like `Error: ENOENT: …` are not swallowed.
 */
const AGENT_INSPECTED_PROPERTY_LINE_PATTERN =
  /^["']?[\w$-]+["']?\s*:\s*(?:'[^']*'|"[^"]*"|-?\d[\d.e+-]*|true|false|null|undefined|\*{3}REDACTED\*{3}|<[\w-]+>|\[[\w ]+\])\s*,?$/i;

/**
 * Public errno names from Node / libuv. Only these names count as errno: legacy logic treated any
 * uppercase word starting with E (e.g., `server: 'ESA'`, `END`, `ENV` in HTTP headers) as an errno.
 */
const NODE_ERRNO_CODES = new Set([
  "E2BIG",
  "EACCES",
  "EADDRINUSE",
  "EADDRNOTAVAIL",
  "EAFNOSUPPORT",
  "EAGAIN",
  "EAI_ADDRFAMILY",
  "EAI_AGAIN",
  "EAI_BADFLAGS",
  "EAI_BADHINTS",
  "EAI_CANCELED",
  "EAI_FAIL",
  "EAI_FAMILY",
  "EAI_MEMORY",
  "EAI_NODATA",
  "EAI_NONAME",
  "EAI_OVERFLOW",
  "EAI_PROTOCOL",
  "EAI_SERVICE",
  "EAI_SOCKTYPE",
  "EALREADY",
  "EBADF",
  "EBUSY",
  "ECANCELED",
  "ECHARSET",
  "ECONNABORTED",
  "ECONNREFUSED",
  "ECONNRESET",
  "EDESTADDRREQ",
  "EEXIST",
  "EFAULT",
  "EFBIG",
  "EFTYPE",
  "EHOSTDOWN",
  "EHOSTUNREACH",
  "EILSEQ",
  "EINTR",
  "EINVAL",
  "EIO",
  "EISCONN",
  "EISDIR",
  "ELOOP",
  "EMFILE",
  "EMLINK",
  "EMSGSIZE",
  "ENAMETOOLONG",
  "ENETDOWN",
  "ENETUNREACH",
  "ENFILE",
  "ENOBUFS",
  "ENODATA",
  "ENODEV",
  "ENOENT",
  "ENOMEM",
  "ENONET",
  "ENOPROTOOPT",
  "ENOSPC",
  "ENOSYS",
  "ENOTCONN",
  "ENOTDIR",
  "ENOTEMPTY",
  "ENOTSOCK",
  "ENOTSUP",
  "ENOTTY",
  "ENXIO",
  "EOVERFLOW",
  "EPERM",
  "EPIPE",
  "EPROTO",
  "EPROTONOSUPPORT",
  "EPROTOTYPE",
  "ERANGE",
  "EREMOTEIO",
  "EROFS",
  "ESHUTDOWN",
  "ESOCKTNOSUPPORT",
  "ESPIPE",
  "ESRCH",
  "ETIMEDOUT",
  "ETXTBSY",
  "EXDEV",
  // Additional libuv / os.constants.errno names not covered above (`getSystemErrorMap` only lists mappings for the current platform;
  // EOPNOTSUPP shares the same value as ENOTSUP on Linux and is therefore omitted from it).
  "EBADMSG",
  "ECHILD",
  "EDEADLK",
  "EDOM",
  "EDQUOT",
  "EIDRM",
  "EINPROGRESS",
  "EMULTIHOP",
  "ENETRESET",
  "ENOEXEC",
  "ENOLCK",
  "ENOLINK",
  "ENOMSG",
  "ENOSR",
  "ENOSTR",
  "EOPNOTSUPP",
  "ESTALE",
  "ETIME",
  "EUNATCH",
  "EWOULDBLOCK",
  // Node dns module (c-ares / getaddrinfo) error codes such as `getaddrinfo ENOTFOUND host`.
  // Exclude EOF: it is too common in ordinary text and would repeat false positives like `ESA`.
  "EADDRGETNETWORKPARAMS",
  "EBADFAMILY",
  "EBADFLAGS",
  "EBADHINTS",
  "EBADNAME",
  "EBADQUERY",
  "EBADRESP",
  "EBADSTR",
  "ECANCELLED",
  "EDESTRUCTION",
  "EFILE",
  "EFORMERR",
  "ELOADIPHLPAPI",
  "ENONAME",
  "ENOTFOUND",
  "ENOTIMP",
  "ENOTINITIALIZED",
  "EREFUSED",
  "ESERVFAIL",
  "ETIMEOUT",
]);

function truncateAgentCrashDetail(value: string): string {
  return value.length > AGENT_CRASH_ERROR_DETAIL_MAX_LENGTH
    ? value.slice(0, AGENT_CRASH_ERROR_DETAIL_MAX_LENGTH)
    : value;
}

function redactRemainingAbsolutePaths(value: string): string {
  const protectedPaths: string[] = [];
  const protectedValue = value.replace(AGENT_CRASH_KNOWN_PATH_PLACEHOLDER_PATTERN, (match) => {
    const index = protectedPaths.push(match) - 1;
    return `PIXCODE_REDACTED_PATH_${index}_TOKEN`;
  });
  const redacted = protectedValue
    .replace(AGENT_CRASH_WINDOWS_ABSOLUTE_PATH_PATTERN, "<path>")
    .replace(AGENT_CRASH_POSIX_ABSOLUTE_PATH_PATTERN, "<path>");
  return protectedPaths.reduce(
    (result, protectedPath, index) =>
      result.replace(`PIXCODE_REDACTED_PATH_${index}_TOKEN`, protectedPath),
    redacted,
  );
}

/**
 * Secret redaction for Agent stderr / error text. Shared by `services` when collecting stderr line by line
 * (also written to production logs) and by `desktop` main before reporting to ARMS: maintaining two separate
 * implementations with different ordering would let the first break match anchors for the second (e.g., assignment
 * redaction in services replacing `Bearer` so main fails to recognize the trailing token).
 * Idempotent on already-redacted text so chaining both layers is equivalent to running once.
 */
export function redactAgentDiagnosticSecrets(value: string): string {
  return (
    value
      // Redact Bearer/Basic credentials before assignment redaction; otherwise `Authorization: Bearer <token>`
      // only replaces `Bearer` as the value and leaves the token exposed without matching the scheme rule.
      .replace(AGENT_CRASH_AUTH_SCHEME_PATTERN, "$1 <redacted>")
      .replace(AGENT_CRASH_COOKIE_PATTERN, (_match, prefix: string, quote?: string) =>
        quote ? `${prefix}${quote}<redacted>${quote}` : `${prefix}<redacted>`,
      )
      // Preserve quotes on quoted values: stripping them would cause the cookie rule on a second pass to treat it as unquoted and redact to end of line.
      .replace(AGENT_CRASH_SENSITIVE_ASSIGNMENT_PATTERN, (match: string, prefix: string) => {
        const quote = match.charAt(prefix.length);
        return quote === '"' || quote === "'"
          ? `${prefix}${quote}<redacted>${quote}`
          : `${prefix}<redacted>`;
      })
      // Bare keys without an assignment prefix must also be redacted.
      .replace(AGENT_CRASH_API_KEY_PATTERN, "$1<redacted>")
  );
}

export function sanitizeAgentCrashDetail(value: string, workspacePath: string): string {
  const withoutWorkspace = workspacePath ? value.split(workspacePath).join("<workspace>") : value;
  // Fix reason: Host reporter is not the only input boundary; main must redact credentials and bare keys again before sending RUM.
  return truncateAgentCrashDetail(
    redactAgentDiagnosticSecrets(
      redactRemainingAbsolutePaths(
        withoutWorkspace
          .replace(AGENT_CRASH_WINDOWS_HOME_PATTERN, "<home>")
          .replace(AGENT_CRASH_POSIX_HOME_PATTERN, "<home>"),
      ),
    ),
  );
}

function normalizeAgentCrashFingerprintSource(value: string): string {
  return value
    .replace(/\\/g, "/")
    .replace(AGENT_CRASH_UUID_PATTERN, "<uuid>")
    .replace(AGENT_CRASH_STACK_LOCATION_PATTERN, ":<line>:<column>")
    .replace(/\bpid\s*[:=]\s*\d+\b/gi, "pid=<pid>")
    .replace(AGENT_CRASH_WINDOWS_ABSOLUTE_PATH_PATTERN, "<path>")
    .replace(AGENT_CRASH_POSIX_ABSOLUTE_PATH_PATTERN, "<path>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1_000);
}

function normalizeAgentDiagnosticSummary(value: string): string {
  return truncateAgentCrashDetail(value.replace(/\\/g, "/").trim());
}

function isAgentDiagnosticNoise(line: string): boolean {
  return (
    /^(?:\[Object\]\s*,?\s*)+$/i.test(line) ||
    /\[Object\]/i.test(line) ||
    /^node:(?:events|internal)\b/i.test(line) ||
    /^at\s+/i.test(line) ||
    /^\d+:\s*0x[0-9a-f]+\b/i.test(line) ||
    /^\[\d+:0x[0-9a-f]+\]/i.test(line) ||
    /^<---.*--->$/.test(line) ||
    /^-+\s*(?:Native stack trace|JS stacktrace)\s*-+$/i.test(line) ||
    /^\(node:\d+\)\s*ExperimentalWarning:/i.test(line) ||
    /^\(Use `.*--trace-warnings.*\)$/i.test(line) ||
    /^(?:throw er;|Emitted ['"]error['"] event on .* instance at:)$/i.test(line) ||
    /^[}\]]\s*,?$/.test(line) ||
    /^(?:\{|\[)$/.test(line) ||
    /^["']?[\w-]+["']?\s*:\s*(?:\{|\[)$/.test(line) ||
    // Root cause: long-running Agents often have an old HTTP failure object dump (line-by-line response headers) at the tail of stderr;
    // legacy logic used the first property line as summary and `server: 'ESA'` as errno, misattributing crashes to unrelated logs.
    AGENT_INSPECTED_PROPERTY_LINE_PATTERN.test(line)
  );
}

// Object dump literals such as `code: undefined` are not error codes.
const NON_CODE_LITERALS = new Set(["ERROR", "UNDEFINED", "NULL", "TRUE", "FALSE"]);

function isKnownImplicitErrorCode(code: string): boolean {
  return NODE_ERRNO_CODES.has(code) || code.includes("ERR_") || code.startsWith("SQLITE_");
}

function extractAgentErrorCode(value: string): string {
  const explicit = value.match(/\bcode:\s*["']?([A-Z][A-Z0-9_]+)\b/i)?.[1]?.toUpperCase();
  if (explicit && !NON_CODE_LITERALS.has(explicit)) {
    return explicit;
  }
  // Scan bare words only when there is no explicit `code:`; bare words only accept real errno names and ERR_ / SQLITE_ prefixes.
  return (
    value
      .match(/\b(?:[A-Z]+_ERR_[A-Z0-9_]+|ERR_[A-Z0-9_]+|SQLITE_[A-Z0-9_]+|E[A-Z0-9_]{2,})\b/g)
      ?.find(isKnownImplicitErrorCode) ?? ""
  );
}

function isErrnoCode(errorCode: string): boolean {
  return NODE_ERRNO_CODES.has(errorCode);
}

function isSqliteDiagnostic(value: string, errorCode: string): boolean {
  return (
    /^SQLITE_/i.test(errorCode) ||
    /\bSQLiteError\b|\bSQLite\s+(?:migration|database|initialization|lock)\b|\bdatabase (?:is locked|disk image is malformed)\b/i.test(
      value,
    )
  );
}

function classifyAgentDiagnostic(
  value: string,
  errorCode: string,
  hasUsefulSummary: boolean,
): AgentDiagnosticClass {
  if (AGENT_OOM_LINE_PATTERN.test(value)) {
    return "oom";
  }
  if (isSqliteDiagnostic(value, errorCode)) {
    return "sqlite";
  }
  if (isErrnoCode(errorCode)) {
    return "errno";
  }
  return hasUsefulSummary ? "generic" : "none";
}

export function createAgentCrashFingerprint(parts: string[]): string {
  return createHash("sha256")
    .update(parts.map(normalizeAgentCrashFingerprintSource).join("|"))
    .digest("hex")
    .slice(0, 16);
}

function formatExitCode(exitCode: number): string {
  return `0x${(exitCode >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;
}

export function parseAgentProcessExitDiagnostic(
  event: AgentProcessExitDiagnosticInput,
): AgentCrashDiagnostic {
  const errorStack = sanitizeAgentCrashDetail(
    event.stderrTail?.join("\n") ?? "",
    event.workspacePath,
  );
  if (classifyAgentProcessExitCause(event.exitCode) === "native_out_of_memory") {
    // The exit code already identifies the cause; stderr is historical output kept in errorStack without affecting summary or fingerprint,
    // so crashes of the same class aggregate under a single fingerprint.
    const errorMessage = `Native memory allocation failed (exit code ${formatExitCode(event.exitCode!)})`;
    return {
      errorName: "AgentOutOfMemory",
      errorCode: "ERR_OUT_OF_MEMORY",
      errorMessage,
      errorStack,
      diagnosticClass: "oom",
      errorFingerprint: createAgentCrashFingerprint([
        "AgentOutOfMemory",
        "ERR_OUT_OF_MEMORY",
        errorMessage,
        "",
      ]),
    };
  }
  const lines = errorStack
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  // Root cause: legacy logic took the first non-empty stderr line as the summary, allowing [Object], GC headers,
  // and native addresses to overshadow real OOM / SQLite / errno lines. Filter structural noise first, then pick by diagnostic certainty.
  const usefulLines = lines.filter((line) => !isAgentDiagnosticNoise(line));
  const oomLine = usefulLines.find((line) => AGENT_OOM_LINE_PATTERN.test(line));
  const stackErrorCode = extractAgentErrorCode(errorStack);
  const sqliteLine = usefulLines.find(
    (line) => !/ExperimentalWarning:/i.test(line) && isSqliteDiagnostic(line, stackErrorCode),
  );
  const errnoLine = usefulLines.find((line) => isErrnoCode(extractAgentErrorCode(line)));
  const errorLine =
    oomLine ??
    sqliteLine ??
    errnoLine ??
    usefulLines.find((line) => /^(?:[A-Za-z_$][\w$]*Error|Error):\s*/.test(line)) ??
    usefulLines.find((line) => /\b(?:Exception|fatal|panic|process exited)\b/i.test(line)) ??
    usefulLines[0];
  const errorMatch = errorLine?.match(/^([A-Za-z_$][\w$]*Error|Error):\s*(.*)$/);
  const errorName = oomLine ? "AgentOutOfMemory" : (errorMatch?.[1] ?? "AgentProcessExit");
  const fallbackMessage = `Agent process exited unexpectedly (code=${event.exitCode ?? "null"}, signal=${event.signal ?? "null"})`;
  const errorMessage = normalizeAgentDiagnosticSummary(
    (oomLine ? oomLine.replace(/^FATAL ERROR:\s*/i, "") : errorMatch?.[2]?.trim()) ||
      errorLine ||
      fallbackMessage,
  );
  const errorCode = oomLine
    ? "ERR_OUT_OF_MEMORY"
    : extractAgentErrorCode(`${errorMessage}\n${errorStack}`);
  const diagnosticClass = classifyAgentDiagnostic(
    `${errorMessage}\n${errorStack}`,
    errorCode,
    errorLine != null,
  );
  return {
    errorName,
    errorCode,
    errorMessage,
    errorStack,
    diagnosticClass,
    errorFingerprint: createAgentCrashFingerprint([
      errorName,
      errorCode,
      errorMessage,
      lines.find((line) => line.startsWith("at ")) ?? "",
    ]),
  };
}

export function parseAgentProcessSpawnDiagnostic(
  event: AgentProcessSpawnDiagnosticInput,
): AgentCrashDiagnostic {
  const errorName = event.errorName || "Error";
  const errorCode = event.errorCode ?? "";
  const errorMessage = sanitizeAgentCrashDetail(event.errorMessage, event.workspacePath);
  const errorStack = sanitizeAgentCrashDetail(event.errorStack ?? "", event.workspacePath);
  const diagnosticClass = classifyAgentDiagnostic(
    `${errorMessage}\n${errorStack}`,
    errorCode,
    Boolean(errorMessage),
  );
  return {
    errorName,
    errorCode,
    errorMessage,
    errorStack,
    diagnosticClass,
    errorFingerprint: createAgentCrashFingerprint([
      errorName,
      errorCode,
      errorMessage,
      errorStack.split(/\r?\n/).find((line) => line.trim().startsWith("at ")) ?? "",
    ]),
  };
}
