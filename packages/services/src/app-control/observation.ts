import { randomUUID } from "node:crypto";
import {
  SessionControlError,
  type AppOperationRef,
  type AppSessionRef,
  type OperationFeed,
  type OperationSnapshot,
  type OperationUpdate,
} from "@pixcode/session-control/contracts";
import {
  TopicWireFrameAssembler,
  conversationTopic,
  conversationTopicFrameSchema,
  type CommandAck,
  type CommandQueryTurn,
  type ConversationSnapshot,
  type ConversationTopicFrame,
  type ConversationTopicWireCandidate,
} from "@pixcode/shared/pixcode-protocol-v4";
import { pixcodeProtocolErrorCodes, pixcodeTurnStartedEventPayloadSchema } from "@pixcode/shared";
import {
  PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE,
  type IPixCodeAgentService,
} from "#src/pixcode-agent/pixcodeAgent.js";
import { withTrustedPixCodeAgentV4Connection } from "#src/pixcode-agent/pixcodeAgentConnectionScope.js";

/** Read only active sessions; missing runtime is explicitly unknown and does not subscribe/restore history. */
export async function readAppLiveSummary(
  agent: IPixCodeAgentService,
  session: AppSessionRef,
): Promise<
  { status: "unknown" | "idle" | "running" | "needs_attention"; executionId?: string } | undefined
> {
  const target = {
    workspacePath: session.workspacePath,
    workspaceIdentity: session.workspaceIdentity,
    sessionId: session.sessionId,
    runtimePolicy: "existing-only" as const,
  };
  try {
    const snapshot = await agent.readSession({
      ...target,
      messageLimit: 1,
      contentProfile: "index",
    });
    const turnId = snapshot.runtime.activeTurnId;
    const status =
      snapshot.projection.pendingPermissions.length > 0 ||
      snapshot.runtime.pendingRequestIds?.length > 0 ||
      snapshot.projection.status === "waiting"
        ? ("needs_attention" as const)
        : turnId || snapshot.projection.status === "running"
          ? ("running" as const)
          : snapshot.projection.status === "idle" || snapshot.projection.status === "completed"
            ? ("idle" as const)
            : ("unknown" as const);
    if (!turnId) return { status };
    // The old event interface only supports tail limit, and afterSeq cannot be regarded as forward paging. Expand the bounded window step by step,
    // Long rounds remain without executionId when the retention window is exceeded, and it is forbidden to use turnId/lease runId as stop credentials.
    for (const limit of [200, 1_000, 5_000]) {
      const events = await agent.readSessionEvents({ ...target, limit });
      const started = events.findLast(
        (event) =>
          event.sessionId === session.sessionId &&
          event.turnId === turnId &&
          event.type === "turn.started",
      );
      const payload = started
        ? pixcodeTurnStartedEventPayloadSchema.safeParse(started.payload)
        : undefined;
      if (payload?.success && payload.data.foregroundExecutionId)
        return { status, executionId: payload.data.foregroundExecutionId };
      if (events.length < limit) break;
    }
    return { status };
  } catch (error) {
    const code = (error as { code?: unknown })?.code;
    if (
      code === PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE ||
      code === pixcodeProtocolErrorCodes.sessionUnavailable
    )
      return undefined;
    throw error;
  }
}

