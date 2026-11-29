/**
 * Fake driver: Promise driven engine core with scripted judgment + manual fulfillment, without timer/clock/session/disk.
 * The test acts as both a "sandbox" (calling the engine's host API) and a "model" (calling the engine's WorkflowReportSink).
 */

import type {
  ActorSessionSeed,
  ArtifactPublishRequest,
  ArtifactVersionRecord,
  AskMessage,
  InstanceRef,
  JournalStorePort,
  PersonaSpec,
  RunEvent,
  SessionRef,
  SubmitVerdict,
  WorkflowDriver,
  ActorRef,
  WorldReadOp,
} from "../../src/engine/index.js";
import { refToString } from "../../src/engine/index.js";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function defer<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Drain the microtask queue so that asynchronous dispatch (lazy session creation) within the engine can be advanced. */
export async function flush(rounds = 12): Promise<void> {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
}

interface StartAskCall {
  session: SessionRef;
  instance: InstanceRef;
  message: AskMessage;
}

interface WorldReadCall {
  op: WorldReadOp;
  /** Positional actual parameter group (script actual parameters transmitted transparently by Boundary A as is). */
  args: unknown[];
  deferred: Deferred<unknown>;
}

export interface FakeDriverOptions {
  /**
   * **Not implemented** when true `executeArtifactPublish` - simulates an assembly without product storage (pure replay/old
   * fake). Engines should reject content members as `ArtifactStoreUnavailable` accordingly, rather than silently publishing an empty artifact.
   */
  withoutArtifactStore?: boolean;
  /** When true, publishing of content artifacts returns a controlled promise (honored/rejected by test); defaults to immediate resolution. */
  deferArtifactPublishes?: boolean;
  /** When true, session creation returns a controlled promise (fulfilled by test); default resolves immediately. */
  deferSessions?: boolean;
  /**
   * Simulate the file parsing of the production driver: write the "actually parsed model" into the actor record when the session is created.
   * Just like bootstrap's `journalActorResolvedModel` does (persona only has gears, and the specific model is determined by the host).
   * Install it to verify that the putActor on the engine side will not erase the fields owned by this driver.
   */
  resolveModel?: (persona: PersonaSpec) => string;
  /** resolveModel writing library requires runId (consistent with the engine's runId). */
  runId?: string;
}

/** Get the title from the opts given by the script (fake only does this small step that the real driver will do). */
function titleOf(opts: unknown): string | undefined {
  const title = (opts as { title?: unknown } | undefined)?.title;
  return typeof title === "string" ? title : undefined;
}

export class FakeDriver implements WorkflowDriver {
  readonly startAsks: StartAskCall[] = [];
  readonly submitResponses: Array<{ instance: InstanceRef; verdict: SubmitVerdict }> = [];
  readonly cancels: InstanceRef[] = [];
  readonly sessionCreations: ActorRef[] = [];
  /** Persona received for each session creation (same order as sessionCreations). */
  readonly sessionPersonas: PersonaSpec[] = [];
  /**
   * The seed received for each session creation (same order as sessionCreations, no seed is undefined).
   * The real driver will copy the transcription prefix of the source session according to it; the fake only records - what the engine side needs to verify is **what is passed**.
   */
  readonly sessionSeeds: Array<ActorSessionSeed | undefined> = [];
  readonly worldReads: WorldReadCall[] = [];
  /** The request received each time a content product is released (what the engine side needs to check is **what is passed**: id/version/path/opts). */
  readonly artifactPublishes: ArtifactPublishRequest[] = [];
  /** Controlled promises under deferArtifactPublishes, in the same order as artifactPublishes. */
  readonly artifactDeferrals: Array<Deferred<ArtifactVersionRecord>> = [];
  /**
   * "store" in memory: `${id}@${version}` → record. The real driver copies the bytes into the tool-artifact store,
   * fake only leaves the records in this table - the engine doesn't care about bytes, it cares about returning the records to the journal as is.
   */
  readonly artifactStore = new Map<string, ArtifactVersionRecord>();
  readonly events: RunEvent[] = [];
  readonly sessionDeferrals: Array<Deferred<SessionRef>> = [];
  /** Number of calls to dispose (engine contract: exactly once after settlement, later than run-settled). */
  disposeCalls = 0;
  /** The number of events that have been emitted at the moment dispose is called (used to assert that it is later than run-settled). */
  eventsAtDispose: number | undefined;

