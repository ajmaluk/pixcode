# More buttons for the file tree are not available SBT03 Agreed Suspend Tips

Status: done

2026-10-17 Turnback re-emergence. Record only as required by the user, without changing the business code and without deleting the claim of failure.

- Example:`packages/desktop/test/e2e/ui-shell/navigation/sidebar-tooltips.test.ts`.
- Recurring: Opens the project file tree and moves the real mouse to the " More " button; The late assertions at the left-hand entrance were approved.
- Actual: mouse hit button, button containing `aria-label="More"` And original `title="More"`, does not generate shared tooltip. Waiting, five seconds, not yet. `tooltip-content`.
- Achieved:`packages/ui/src/workspace-file-tree/WorkspaceFileTree.tsx` More button packages `SidebarNativeTooltip`; The component is in `SidebarTooltipProvider` Keep the original title outside the range. The file tree moves to the right and follows this branch, so it is not the mouse failed or the hint slows down.
- Evidence: Playback `pending-promotion-repair-secondary-1-2-20261016-02001f1247` The failed video, and `packages/desktop/.e2e-artifacts/sidebar-tooltips-desktop/failure.json` list of actual elements, mouse coordinates and empty hints in; The same position was lost in the previous round.
- Specifications:[SBT03](../../ui/sidebar-tooltips.md) Specify the 300ms hint for the file tree button and request to replace the original type;[File Tree](../../ui/workspace-file-tree.md) Moves the file tree to the right independent tab.

Scope to be confirmed: SBT03 . The file tree requirement continues to apply to the right label. If applicable, this is a return to business after relocation; If this requirement applies only to the removed left file tree, the specification should be updated before adjustment E2E. Failures cannot be counted as pass at this time simply because the file tree is moved to the right.

## 2026-10-18 Award and certification

User confirms acceptance on current range: left maintains 300 ms, right maintains native title and refreshs buttons continue to use shared custom tips. Old SBT03 Expiry, in the case of E2E/spec Problem. Update `pending-promotion-contract-tooltip-final-1-1-20261016-02001f1247` 1/1 PASS, verify left timing, right tip, more menus, refreshing and searching for cleanup. Menu closes and waits for the real closure and refocuss the search box to avoid the focal point swallowing back. No change in business logic.