export function operationSnapshotFromFacts(
  operation: AppOperationRef,
  snapshot: ConversationSnapshot,
  ack?: CommandAck | "unknown",
  ownerTurn?: CommandQueryTurn,
): OperationSnapshot<AppSessionRef> {
  const base = { operation, epoch: snapshot.logEpoch, revision: snapshot.seq };
  const row = snapshot.rows.window.find(
    (item) => item.kind === "turnHeader" && item.sourceCommandId === operation.commandId,
  );
  // Root cause of the bug: The snapshot only has a 60-line tail window. After the long round header rolls out of the window, the ended round is judged as unknown.
  // The round waiting for approval was judged to be running because the turnId could not be obtained. When there is no such line in the tail window, use owner in commands/query
  // Returns the round status given in the package; the tail window row may be updated, which takes precedence.
  const header = row?.kind === "turnHeader" ? { turnId: row.turnId, state: row.state } : ownerTurn;
  if (header && header.state !== "running") {
    return {
      ...base,
      status:
        header.state === "completedSuccess"
          ? "completed"
          : header.state === "completedInterrupted"
            ? "interrupted"
            : "failed",
    };
  }
  const work = snapshot.control.activeWorks.find(
    (item) => item.sourceCommandId === operation.commandId,
  );
  if (header || work) {
    const interaction = snapshot.pendingInteractions.find(
      (item) =>
        item.anchorRowId === null ||
        snapshot.rows.window.some(
          (candidate) =>
            candidate.rowId === item.anchorRowId && candidate.turnId === header?.turnId,
        ),
    );
    return {
      ...base,
      status: interaction ? "needs_attention" : "running",
      ...(work?.foregroundExecutionId ? { executionId: work.foregroundExecutionId } : {}),
      ...(interaction
        ? {
            attention: {
              kind:
                interaction.kind === "userInput" ? ("question" as const) : ("approval" as const),
            },
          }
        : {}),
    };
  }
  if (snapshot.queue.items.some((item) => item.sourceCommandId === operation.commandId))
    return { ...base, status: "queued" };
  // The connection between ACK and TurnStarted is carried out by the owner's current pending fact; historical ACK alone cannot prove that it is still pending.
  if (snapshot.pendingCommands.some((item) => item.commandId === operation.commandId))
    return { ...base, status: "accepted" };
  if (ack && ack !== "unknown") {
    if (ack.status === "failed" || ack.status === "rejected" || ack.status === "stale")
      return { ...base, status: "failed", reason: ack.reasonCode };
    if (
      ack.result?.type === "inputAccepted" ||
      (ack.result?.type === "createSession" && ack.result.input)
    ) {
      const delivery =
        ack.result.type === "inputAccepted" ? ack.result.delivery : ack.result.input!.delivery;
      // ACK only proves acceptance. The lack of associated facts in the tail window may have been paged or restarted and cannot be faked as it is still executing.
      return { ...base, status: "unknown", reason: `No current execution facts for ${delivery}` };
    }
  }
  return { ...base, status: "unknown" };
}

export interface AppConversationObservation {
  initial: ConversationSnapshot;
  /** After querying the packet back, establish a baseline based on the latest water level that has been ingested, and only retain subsequent updates. */
  takeCurrent(): { snapshot: ConversationSnapshot; invalidated?: string };
  updates: AsyncIterable<ConversationSnapshot | { invalidated: string }>;
  close(): Promise<void>;
}

