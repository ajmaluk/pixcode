import { createTestAgentRuntime } from "./helpers/test-agent-runtime.js";
/**
 * bootstrap integration test assembly (deterministic layer, CI security): real script → real schema synthesis + validate + lowering
 * → Sandbox process → Engine core → **Real AgentRuntime driver** (implementation of this task), actor runtime injection
 * **Scripted model adapter** (generateText mode of core/tests). The entire phase-1.5 pipeline is run through, and only the "real model"
 * Replaced with predictable scripts for verifying submit bridges, ternary→binary verdict mappings, turn-stop, and turn repair, nudge.
 */

import { createInMemorySessionEventStore } from "@pixcode/adapters/storage";
import {
  SUBMIT_RESULT_TOOL_NAME,
  type ExecutionPort,
  type FileSystemPort,
  type SessionStorePort,
} from "@pixcode/contracts";
import { AgentRuntime } from "@pixcode/core";
import {
  InMemoryJournalStore,
  buildAskSpecs,
  collectSites,
  createWorkflowProgram,
  deriveActorSubmitProfilesFor,
  refToString,
  synthesizeAskSchemas,
  validate,
  type ActorSubmitProfile,
  type AskSpec,
  type Caps,
  type JsonSchema,
  type RunEvent,
  type RunSettlement,
  type ValidateFn,
} from "@pixcode/dynamic-workflow";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWorkflowScript } from "@pixcode/dynamic-workflow-runtime";
import { workflowActorToolPolicy } from "../src/app/workflow-actor-tools.js";
import {
  createWorkflowEscalationRegistry,
  type WorkflowEscalationRegistry,
} from "../src/app/workflow-escalation-registry.js";
import {
  createAgentRuntimeWorkflowDriver,
  type ActorRuntimeFactory,
} from "../src/app/workflow-driver.js";
import type { AgentRuntimeWorkflowDriverDeps } from "../src/app/workflow-driver-types.js";
import type { WorkflowConcurrencyPort } from "../src/app/workflow-concurrency-governor.js";

/**
 * Independent run cwd: harness writes the entry file to `<cwd>/.pixcode/workflow-runs/<runId>.mjs` and retains it.
 * Using process.cwd() will leave the archive in the package directory and let parallel test files overwrite each other's entry files with the same name.
 */
const TEST_CWD: string = mkdtempSync(join(tmpdir(), "dwf-bootstrap-test-cwd-"));

/** Adapt the real validator to the engine's ValidateFn contract. */
const validateFn: ValidateFn = (schema, value) => validate(schema as JsonSchema, value);

/**
 * Synthesize ask specifications from script text: specification constructor {@link buildAskSpecs} in the walking package (traverse by site table,
 * untyped site explicit notation `{typed:false}` - the engine treats the absence of the site as a wiring error and hard fails).
 *
 * Also demonstrates "compile once": a ts.Program feeds the site table and schema synthesis at the same time.
 */
function askSpecsFor(scriptText: string): Map<string, AskSpec> {
  const workflow = createWorkflowProgram(scriptText);
  const table = collectSites(workflow);
  const { schemas } = synthesizeAskSchemas(workflow, table);
  return buildAskSpecs(table, schemas);
}

/**
 * The submit profile of each actor site is deduced from the script text (compileOnce of the run submission path: on the same Program
 * site table + schema composition + site map). docs/execution-engine.md "Typed asks and `submit_result`".
 */
export function actorSubmitProfilesFor(scriptText: string): Map<string, ActorSubmitProfile> {
  const workflow = createWorkflowProgram(scriptText);
  const table = collectSites(workflow);
  const { schemas } = synthesizeAskSchemas(workflow, table);
  return deriveActorSubmitProfilesFor(workflow, table, buildAskSpecs(table, schemas));
}

