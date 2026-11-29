import type { BrowserViewCloseTabNotification } from "@pixcode/shared";
import type { BrowserGuestExecutionContext } from "./browserGuestManager.js";

/** Construct the subset of owner scope required by main→renderer to turn off notifications; the remaining fields of the full execution context are independent of renderer. */
export type BrowserCloseTabNotificationOwner = Pick<
  BrowserGuestExecutionContext,
  "workspaceKey" | "sessionId" | "remoteSessionId"
>;

/**
 * Convert the tab owner on the main side into a close notification that can be routed by the renderer.
 *
 * The old payload only has tabId, and the renderer can only be found in the side pane status of the "currently active workspace";
 * When the user has switched to another workspace, the notification is silently discarded, leaving a ghost tab in the persistent state of the original workspace that cannot be closed.
 * With the owner scope, the renderer can directly locate the side pane memory of the corresponding workspace and delete the tab.
 *
 * The purpose of extracting pure functions is to allow field mapping to be covered by single tests: when inlined in the manager construction callback of `index.ts`,
 * The Electron entrance does not enter the single test, and `closeTabFromRenderer` and `notifyRenderer=false` are passed here.
 * The field assembly of the entire Agent close notification link does not have any test protection.
 *
 * Owner allows default: internal paths such as recovery-orphan only have tabId, and renderer returns to "only the current workspace" semantics at this time.
 */
export function buildBrowserViewCloseTabNotification(
  tabId: string,
  owner?: BrowserCloseTabNotificationOwner,
): BrowserViewCloseTabNotification {
  if (!owner) return { tabId };
  return {
    tabId,
    workspaceKey: owner.workspaceKey,
    sessionId: owner.sessionId,
    // Remote workspace only has remoteSessionId; local workspace must make this field absent instead of explicitly undefined.
    // The renderer side-clicks `payload.remoteSessionId` to see if there is a different scope.
    ...(owner.remoteSessionId ? { remoteSessionId: owner.remoteSessionId } : {}),
  };
}