/** Each observer uses an independent connectionId; subscribe to the listener first and then read the ACK to avoid losing the first frame between the two. */
export async function observeAppConversation(
  agent: IPixCodeAgentService,
  operation: AppOperationRef,
  signal: AbortSignal,
  connectionId: string,
): Promise<AppConversationObservation> {
  const target = {
    workspacePath: operation.session.workspacePath,
    workspaceIdentity: operation.session.workspaceIdentity,
    sessionId: operation.session.sessionId,
  };
  const connection = {
    connectionId: `${connectionId}:observe:${randomUUID()}`,
    clientMode: "desktop-continuous" as const,
  };
  const topic = conversationTopic(target.sessionId);
  const assembler = new TopicWireFrameAssembler(conversationTopicFrameSchema);
  let subscriptionId: string | undefined;
  let epoch: string | undefined;
  let snapshot: ConversationSnapshot | undefined;
  let closed = false;
  let invalidated: string | undefined;
  let pendingError: unknown;
  const buffered: ConversationTopicWireCandidate[] = [];
  let bufferedBytes = 0;
  const pending: Array<ConversationSnapshot | { invalidated: string }> = [];
  let pendingBytes = 0;
  const MAX_BUFFER_BYTES = 8 * 1024 * 1024;
  const MAX_PENDING_STATES = 64;
  let wake: (() => void) | undefined;
  let resolveInitial!: (value: ConversationSnapshot) => void;
  let rejectInitial!: (reason: unknown) => void;
  const initial = new Promise<ConversationSnapshot>((resolve, reject) => {
    resolveInitial = resolve;
    rejectInitial = reject;
  });
  void initial.catch(() => undefined);
  const push = (value: ConversationSnapshot | { invalidated: string }) => {
    const bytes = Buffer.byteLength(JSON.stringify(value));
    if (pending.length >= MAX_PENDING_STATES || pendingBytes + bytes > MAX_BUFFER_BYTES) {
      invalidate("Observation consumer buffer exceeded");
      return;
    }
    pending.push(value);
    pendingBytes += bytes;
    wake?.();
    wake = undefined;
  };
  const invalidate = (reason: string) => {
    if (invalidated || closed) return;
    invalidated = reason;
    pendingError = new SessionControlError("observation_invalid", reason);
    rejectInitial(pendingError);
    buffered.length = 0;
    bufferedBytes = 0;
    pending.length = 0;
    pendingBytes = 0;
    assembler.clear();
    push({ invalidated: reason });
  };
  const apply = (frame: ConversationTopicFrame) => {
    if (frame.payload.kind === "snapshot") {
      const next = frame.payload.snapshot;
      if (
        next.sessionId !== target.sessionId ||
        next.logEpoch !== epoch ||
        next.seq !== frame.toSeq
      )
        return invalidate("Observation identity changed");
      if (snapshot && next.seq <= snapshot.seq) return;
      snapshot = next;
      resolveInitial(next);
      push(next);
      return;
    }
    if (!snapshot || frame.fromSeq !== snapshot.seq || frame.toSeq <= frame.fromSeq)
      return invalidate("Observation sequence gap");
    let next = {
      ...snapshot,
      seq: frame.toSeq,
      rows: { ...snapshot.rows, window: [...snapshot.rows.window] },
    };
    for (const delta of frame.payload.deltas) {
      if (delta.op === "state.updated") next = { ...next, ...delta.patch };
      else if (delta.op === "row.appended" || delta.op === "row.upserted") {
        const index = next.rows.window.findIndex((row) => row.rowId === delta.row.rowId);
        if (index === -1) next.rows.window.push(delta.row);
        else next.rows.window[index] = delta.row;
      } else if (delta.op === "row.removed")
        next.rows.window = next.rows.window.filter((row) => row.rowId < delta.fromRowId);
      // Text delta does not participate in operation status determination and does not save another dialogue text projection.
    }
    snapshot = next;
    push(next);
  };
  const accept = (wire: ConversationTopicWireCandidate) => {
    if (closed || invalidated || wire.topic !== topic) return;
    if (!subscriptionId) {
      const bytes = Buffer.byteLength(JSON.stringify(wire));
      if (buffered.length >= 1024 || bufferedBytes + bytes > MAX_BUFFER_BYTES)
        return invalidate("Observation buffer exceeded");
      bufferedBytes += bytes;
      buffered.push(wire);
      return;
    }
    if (wire.subscriptionId !== subscriptionId) return;
    for (const event of assembler.accept(wire)) {
      if (event.kind === "fault") invalidate(event.fault.reasonCode);
      else apply(event.frame);
    }
  };
  const frames = agent.onDynamicConversationFrame(target)(accept);
  const restarted = agent.onAgentRuntimeRestarted((event) => {
    if (event.workspaceKey === (target.workspaceIdentity?.trim() || target.workspacePath))
      invalidate("Owner restarted");
  });
  const lifecycle = agent.onAgentRuntimeLifecycle?.((event) => {
    if (
      event.workspaceKey === (target.workspaceIdentity?.trim() || target.workspacePath) &&
      event.state === "unavailable"
    )
      invalidate("Owner disconnected");
  });
  let closePromise: Promise<void> | undefined;
  const close = (): Promise<void> => {
    if (closePromise) return closePromise;
    closed = true;
    frames.dispose();
    restarted.dispose();
    lifecycle?.dispose();
    assembler.clear();
    buffered.length = 0;
    bufferedBytes = 0;
    pending.length = 0;
    pendingBytes = 0;
    signal.removeEventListener("abort", abort);
    wake?.();
    wake = undefined;
    closePromise = subscriptionId
      ? agent
          .unsubscribeConversationV4(
            withTrustedPixCodeAgentV4Connection(
              { ...target, subscriptionId, runtimePolicy: "existing-only" as const },
              connection,
            ),
          )
          .catch((error: unknown) => {
            // After owner disconnects existing-only, it will report unavailable; local monitoring and buffering have been released.
            // This cleanup error cannot be allowed to overwrite the unknown and completed results of wait. Other cleanup failures must still be propagated.
            const code = (error as { code?: unknown } | null)?.code;
            if (
              code !== PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE &&
              code !== pixcodeProtocolErrorCodes.sessionUnavailable
            )
              throw error;
          })
      : Promise.resolve();
    return closePromise;
  };
  const abort = () => {
    pendingError = new SessionControlError("cancelled", "Observation cancelled");
    rejectInitial(pendingError);
    // The subscription cannot be forgotten before ACK has returned; after returning, finally it will be released.
    frames.dispose();
    restarted.dispose();
    lifecycle?.dispose();
    wake?.();
    wake = undefined;
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    if (signal.aborted) throw new SessionControlError("cancelled", "Observation cancelled");
    const result = await agent.subscribeConversationV4(
      withTrustedPixCodeAgentV4Connection(
        { ...target, visibility: "background" as const },
        connection,
      ),
    );
    subscriptionId = result.ack.subscriptionId;
    epoch = result.ack.logEpoch;
    if (signal.aborted) throw new SessionControlError("cancelled", "Observation cancelled");
    if (pendingError) throw pendingError;
    const earlyFrames = buffered.splice(0);
    bufferedBytes = 0;
    for (const wire of earlyFrames) accept(wire);
    const first = await initial;
    // initial itself is not repeated in updates; all water levels received after the first frame are retained.
    const index = pending.indexOf(first);
    if (index >= 0) pending.splice(0, index + 1);
    pendingBytes = pending.reduce(
      (bytes, value) => bytes + Buffer.byteLength(JSON.stringify(value)),
      0,
    );
    return {
      initial: first,
      takeCurrent() {
        // The TurnStarted/final state may have been ingested during the query round trip. Synchronously obtain the current water level and clear the old buffer,
        // Prevents core from seeing the old unknown end early; no waiting for new events or guessing by time.
        const current = snapshot ?? first;
        pending.length = 0;
        pendingBytes = 0;
        return { snapshot: current, ...(invalidated ? { invalidated } : {}) };
      },
      updates: {
        async *[Symbol.asyncIterator]() {
          while (!closed && !signal.aborted) {
            const value = pending.shift();
            if (value) {
              pendingBytes -= Buffer.byteLength(JSON.stringify(value));
              yield value;
              if ("invalidated" in value) return;
            } else
              await new Promise<void>((resolve) => {
                wake = resolve;
              });
          }
        },
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function observeAppOperation(
  agent: IPixCodeAgentService,
  operation: AppOperationRef,
  signal: AbortSignal,
  connectionId: string,
): Promise<OperationFeed<AppSessionRef>> {
  const feed = await observeAppConversation(agent, operation, signal, connectionId);
  try {
    const query = await agent.queryConversationCommandsV4(
      withTrustedPixCodeAgentV4Connection(
        {
          workspacePath: operation.session.workspacePath,
          workspaceIdentity: operation.session.workspaceIdentity,
          commands: [
            { sessionId: operation.session.sessionId, commandId: operation.commandId },
            { sessionId: null, commandId: operation.commandId },
          ],
        },
        { connectionId, clientMode: "desktop-continuous" },
      ),
    );
    const sessionItem = query.results.find(
      (item) =>
        item.key.sessionId === operation.session.sessionId &&
        item.key.commandId === operation.commandId,
    );
    const sessionResult = sessionItem?.result;
    const ownerTurn = sessionItem?.turn;
    const globalResult = query.results.find(
      (item) => item.key.sessionId === null && item.key.commandId === operation.commandId,
    )?.result;
    // create ACK belongs to the global bucket and can only be associated with the exact child identity in the ACK, and cannot be linked to a command with the same name.
    const ack =
      sessionResult && sessionResult !== "unknown"
        ? sessionResult
        : globalResult &&
            globalResult !== "unknown" &&
            globalResult.result?.type === "createSession" &&
            globalResult.result.sessionId === operation.session.sessionId
          ? globalResult
          : undefined;
    const baseline = feed.takeCurrent();
    const initial = operationSnapshotFromFacts(operation, baseline.snapshot, ack, ownerTurn);
    return {
      initial: baseline.invalidated
        ? { ...initial, status: "unknown", reason: baseline.invalidated }
        : initial,
      updates: {
        async *[Symbol.asyncIterator](): AsyncGenerator<OperationUpdate<AppSessionRef>> {
          for await (const next of feed.updates) {
            yield "invalidated" in next
              ? { type: "invalidated", operation, reason: next.invalidated }
              : {
                  type: "snapshot",
                  snapshot: operationSnapshotFromFacts(operation, next, ack, ownerTurn),
                };
          }
        },
      },
      close: feed.close,
    };
  } catch (error) {
    await feed.close();
    throw error;
  }
}
