import { createTestAgentRuntime, createTestModelSelection } from "./helpers/test-agent-runtime.js";
import { createInMemorySessionEventStore } from "@pixcode/adapters/storage";
import type { DwfArtifactItem, DwfRunSessionListItem } from "@pixcode/adapters/storage";
import {
  CoreErrorType,
  ESCALATE_TOOL_NAME,
  SUBMIT_RESULT_TOOL_NAME,
  createSessionId,
  type CollaborationMode,
  type CreateSessionTaskLinkInput,
  type DynamicWorkflowRunProgressPayload,
  type SessionEventStorePort,
  type SessionId,
  type SessionStorePort,
  type ToolArtifactStorePort,
} from "@pixcode/contracts";
import {
  InMemoryJournalStore,
  refToString,
  type JournalStorePort,
  type NodeRecord,
  type RunRecord,
  type RunStatus,
  type RunStopReason,
} from "@pixcode/dynamic-workflow";
import {
  createDynamicWorkflowRunService,
  type DynamicWorkflowActorRuntimeInput,
} from "../src/app/dynamic-workflow-run-service.js";
import { type WorkflowConcurrencyPort } from "../src/app/workflow-concurrency-governor.js";
import { workflowActorModelPolicy } from "../src/app/workflow-actor-model.js";
import { workflowActorToolPolicy } from "../src/app/workflow-actor-tools.js";
import {
  fakeFileSystemPort,
  unsupportedExecutionPort,
  type PlannedResponse,
} from "./workflow-driver.helpers.js";
import type { ExecutionPort } from "@pixcode/contracts";

/** A minimal script for typed ask; actor ref is actor#1@1, ask site is ask#1. */
export const TYPED_SCRIPT = [
  "interface Answer { text: string }",
  'const a = await agent("worker").ask<Answer>("do the thing");',
  "return a.text;",
].join("\n");

/**
 * This file's model scheme has one more option than the helpers: `escalate` issues a real `escalate` utility call.
 * It allows the entire line "actor hits the wall → asks questions → gets answers → continues working" to run through the **real tool layer** instead of
 * The test directly uses the port role model (this misses the registration gate, allowlist supplement, and tool result feedback).
 */
export type ActorPlan =
  | PlannedResponse
  | { kind: "escalate"; question: string; context?: string }
  // A real `Write` tool call: let "the subagent write the file → the executor issues ToolCallStarted → the driver reports → the engine closes the import cache"
  // The entire line is run through the real tool layer (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Amend-resume").
  | { kind: "write"; path: string; content: string }
  // Pending, but ignores cancellation: turn with abort signal reject, same as real provider.
  //
  // The difference with `hang` is not a detail but a watershed: `hang` simulates a provider that does not even look at AbortSignal.
  // Its turn can never land, so the conversation "Have you finished writing?" can never be answered (the driver's silent account is therefore
  // Refuse to pick up its on-the-fly ask, see workflow-driver-quiescence.ts). This type is the normal shape.
  | { kind: "hang-until-cancelled" }
  // Model requests are rejected with adapter errors (model-side error containment use case).
  | { kind: "throw"; error: unknown };

/** The observation surface of a generateText request: the messages seen by the model in this round and the tools provided. */
export interface ModelRequestLog {
  requests: { messages?: unknown; tools?: readonly { name: string }[] }[];
}

