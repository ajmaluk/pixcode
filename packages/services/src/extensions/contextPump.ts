import { Emitter, type Event } from "@pixcode/rpc";
import type { ContextComposition } from "@pixcode/shared/pixcode-protocol-v4";
import type { IPixCodeAgentService } from "#src/pixcode-agent/pixcodeAgent.js";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import {
  createWorkspaceSubscriptions,
  type WorkbenchState,
} from "#src/extensions/workbenchState.js";

// context constitutes a data pump (docs/plugins/extension-host.md §9): CLI is the only owner, and only change notifications are forwarded here
// (Only with revision number) and query as needed. There is only one source for query-time models: draft with the selected model reported by Renderer, formal session without.

export interface ContextChange {
  sessionId: string;
  revision: number;
}

export interface ContextPump {
  get(sessionId: string): Promise<ContextComposition | null>;
  readonly onDidChange: Event<ContextChange>;
  dispose(): void;
}

export function createContextPump(deps: {
  agent: Pick<IPixCodeAgentService, "getContextComposition" | "onDynamicContextCompositionChanged">;
  workbench: WorkbenchState;
  logger: Pick<ServiceLogger, "debug" | "info">;
}): ContextPump {
  /** The last CLI revision number seen per session: Use it when reissuing draft model change notifications, do not create your own revision number. */
  const revisions = new Map<string, number>();
  const noteRevision = (sessionId: string, revision: number) => {
    if (revision > (revisions.get(sessionId) ?? -1)) revisions.set(sessionId, revision);
  };
  let active = false;
  const subscriptions = createWorkspaceSubscriptions(
    (workspace) => deps.agent.onDynamicContextCompositionChanged?.(workspace),
    (_workspace, event) => {
      noteRevision(event.sessionId, event.revision);
      changes.fire({ sessionId: event.sessionId, revision: event.revision });
    },
    (workspaceKey) => deps.logger.info(undefined, `context pump subscribed ${workspaceKey}`),
  );
  const changes = new Emitter<ContextChange>({
    // Do not subscribe to CLI notifications without an extension subscription.
    onWillAddFirstListener: () => {
      active = true;
      subscriptions.sync(deps.workbench.workspaces());
      deps.logger.info(undefined, `context pump started workspaces=${subscriptions.size()}`);
    },
    onDidRemoveLastListener: () => {
      active = false;
      subscriptions.disposeAll();
      deps.logger.info(undefined, "context pump stopped");
    },
  });
  // The selected model of the draft is only in the Renderer: if it changes, the CLI will not send a notification. Add a link here to let the extension pull the preview again.
  // Workspace subscriptions only increase (see createWorkspaceSubscriptions).
  let draftModels = new Map<string, string>();
  const reportSubscription = deps.workbench.onDidChangeReport((report) => {
    if (active) subscriptions.sync(deps.workbench.workspaces());
    const next = new Map<string, string>();
    for (const session of report.sessions) {
      if (session.isDraft && session.draftModel) {
        next.set(session.sessionId, JSON.stringify(session.draftModel));
      }
    }
    const previous = draftModels;
    draftModels = next;
    if (!active) return;
    for (const [sessionId, model] of next) {
      const before = previous.get(sessionId);
      if (before === undefined || before === model) continue;
      deps.logger.info(undefined, `context changed by draft model sessionId=${sessionId}`);
      changes.fire({ sessionId, revision: revisions.get(sessionId) ?? 0 });
    }
  });

  return {
    async get(sessionId) {
      const session = deps.workbench.find(sessionId);
      // The session is not in the Renderer report: the Window Host does not know its workspace, so there is no CLI to check it.
      if (!session || !deps.agent.getContextComposition) return null;
      const composition = await deps.agent.getContextComposition({
        workspacePath: session.workspace.workspacePath,
        ...(session.workspace.workspaceIdentity
          ? { workspaceIdentity: session.workspace.workspaceIdentity }
          : {}),
        sessionId,
        // Formal sessions do not have a model: the CLI uses the session's own model (§9).
        ...(session.isDraft && session.draftModel ? { modelSelection: session.draftModel } : {}),
      });
      if (composition) noteRevision(sessionId, composition.revision);
      deps.logger.debug(
        undefined,
        `context.get sessionId=${sessionId} draft=${session.isDraft} phase=${composition?.phase ?? "null"}`,
      );
      return composition;
    },
    onDidChange: changes.event,
    dispose() {
      reportSubscription.dispose();
      subscriptions.disposeAll();
      changes.dispose();
    },
  };
}
