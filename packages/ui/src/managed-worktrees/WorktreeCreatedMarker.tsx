// "Created worktree" in session history (docs/git/worktree.md §6.6.4): history written by CLI,
// You will see the same item on the desktop, mobile phone and after restarting; it is collapsed by default and can be expanded to view git and copy output.
import { TID_WORKTREE_CREATED_MARKER } from "@pixcode/shared/test-ids";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { WorktreeOutputBlock } from "./WorktreeOutputBlock.js";

export function WorktreeCreatedMarker({
  rowId,
  output,
}: {
  rowId: string | number;
  output: string;
}) {
  const { intl } = usePixCodeIntl();
  return (
    <div data-row-id={rowId} className="py-1">
      <WorktreeOutputBlock
        testId={TID_WORKTREE_CREATED_MARKER}
        title={intl.formatMessage({ id: "git.managedWorktree.created.title" })}
        status="done"
        output={output}
      />
    </div>
  );
}