/** One-step plan for scripted models: submit a payload, send only a final text (no submission), or suspend (never return). */
export type PlannedResponse =
  | { kind: "submit"; result: unknown }
  | { kind: "text"; text: string }
  // Suspend: Simulate a flying turn (cancel/resume use cases rely on it to stop the run at a predictable node).
  | { kind: "hang" };

/** Record the actual number of model requests that occur in an actor runtime (for assertion whether repair is really retried within the turn). */
interface ModelCallLog {
  calls: number;
  /** Each generateText request actually brings a list of tool names (the tool surface subtraction for asserting the actor really falls on the model request). */
  toolNames: string[][];
  /** The text of the last user message in each generateText request (for assertion that the ask endnote really reaches the model). */
  prompts: string[];
  /**
   * The declaration of submit_result in each generateText request (inputSchema + strict qualification), without this tool
   * undefined (for asserting that submit profile really falls on the tool surface).
   */
  submitTools: ({ inputSchema: unknown; strict: boolean | undefined } | undefined)[];
}

/** Get the text of the last user message in the request; content is the text block that is spliced ​​into blocks. */
function lastUserPrompt(request: unknown): string {
  const messages = (request as { messages?: unknown[] } | undefined)?.messages ?? [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i] as { role?: unknown; content?: unknown };
    if (message?.role !== "user") continue;
    const content = message.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("");
    }
    return "";
  }
  return "";
}

/**
 * Create a scripted model adapter: respond to each generateText request one by one in the order of responses.
 * submit → Send a submit_result tool call (input.result = payload); text → Send a final text stop.
 * After the queue is exhausted, a text will be sent to the bottom of the pocket to avoid infinite loops.
 */