/** Scripted model adapter (same mode as workflow-driver.helpers, this file takes the plan by actor key). */
export function scriptedModelAdapter(
  responses: ActorPlan[],
  onCall?: () => void,
  log?: ModelRequestLog,
): unknown {
  let index = 0;
  return {
    async generateText(request?: {
      abortSignal?: AbortSignal;
      messages?: unknown;
      tools?: readonly { name: string }[];
    }) {
      onCall?.();
      log?.requests.push({ messages: request?.messages, tools: request?.tools });
      const planned: ActorPlan = responses[index++] ?? {
        kind: "text",
        text: "(no further scripted response)",
      };
      // Suspend: Simulate a flying turn (cancel/resume use cases rely on it to stop the run at a predictable node).
      if (planned.kind === "hang") return new Promise(() => {});
      if (planned.kind === "hang-until-cancelled") {
        const signal = request?.abortSignal;
        // If there is no signal, it will degenerate into hang (should not happen: the driver builds AbortController for every ask).
        if (signal === undefined) return new Promise(() => {});
        return new Promise((_resolve, reject) => {
          const fail = (): void => reject(new Error("model request aborted"));
          if (signal.aborted) fail();
          else signal.addEventListener("abort", fail, { once: true });
        });
      }
      if (planned.kind === "throw") throw planned.error;
      const usage = { inputTokens: 12, outputTokens: 8, totalTokens: 20 };
      if (planned.kind === "submit") {
        return {
          finishReason: "tool-calls",
          model: "scripted",
          providerMetadata: undefined,
          text: "",
          toolCalls: [
            {
              id: `submit-call-${index}`,
              name: SUBMIT_RESULT_TOOL_NAME,
              input: { result: planned.result },
            },
          ],
          usage,
        };
      }
      if (planned.kind === "write") {
        return {
          finishReason: "tool-calls",
          model: "scripted",
          providerMetadata: undefined,
          text: "",
          toolCalls: [
            {
              id: `write-call-${index}`,
              name: "Write",
              input: { file_path: planned.path, content: planned.content },
            },
          ],
          usage,
        };
      }
      if (planned.kind === "escalate") {
        return {
          finishReason: "tool-calls",
          model: "scripted",
          providerMetadata: undefined,
          text: "",
          toolCalls: [
            {
              id: `escalate-call-${index}`,
              name: ESCALATE_TOOL_NAME,
              input: {
                question: planned.question,
                ...(planned.context === undefined ? {} : { context: planned.context }),
              },
            },
          ],
          usage,
        };
      }
      return {
        finishReason: "stop",
        model: "scripted",
        providerMetadata: undefined,
        text: planned.text,
        usage,
      };
    },
  };
}

export interface HarnessOptions {
  actorScripts?: Record<string, ActorPlan[]>;
  availableParallelism?: () => number;
  /** The narrow port of the process-level manager; not connected by default (actor is not subject to the gate, and launch does not register the upper bound). */
  concurrency?: WorkflowConcurrencyPort;
  journal?: JournalStorePort;
  /** Let the actor runtime's turn never end on its own, used to cancel use cases. */
  hangActors?: boolean;
  actorCleanup?: () => Promise<void>;
  /**
   * Upper bounded wait for session quiesce (default {@link AMEND_TRANSCRIPT_QUIESCE_MS} = 5 seconds). Only "amend a
   * This road will really be full, so only that set of use cases need to be shortened.
   */
  quiesceMs?: number;
  onRunEvent?: (progress: DynamicWorkflowRunProgressPayload) => void;
  /** The current permission mode of the parent session (docs/dynamic-workflow/launch.md "Permissions inside a run"); not accepted by default. */
  permissionMode?: () => CollaborationMode;
  /** The parent session of this service instance (the scope of orphan convergence). */
  parentSessionId?: string;
  /**
   * Resident registration hook (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Engine ownership" rule 1).
   * **Not accepted by default**: All the remaining use cases in this document therefore also serve as regressions of "the behavior is unchanged when the host has no concept of persistence".
   */
  registerResidencyBlockingWork?: (work: Promise<unknown>) => void;
  /** Initiate anchor resolution (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Token telemetry for subagents"): By default, the host has no active wheel. */
  resolveLaunchInputId?: (trace: { turnId?: string }) => string | undefined;
  /** Let resumeFromStore throw SessionNotFound (the fallback case where the session is cleared). */
  resumeSessionMissing?: boolean;
  /**
   * Real session storage: After connecting it, the actor’s messages are really stored, and the service can hand over the transcription to the driver.
   * (Ask the premise of boundary accounting, apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md). Not connected by default.
   */
  sessionStore?: SessionStorePort;
  /** The placement point of user interface products. Not accepted by default - the content member is therefore rejected as ArtifactStoreUnavailable. */
  artifactStore?: ToolArtifactStorePort;
  taskLinkStore?: { createSessionTaskLink(input: CreateSessionTaskLinkInput): Promise<unknown> };
  /** When the completion falls on a run without a draft, the injection point of the draft is cast (the set of use cases left blank); it is not connected by default. */
  writeWorkflowDraft?: Parameters<typeof createDynamicWorkflowRunService>[0]["writeWorkflowDraft"];
  /** The execution port of world.run; it will fail if touched by default (commands should not be run in most use cases in this document). */
  executionPort?: ExecutionPort;
}

