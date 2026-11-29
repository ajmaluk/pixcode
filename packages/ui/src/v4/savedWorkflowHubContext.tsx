// Complete the two **shell** drop points on the card (docs/dynamic-workflow/transcript-and-notifications.md
// "Saving the run, and running it again"):
//
//   openWorkflow ── "Saved" chip → the page in the workflow hub;
//   navigateToRun ── "Run again" starts successfully → switch to the newly created session.
//
// Use context instead of layer-by-layer props for the same reason as WorkflowRunOpenProvider: only the shell knows how to do these two things,
// The card is located in both the session timeline and the run side panel, with several layers of pane/line contexts separated in between. There is no layer that needs to be known.
// "Where is the center?" When there is no provider (mobile phone remote control shell, single test, static playback), the chip only writes text and does not switch pages when it is started——
// The mobile phone remote control case does not provide a hub.
import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import type { PixCodeSavedWorkflowScope } from "@pixcode/shared";
import type { SavedWorkflowLaunchTarget } from "@/settings/saved-workflows/useSavedWorkflowLauncher.js";

export interface SavedWorkflowHubTarget {
  name: string;
  scope: PixCodeSavedWorkflowScope;
  /** The project to which the project file belongs; global files ignore it (the hub's global group is not divided by project). */
  workspacePath: string;
  workspaceIdentity?: string;
}

export interface SavedWorkflowHubHandlers {
  openWorkflow: (target: SavedWorkflowHubTarget) => void;
  navigateToRun: (target: SavedWorkflowLaunchTarget, sessionId: string) => void;
}

const SavedWorkflowHubContext = createContext<SavedWorkflowHubHandlers | null>(null);

export function SavedWorkflowHubProvider({
  children,
  navigateToRun,
  openWorkflow,
}: SavedWorkflowHubHandlers & { children: ReactNode }) {
  const ref = useRef({ openWorkflow, navigateToRun });
  ref.current = { openWorkflow, navigateToRun };
  // Reference constant: The chip is hung on the card in the virtual list, and the callback to change the reference is equivalent to re-rendering the entire column.
  const stable = useMemo<SavedWorkflowHubHandlers>(
    () => ({
      openWorkflow: (target) => ref.current.openWorkflow(target),
      navigateToRun: (target, sessionId) => ref.current.navigateToRun(target, sessionId),
    }),
    [],
  );
  return (
    <SavedWorkflowHubContext.Provider value={stable}>{children}</SavedWorkflowHubContext.Provider>
  );
}

export function useSavedWorkflowHub(): SavedWorkflowHubHandlers | null {
  return useContext(SavedWorkflowHubContext);
}
