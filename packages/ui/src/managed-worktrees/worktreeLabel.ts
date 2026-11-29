// worktree display name `<Warehouse name> · <bucket>`(docs/git/worktree.md §3.7), only by the task's worktree root directory
// (tasks-index worktree_root) Derivation: The managed layout is <managed root>/<bucket>/<warehouse name>.
import type { usePixCodeIntl } from "@/i18n/IntlProvider.js";

type PixCodeIntl = ReturnType<typeof usePixCodeIntl>["intl"];

export function formatWorktreeLabel(
  intl: PixCodeIntl,
  worktreeRoot: string | undefined,
): string | null {
  if (!worktreeRoot) return null;
  // Both Windows paths and POSIX paths are split by two delimiters; the trailing delimiter does not affect the results.
  const segments = worktreeRoot.split(/[\\/]+/).filter(Boolean);
  const name = segments.at(-1);
  const bucket = segments.at(-2);
  return name && bucket
    ? intl.formatMessage({ id: "git.managedWorktree.name" }, { repo: name, bucket })
    : null;
}