  constructor(
    readonly journal: JournalStorePort,
    private readonly options: FakeDriverOptions = {},
  ) {
    // "Device without product storage" is not a switch field, but **the entire absence of the method**: the engine is not present according to the method
    // Dispatch, so fake must also express it at the same layer, otherwise the test will not be the path in the product.
    if (options.withoutArtifactStore === true) this.executeArtifactPublish = undefined;
  }

  createActorSession(
    actor: ActorRef,
    persona: PersonaSpec,
    seed?: ActorSessionSeed,
  ): Promise<SessionRef> {
    this.sessionCreations.push(actor);
    this.sessionPersonas.push(persona);
    this.sessionSeeds.push(seed);
    if (this.options.resolveModel !== undefined) {
      // Equivalent of production seam: read overwrite, never full coverage (persona / name are not driver fields).
      const runId = this.options.runId ?? "run";
      const existing = this.journal.getActor(runId, actor.siteId, actor.ordinal);
      this.journal.putActor({
        ...(existing ?? { runId, siteId: actor.siteId, ordinal: actor.ordinal }),
        resolvedModel: this.options.resolveModel(persona),
      });
    }
    const session: SessionRef = { id: `session:${refToString(actor)}` };
    if (this.options.deferSessions === true) {
      const d = defer<SessionRef>();
      this.sessionDeferrals.push(d);
      return d.promise;
    }
    return Promise.resolve(session);
  }

  startAsk(session: SessionRef, instance: InstanceRef, message: AskMessage): void {
    this.startAsks.push({ session, instance, message });
  }

  respondToSubmit(instance: InstanceRef, verdict: SubmitVerdict): void {
    this.submitResponses.push({ instance, verdict });
  }

  cancelAsk(instance: InstanceRef): void {
    this.cancels.push(instance);
  }

  executeWorldRead(op: WorldReadOp, args: unknown[]): Promise<unknown> {
    const d = defer<unknown>();
    this.worldReads.push({ op, args, deferred: d });
    return d.promise;
  }

  /**
   * Release of content products (Boundary B). The real driver parses the path, reads bytes, and writes to the store here; the fake just presses
   * Request to create a record and keep it in the memory map. **The method itself is absent by option** - when `withoutArtifactStore`
   * The entire property is undefined, which is exactly what "assembly without store" looks like at the type level.
   */
  executeArtifactPublish?: (request: ArtifactPublishRequest) => Promise<ArtifactVersionRecord> = (
    request,
  ) => {
    this.artifactPublishes.push(request);
    const record: ArtifactVersionRecord = {
      id: request.id,
      kind: request.op,
      version: request.version,
      contentType: request.op === "markdown" ? "text/markdown" : "application/pdf",
      bytes: (request.content ?? request.path ?? "").length,
      uri: `pixcode-artifact://fake/${request.id}/${request.version}`,
      ...(request.path === undefined ? {} : { sourcePath: request.path }),
      ...(titleOf(request.opts) === undefined ? {} : { title: titleOf(request.opts) }),
      publishedAt: 1,
    };
    this.artifactStore.set(`${request.id}@${request.version}`, record);
    if (this.options.deferArtifactPublishes === true) {
      const d = defer<ArtifactVersionRecord>();
      this.artifactDeferrals.push(d);
      return d.promise;
    }
    return Promise.resolve(record);
  };

  emit(event: RunEvent): void {
    this.events.push(event);
  }

  dispose(): void {
    this.disposeCalls++;
    this.eventsAtDispose ??= this.events.length;
  }

  // —————————————————————————————— Assertion Auxiliary ————————————————————————————

  /** Set of instance keys of startAsk (used to assert that the replay hit is not executed again). */
  startedInstanceKeys(): Set<string> {
    return new Set(this.startAsks.map((c) => refToString(c.instance)));
  }

  /** Number of startAsk (can be filtered by instance). */
  startAskCount(instance?: InstanceRef): number {
    if (instance === undefined) return this.startAsks.length;
    const key = refToString(instance);
    return this.startAsks.filter((c) => refToString(c.instance) === key).length;
  }

  /** Collect certain types of events. */
  eventsOfType<T extends RunEvent["type"]>(type: T): Array<Extract<RunEvent, { type: T }>> {
    return this.events.filter((e) => e.type === type) as Array<Extract<RunEvent, { type: T }>>;
  }

  /** The sequence of cached hit instance keys in the node-settled event (used for hold rule assertions). */
  cachedSettleOrder(): string[] {
    return this.events
      .filter((e): e is Extract<RunEvent, { type: "node-settled" }> => e.type === "node-settled" && e.cached === true)
      .map((e) => refToString(e.instance));
  }
}
