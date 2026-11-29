import { memo, useEffect, useMemo } from "react";
import { HourglassIcon } from "lucide-react";
import type { MessageFileLinkTarget } from "@/components/ai-elements/message.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { CodeViewerSource } from "@/lib/codeViewer.js";
import type { WorkflowActorSessionSidePaneTab } from "@/lib/workspaceSidePane.js";
import { workflowActorStartState } from "@/app-shell/workflowRunPanel.js";
import type { PaneWorkspaceScope } from "@/v4/paneLayoutStore.js";
import { SessionPane } from "@/v4/SessionPane.js";
import { useConversationProjection } from "@/v4/useConversationProjection.js";
import { useV4Conversation, V4PaneConversationProvider } from "@/v4/V4ConversationContext.js";

interface WorkflowActorSessionSidePaneProps {
  tab: WorkflowActorSessionSidePaneTab;
  focused: boolean;
  onOpenBrowserUrl?: (url: string) => void;
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
  onOpenFileLink?: (target: MessageFileLinkTarget) => void;
}

/**
 * The placeholder is not started. This is it when you click on the tab of a pill on the card that has not yet been activated.
 *
 * The wording only says "it hasn't started yet" and explains that it will appear by itself - this is the truth (real-time projection of door reading), and it also prevents users from clicking
 * A retry that doesn't exist. Status is not expressed through color alone: ​​the icon + title + text all say the same thing.
 */
function WorkflowActorNotStarted() {
  const { intl } = usePixCodeIntl();
  return (
    <div
      className="flex h-full flex-col items-center justify-center px-6 text-center"
      data-testid="workflow-actor-not-started"
    >
      <HourglassIcon className="size-8 text-foreground-subtlest" />
      <p className="mt-3 text-ui-base font-medium text-foreground">
        {intl.formatMessage({ id: "chat.toolCall.workflow.run.actor.notStarted.title" })}
      </p>
      <p className="mt-1 text-ui-base text-foreground-subtle">
        {intl.formatMessage({ id: "chat.toolCall.workflow.run.actor.notStarted.body" })}
      </p>
    </div>
  );
}

/**
 * Gate + Nested ReadOnly SessionPane.
 *
 * The gate's input is the `workflowRuns` projection of the **parent session** (as in `WorkflowRunSidePane`: the running state is the parent session's
 * The authoritative projection, not the local cache of this panel). The lease is reference counted, and the parent session is usually already subscribed to by the main panel.
 * Therefore, no additional connection is established for this read.
 *
 * `notStarted` means the entire SessionPane is not mounted - instead of rendering a hidden version of it. Subscription occurs at
 * On `layer.acquire(actorSessionId)` inside SessionPane, only if it is not mounted, there will be no failed subscription.
 * There is no projection store that stops at error and only waits for manual retry.
 */
const WorkflowActorSessionContent = memo(function WorkflowActorSessionContent({
  tab,
  focused,
  onOpenBrowserUrl,
  onOpenCodeViewer,
  onOpenFileLink,
}: WorkflowActorSessionSidePaneProps) {
  const { layer } = useV4Conversation();

  // The parent session lease goes to **synchronous connection establishment during the rendering period** (`useMemo`, the same as `ReadyV4PaneConversationProvider`),
  // Not `useEffect` + `setLease` of `WorkflowRunSidePane`. The difference is important: the first frame of the effect version
  // Without projection, the door can only be judged as unknown, so SessionPane hangs one frame, subscribes to the session that does not exist yet, and fails.
  // The failed store will live in the keep-warm of SessionDataLayer for 30 seconds with status: "error".
  // The acquire when the door is later released directly reuses it (refCount++, no longer connect) - that is the dead panel that was supposed to be repaired.
  // The details page can tolerate one frame delay (it just draws an empty state first), but this door cannot.
  const lease = useMemo(() => layer.acquire(tab.parentSessionId), [layer, tab.parentSessionId]);
  useEffect(() => () => lease.release(), [lease]);

  const snapshot = useConversationProjection(lease).snapshot;
  const gate = useMemo(
    () =>
      workflowActorStartState(snapshot?.workflowRuns?.runs, {
        runId: tab.runId,
        siteId: tab.siteId,
        ordinal: tab.ordinal,
        ...(tab.actorSessionId === undefined ? {} : { actorSessionId: tab.actorSessionId }),
      }),
    [snapshot?.workflowRuns, tab.actorSessionId, tab.ordinal, tab.runId, tab.siteId],
  );

  // Both `unknown` and `started` are subscribed as usual: the former is the normal state after run is eliminated/cold recovery, and direct subscription is
  // Transcript is the only way to keep the existing error + manual retry panel intact when it fails. without session id
  // Slots (tabs opened by unactivated pills) can only occupy space - the door reads real-time projection, and the actor appears with a session and heals itself.
  if (gate.state === "notStarted" || gate.sessionId === undefined) {
    return <WorkflowActorNotStarted />;
  }

  return (
    <SessionPane
      paneId={tab.id}
      sessionId={gate.sessionId}
      readOnly
      allowWorkspaceFileRewind
      focused={focused}
      telemetryVisible={focused}
      workspacePath={tab.workspacePath}
      workspaceIdentity={tab.workspaceIdentity}
      remoteSessionId={tab.remoteSessionId}
      onOpenBrowserUrl={onOpenBrowserUrl}
      onOpenCodeViewer={onOpenCodeViewer}
      onOpenFileLink={onOpenFileLink}
    />
  );
});

/**
 * Transcript of a dwf actor instance.
 *
 * The combination method is as follows: `SubagentSessionSidePane`: pane scope + nested **read-only** `SessionPane`. except not started
 * There is no own fetching logic outside the door, and this is what turns the actor session into a real persistent session -
 * Real-time streaming, cold recovery, and review after the run is completed are all handled by the existing SessionPane link.
 *
 * There are two **deliberate** differences from the subagent panel:
 *
 * - Do not pass `onOpenSubagentSession`: subagent is turned off in the actor's tool interface (engine spec
 *   "Actor tool surface"), there is no nested drill-down to click, so there should be no entry.
 * - Do not pass `rootSessionId`: actor session is not in any subagent tree. Programming a root will make this read-only panel go
 *   Subscribe to a conversation that is not related to it.
 */
export const WorkflowActorSessionSidePane = memo(function WorkflowActorSessionSidePane({
  tab,
  focused,
  onOpenBrowserUrl,
  onOpenCodeViewer,
  onOpenFileLink,
}: WorkflowActorSessionSidePaneProps) {
  const scope = useMemo<PaneWorkspaceScope>(
    () => ({
      workspacePath: tab.workspacePath,
      ...(tab.workspaceIdentity ? { workspaceIdentity: tab.workspaceIdentity } : {}),
      ...(tab.remoteSessionId ? { remoteSessionId: tab.remoteSessionId } : {}),
    }),
    [tab.remoteSessionId, tab.workspaceIdentity, tab.workspacePath],
  );

  return (
    <V4PaneConversationProvider scope={scope}>
      <WorkflowActorSessionContent
        tab={tab}
        focused={focused}
        onOpenBrowserUrl={onOpenBrowserUrl}
        onOpenCodeViewer={onOpenCodeViewer}
        onOpenFileLink={onOpenFileLink}
      />
    </V4PaneConversationProvider>
  );
});