export interface Harness {
  /** The event store shared by the actor runtime (in production, it is the store of the parent runtime). */
  actorEventStore: SessionEventStorePort;
  /** Model request pipeline for each actor (key is actor ref string); tool surface and observation surface of tool results. */
  actorModelRequests: Record<string, ModelRequestLog>;
  actorRuntimeInputs: DynamicWorkflowActorRuntimeInput[];
  /**
   * A session that calls subscribeEvents on the actor runtime. You are not allowed to run service even once (old dead seam);
   * The driver observes each actor subscription exactly once for current limiting (docs/dynamic-workflow/concurrency.md "Protocol and UI"),
   * That subscription only reads ModelNetworkStatus, not the transcript live channel.
   */
  actorSubscribeCalls: SessionId[];
  journal: JournalStorePort;
  /** Logs recorded by the service (warn one by one for orphan convergence requirements). */
  logs: { level: string; message: string; context?: Record<string, unknown> }[];
  /** The **occurrence order** of each actor's construction/persistence/live broadcast/chain building/first round of model calls. */
  order: string[];
  persistedTitles: string[];
  /** The actor session on which resumeFromStore was called (viewing surface of the rehydration use case). */
  resumeCalls: SessionId[];
  runEvents: DynamicWorkflowRunProgressPayload[];
  runEventRoutings: { parentSessionId?: string }[];
  service: ReturnType<typeof createDynamicWorkflowRunService>;
  sessionEvents: unknown[];
  taskLinks: CreateSessionTaskLinkInput[];
}

/** The default parent session for this service instance; the use case for orphan convergence revolves around comparing it to "other sessions". */
export const HARNESS_PARENT_SESSION = createSessionId("harness-parent");
/**
 * "Parent session current model" in harness: the same value as the default selection of createTestAgentRuntime, so
 * "Not overwriting" and "overwriting into parent model" fall into the same record here - according to production (create-app.ts
 * `getRuntime().getSessionModelSelection()` is passed to the model strategy as parentSelection).
 */
export const HARNESS_PARENT_MODEL = createTestModelSelection("test/default-runtime-model");

/**
 * Journal stand-in for narrow queries with orphan convergence. True SQL semantics (prefiltering non-final rows by parent session) is
 * `adapters/tests/dwf-journal-store.test.ts` pins the real library; only one here can be run service
 * The ability to detect and identify implementations, so that the strategy of "what converges and what fails" can be independently asserted.
 */
export class SweepableJournalStore extends InMemoryJournalStore {
  private readonly createdRunIds: string[] = [];
  /** Stand-in for row timestamps: the real database is maintained by SQL time_created/time_updated, and the in-memory implementation does not carry time. */
  private readonly rowTimes = new Map<string, number>();
  private clock = 1_700_000_000_000;

  override createRun(record: RunRecord): void {
    super.createRun(record);
    this.createdRunIds.push(record.runId);
    // Increment by one millisecond per line: Make "most recently updated first" an assertable fact in the double as well.
    this.clock += 1;
    this.rowTimes.set(record.runId, this.clock);
  }

  /** The surrogate timestamp of a row (the test asserts updatedAt transparently based on it). */
  rowTimeOf(runId: string): number {
    const time = this.rowTimes.get(runId);
    if (time === undefined) throw new Error(`no row time for ${runId}`);
    return time;
  }

  listNonTerminalRuns(parentSessionId: string): RunRecord[] {
    return this.createdRunIds
      .map((runId) => this.getRun(runId))
      .filter(
        (run): run is RunRecord =>
          run !== undefined &&
          run.parentSessionId === parentSessionId &&
          !["completed", "errored", "stopped"].includes(run.status),
      );
  }

