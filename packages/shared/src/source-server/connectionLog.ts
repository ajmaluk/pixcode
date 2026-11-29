function redactUnquotedPath(value: string): string {
  // A bare path may contain spaces, so the username/directory after a space must not be let through as body text. Keep only
  // machine-recognizable diagnostic suffixes and already-redacted fields; other tails that cannot be disambiguated stay filtered conservatively, and producers should quote paths.
  // Bug cause: Docker errors print a bare socket path after the URL, and the old rule swallowed the trailing connect
  // system error along with it; allow through only these three diagnostics with explicit delimiters, and still do not guess path boundaries from spaces.
  // Bug cause (ZCT-2115996335380615168): with an older glibc, the dynamic linker prints
  // `<program>: <library>: version `GLIBC_2.28' not found (required by <program>)`, and the bare path matched all the way to `'`,
  // so the missing symbol was redacted together with the path and users only saw `[redacted-path]' not found`. Allow through `: version `<symbol>`,
  // where the symbol contains only word characters and dots and cannot drag in path fragments.
  const suffix =
    value.match(
      /(?:: connect: (?:no such file or directory|connection refused|permission denied)|: version `[\w.]+|(?:\s+(?:failed with exit code -?\d+|permission denied|no space left on device|read-only file system|[\w-]+=\[redacted\]))+)\.?$/iu,
    )?.[0] ?? "";
  return `[redacted-path]${suffix}`;
}

/**
 * Bug cause: secrets used to be replaced as substrings, so a short password (e.g. `dev`) turned the fixed text `device`
 * into `[redacted]ice`, letting anyone reading the logs infer the password. Secrets must match as complete tokens: when a
 * secret starts/ends with an ASCII word character, the adjacent character must not also be an ASCII word character; non-ASCII characters such as CJK still count as boundaries.
 */
function secretTokenPattern(secret: string): RegExp {
  const escaped = secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = /^\w/.test(secret) ? "(?<!\\w)" : "";
  const after = /\w$/.test(secret) ? "(?!\\w)" : "";
  return new RegExp(`${before}${escaped}${after}`, "g");
}

/** Filtering boundary shared by all user-visible connection logs (including feedback attachments); raw diagnostics are written separately to disk. */
export function sanitizeRemoteConnectionLog(
  message: string,
  secrets: readonly string[] = [],
): string {
  let result = message;
  for (const secret of secrets.filter(Boolean).sort((a, b) => b.length - a.length)) {
    result = result.replace(secretTokenPattern(secret), "[redacted]");
  }
  return (
    result
      .replace(/-----BEGIN [\s\S]*?-----END [^-]+-----/g, "[redacted]")
      // Basic/Cookie values in headers may contain spaces and semicolons, and truncating at a single token leaks the remaining credential.
      // Only quoted keys are treated as structured fields; ordinary headers are masked to end of line, including anything after a quoted value.
      .replace(
        /(["'](?:authorization|(?:set-)?cookie)["'][ \t]*[:=][ \t]*)(?:\[redacted\](?=[,}\]\r\n]|$)|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[^\r\n]*)/gi,
        "$1[redacted]",
      )
      .replace(/(\b(?:authorization|(?:set-)?cookie)[ \t]*[:=][ \t]*)[^\r\n]*/gi, "$1[redacted]")
      .replace(/\b(Bearer|Basic)[ \t]+[^\s,"'};]+/gi, "$1 [redacted]")
      .replace(
        /(["']?(?:[\w-]*token|[\w-]*api[_-]?key|[\w-]*secret|password|passphrase|privateKey|credentialRef|credentialId|profileId|sourceServerId|serverId|deviceId)["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;}]+)/gi,
        "$1[redacted]",
      )
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[redacted]")
      // Bug cause: docker CLI errors carry a daemon address (unix:// / npipe:// / tcp://), and the old rules did not recognize those schemes;
      // the `x:/` inside `unix:` was then treated as a path start by the Windows drive-letter rule below and masked to end of line,
      // hiding causes such as "Is the docker daemon running?" from users. Mask them as whole URLs and keep the following body text.
      .replace(/(?:https?|wss?|file|unix|npipe|tcp):\/\/[^\s"'<>]+/gi, "[redacted-url]")
      // Quotes provide exact boundaries and preserve the following body text; without quotes, path ends must not be guessed from spaces.
      .replace(/"(?:~?\/|[A-Za-z]:[\\/]|\\\\)(?:\\[^\r\n]|[^"\\\r\n])*"/g, "[redacted-path]")
      .replace(/'(?:~?\/|[A-Za-z]:[\\/]|\\\\)[^'\r\n]*'/g, "[redacted-path]")
      .replace(/(?:[A-Za-z]:[\\/]|\\\\)[^\r\n"'<>]+/g, redactUnquotedPath)
      .replace(
        /(^|[\s("'=:[])(~?\/[^\r\n"'<>),;]+)/g,
        (_match, prefix: string, path: string) => `${prefix}${redactUnquotedPath(path)}`,
      )
      // oxlint-disable-next-line no-control-regex -- Strip terminal ANSI control sequences; user logs keep only readable text.
      .replace(/\u001b\[[0-9;]*[A-Za-z]/g, "")
      .trim()
  );
}

/**
 * Transfer key for upload/download progress (transfer type + resource identity); returns null when the message is not a progress message. Only the latest line is kept per key:
 * the Host operation log merges by it on write, and the wizard's live connection log merges by it too. Messages may carry a `[source-server:<phase>]` prefix.
 */
export function getRemoteTransferProgressKey(message: string): string | null {
  const progressMessage = message.replace(/^\[source-server:[^\]]+\]\s*/u, "");
  const downloadMatch = /^download progress:\s*(?:\[([^\]]+)\])?/iu.exec(progressMessage);
  if (downloadMatch) return `download:${downloadMatch[1]?.trim() ?? ""}`;
  const uploadMatch = /^upload progress(?: \[([^\]]+)\])?(?: \((.+)\))?:/iu.exec(progressMessage);
  if (!uploadMatch) return null;
  return `upload:${uploadMatch[1]?.trim() ?? ""}:${uploadMatch[2]?.trim() ?? ""}`;
}

export function remoteConnectionFailureLogLevel(code: string): "info" | "error" {
  // A connection rejected during an update is a wait point, not a connection failure; like waiting for install confirmation, log it as info.
  return code === "source-server-install-required" ||
    code === "source-server-update-in-progress" ||
    code === "remote-connection-canceled" ||
    code === "remote-bind-canceled"
    ? "info"
    : "error";
}
