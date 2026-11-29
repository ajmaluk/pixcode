/**
 * AutoDriver: An **autonomous** fake driver for integration testing - acting as both the driver port and "model" of Boundary B.
 * In the fake-driver package of the engine core (pure package tests/engine), the report sink is manually adjusted by test; the integration test of this package
 * We need a driver that can automatically report (stats + submit/turn-end/fail) according to the script when `startAsk` arrives.
 * Because the sandbox process runs in real time, test cannot intervene on a beat-by-beat basis.
 *
 * No timer/clock/session/disk: reports are pushed asynchronously via queueMicrotask (avoiding synchronous re-entry in the engine call stack).
 * It is an autonomous version of the same model as the FakeDriver of the pure package. According to the house rules, no cross-package import test tree is implemented - it is independently implemented here.
 */

import type {
  ActorRef,
  ArtifactPublishRequest,
  ArtifactVersionRecord,
  AskMessage,
  AskStats,
  InstanceRef,
  JournalStorePort,
  PersonaSpec,
  RunEvent,
  SessionRef,
  SubmitVerdict,
  WorkflowDriver,
  WorkflowError,
  WorkflowReportSink,
  WorldReadOp,
} from "@pixcode/dynamic-workflow";
import { refToString } from "@pixcode/dynamic-workflow";

/** After a single ask is dispatched, the driver generation "model" takes one step. */
export type AskAction =
  /**
   * `delayMs`: This step is not executed on the microtask, but after the real timer. For the "who settles first" load-bearing test: two
   * The request line may fall into two chunks of stdout of the child process and be admitted by the parent process in two ticks. In this case, there is one more round trip.
   * The microtask counting argument of "late settlement" is no longer valid, and only the real time difference can pin the order (resume.test.ts).
   */
  | { type: "submit"; payload: unknown; stats?: AskStats; delayMs?: number }
  | { type: "text"; finalText: string; stats?: AskStats }
  | { type: "fail"; error: WorkflowError }
  /** Deterministic model side error: The driver does not settle nodes and stops the entire run through `stopRun` (ProviderStop). */
  | { type: "stop-run"; error: WorkflowError };

/** The responder of a certain ask site: gives one step or a series of actions based on the instance/message (the string is used for the repair/nudge sequence). */
export type AskResponder = (ctx: { instance: InstanceRef; message: AskMessage }) => AskAction | AskAction[];

export interface AutoDriverConfig {
  /** ask responder by site id. Typed ask must be given (otherwise `{}` will be submitted by default, and most likely the verification will fail). */
  asks?: Record<string, AskResponder>;
  /** world-read processor (args is a positional argument group); by default, [] is returned for glob and "" for read. */
  worldReads?: (op: WorldReadOp, args: unknown[]) => unknown | Promise<unknown>;
  /**
   * Publishing processor for content products (user-side products, docs/dynamic-workflow/authoring.md). By default, a request is returned
   * Echoed records - the real driver reads bytes and writes to the store here. The integration test only cares about whether the request shape and records can be intact.
   * Return to journal. Throwing an error/rejection simulates the node-level rejection of the `ArtifactSourceMissing` family.
   */
  artifacts?: (request: ArtifactPublishRequest) => ArtifactVersionRecord | Promise<ArtifactVersionRecord>;
  /** startAsk hook (used by resume tests to assert "zero dispatch" or active failure). */
  onStartAsk?: (instance: InstanceRef, message: AskMessage) => void;
}

interface StartAskCall {
  session: SessionRef;
  instance: InstanceRef;
  message: AskMessage;
}

export class AutoDriver implements WorkflowDriver {
  readonly events: RunEvent[] = [];
  readonly startAsks: StartAskCall[] = [];
  readonly sessionCreations: ActorRef[] = [];
  readonly cancels: InstanceRef[] = [];
  /** Requests received each time a content product is released (assertion line protocol and engine transparent transmission). */
  readonly artifactPublishes: ArtifactPublishRequest[] = [];

  private sink: WorkflowReportSink | undefined;
  private readonly scripts = new Map<string, { actions: AskAction[]; idx: number }>();

  constructor(
    readonly journal: JournalStorePort,
    private readonly config: AutoDriverConfig = {},
  ) {}

  /** The harness backfills the sink after constructing the engine (breaking the driver↔engine loop dependency). */
  attach(sink: WorkflowReportSink): void {
    this.sink = sink;
  }