  /**
   * Enum side surrogate: Creation order inversion approximates "most recently updated first"; real SQL ordering is nailed on the adapters side.
   * Back to narrow projection + timestamp ({@link DwfRunSessionListItem}) - `result` is deliberately not included, and is the same as the real library
   * Not the same as select result_json.
   */
  listRunsByParentSession(parentSessionId: string, limit: number): DwfRunSessionListItem[] {
    return this.createdRunIds
      .map((runId) => this.getRun(runId))
      .filter(
        (run): run is RunRecord => run !== undefined && run.parentSessionId === parentSessionId,
      )
      .reverse()
      .slice(0, Math.max(0, limit))
      .map((run) => {
        const { result: _result, ...rest } = run;
        return {
          ...rest,
          timeCreated: this.rowTimeOf(run.runId),
          timeUpdated: this.rowTimeOf(run.runId),
        };
      });
  }

  /**
   * Product reading stand-in (the two SQLs of the real library are pinned on the adapters side; only the semantics are consistent here).
   *
   * `listArtifactRows` = `kind = "artifact"` node rows for this run, in insertion order (= version order).
   * **Contains failed lines**: The caller filters by status himself - "Failed releases are not counted as one version" This ruling belongs to the reading side,
   * Let the storage layer do it for you and no one can detect it.
   */
  listArtifactRows(runId: string): NodeRecord[] {
    return this.listNodes(runId, { kinds: "all", withResult: true }).filter(
      (node) => node.kind === "artifact",
    );
  }

  /**
   * `listArtifactItems` = **event** rows in this run where `type = "report"` and `artifactId` match,
   * A page in ascending sequence order. `limit` is **accurate** and will never be clamped by yourself (the same as the real library), `hasMore` is determined here.
   * The byte world is not simulated in the double - the byte rules of the real library are nailed by the adapters' tests.
   */
  listArtifactItems(
    runId: string,
    artifactId: string,
    query: { afterSequence?: number; limit: number; maxBytes: number },
  ): { items: DwfArtifactItem[]; hasMore: boolean } {
    if (query.limit <= 0) return { items: [], hasMore: false };
    const after = query.afterSequence ?? -1;
    const items: DwfArtifactItem[] = [];
    for (const stored of this.listEvents(runId, { types: "all", reportItems: "all" })) {
      if (stored.sequence <= after) continue;
      const event = stored.event as {
        type?: string;
        instance?: unknown;
        item?: unknown;
        artifactId?: unknown;
      };
      if (event.type !== "report" || event.artifactId !== artifactId) continue;
      if (items.length >= query.limit) return { items, hasMore: true };
      const instance = event.instance as { siteId?: string; ordinal?: number } | undefined;
      items.push({
        item: event.item,
        ordinal: instance?.ordinal ?? 0,
        sequence: stored.sequence,
        siteId: instance?.siteId ?? "report#1",
      });
    }
    return { items, hasMore: false };
  }
}

/** Preset a line of dwf_run (simulate the records left by the previous process). */
export function preloadRun(
  journal: JournalStorePort,
  input: {
    spentTokens?: number;
    caps?: { maxConcurrency: number };
    cwd?: string;
    failure?: { code: string; message: string };
    name?: string;
    parentSessionId?: string;
    result?: unknown;
    runId: string;
    scriptText?: string;
    status: RunStatus;
    stopReason?: RunStopReason;
  },
): void {
  journal.createRun({
    runId: input.runId,
    ...(input.stopReason === undefined ? {} : { stopReason: input.stopReason }),
    ...(input.parentSessionId === undefined ? {} : { parentSessionId: input.parentSessionId }),
    ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.scriptText === undefined ? {} : { scriptText: input.scriptText }),
    ...(input.failure === undefined ? {} : { failure: input.failure as never }),
    ...("result" in input ? { result: input.result } : {}),
    caps: input.caps ?? { maxConcurrency: 4 },
    spentTokens: input.spentTokens ?? 0,
    status: input.status,
  });
}

