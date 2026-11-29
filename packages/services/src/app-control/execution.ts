import { createHash } from "node:crypto";
import { completeNewModelSelection, validateModelSelectionOptions } from "@pixcode/provider";
import {
  SessionControlError,
  type AccessGrant,
  type AppScope,
  type AppSessionExecutionPort,
  type AppSessionRef,
  type AppTrustedContext,
  type MutationResult,
} from "@pixcode/session-control/contracts";
import {
  type CommandAck,
  type CommandEnvelope,
  type CommandPayloadMap,
  type ConversationSnapshot,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { ProjectDirectories, ProjectTask } from "#src/project/contract.js";
import type { AppControlServiceDependencies } from "#src/app-control/contract.js";
import { getAppControlBinding } from "#src/app-control/context.js";
import { observeAppConversation } from "#src/app-control/observation.js";
import { withTrustedPixCodeAgentV4Connection } from "#src/pixcode-agent/pixcodeAgentConnectionScope.js";

export function appControlCommandId(context: AppTrustedContext, requestId: string): string {
  return `app-control-${createHash("sha256")
    .update(JSON.stringify([context.callerId, requestId]))
    .digest("hex")}`;
}
function delivery(value: "startNow" | "queue" | "guide" | undefined) {
  return value === "startNow"
    ? ("start_now" as const)
    : value === "queue"
      ? ("queued" as const)
      : ("unknown" as const);
}
function mutation(ack: CommandAck, requestId: string): MutationResult {
  return {
    requestId,
    status:
      ack.status === "accepted" || ack.status === "duplicate" || ack.status === "noop"
        ? "applied"
        : "rejected",
    ...(ack.reasonCode ? { reason: ack.reasonCode } : {}),
  };
}

export async function resolveAppCreationDirectories(
  sourceServerId: string,
  directories: ProjectDirectories,
  resolveIdentity?: (workspacePath: string) => Promise<string>,
): Promise<ProjectDirectories> {
  if (sourceServerId === "local") return directories;
  if (!resolveIdentity)
    throw new SessionControlError(
      "unavailable",
      "Remote creation identity resolver is unavailable",
    );
  const workspaceIdentity = await resolveIdentity(directories.workspacePath);
  if (!workspaceIdentity.trim())
    throw new SessionControlError("unavailable", "Remote creation identity is unavailable");
  if (directories.workspaceIdentity && directories.workspaceIdentity !== workspaceIdentity)
    throw new SessionControlError("conflict", "Remote creation identity changed");
  return { ...directories, workspaceIdentity };
}

export async function resolveAppForkBoundary(
  agent: AppControlServiceDependencies["agent"],
  session: AppSessionRef,
  atMessage: string,
  initial: ConversationSnapshot,
  signal?: AbortSignal,
): Promise<{
  target: { rowId: number; entityId: string };
  baseRevision: number;
  baseLogEpoch: string;
}> {
  let rows = initial.rows.window;
  let revision = initial.revision;
  let more =
    initial.rows.firstRowId !== null &&
    (rows.length === 0 || rows[0]!.rowId > initial.rows.firstRowId);
  let before = rows[0]?.rowId;
  while (true) {
    if (signal?.aborted) throw new SessionControlError("cancelled", "Fork lookup cancelled");
    // ReadSession returns transcript messageId; new projection entityId/assistantResponseId are derived from this fact.
    // The same response may have multiple text sections. Only the stable tail section marked by owner as canFork is selected.
    const row = rows.findLast(
      (item) =>
        item.kind === "assistantText" &&
        (item.assistantResponseId === atMessage || item.entityId === atMessage) &&
        item.actions?.canFork,
    );
    if (row) {
      if (!row.actions?.canFork || !row.entityId)
        throw new SessionControlError("unavailable", "Message is not a stable fork boundary");
      return {
        target: { rowId: row.rowId, entityId: row.entityId },
        baseRevision: revision,
        baseLogEpoch: initial.logEpoch,
      };
    }
    if (!more) throw new SessionControlError("unavailable", "Stable fork message was not found");
    const page = await agent.conversationRowsRangeV4({
      workspacePath: session.workspacePath,
      workspaceIdentity: session.workspaceIdentity,
      sessionId: session.sessionId,
      beforeRowId: before,
      limit: 200,
    });
    if (page.atLogEpoch !== initial.logEpoch)
      throw new SessionControlError("conflict", "Fork history changed owner epoch");
    const next = page.rows[0]?.rowId;
    if (page.rows.length === 0 || (before !== undefined && (next === undefined || next >= before)))
      throw new SessionControlError("unavailable", "Fork history cursor did not advance");
    rows = page.rows;
    revision = page.atRevision;
    more = page.hasMore;
    before = next;
  }
}

/**
 * Parse `modelId` or `providerId/modelId` into a complete selection (createSession is shared with the client's sendToSession, §18.1 H10).
 * If no model is given, the preference will be used. There must be a unique match, the provider cannot be hidden, and the options are legal, otherwise the command will not be issued.
 */
async function resolveModelSelection(
  models: AppControlServiceDependencies["models"],
  model: string | undefined,
) {
  const view = await models.getView();
  let selection = view.preferredSelection;
  if (model) {
    const matches = view.providers.flatMap((provider) =>
      provider.models
        .filter(
          (candidate) =>
            candidate.modelId === model || `${provider.providerId}/${candidate.modelId}` === model,
        )
        .map((candidate) => ({ providerId: provider.providerId, modelId: candidate.modelId })),
    );
    if (matches.length !== 1)
      throw new SessionControlError("invalid_input", "Model selection is missing or ambiguous");
    selection = completeNewModelSelection(view, matches[0]!);
  }
  const provider = view.providers.find((item) => item.providerId === selection?.providerId);
  const resolved = provider?.models.find((item) => item.modelId === selection?.modelId);
  if (
    !selection ||
    !resolved ||
    provider?.config.visibility === "hidden" ||
    !validateModelSelectionOptions(resolved, selection).ok
  )
    throw new SessionControlError(
      "unavailable",
      "A complete executable model selection is required",
    );
  return { ...selection, options: { ...selection.options } };
}

export function createAppExecutionPorts(
  deps: AppControlServiceDependencies,
  requireTarget: (
    context: AppTrustedContext,
    session: AppSessionRef,
    grant?: AccessGrant<AppScope>,
  ) => Promise<ProjectTask>,
  ref: (task: ProjectTask) => AppSessionRef,
): AppSessionExecutionPort {
  async function command(
    context: AppTrustedContext,
    target: { workspacePath: string; workspaceIdentity?: string },
    envelope: CommandEnvelope,
    projectId?: string | null,
  ) {
    const binding = getAppControlBinding(context);
    return deps.agent.sendConversationCommandV4(
      withTrustedPixCodeAgentV4Connection(
        { ...target, ...(projectId !== undefined ? { projectId } : {}), envelope },
        { connectionId: binding.connectionId, clientMode: "desktop-continuous" },
      ),
    );
  }
  function envelope(
    context: AppTrustedContext,
    requestId: string,
    sessionId: string | null,
    type: CommandEnvelope["type"],
    payload: unknown,
  ): CommandEnvelope {
    return {
      commandId: appControlCommandId(context, requestId),
      clientId: context.callerId,
      sessionId,
      type,
      payload,
      issuedAt: Date.now(),
    };
  }
  async function readFacts(
    context: AppTrustedContext,
    session: AppSessionRef,
  ): Promise<ConversationSnapshot> {
    const binding = getAppControlBinding(context);
    const controller = new AbortController();
    const abort = () => controller.abort();
    context.signal?.addEventListener("abort", abort, { once: true });
    if (context.signal?.aborted) controller.abort();
    try {
      const feed = await observeAppConversation(
        deps.agent,
        { session, sessionId: session.sessionId, commandId: "inspect" },
        controller.signal,
        binding.connectionId,
      );
      try {
        return feed.initial;
      } finally {
        await feed.close();
      }
    } finally {
      controller.abort();
      context.signal?.removeEventListener("abort", abort);
    }
  }
  /**
   * Input sources for client class callers (§17.2, §17.8): written on the binding by the trusted component, which must be known to the target CLI.
   * The old CLI will silently strip createSession.firstInput.source, so there is no ability to report it as unavailable and it will not degenerate into unmarked sources.
   */
  async function clientInputSource(
    context: AppTrustedContext,
    target: { workspacePath: string; workspaceIdentity?: string },
  ) {
    const binding = getAppControlBinding(context);
    const source = "inputSource" in binding ? binding.inputSource : undefined;
    if (!source) throw new SessionControlError("unavailable", "Client input source is missing");
    if (source.kind === "extension") {
      const supported = await deps.agent.supportsExtensionInputSource?.({
        workspacePath: target.workspacePath,
        ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
      });
      if (!supported)
        throw new SessionControlError(
          "unavailable",
          "The session runtime does not support extension input sources",
        );
    }
    getAppControlBinding(context);
    return source;
  }
  /** Final recheck before dispatch: the session class rechecks the root session (existing rules); the client class does not have a root session, rechecks the authorization fence and connection generation. */
  async function assertDispatchable(context: AppTrustedContext, grant: AccessGrant<AppScope>) {
    if (context.caller === "client") {
      const binding = getAppControlBinding(context);
      if (grant.fence !== binding.connectionId)
        throw new SessionControlError("forbidden", "Session grant expired");
      return;
    }
    await requireTarget(context, context.rootSession, grant);
  }
  return {
    async createSession(context, input, grant) {
      getAppControlBinding(context);
      if (grant.fence !== getAppControlBinding(context).connectionId)
        throw new SessionControlError("forbidden", "Creation grant expired");
      if (!deps.prepareCreation)
        throw new SessionControlError("unavailable", "Stable product creation is unavailable");
      const creationCommand = {
        clientId: context.callerId,
        commandId: appControlCommandId(context, input.requestId),
      };
      const receipts = async () => (await deps.findCreationReceipts?.(creationCommand)) ?? [];
      const [receipt, ...otherReceipts] = await receipts();
      if (otherReceipts.length)
        throw new SessionControlError(
          "conflict",
          "Creation request has receipts in several workspaces",
        );
      // Bug root cause: Retry always parses the target according to the current home directory of the project; if the home directory changes, it will be reserved according to the new directory and sent to the owner of the new directory.
      // The reference returned also carries the new directory. The receipt is the only source of truth for retries: on hit the target takes the first reserved task directory (cwd unchanged).
      const directories =
        receipt?.directories ??
        (await resolveAppCreationDirectories(
          deps.sourceServerId,
          await deps.prepareCreation({ projectId: input.project.projectId }),
          deps.resolveWorkspaceIdentity,
        ));
      if (directories.projectId !== input.project.projectId)
        throw new SessionControlError(
          "conflict",
          "Creation request now belongs to a different project",
        );
      if (deps.sourceServerId !== "local" && !directories.workspaceIdentity)
        throw new SessionControlError(
          "unavailable",
          "Remote creation requires a trusted workspace identity",
        );
      // The new root session uses normal build permissions and is not copied from the actor's yolo/bypass. Full Submission fixed before starting.
      // Client classes (extensions) can specify the permission mode for new sessions (docs/plugins/extension-host.md §17.12): Full access authorization is provided by the gateway in
      // Check before entering the facade; the tool surface of the session class does not have this field, and it will be rejected when received on the port.
      if (input.mode && context.caller !== "client")
        throw new SessionControlError("invalid_input", "Only client callers can choose a mode");
      const submission = {
        modelSelection: await resolveModelSelection(deps.models, input.model),
        mode: input.mode ?? ("build" as const),
        planEnabled: false,
      };
      // The first input of a client class (extension) takes its source (§17.8); the session class retains the original behavior.
      const source =
        context.caller === "client" ? await clientInputSource(context, directories) : undefined;
      const request = envelope(context, input.requestId, null, "createSession", {
        workspaceId: directories.workspaceIdentity?.trim() || directories.workspacePath,
        config: submission,
        firstInput: { text: input.prompt, ...submission, ...(source ? { source } : {}) },
      } satisfies CommandPayloadMap["createSession"]);
      const sessionRef = (sessionId: string): AppSessionRef => ({
        kind: "app",
        sourceServerId: deps.sourceServerId,
        workspacePath: directories.workspacePath,
        ...(directories.workspaceIdentity
          ? { workspaceIdentity: directories.workspaceIdentity }
          : {}),
        sessionId,
        project: input.project,
      });
      // After merging staging, the session ID is reserved by the Host and allocated according to (workspace, clientId, commandId) and the receipt is persisted;
      // Originally deriving the session_app_ hash here would duplicate this unique allocation point. When the ACK is lost, only the receipt is read and the ID is no longer predicted.
      const createdSession = async () => {
        const [created, ...others] = await receipts();
        return created && !others.length ? sessionRef(created.sessionId) : undefined;
      };
      // After all preparation IO is completed, re-read the same owner snapshot; this authorization is fixed in Host dispatch, and subsequent moves will not revoke the dispatched command.
      await assertDispatchable(context, grant);
      let ack: CommandAck;
      try {
        ack = await command(context, directories, request, input.project.projectId);
      } catch (error) {
        if (error instanceof SessionControlError) throw error;
        const session = await createdSession().catch(() => undefined);
        return {
          requestId: input.requestId,
          creation: "unknown",
          firstInput: "unknown",
          delivery: "unknown",
          ...(session
            ? {
                session,
                operation: { session, sessionId: session.sessionId, commandId: request.commandId },
              }
            : {}),
          reason: "Creation result unavailable",
        };
      }
      const result = ack.result?.type === "createSession" ? ack.result : undefined;
      if (!result) {
        const rejected = ack.status === "rejected" || ack.status === "stale";
        const session = rejected ? undefined : await createdSession().catch(() => undefined);
        return {
          requestId: input.requestId,
          creation: rejected ? "rejected" : "unknown",
          firstInput: rejected ? "rejected" : "unknown",
          delivery: rejected ? "none" : "unknown",
          ...(session ? { session } : {}),
          reason: ack.reasonCode,
        };
      }
      const session = sessionRef(result.sessionId);
      return {
        requestId: input.requestId,
        creation: "created",
        firstInput: result.input ? "accepted" : "unknown",
        delivery: delivery(result.input?.delivery),
        session,
        operation: { session, sessionId: session.sessionId, commandId: request.commandId },
        ...(ack.reasonCode ? { reason: ack.reasonCode } : {}),
      };
    },
    async sendToSession(context, input, grant) {
      // Once only the main text was transmitted, resulting in the source of cross-session messages being lost; the source was fixed by the trusted caller, and then persisted along the canonical input.
      // Only with sessionId (Specification 0.13): The title was snapshotted together, but the cross-session sending mostly occurred during the first round of the initiator.
      // At this time, the titleSource is still default, and the snapshot is the original text of the first prompt word, and it will not be written back after the generated title is finalized.
      // requireTarget still needs to be run - it's a trusted check of the source session, not just for fetching the title.
      // The client class caller (extension) does not have a source session: the source takes the inputSource on the binding (§17.8), and can bring a model (§18.1 H10).
      // The model is only open to the client; the tool interface of the session class does not have this field, and it will be rejected when received on the port.
      if (input.model && context.caller !== "client")
        throw new SessionControlError("invalid_input", "Only client callers can choose a model");
      const caller =
        context.caller === "client"
          ? undefined
          : await requireTarget(context, context.rootSession, grant);
      const task = await requireTarget(context, input.session, grant);
      const source = caller
        ? { kind: "session" as const, sessionId: caller.taskId }
        : await clientInputSource(context, task);
      const modelSelection = input.model
        ? await resolveModelSelection(deps.models, input.model)
        : undefined;
      const request = envelope(context, input.requestId, task.taskId, "sendText", {
        text: input.prompt,
        requestedDelivery: "queue",
        source,
        ...(modelSelection ? { modelSelection } : {}),
      } satisfies CommandPayloadMap["sendText"]);
      // Does not overwrite the target's mode/plan; nor does it overwrite the model without a model. CLI admission fixes the existing configuration and FIFO within the unique owner.
      const session = ref(task);
      try {
        const ack = await command(context, task, request);
        const accepted = ack.result?.type === "inputAccepted" ? ack.result : undefined;
        const rejected =
          ack.status === "failed" || ack.status === "rejected" || ack.status === "stale";
        return {
          requestId: input.requestId,
          session,
          operation: { session, sessionId: session.sessionId, commandId: request.commandId },
          admission: accepted ? "accepted" : rejected ? "rejected" : "unknown",
          delivery: accepted ? delivery(accepted.delivery) : rejected ? "none" : "unknown",
          ...(ack.reasonCode ? { reason: ack.reasonCode } : {}),
        };
      } catch (error) {
        if (error instanceof SessionControlError) throw error;
        return {
          requestId: input.requestId,
          session,
          operation: { session, sessionId: session.sessionId, commandId: request.commandId },
          admission: "unknown",
          delivery: "unknown",
          reason: "Admission result unavailable",
        };
      }
    },
    async interruptSession(context, input, grant) {
      const task = await requireTarget(context, input.session, grant);
      const ack = await command(
        context,
        task,
        envelope(context, input.requestId, task.taskId, "stop", {
          expectedForegroundExecutionId: input.expectedExecutionId,
        } satisfies CommandPayloadMap["stop"]),
      );
      // The owner does not stop when the target execution has changed; neither the noop nor its duplicate replay can report that it has been applied.
      return ack.reasonCode === "guard.stopTargetChanged"
        ? { requestId: input.requestId, status: "rejected", reason: ack.reasonCode }
        : mutation(ack, input.requestId);
    },
    async renameSession(context, input, grant) {
      const task = await requireTarget(context, input.session, grant);
      // The only writer of titles is still the CLI; the Task owner is responsible for existing intent handover and index mirroring.
      if (deps.controller)
        await deps.controller.mutateTask({
          address: {
            sourceServerId: deps.sourceServerId,
            workspacePath: task.workspacePath,
            workspaceIdentity: task.workspaceIdentity,
            taskId: task.taskId,
          },
          mutation: { kind: "rename", title: input.title },
        });
      else
        await deps.tasks.renameTask({
          workspacePath: task.workspacePath,
          workspaceIdentity: task.workspaceIdentity,
          taskId: task.taskId,
          title: input.title,
        });
      return { requestId: input.requestId, status: "applied" };
    },
    async forkSession(context, input, grant) {
      const task = await requireTarget(context, input.session, grant);
      if (!deps.reserveFork)
        throw new SessionControlError("unavailable", "Fork product ownership is unavailable");
      const facts = await readFacts(context, ref(task));
      const boundary = await resolveAppForkBoundary(
        deps.agent,
        ref(task),
        input.atMessage,
        facts,
        context.signal,
      );
      const request = {
        ...envelope(context, input.requestId, task.taskId, "forkAssistant", {
          target: boundary.target,
        } satisfies CommandPayloadMap["forkAssistant"]),
        baseRevision: boundary.baseRevision,
        baseLogEpoch: boundary.baseLogEpoch,
      };
      await requireTarget(context, input.session, grant);
      const ack = await command(context, task, request);
      if (ack.result?.type !== "forkAssistant")
        return {
          requestId: input.requestId,
          status:
            ack.status === "rejected" || ack.status === "failed" || ack.status === "stale"
              ? "rejected"
              : "unknown",
          reason: ack.reasonCode,
        };
      const session = { ...ref(task), sessionId: ack.result.sessionId };
      try {
        if (!deps.reserveFork)
          throw new SessionControlError("unavailable", "Fork product ownership is unavailable");
        await deps.reserveFork({
          workspacePath: task.workspacePath,
          workspaceIdentity: task.workspaceIdentity,
          taskId: session.sessionId,
          projectId: task.projectId,
          forkedFromTaskId: task.taskId,
        });
        return { requestId: input.requestId, status: "created", session };
      } catch (error) {
        return {
          requestId: input.requestId,
          status: "unknown",
          session,
          reason: error instanceof Error ? error.message : "Fork ownership result unavailable",
        };
      }
    },
  };
}