  createActorSession(actor: ActorRef, _persona: PersonaSpec): Promise<SessionRef> {
    this.sessionCreations.push(actor);
    return Promise.resolve({ id: `session:${refToString(actor)}` });
  }

  startAsk(session: SessionRef, instance: InstanceRef, message: AskMessage): void {
    this.startAsks.push({ session, instance, message });
    this.config.onStartAsk?.(instance, message);
    const responder = this.config.asks?.[instance.siteId];
    const raw = responder ? responder({ instance, message }) : defaultAction(message);
    const actions = Array.isArray(raw) ? raw : [raw];
    this.scripts.set(refToString(instance), { actions, idx: 0 });
    this.perform(instance);
  }

  respondToSubmit(instance: InstanceRef, verdict: SubmitVerdict): void {
    if (verdict.kind === "accept") return;
    // reject / nudge → advance to next action (scripted repair/nudge sequence).
    const script = this.scripts.get(refToString(instance));
    if (script === undefined) return;
    script.idx++;
    this.perform(instance);
  }

  cancelAsk(instance: InstanceRef): void {
    this.cancels.push(instance);
  }

  executeWorldRead(op: WorldReadOp, args: unknown[]): Promise<unknown> {
    const handler = this.config.worldReads ?? defaultWorldRead;
    return Promise.resolve(handler(op, args));
  }

  // async instead of `Promise.resolve(handler(...))`: when the handler throws synchronously, the latter will let the exception from
  // executeArtifactPublish **synchronously** escapes and falls into the readline callback of the harness and becomes unanswered
  // Exception, run then hangs forever. async turns synchronization throws into rejections - the real driver is an async method, naturally.
  async executeArtifactPublish(request: ArtifactPublishRequest): Promise<ArtifactVersionRecord> {
    this.artifactPublishes.push(request);
    const handler = this.config.artifacts ?? defaultArtifactPublish;
    return handler(request);
  }

  emit(event: RunEvent): void {
    this.events.push(event);
  }

  private perform(instance: InstanceRef): void {
    const script = this.scripts.get(refToString(instance));
    if (script === undefined) return;
    const action = script.actions[script.idx];
    if (action === undefined) return; // No more actions: the engine will exhaust repair/nudge and then fail to resolve itself.
    const delayMs = action.type === "submit" ? action.delayMs : undefined;
    const schedule = (fn: () => void): void => {
      if (delayMs === undefined) queueMicrotask(fn);
      else setTimeout(fn, delayMs);
    };
    schedule(() => {
      const sink = this.sink;
      if (sink === undefined) throw new Error("AutoDriver: sink is not attached");
      if (action.type !== "fail" && action.type !== "stop-run" && action.stats !== undefined)
        sink.askStats(instance, action.stats);
      switch (action.type) {
        case "submit":
          sink.askSubmitAttempted(instance, action.payload);
          return;
        case "text":
          sink.askTurnEnded(instance, action.finalText);
          return;
        case "fail":
          sink.askFailed(instance, action.error);
          return;
        case "stop-run":
          sink.stopRun(action.error);
          return;
      }
    });
  }

  // —————————————————————————————— Assertion Auxiliary ————————————————————————————

  startAskCount(): number {
    return this.startAsks.length;
  }

  eventsOfType<T extends RunEvent["type"]>(type: T): Array<Extract<RunEvent, { type: T }>> {
    return this.events.filter((e) => e.type === type) as Array<Extract<RunEvent, { type: T }>>;
  }
}

/** Declaration when there is no responder: untyped ask returns a final text; typed ask submits `{}` (mostly verification fails, only confirmation). */
function defaultAction(message: AskMessage): AskAction {
  return message.typed ? { type: "submit", payload: {} } : { type: "text", finalText: "ok" };
}

/** Default product release: echo a record on request (the home of bytes is in the store, the test does not care about it). */
function defaultArtifactPublish(request: ArtifactPublishRequest): ArtifactVersionRecord {
  return {
    id: request.id,
    kind: request.op,
    version: request.version,
    contentType: request.op === "markdown" ? "text/markdown" : "application/octet-stream",
    bytes: (request.content ?? request.path ?? "").length,
    uri: `pixcode-artifact://auto/${request.id}/${request.version}`,
    ...(request.path === undefined ? {} : { sourcePath: request.path }),
    publishedAt: 1,
  };
}

/** Default world-read: glob → [], read → "". */
function defaultWorldRead(op: WorldReadOp): unknown {
  return op === "glob" ? [] : "";
}