function scriptedModelAdapter(responses: PlannedResponse[], log: ModelCallLog): unknown {
  let index = 0;
  return {
    async generateText(request?: {
      tools?: readonly { name: string; inputSchema?: unknown; strict?: boolean }[];
    }) {
      log.calls++;
      log.toolNames.push((request?.tools ?? []).map((tool) => tool.name));
      log.prompts.push(lastUserPrompt(request));
      const submit = (request?.tools ?? []).find((tool) => tool.name === SUBMIT_RESULT_TOOL_NAME);
      log.submitTools.push(
        submit === undefined
          ? undefined
          : { inputSchema: submit.inputSchema, strict: submit.strict },
      );
      const planned = responses[index++] ?? { kind: "text", text: "(no further scripted response)" };
      if (planned.kind === "hang") return new Promise(() => {});
      const usage = { inputTokens: 12, outputTokens: 8, totalTokens: 20 };
      if (planned.kind === "submit") {
        return {
          finishReason: "tool-calls",
          model: "scripted",
          providerMetadata: undefined,
          text: "",
          toolCalls: [
            { id: `submit-call-${index}`, name: SUBMIT_RESULT_TOOL_NAME, input: { result: planned.result } },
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

/** Minimalist memory fs port: only implements searchFiles / readTextFile used by world-read, the rest throws errors (should not be touched). */
export function fakeFileSystemPort(files: {
  glob?: string[];
  read?: string;
}): FileSystemPort {
  const unsupported = (name: string) => () => {
    throw new Error(`fakeFileSystemPort.${name} must not be touched by world-read`);
  };
  return {
    async searchFiles(request: { path: string; pattern: string }) {
      const list = files.glob ?? [];
      return { path: request.path, pattern: request.pattern, durationMs: 0, files: list, numFiles: list.length, truncated: false };
    },
    async readTextFile(request: { path: string }) {
      return {
        path: request.path,
        content: files.read ?? "",
        encoding: "utf-8",
        bytesRead: (files.read ?? "").length,
        sizeBytes: (files.read ?? "").length,
        truncated: false,
      };
    },
    createDirectory: unsupported("createDirectory"),
    stat: unsupported("stat"),
    readBinaryFile: unsupported("readBinaryFile"),
    readTextFileRange: unsupported("readTextFileRange"),
    writeTextFile: unsupported("writeTextFile"),
    removeFile: unsupported("removeFile"),
    listDirectory: unsupported("listDirectory"),
    searchText: unsupported("searchText"),
  } as unknown as FileSystemPort;
}

interface RunDriverScriptOptions {
  /** Model schedule sequence by actor ref string (such as "actor#1@1"); one persistent runtime per actor. */
  actorScripts: Record<string, PlannedResponse[]>;
  caps?: Caps;
  timeoutMs?: number;
  journal?: InMemoryJournalStore;
  files?: { glob?: string[]; read?: string };
  runId?: string;
  /**
   * Override the internal scripted runtime factory (used by the live layer to inject the real model adapter's runtime).
   * When provided, actorScripts are ignored and modelCalls are no longer logged (self-certified by the caller).
   */
  runtimeFactory?: ActorRuntimeFactory;
  /**
   * Real session storage. After connecting it, the actor runtime can actually store the message, and the driver can get the transcription access interface——
   * The prerequisites for the boundary accounting and transcription truncation use cases of amend-resume (not connected by default: other use cases do not need it and should not be used for them.
   * Pay the price of sqlite once). The default factory then stores the session lines as produced (required by FK).
   */
  sessionStore?: SessionStorePort;
  /**
   * Upgraded Q&A docking table. Pass it in to act as the response side of run service in the use case (`registry.resolve(...)`);
   * By default, a new one is created, so the existing use cases remain unchanged (no actors will escalate).
   */
  escalationRegistry?: WorkflowEscalationRegistry;
  /**
   * The default factory calls back once every time it creates an actor runtime (the key is the actor ref string). The use case relies on it to get the runtime
   * Weak reference / close chain spy without having to copy the entire script factory; no callback when runtimeFactory is overwritten.
   */
  onRuntimeCreated?: (runtime: AgentRuntime, actorKey: string) => void;
  /**
   * Submit profiles for each actor site (docs/execution-engine.md "Submit profiles"). `"derive"` photo
   * The production is derived from the script; if a table is given, it will be used as it is (the guard use case relies on it to feed a **wrong** static profile); by default, = is not passed.
   * 2026-09-13 Previous behavior (per actor generic), existing use cases therefore unchanged.
   */
  actorSubmitProfiles?: "derive" | ReadonlyMap<string, ActorSubmitProfile>;
  /**
   * Narrow port of the process-level concurrency manager (the fault matrix uses a real governor to make the gate effective; it is not connected by default, and the behavior is the same as the existing use case).
   */
  concurrency?: WorkflowConcurrencyPort;
  /** Driver's clock and timer (the fault matrix shrinks the redrive curve and stall window to milliseconds); the default is true time. */
  clock?: AgentRuntimeWorkflowDriverDeps["clock"];
}

interface RunDriverScriptResult {
  settlement: RunSettlement;
  journal: InMemoryJournalStore;
  events: RunEvent[];
  /** The model request count for each actor runtime, the key is the actor ref string. */
  modelCalls: Record<string, ModelCallLog>;
  /** The parking table used for this run (the one created here when the caller did not pass it). */
  escalationRegistry: WorkflowEscalationRegistry;
}

const DEFAULT_CAPS: Caps = { maxConcurrency: 16 };

/**
 * Run a script using a real pipeline: real driver + real AgentRuntime (scripted model) + memory journal.
 * Returns settlement, journal, Boundary C events, and model call counts for each actor.
 */
/**
 * The ExecutionPort placeholder in the use case where the child process is not used for world reading: fails when it is touched.
 *
 * executionPort in deps is **required** (see the field comments of workflow-driver.ts: optional will give a silent
 * Downgraded running path), so this cannot be omitted; and a throwable placeholder is better than an empty implementation - it makes "this use case actually ran"
 * A git" becomes an explicit failure rather than an ignored empty result.
 */
export function unsupportedExecutionPort(): ExecutionPort {
  return {
    run: () => {
      throw new Error("this case must not touch ExecutionPort (git.* world-read)");
    },
  };
}

export async function runDriverScript(
  scriptText: string,
  opts: RunDriverScriptOptions,
): Promise<RunDriverScriptResult> {
  const journal = opts.journal ?? new InMemoryJournalStore();
  const events: RunEvent[] = [];
  const modelCalls: Record<string, ModelCallLog> = {};
  const fileSystemPort = fakeFileSystemPort(opts.files ?? {});
  const escalationRegistry = opts.escalationRegistry ?? createWorkflowEscalationRegistry();

  const makeDriver = createAgentRuntimeWorkflowDriver({
    journal,
    emit: (event) => events.push(event),
    executionPort: unsupportedExecutionPort(),
    escalationRegistry,
    fileSystemPort,
    cwd: process.cwd(),
    // The driver and harness must see the same runId: the actor session id is scoped to it,
    // Only passing it to the harness will cause the session id in the test to always fall on the bottom "run".
    runId: opts.runId ?? "run",
    ...(opts.sessionStore === undefined ? {} : { actorTranscriptStore: opts.sessionStore }),
    ...(opts.actorSubmitProfiles === undefined
      ? {}
      : {
          actorSubmitProfiles:
            opts.actorSubmitProfiles === "derive"
              ? actorSubmitProfilesFor(scriptText)
              : opts.actorSubmitProfiles,
        }),
    ...(opts.concurrency === undefined ? {} : { concurrency: opts.concurrency }),
    ...(opts.clock === undefined ? {} : { clock: opts.clock }),
    runtimeFactory:
      opts.runtimeFactory ??
      (async ({ sessionId, actor, persona, submitPort, submitProfile }) => {
      const key = refToString(actor);
      const log: ModelCallLog = { calls: 0, toolNames: [], prompts: [], submitTools: [] };
      modelCalls[key] = log;
      const responses = opts.actorScripts[key] ?? [];
      const runtime = createTestAgentRuntime(
        sessionId,
        {
          systemPrompt: persona.system ?? "You are a workflow actor.",
          mode: "yolo",
          taskType: "workflow_child",
          subagents: { enabled: false },
          // The actor's tool surface: the complete set minus hanging/overriding interactive tools.
          ...workflowActorToolPolicy(),
        },
        {
          eventStore: createInMemorySessionEventStore(),
          modelAdapter: scriptedModelAdapter(responses, log) as never,
          // According to the production factory (create-app.ts): untyped does not inject the port (no tool); mono injects the port + typed declaration.
          ...(submitProfile.kind === "untyped" ? {} : { workflowSubmitPort: submitPort }),
          ...(submitProfile.kind === "mono" ? { workflowSubmitSchema: { ...submitProfile.schema } } : {}),
          fileSystemPort,
          ...(opts.sessionStore === undefined ? {} : { sessionStore: opts.sessionStore }),
        },
      );
      // According to production (persistActorSession of dynamic-workflow-run-launch.ts): the session row must be dropped into the library first,
      // `message.session_id` has an FK for `session(id)`, otherwise the first message will not be written.
      if (opts.sessionStore !== undefined) {
        await runtime.ensureSessionPersistedForExternalActivity(`workflow actor ${key}`);
      }
      opts.onRuntimeCreated?.(runtime, key);
      return runtime;
    }),
  });

  const settlement = await runWorkflowScript({
    scriptText,
    cwd: TEST_CWD,
    runId: opts.runId ?? "run",
    caps: opts.caps ?? DEFAULT_CAPS,
    askSpecs: askSpecsFor(scriptText),
    validate: validateFn,
    makeDriver,
    timeoutMs: opts.timeoutMs ?? 30000,
  });

  return { settlement, journal, events, modelCalls, escalationRegistry };
}
