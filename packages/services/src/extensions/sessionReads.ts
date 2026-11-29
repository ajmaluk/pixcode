import type { IDisposable } from "@pixcode/rpc";
import type { AppSessionRef } from "@pixcode/session-control/contracts";
import {
  EXTENSION_API_VERSION,
  ExtensionError,
  MAX_SESSION_MIRRORS,
  MAX_SESSION_SUBSCRIPTIONS_PER_PLUGIN,
  SESSION_EVENT_MAX_BYTES,
  SESSION_MIRROR_MAX_BYTES,
  isExtensionAnswerableInteraction,
  isExtensionError,
  type SessionConversationEvent,
  type SessionInteractionsEvent,
  type SessionListEvent,
  type SessionReadRowsInput,
  type SessionReadRowsResult,
  type SessionRowsEvent,
  type SessionTargetInput,
} from "@pixcode/shared/extension-host";
import {
  TopicWireFrameAssembler,
  V4_WIRE_PROTOCOL_VERSION,
  applyConversationDeltas,
  conversationTopic,
  conversationTopicFrameSchema,
  type ConversationRow,
  type ConversationSnapshot,
  type ConversationTopicFrame,
  type ConversationTopicWireCandidate,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import type {
  IPixCodeAgentService,
  PixCodeAgentWorkspaceTarget,
} from "#src/pixcode-agent/pixcodeAgent.js";
import {
  createPixCodeAgentConnectionScope,
  type PixCodeAgentConnectionScope,
} from "#src/pixcode-agent/pixcodeAgentConnectionScope.js";
import type {
  CapabilityCallContext,
  CapabilitySubscription,
} from "#src/extensions/capabilityTypes.js";
import {
  createSessionListPump,
  type ExtensionTaskRowsSource,
} from "#src/extensions/sessionListPump.js";
import type { SessionsBackend } from "#src/extensions/sessionsBackend.js";

// Session read connection (docs/plugins/extension-host.md §17.5, P3b): The plug-in is a client at the same level as the mobile phone and reads its own connection.
//
//   ctx.sessions.onDidChangeRows({ sessionId }) ──► Gateway (checked statement, agreement, authorization)
//       ├─ Upper limit: different sessions of the plug-in ≤ 8, global mirror ≤ 32 (limit-exceeded)
//       ├─ Analysis: facade readSession(view: summary) → session reference (same authorization as the model tool)
//       └─ Mirror (shared by session): scope (extension-host:<gen>, replayable) subscribes to conversation topic,
//          snapshot → reset; deltas → the entire line after apply; break → forceSnapshot resynchronization → reset
//
// The connection scope belongs to the first generation extension process: scope.dispose() unsubscribes all when detach, and resubscribes after the plug-in reconnects. The first event is reset.
// The list pump is in sessionListPump.ts and has nothing to do with the connection (it reads the Window Host controller projection).

export interface SessionReadsDeps {
  /** Base of connection scope: IPixCodeAgentService of Window Host (only within this process). */
  agent: IPixCodeAgentService | undefined;
  /** To resolve the session target, go through the facade (client class caller, same authorization and generation check as readSession). */
  sessions: SessionsBackend;
  /** Task projection of Window Host controller; list subscription is unavailable by default. */
  taskRows: ExtensionTaskRowsSource | undefined;
  /** Native source id (the sourceServerId of the session reference); undefined when there is no session facade. */
  localSourceServerId(): string | undefined;
  /** The extended process generation for the current connection; null if there is no connection. */
  currentGen(): number | null;
  /**
   * Scope check for answer approval and switching permission modes (§17.12): forbidden is thrown when the session is not in the project of the calling plug-in.
   * Only used for registration of interactions; such registrations are forbidden by default.
   */
  controlScope?(pluginId: string, session: AppSessionRef): Promise<void>;
  logger: Pick<ServiceLogger, "debug" | "info" | "warn">;
}

/** The result of a one-time read: session target and current interaction (§17.12, for checking before answering and switching). */
export interface SessionInteractionsRead {
  target: PixCodeAgentWorkspaceTarget & { sessionId: string };
  event: SessionInteractionsEvent;
}

export interface SessionReads {
  readRows(
    call: CapabilityCallContext,
    input: SessionReadRowsInput,
  ): Promise<SessionReadRowsResult>;
  onDidChangeList(call: CapabilityCallContext): CapabilitySubscription<SessionListEvent>;
  onDidChangeConversation(
    call: CapabilityCallContext,
    input: SessionTargetInput,
  ): CapabilitySubscription<SessionConversationEvent>;
  onDidChangeRows(
    call: CapabilityCallContext,
    input: SessionTargetInput,
  ): CapabilitySubscription<SessionRowsEvent>;
  /** Sessions in plug-in projects: pending approvals and questions, current permission mode (§17.12). */
  onDidChangeInteractions(
    call: CapabilityCallContext,
    input: SessionTargetInput,
  ): CapabilitySubscription<SessionInteractionsEvent>;
  /**
   * Read the current interaction once (also checked by the scope): if the session already has a mirror, fetch it directly; if there is no mirror, temporarily hang one and release it after getting the snapshot.
   * (Counts against per-plugin session cap). Ends with canceled when replacing or disconnecting.
   */
  readInteractions(
    call: CapabilityCallContext,
    sessionId: string,
  ): Promise<SessionInteractionsRead>;
  /** Replacement or disconnection: Release the connection scope and all images. */
  detach(): void;
  dispose(): void;
}

type Target = PixCodeAgentWorkspaceTarget & { sessionId: string };

interface Registration {
  pluginId: string;
  sessionId: string;
  kind: "rows" | "conversation" | "interactions";
  /** One-time read registration: it must end with canceled when it is replaced or disconnected (the subscription is released by the RPC server at the same time, which is not required). */
  oneShot?: boolean;
  listener: (event: never) => void;
  fail: (error: ExtensionError) => void;
  mirror: Mirror | null;
  disposed: boolean;
}

interface Mirror {
  key: string;
  target: Target;
  topic: string;
  assembler: TopicWireFrameAssembler<ConversationTopicFrame>;
  registrations: Set<Registration>;
  /** Add one for each (re)subscription: late ACK and failure are judged by it to determine whether it has expired. */
  attempt: number;
  phase: "subscribing" | "live" | "resyncing" | "detached" | "closed";
  subscriptionId: string | null;
  snapshot: ConversationSnapshot | null;
  rowBytes: Map<number, number>;
  totalBytes: number;
  /** The most recent logEpoch/revision/phase pushed to session state subscribers. */
  stateKey: string | null;
  /** The permission mode and interaction of the latest push to interactive subscribers (excluding revision number: the revision number keeps changing during streaming, and the content will not be pushed if it does not change). */
  interactionsKey: string | null;
  lifecycleRevision: number;
}

interface Connection {
  gen: number;
  scope: PixCodeAgentConnectionScope;
  ready: Promise<void>;
  /** Each workspace has one frame stream and one session life cycle stream, which are assigned to mirrors by topic. */
  workspaces: Map<string, IDisposable[]>;
  runtime: IDisposable[];
}

const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const workspaceKeyOf = (target: PixCodeAgentWorkspaceTarget) =>
  target.workspaceIdentity?.trim() || target.workspacePath;
const describe = (error: unknown) =>
  isExtensionError(error)
    ? error.code
    : (((error as { code?: unknown } | null)?.code as string | undefined) ??
      (error instanceof Error ? error.name : typeof error));

export function createSessionReads(deps: SessionReadsDeps): SessionReads {
  const { logger } = deps;
  const list = createSessionListPump({
    taskRows: deps.taskRows,
    localSourceServerId: deps.localSourceServerId,
    logger,
  });
  let connection: Connection | null = null;
  const mirrors = new Map<string, Mirror>();
  const registrations = new Set<Registration>();

  // —— Connection scope: one copy for each generation, created when the text is read for the first time ——

  const connect = (gen: number): Connection => {
    if (connection?.gen === gen) return connection;
    if (deps.currentGen() !== gen)
      throw new ExtensionError("cancelled", "the extension host generation changed");
    if (!deps.agent) throw new ExtensionError("unavailable", "session reads are unavailable");
    releaseConnection("replaced");
    const agent = deps.agent;
    const connectionId = `extension-host:${gen}`;
    const scope = createPixCodeAgentConnectionScope(agent, {
      connectionId,
      clientMode: "web-remote-replayable",
    });
    const ready = (async () => {
      await scope.service.helloConversationV4();
      await scope.service.initializeConversationV4({
        kind: "clientHello",
        protocolVersion: V4_WIRE_PROTOCOL_VERSION,
        clientId: "extension-host",
        appVersion: `extension-host/${EXTENSION_API_VERSION}`,
      });
    })();
    void ready.catch(() => undefined);
    const next: Connection = { gen, scope, ready, workspaces: new Map(), runtime: [] };
    // After the runtime is restarted, all old subscriptions become invalid (scope has forgotten the owner): the mirror of the workspace is resubscribed, and the first event is reset.
    next.runtime.push(
      scope.service.onAgentRuntimeRestarted(({ workspaceKey }) => {
        for (const mirror of mirrors.values()) {
          if (workspaceKeyOf(mirror.target) === workspaceKey)
            subscribe(mirror, "runtime restarted");
        }
      }),
    );
    connection = next;
    logger.info(undefined, `session read connection open connectionId=${connectionId}`);
    return next;
  };

  const releaseConnection = (reason: string) => {
    const current = connection;
    if (!current) return;
    connection = null;
    for (const mirror of mirrors.values()) closeMirror(mirror, false);
    for (const disposables of current.workspaces.values()) {
      for (const disposable of disposables) disposable.dispose();
    }
    for (const disposable of current.runtime) disposable.dispose();
    // scope.dispose() unsubscribes all subscriptions of this connection to the CLI (same as disconnecting the mobile phone).
    void current.scope.dispose().catch((error: unknown) => {
      logger.warn(undefined, `session read connection dispose failed (${describe(error)})`);
    });
    logger.info(
      undefined,
      `session read connection closed connectionId=extension-host:${current.gen} (${reason})`,
    );
  };

  /** Each workspace only hangs the frame stream and life cycle stream once; hand them over to the mirror by topic. */
  const watchWorkspace = (current: Connection, target: PixCodeAgentWorkspaceTarget) => {
    const key = workspaceKeyOf(target);
    if (current.workspaces.has(key)) return;
    const workspace: PixCodeAgentWorkspaceTarget = {
      workspacePath: target.workspacePath,
      ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
    };
    current.workspaces.set(key, [
      current.scope.service.onDynamicConversationFrame(workspace)((wire) => {
        for (const mirror of mirrors.values()) {
          if (mirror.topic === wire.topic && workspaceKeyOf(mirror.target) === key)
            acceptWire(mirror, wire);
        }
      }),
      current.scope.service.onDynamicSessionLifecycle(workspace)((snapshot) => {
        const mirror = mirrors.get(`${key}\0${snapshot.sessionId}`);
        if (!mirror || snapshot.revision < mirror.lifecycleRevision) return;
        mirror.lifecycleRevision = snapshot.revision;
        if (snapshot.state === "stopping" || snapshot.state === "faulted") {
          // Session stopped: scope has forgotten this subscription. The mirror retains the snapshot and resubscribes when the session is started again.
          mirror.attempt += 1;
          mirror.phase = "detached";
          mirror.subscriptionId = null;
          mirror.assembler.clear();
          logger.info(undefined, `session mirror detached session=${mirror.target.sessionId}`);
          return;
        }
        if (
          mirror.phase === "detached" &&
          (snapshot.state === "starting" || snapshot.state === "ready")
        ) {
          subscribe(mirror, `session ${snapshot.state}`);
        }
      }),
    ]);
  };

  // —— Mirror ——

  const deliver = (
    mirror: Mirror,
    kind: Registration["kind"],
    event: unknown,
    only?: Registration,
  ) => {
    for (const registration of only ? [only] : mirror.registrations) {
      if (registration.kind !== kind || registration.disposed) continue;
      (registration.listener as (event: unknown) => void)(event);
    }
  };

  /** When row events exceed the upper limit of a single event, stale is pushed instead, and the plug-in uses readRows to make up the reading. */
  const deliverRows = (mirror: Mirror, event: SessionRowsEvent, only?: Registration) => {
    const sized =
      jsonBytes(event) > SESSION_EVENT_MAX_BYTES
        ? { kind: "stale" as const, logEpoch: event.logEpoch, revision: event.revision }
        : event;
    deliver(mirror, "rows", sized, only);
    logger.debug(
      undefined,
      `session rows ${sized.kind} session=${mirror.target.sessionId} rows=${sized.kind === "reset" ? sized.rows.length : sized.kind === "rows" ? sized.upserted.length : 0}`,
    );
  };

  const resetEvent = (snapshot: ConversationSnapshot): SessionRowsEvent => ({
    kind: "reset",
    logEpoch: snapshot.logEpoch,
    revision: snapshot.revision,
    rows: snapshot.rows.window,
  });

  const stateOf = (mirror: Mirror, snapshot: ConversationSnapshot): SessionConversationEvent => ({
    sessionId: mirror.target.sessionId,
    logEpoch: snapshot.logEpoch,
    revision: snapshot.revision,
    phase: snapshot.control.phase,
  });

  /** Interactive projection: only tool approval and questions are left (§17.12); Hook trust review and plug-in installation confirmation are not shown to plug-ins. */
  const interactionsOf = (
    mirror: Mirror,
    snapshot: ConversationSnapshot,
  ): SessionInteractionsEvent => ({
    sessionId: mirror.target.sessionId,
    logEpoch: snapshot.logEpoch,
    revision: snapshot.revision,
    mode: snapshot.config.mode,
    interactions: snapshot.pendingInteractions.filter((interaction) =>
      isExtensionAnswerableInteraction(interaction.kind),
    ),
  });

  const publishState = (mirror: Mirror, snapshot: ConversationSnapshot) => {
    const state = stateOf(mirror, snapshot);
    const key = `${state.logEpoch}\0${state.revision}\0${state.phase}`;
    if (key !== mirror.stateKey) {
      mirror.stateKey = key;
      deliver(mirror, "conversation", state);
    }
    const interactions = interactionsOf(mirror, snapshot);
    const interactionsKey = JSON.stringify([interactions.mode, interactions.interactions]);
    if (interactionsKey === mirror.interactionsKey) return;
    mirror.interactionsKey = interactionsKey;
    deliver(mirror, "interactions", interactions);
  };

  /** Control the image size according to the JSON bytes of each row in the window: when the budget is exceeded, the oldest row is discarded (still can be read via readRows). */
  const fitBudget = (mirror: Mirror, snapshot: ConversationSnapshot, changed?: Set<number>) => {
    if (!changed) {
      mirror.rowBytes.clear();
      mirror.totalBytes = 0;
    }
    for (const row of snapshot.rows.window) {
      if (changed && !changed.has(row.rowId)) continue;
      const bytes = jsonBytes(row);
      mirror.totalBytes += bytes - (mirror.rowBytes.get(row.rowId) ?? 0);
      mirror.rowBytes.set(row.rowId, bytes);
    }
    let drop = 0;
    const window = snapshot.rows.window;
    while (mirror.totalBytes > SESSION_MIRROR_MAX_BYTES && drop < window.length - 1) {
      const row = window[drop]!;
      mirror.totalBytes -= mirror.rowBytes.get(row.rowId) ?? 0;
      mirror.rowBytes.delete(row.rowId);
      drop += 1;
    }
    if (drop === 0) return snapshot;
    logger.debug(
      undefined,
      `session mirror trimmed session=${mirror.target.sessionId} rows=${drop}`,
    );
    return { ...snapshot, rows: { ...snapshot.rows, window: window.slice(drop) } };
  };

  const applyFrame = (mirror: Mirror, frame: ConversationTopicFrame) => {
    if (frame.payload.kind === "snapshot") {
      const next = frame.payload.snapshot;
      if (next.sessionId !== mirror.target.sessionId) return;
      mirror.subscriptionId ??= frame.subscriptionId;
      mirror.phase = "live";
      const snapshot = fitBudget(mirror, next);
      mirror.snapshot = snapshot;
      deliverRows(mirror, resetEvent(snapshot));
      publishState(mirror, snapshot);
      return;
    }
    // The increment during resynchronization cannot keep up with the mirror water level, waiting for the next snapshot.
    const current = mirror.snapshot;
    if (mirror.phase !== "live" || !current) return;
    if (frame.fromSeq !== current.seq || frame.toSeq <= frame.fromSeq) {
      resync(mirror, "sequence gap");
      return;
    }
    const changed = new Set<number>();
    let removed = false;
    for (const delta of frame.payload.deltas) {
      if (delta.op === "row.appended" || delta.op === "row.upserted") changed.add(delta.row.rowId);
      else if (delta.op === "row.delta") changed.add(delta.rowId);
      else if (delta.op === "row.removed") removed = true;
    }
    const applied = { ...applyConversationDeltas(current, frame.payload.deltas), seq: frame.toSeq };
    const snapshot = fitBudget(mirror, applied, removed ? undefined : changed);
    mirror.snapshot = snapshot;
    if (removed) {
      // Rows are deleted (rollback, compression and rewriting): do not push deletion individually, reset the entire window.
      deliverRows(mirror, resetEvent(snapshot));
    } else if (changed.size > 0) {
      const upserted: ConversationRow[] = snapshot.rows.window.filter((row) =>
        changed.has(row.rowId),
      );
      if (upserted.length > 0)
        deliverRows(mirror, {
          kind: "rows",
          logEpoch: snapshot.logEpoch,
          revision: snapshot.revision,
          upserted,
        });
    }
    publishState(mirror, snapshot);
  };

  const acceptWire = (mirror: Mirror, wire: ConversationTopicWireCandidate) => {
    if (mirror.phase === "closed" || mirror.phase === "detached") return;
    if (mirror.subscriptionId && wire.subscriptionId !== mirror.subscriptionId) return;
    for (const event of mirror.assembler.accept(wire)) {
      if (event.kind === "fault") {
        logger.warn(
          undefined,
          `session mirror frame rejected session=${mirror.target.sessionId} reason=${event.fault.reasonCode}`,
        );
        resync(mirror, "assembly fault");
        return;
      }
      applyFrame(mirror, event.frame);
    }
  };

  /** The mirror cannot be restored: its subscriptions end with unavailable and the mirror is released. */
  const failMirror = (mirror: Mirror, reason: string) => {
    logger.warn(undefined, `session mirror failed session=${mirror.target.sessionId} (${reason})`);
    const error = new ExtensionError("unavailable", "the session is not available to read");
    for (const registration of mirror.registrations) {
      registration.disposed = true;
      registrations.delete(registration);
      registration.fail(error);
    }
    mirror.registrations.clear();
    closeMirror(mirror, true);
  };

  const subscribe = (mirror: Mirror, reason: string) => {
    const current = connection;
    if (!current || mirror.phase === "closed") return;
    mirror.attempt += 1;
    const attempt = mirror.attempt;
    mirror.phase = "subscribing";
    mirror.subscriptionId = null;
    mirror.assembler.clear();
    void (async () => {
      await current.ready;
      const result = await current.scope.service.subscribeConversationV4({
        workspacePath: mirror.target.workspacePath,
        ...(mirror.target.workspaceIdentity
          ? { workspaceIdentity: mirror.target.workspaceIdentity }
          : {}),
        sessionId: mirror.target.sessionId,
        visibility: "background",
      });
      if (attempt !== mirror.attempt || mirror.phase === "closed" || connection !== current) {
        void unsubscribeQuietly(current, mirror.target, result.ack.subscriptionId);
        return;
      }
      mirror.subscriptionId = result.ack.subscriptionId;
      logger.info(
        undefined,
        `session mirror subscribed session=${mirror.target.sessionId} connectionId=extension-host:${current.gen} mode=${result.ack.mode} (${reason})`,
      );
    })().catch((error: unknown) => {
      if (attempt !== mirror.attempt || mirror.phase === "closed" || connection !== current) return;
      failMirror(mirror, `subscribe failed: ${describe(error)}`);
    });
  };

  const resync = (mirror: Mirror, reason: string) => {
    const current = connection;
    const subscriptionId = mirror.subscriptionId;
    if (!current || mirror.phase !== "live" || !subscriptionId) return;
    mirror.phase = "resyncing";
    const attempt = mirror.attempt;
    // Same as Renderer: clear the assembly status of this route before RPC, and the old fragments that are late will be discarded as usual.
    mirror.assembler.abort(mirror.topic, subscriptionId);
    logger.info(undefined, `session mirror resync session=${mirror.target.sessionId} (${reason})`);
    void current.scope.service
      .resyncConversationV4({
        workspacePath: mirror.target.workspacePath,
        ...(mirror.target.workspaceIdentity
          ? { workspaceIdentity: mirror.target.workspaceIdentity }
          : {}),
        subscriptionId,
        base: null,
        forceSnapshot: true,
      })
      .catch((error: unknown) => {
        if (attempt !== mirror.attempt || mirror.phase === "closed") return;
        failMirror(mirror, `resync failed: ${describe(error)}`);
      });
  };

  const unsubscribeQuietly = async (
    current: Connection,
    target: Target,
    subscriptionId: string,
  ) => {
    try {
      await current.scope.service.unsubscribeConversationV4({
        workspacePath: target.workspacePath,
        ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
        subscriptionId,
      });
    } catch (error) {
      logger.debug(undefined, `session mirror unsubscribe failed (${describe(error)})`);
    }
  };

  /** Release the image. When unsubscribe is false, scope.dispose() will unsubscribe (replace) uniformly. */
  const closeMirror = (mirror: Mirror, unsubscribe: boolean) => {
    if (mirror.phase === "closed") return;
    const subscriptionId = mirror.subscriptionId;
    mirror.phase = "closed";
    mirror.attempt += 1;
    mirror.assembler.clear();
    mirror.snapshot = null;
    mirrors.delete(mirror.key);
    if (unsubscribe && connection && subscriptionId)
      void unsubscribeQuietly(connection, mirror.target, subscriptionId);
    logger.info(undefined, `session mirror released session=${mirror.target.sessionId}`);
  };

  // ——Registration: upper limit, parsing, and mirroring ——

  /** Session target parsed by facade: same authorization and generation check as sessions.readSession, read only from local source. */
  const resolve = async (
    call: CapabilityCallContext,
    sessionId: string,
    capabilityId: string,
    kind?: Registration["kind"],
  ): Promise<Target> => {
    // The ability to interact is to write files: the parsing session is just for reading, press readSession (the audit line is not written; the audit is written once by the caller's write action).
    const runAs = kind === "interactions" ? "sessions.readSession" : capabilityId;
    const result = await deps.sessions.run(call, runAs, (ctx, control) =>
      control.readSession(ctx, { sessionId, view: "summary" }),
    );
    if (result.view !== "summary") throw new ExtensionError("internal", "unexpected session view");
    const session = result.summary.session as AppSessionRef;
    if (session.kind !== "app" || session.sourceServerId !== deps.localSourceServerId())
      throw new ExtensionError("forbidden", "only sessions on this device can be read");
    // Interactive and permission modes are only available for sessions in plugin projects (§17.12): check before mounting the image.
    if (kind === "interactions") {
      if (!deps.controlScope)
        throw new ExtensionError("forbidden", "session approvals are not available");
      await deps.controlScope(call.pluginId, session);
    }
    return {
      workspacePath: session.workspacePath,
      ...(session.workspaceIdentity ? { workspaceIdentity: session.workspaceIdentity } : {}),
      sessionId: session.sessionId,
    };
  };

  const attach = (registration: Registration, target: Target, gen: number) => {
    const current = connect(gen);
    const key = `${workspaceKeyOf(target)}\0${target.sessionId}`;
    let mirror = mirrors.get(key);
    if (!mirror) {
      if (mirrors.size >= MAX_SESSION_MIRRORS)
        throw new ExtensionError(
          "limit-exceeded",
          `at most ${MAX_SESSION_MIRRORS} sessions can be read at the same time`,
        );
      mirror = {
        key,
        target,
        topic: conversationTopic(target.sessionId),
        assembler: new TopicWireFrameAssembler(conversationTopicFrameSchema),
        registrations: new Set(),
        attempt: 0,
        phase: "subscribing",
        subscriptionId: null,
        snapshot: null,
        rowBytes: new Map(),
        totalBytes: 0,
        stateKey: null,
        interactionsKey: null,
        lifecycleRevision: 0,
      };
      mirrors.set(key, mirror);
      watchWorkspace(current, target);
      subscribe(mirror, `first listener plugin=${registration.pluginId}`);
    }
    registration.mirror = mirror;
    mirror.registrations.add(registration);
    // The mirror already has a snapshot: the new listener receives the current value first (the same as when the mirror received the snapshot for the first time).
    const snapshot = mirror.snapshot;
    if (snapshot && (mirror.phase === "live" || mirror.phase === "resyncing")) {
      if (registration.kind === "rows") deliverRows(mirror, resetEvent(snapshot), registration);
      else if (registration.kind === "interactions")
        deliver(mirror, "interactions", interactionsOf(mirror, snapshot), registration);
      else deliver(mirror, "conversation", stateOf(mirror, snapshot), registration);
    }
  };

  const release = (registration: Registration) => {
    if (registration.disposed) return;
    registration.disposed = true;
    registrations.delete(registration);
    const mirror = registration.mirror;
    if (!mirror) return;
    mirror.registrations.delete(registration);
    if (mirror.registrations.size === 0) closeMirror(mirror, true);
  };

  /**
   * Register a listener: the upper limit is calculated based on the number of different sessions of the plug-in (sum of session status, rows and interactions), and is checked synchronously before parsing;
   * After the parsing (including range check) is successful, it is mounted to the image. Ends with fail on failure. Returns the registration (null if failed).
   */
  const admitRegistration = (
    call: CapabilityCallContext,
    input: SessionTargetInput,
    kind: Registration["kind"],
    capabilityId: string,
    listener: (event: never) => void,
    fail: (error: ExtensionError) => void,
    oneShot = false,
  ): Registration | null => {
    const sessions = new Set(
      [...registrations]
        .filter((entry) => entry.pluginId === call.pluginId)
        .map((entry) => entry.sessionId),
    );
    if (!sessions.has(input.sessionId) && sessions.size >= MAX_SESSION_SUBSCRIPTIONS_PER_PLUGIN) {
      fail(
        new ExtensionError(
          "limit-exceeded",
          `at most ${MAX_SESSION_SUBSCRIPTIONS_PER_PLUGIN} sessions per plugin can be subscribed`,
        ),
      );
      return null;
    }
    const registration: Registration = {
      pluginId: call.pluginId,
      sessionId: input.sessionId,
      kind,
      ...(oneShot ? { oneShot } : {}),
      listener,
      fail,
      mirror: null,
      disposed: false,
    };
    registrations.add(registration);
    void resolve(call, input.sessionId, capabilityId, kind)
      .then((target) => {
        if (registration.disposed) return;
        attach(registration, target, call.gen);
      })
      .catch((error: unknown) => {
        if (registration.disposed) return;
        registration.disposed = true;
        registrations.delete(registration);
        fail(
          error instanceof ExtensionError
            ? error
            : new ExtensionError("unavailable", "the session is not available to read"),
        );
      });
    return registration;
  };

  const register =
    <E>(kind: Registration["kind"], capabilityId: string) =>
    (call: CapabilityCallContext, input: SessionTargetInput): CapabilitySubscription<E> =>
    (listener, fail) => {
      const registration = admitRegistration(
        call,
        input,
        kind,
        capabilityId,
        listener as (event: never) => void,
        fail,
      );
      return { dispose: () => (registration ? release(registration) : undefined) };
    };

  return {
    async readRows(call, input) {
      const target = await resolve(call, input.sessionId, "sessions.readRows");
      const current = connect(call.gen);
      try {
        await current.ready;
        const result = await current.scope.service.conversationRowsRangeV4({
          workspacePath: target.workspacePath,
          ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
          sessionId: target.sessionId,
          ...(input.beforeRowId !== undefined ? { beforeRowId: input.beforeRowId } : {}),
          limit: input.limit,
        });
        return {
          logEpoch: result.atLogEpoch,
          revision: result.atRevision,
          rows: result.rows,
          hasMore: result.hasMore,
        };
      } catch (error) {
        // The original error text may have a path: both logs and extensions only take the error code.
        logger.warn(undefined, `sessions.readRows failed (${describe(error)})`);
        throw new ExtensionError("unavailable", "the session rows are not available to read");
      }
    },
    onDidChangeList: (call) => list.subscribe(call.pluginId),
    onDidChangeConversation: register<SessionConversationEvent>(
      "conversation",
      "sessions.onDidChangeConversation",
    ),
    onDidChangeRows: register<SessionRowsEvent>("rows", "sessions.onDidChangeRows"),
    onDidChangeInteractions: register<SessionInteractionsEvent>(
      "interactions",
      "sessions.onDidChangeInteractions",
    ),
    readInteractions(call, sessionId) {
      // Temporarily hang an interactive registration: the first event is the current value (arrives immediately if the mirror already has a snapshot, waits for the first snapshot if there is no), and releases it when it is obtained.
      return new Promise<SessionInteractionsRead>((resolveRead, rejectRead) => {
        let settled = false;
        let registration: Registration | null = null;
        const finish = (outcome: () => void) => {
          if (settled) return;
          settled = true;
          if (registration) release(registration);
          outcome();
        };
        registration = admitRegistration(
          call,
          { sessionId },
          "interactions",
          "sessions.resolveInteraction",
          ((event: SessionInteractionsEvent) => {
            const target = registration?.mirror?.target;
            finish(() =>
              target
                ? resolveRead({ target: { ...target }, event })
                : rejectRead(
                    new ExtensionError("unavailable", "the session is not available to read"),
                  ),
            );
          }) as (event: never) => void,
          (error) => finish(() => rejectRead(error)),
          true,
        );
        // Synchronization failure during registration (upper limit): fail has ended this read; when the mirror already has a snapshot, the first event also arrives synchronously.
        if (settled && registration) release(registration);
      });
    },
    detach() {
      // The gateway's subscription is released together with the RPC server; here, the registration is cleared first, and then the image and scope are released.
      // There is no RPC subscription for one-time reading: it ends with canceled, and the caller reports the update accordingly.
      for (const registration of registrations) {
        registration.disposed = true;
        if (registration.oneShot)
          registration.fail(
            new ExtensionError("cancelled", "the extension host generation changed"),
          );
      }
      registrations.clear();
      releaseConnection("extension host detached");
    },
    dispose() {
      this.detach();
      list.dispose();
    },
  };
}
