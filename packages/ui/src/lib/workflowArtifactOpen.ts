/**
 * Determine the landing point of html product clicks.
 *
 * An html product pill means "show me this page", not "show me this page's metadata card, and then remove it from the card."
 * Click once to view the page." So whenever you can open the embedded browser directly, do so directly, and the product tab takes a back seat.
 * The criterion has the same origin as `shouldOpenAssistantHtmlInBrowser` (lib/assistantPreviewCards.ts):
 *
 * - `text/html` is strictly equal, and has the same criteria as the door where the html card is drawn in `WorkflowArtifactBody`.
 *   If the width is `text/html; charset=utf-8`, the two criteria of "direct opening" and "is there a button on the card" will be bifurcated.
 * - When there is no embedded browser (Web/mobile phone remote control), `handleOpenBrowserUrl` will only be `window.open`,
 *   And `file://` cannot be opened there - only the product tab is returned.
 * - The `sourcePath` of remote workspace (SSH/WSL/Docker) and mobile phone remote control does not exist on this machine, the same as `canRevealArtifactInWorkspace`.
 *
 * If `contentType` is absent (old CLI, cold recovery, or the appearance does not have a summary), the product will be returned tab: if it cannot be determined, then
 * Take the original path and never guess.
 */
export function shouldOpenWorkflowArtifactInBrowser(params: {
  contentType?: string;
  supportsEmbeddedBrowser: boolean;
  workspaceIdentity?: string;
  remoteSessionId?: string;
}): boolean {
  return (
    params.contentType === "text/html" &&
    params.supportsEmbeddedBrowser &&
    !params.workspaceIdentity?.trim() &&
    !params.remoteSessionId
  );
}