export function makeHarness(options: HarnessOptions = {}): Harness {
  const journal = options.journal ?? new SweepableJournalStore();
  const actorRuntimeInputs: DynamicWorkflowActorRuntimeInput[] = [];
  const logs: { level: string; message: string; context?: Record<string, unknown> }[] = [];
  const persistedTitles: string[] = [];
  const runEvents: DynamicWorkflowRunProgressPayload[] = [];
  const runEventRoutings: { parentSessionId?: string }[] = [];
  const sessionEvents: unknown[] = [];
  const actorSubscribeCalls: SessionId[] = [];
  const resumeCalls: SessionId[] = [];
  const actorEventStore = createInMemorySessionEventStore();
  const taskLinks: CreateSessionTaskLinkInput[] = [];
  const order: string[] = [];
  const actorModelRequests: Record<string, ModelRequestLog> = {};

  const fileSystemPort = fakeFileSystemPort({});
  const logger = {
    debug: (message: string, context?: Record<string, unknown>) =>
      logs.push({ level: "debug", message, context }),
    error: (message: string, context?: Record<string, unknown>) =>
      logs.push({ level: "error", message, context }),
    info: (message: string, context?: Record<string, unknown>) =>
      logs.push({ level: "info", message, context }),
    warn: (message: string, context?: Record<string, unknown>) =>
      logs.push({ level: "warn", message, context }),
  };

  const service = createDynamicWorkflowRunService({
    ...(options.availableParallelism ? { availableParallelism: options.availableParallelism } : {}),
    ...(options.concurrency === undefined ? {} : { concurrency: options.concurrency }),
    ...(options.resolveLaunchInputId === undefined
      ? {}
      : { resolveLaunchInputId: options.resolveLaunchInputId }),
    ...(options.sessionStore === undefined ? {} : { actorTranscriptStore: options.sessionStore }),
    ...(options.artifactStore === undefined ? {} : { artifactStore: options.artifactStore }),
    // Just to reduce the bounded wait of "session silence" to milliseconds (amend is connected to the gate of flying ask, see
    // workflow-driver-quiescence.ts). All other driver clock behaviors always tell the real time.
    ...(options.quiesceMs === undefined ? {} : { driverClock: { quiesceMs: options.quiesceMs } }),
    createActorRuntime: (input) => {
      actorRuntimeInputs.push(input);
      const key = refToString(input.actor);
      const responses: ActorPlan[] = options.hangActors
        ? []
        : (options.actorScripts?.[key] ?? [{ kind: "submit", result: { text: "done" } }]);
      order.push(`construct:${key}`);
      const modelRequests: ModelRequestLog = { requests: [] };
      actorModelRequests[key] = modelRequests;
      const runtime = createTestAgentRuntime(
        input.sessionId,
        {
          systemPrompt: input.persona.system ?? "You are a workflow actor.",
          mode: "yolo",
          taskType: "workflow_child",
          subagents: { enabled: false },
          ...workflowActorToolPolicy(input.persona),
          // The model is expanded according to the production factory (create-app.ts): both pin and the subagentModel of this run enter the strategy,
          // The selection actually obtained by the runtime is the one stored in journalActorResolvedModel. Without this layer,
          // "Which source wins" can only see the factory input at the run service level, but not the dropout results.
          ...workflowActorModelPolicy(
            {
              parentSelection: HARNESS_PARENT_MODEL,
              ...(input.runSubagentModel === undefined
                ? {}
                : { runSelection: input.runSubagentModel }),
              ...(input.actorModel === undefined ? {} : { actorSelection: input.actorModel }),
            },
            input.pinnedModel,
          ).configOverrides,
        },
        {
          // Two key points for production wiring, according to script-workflow-child-runtime.ts:
          // (1) The event store is shared with the parent runtime (a harness-level store is used here to represent the parent);
          // (2) The live broadcast sink is the **construction period** dep, rather than subscribeEvents afterwards.
          eventStore: actorEventStore,
          eventSink: {
            onSessionEvent: (event) => {
              if (sessionEvents.length === 0) order.push("sink");
              sessionEvents.push(event);
            },
          },
          modelAdapter: (options.hangActors
            ? {
                // Mock a real adapter: end the request on cancellation, otherwise the new shutdown contract will correctly wait for it forever.
                generateText: (request: { abortSignal?: AbortSignal }) =>
                  new Promise((_resolve, reject) => {
                    const signal = request.abortSignal;
                    if (signal?.aborted) reject(signal.reason);
                    else
                      signal?.addEventListener("abort", () => reject(signal.reason), {
                        once: true,
                      });
                  }),
              }
            : scriptedModelAdapter(
                responses,
                () => order.push(`turn:${refToString(input.actor)}`),
                modelRequests,
              )) as never,
          workflowSubmitPort: input.submitPort,
          // According to production (script-workflow-child-runtime.ts): the two control ports enter the actor session together.
          // Port presence = `escalate` into the registry, which is the only switch for the actor-side upgrade channel.
          workflowEscalatePort: input.escalatePort,
          fileSystemPort,
          ...(options.sessionStore === undefined ? {} : { sessionStore: options.sessionStore }),
        },
      );
      // Old dead seam: run service used to persist subscribeEvents as transcript live channel. That one
      // It must never happen again (subscriptions installed after seq 1 will make the v4 gateway wait forever for seq 1). Subscribers today are only
      // Two observation surfaces of the driver (once for each actor: current limit observation and read ModelNetworkStatus, tool activity observation and read
      // ToolCallStarted), the use cases below count accordingly.
      if (options.actorCleanup) {
        const closeBrowserSession = runtime.closeBrowserSession.bind(runtime);
        runtime.closeBrowserSession = async () => {
          await closeBrowserSession();
          await options.actorCleanup!();
        };
      }
      const originalSubscribe = runtime.subscribeEvents.bind(runtime);
      runtime.subscribeEvents = (sink) => {
        actorSubscribeCalls.push(input.sessionId);
        return originalSubscribe(sink);
      };
      // ensureSessionPersistedForExternalActivity is no-op when there is no sessionStore,
      // So here is a layer of recording calling facts (sequence assertion relies on taskLinks and its relative order).
      const original = runtime.ensureSessionPersistedForExternalActivity.bind(runtime);
      runtime.ensureSessionPersistedForExternalActivity = async (title, opts) => {
        persistedTitles.push(title);
        order.push(`persist:${key}`);
        return original(title, opts);
      };
      // resumeFromStore full substitute (do not adjust original): harness's runtime does not have sessionStore,
      // Real implementation will throw configuration errors. Here we only pin “rehydration adjusted/not adjusted” and the fallback path;
      // The real messageHistory hydration semantics are taken care of by core's resume test.
      runtime.resumeFromStore = async () => {
        order.push(`resume:${key}`);
        resumeCalls.push(input.sessionId);
        if (options.resumeSessionMissing) {
          const gone = new Error("session not found (harness)");
          (gone as unknown as { type: unknown }).type = CoreErrorType.SessionNotFound;
          throw gone;
        }
        return { resumed: true } as never;
      };
      return runtime;
    },
    executionPort: options.executionPort ?? unsupportedExecutionPort(),
    fileSystemPort,
    journal,
    logger: logger as never,
    onRunEvent: (progress, routing) => {
      runEvents.push(progress);
      runEventRoutings.push(routing);
      options.onRunEvent?.(progress);
    },
    parentSessionId: options.parentSessionId ?? HARNESS_PARENT_SESSION,
    ...(options.writeWorkflowDraft === undefined
      ? {}
      : { writeWorkflowDraft: options.writeWorkflowDraft }),
    ...(options.permissionMode === undefined ? {} : { permissionMode: options.permissionMode }),
    ...(options.registerResidencyBlockingWork === undefined
      ? {}
      : { registerResidencyBlockingWork: options.registerResidencyBlockingWork }),
    ...(options.taskLinkStore
      ? { taskLinkStore: options.taskLinkStore }
      : {
          taskLinkStore: {
            async createSessionTaskLink(input) {
              order.push(`link:${input.childSessionId}`);
              taskLinks.push(input);
              return input;
            },
          },
        }),
  });

  return {
    actorEventStore,
    actorModelRequests,
    actorRuntimeInputs,
    actorSubscribeCalls,
    journal,
    logs,
    order,
    persistedTitles,
    resumeCalls,
    runEventRoutings,
    runEvents,
    service,
    sessionEvents,
    taskLinks,
  };
}
