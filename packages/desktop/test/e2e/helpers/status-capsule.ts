/** The old unified panel has been removed; the floating layer is hung in the Portal and cannot be found in the pane subtree. */
export async function openStatusCapsule(
  kind: "goal" | "todo" | "git" | "activity",
  timeout = 30000,
  paneId = "workspace-main",
): Promise<void> {
  const trigger = $(`[data-testid="v4-session-pane-${paneId}"] [data-status-capsule="${kind}"]`);
  await trigger.waitForDisplayed({ timeout });
  if ((await trigger.getAttribute("data-state")) !== "open") await trigger.click();
  await $(`[data-status-capsule-content="${kind}"]`).waitForDisplayed({ timeout });
}
