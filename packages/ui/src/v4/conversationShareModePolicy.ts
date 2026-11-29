export function resolveConversationSelectionTooltipEnabled({
  selectionActionsEnabled,
  partialShareActive,
}: {
  selectionActionsEnabled: boolean;
  partialShareActive: boolean;
}): boolean {
  // Close the global Selection toolbar while the sharing floating window is open to avoid cross-functional interactions grabbing focus.
  return selectionActionsEnabled && !partialShareActive;
}
