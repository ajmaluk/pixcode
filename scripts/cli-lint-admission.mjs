import { posix } from "node:path";

/** All packages currently invoke oxlint directly; unknown scripts must be explicitly wired in instead of being silently skipped by the enumerator. */
export function parseLintCommand(command) {
  if (!/^oxlint(?: [\w./*-]+)*$/u.test(command) || /(?:--format| -f)(?: |$)/u.test(command))
    throw new Error(`Unsupported CLI lint command: ${command}`);
  return command.split(" ").slice(1);
}

export function classifyLintDiagnostics(diagnostics, { relativeDirectory, pristine }) {
  const accepted = [],
    errors = [],
    warnings = [];
  for (const diagnostic of diagnostics) {
    const path = posix.normalize(
      posix.join(relativeDirectory, diagnostic.filename.replaceAll("\\", "/")),
    );
    if (diagnostic.severity !== "error") warnings.push(diagnostic);
    else if (diagnostic.code === "eslint(max-lines)" && pristine.has(path))
      accepted.push(diagnostic);
    else errors.push(diagnostic);
  }
  return { accepted, errors, warnings };
}

/** Remove package-level `--config` flags so the CLI lint runner can pass one merged config. */
export function stripOxlintConfigArgs(args) {
  const result = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--config") {
      index += 1;
      continue;
    }
    if (arg.startsWith("--config=")) continue;
    result.push(arg);
  }
  return result;
}

/** Remove one exact ignorePatterns entry while preserving the JSONC comments in the root config. */
export function stripOxlintIgnorePattern(source, pattern) {
  const lines = source.split("\n");
  const filtered = lines.filter(
    (line) => line.trim() !== `"${pattern}",` && line.trim() !== `"${pattern}"`,
  );
  if (filtered.length === lines.length) {
    throw new Error(`oxlint config does not ignore ${pattern}`);
  }
  // Removing the last array item leaves a trailing comma, which JSONC parsers may reject.
  return filtered.join("\n").replace(/,\n(\s*[\]}])/gu, "\n$1");
}
