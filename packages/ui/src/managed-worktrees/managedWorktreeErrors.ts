// Localization of worktree-related errors: only select copy based on structured code, and do not parse the original git error text.
import type { usePixCodeIntl } from "@/i18n/IntlProvider.js";

type PixCodeIntl = ReturnType<typeof usePixCodeIntl>["intl"];

/** Error prefix thrown by Host: task line guard `project.worktree-*` and orchestration service `worktree.*`. */
const ERROR_PREFIXES = ["project.worktree-", "worktree."];
const KNOWN_CODES = new Set([
  "not-repository",
  "invalid-start-ref",
  "start-ref-missing-subdir",
  "bucket-exhausted",
  "worktree-dirty",
  "worktree-in-use",
  "not-managed",
  "local-only",
  "git-failed",
  "task-immovable",
  "unsupported-agent",
  "copy-failed",
  "session-failed",
  "carry-failed",
  "session-close-failed",
  "command-unconfirmed",
  "removing",
]);

/** Map `project.worktree-<code>` or structured code thrown by Host as localization hints. */
export function formatManagedWorktreeError(intl: PixCodeIntl, error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const prefix = ERROR_PREFIXES.find((item) => message.startsWith(item));
  const code = prefix ? message.slice(prefix.length) : message;
  return KNOWN_CODES.has(code)
    ? intl.formatMessage({ id: `git.managedWorktree.error.${code}` })
    : intl.formatMessage({ id: "git.managedWorktree.error.generic" });
}
