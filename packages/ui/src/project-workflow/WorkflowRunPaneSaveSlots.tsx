// The "Save/Run Again" wiring in the run side panel status header (docs/dynamic-workflow/transcript-and-notifications.md
// "Saving the run, and running it again").
//
// Shares the same controller as the completion card (mounted via `WorkflowRunSaveSlotsBoundary`), so the same run says in two places
// Same sentence; there are only two more things here in the side panel: the candidate is created from the row window of the **parent session**, and the user message is also sent to the parent session.
// Only the host description is created here, and the slot hook is not directly called: the controller needs to check the agent, and the host without service context should not hook it.
// Unpacked from WorkflowRunSidePane.tsx (max-lines 400 lines gate).
import { useCallback, useMemo, type ReactNode } from "react";
import type { ConversationRow, WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import {
  WorkflowRunSaveSlotsBoundary,
  type WorkflowRunSaveSlots,
  type WorkflowRunSaveSlotsHost,
} from "@/project-workflow/WorkflowRunSaveControls.js";
import type { WorkflowRunSidePaneTab } from "@/lib/workspaceSidePane.js";
import { logger } from "@/logger.js";
import { createCommandEnvelope } from "@/v4/commandFactory.js";
import { buildWorkflowSaveCandidatesByRunId } from "@/v4/workflowRunCardJoin.js";
import { useDynamicWorkflowAvailability } from "@/hooks/useDynamicWorkflowAvailability.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";

interface WorkflowRunPaneSaveParams {
  /** The line window of the parent session: the SaveWorkflow candidates claimed for this run in the transcript are read from here. */
  rows: readonly ConversationRow[] | undefined;
  run: WorkflowRunState | undefined;
  tab: WorkflowRunSidePaneTab;
}

/** Two slots in the side panel status header: create a host description, and then hang the controller through the service boundary (hand over null when there is no service context). */
export function WorkflowRunPaneSaveSlots({
  children,
  ...params
}: WorkflowRunPaneSaveParams & {
  children: (slots: WorkflowRunSaveSlots | null) => ReactNode;
}) {
  const host = useWorkflowRunPaneSaveHost(params);
  return <WorkflowRunSaveSlotsBoundary host={host}>{children}</WorkflowRunSaveSlotsBoundary>;
}

function useWorkflowRunPaneSaveHost(params: WorkflowRunPaneSaveParams): WorkflowRunSaveSlotsHost {
  const { rows, run, tab } = params;
  // The gray door (docs/dynamic-workflow/launch.md "Gray release") is the same as Resume; the command goes to the side panel.
  // That session connection (same sendCommand as Stop / Resume).
  const { enabled } = useDynamicWorkflowAvailability();
  const { sendCommand } = useV4Conversation();
  const candidates = useMemo(
    () => buildWorkflowSaveCandidatesByRunId(rows).get(tab.runId),
    [rows, tab.runId],
  );
  const sendLead = useCallback(
    async (text: string) => {
      // Sent to **Parent Conversation**: This run is an event in that conversation, and this round of refining and saving should also fall there.
      const ack = await sendCommand(
        createCommandEnvelope({
          type: "sendText",
          payload: { text },
          sessionId: tab.parentSessionId,
        }),
      );
      if (ack.status !== "accepted") {
        logger.warn(
          "[workflow-run] The message submitted to PixCode for refining and saving was rejected.",
          {
            reasonCode: ack.reasonCode ?? null,
            runId: tab.runId,
            status: ack.status,
          },
        );
        // Throwback: It stays in place and returns the button to clickability, rather than pretending to have handed it over.
        throw new Error(ack.reasonCode ?? ack.status);
      }
    },
    [sendCommand, tab.parentSessionId, tab.runId],
  );
  return {
    sessionId: tab.parentSessionId,
    workspacePath: tab.workspacePath,
    ...(tab.workspaceIdentity === undefined ? {} : { workspaceIdentity: tab.workspaceIdentity }),
    ...(tab.remoteSessionId === undefined ? {} : { remoteSessionId: tab.remoteSessionId }),
    runId: tab.runId,
    // The name is taken from the display name frozen on the tab: it is the only remaining source when the projection is absent (run eliminated/cold start).
    ...(tab.workflowName?.trim() ? { runName: tab.workflowName.trim() } : {}),
    ...(candidates === undefined ? {} : { candidates }),
    // The verb is only for the completed run - "save" means "the things that have been completed this time are worth keeping", and the run that is still running does not have this
    // Conclusions can be drawn. The chip is not affected by this gate: it says whether the file is on the disk or not.
    canSave: enabled && run?.status === "completed",
    sendLead,
    // The buttons on the status header on the side panel all have words (Configure/Resume/Stop), and this one is the same.
    verbWord: "never",
  };
}
