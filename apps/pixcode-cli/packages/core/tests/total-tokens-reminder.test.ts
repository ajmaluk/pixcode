import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import {
  createProjectId,
  createRootTraceContext,
  createSessionId,
  ModelErrorCode,
  type ModelInputMessage,
  type ModelRequest,
  type RuntimeInputPresentation,
} from "@pixcode/contracts";
import { createSqliteSessionStore } from "../../adapters/src/storage/session-store/sqlite-session-store.js";
import {
  TOTAL_TOKENS_SYSTEM_LINE,
  formatTotalTokensReminder,
} from "../src/context/total-tokens.js";
import { createSubagentContextBuilder } from "../src/subagent/context-builder.js";
import type { AgentRuntimeInternal } from "../src/runtime/internal.js";
import {
  consumeTotalTokensBudget,
  createTotalTokensBudgetState,
  decideTotalTokensReminder,
  reanchorTotalTokensBudget,
  rollOverTotalTokensBudget,
} from "../src/runtime/helpers/total-tokens-budget.js";
import { createToolRegistry } from "../src/tool/registry.js";
import { createTestAgentRuntime } from "./test-agent-runtime.js";
import { createTestModelFactory } from "./test-runtime-model.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { createRecordingSubagentSessionStore } from "./subagent-test-store.js";

// The switch is turned off by default and is read once from runtimeConfig.totalTokensReminder.enabled when each runtime is created.
// This file is opened by default when creating a new runtime; undefined means that the configuration is not passed, and verification is closed by default.
const reminderSwitch: { enabled: boolean | undefined } = { enabled: true };

beforeEach(() => {
  reminderSwitch.enabled = true;
});

function reminderConfig(): { totalTokensReminder?: { enabled: boolean } } {
  return reminderSwitch.enabled === undefined
    ? {}
    : { totalTokensReminder: { enabled: reminderSwitch.enabled } };
}

const SUMMARY_MARKER = "create a detailed summary";
const REMINDER_PATTERN = /<total_tokens>(\d+) tokens left<\/total_tokens>/g;
// When the switch is off, the default system dynamic section ends with the `# Memory, notes and feedback` section.
const DEFAULT_SYSTEM_END = "work from the context, not intermediate files.";

/** Once the main loop responds: the tool is called or the text ends, usage determines the value of the next reminder. */
interface ScriptStep {
  input: number;
  output: number;
  tool?: boolean;
  /** This request first reports that the context exceeds the limit, triggers reactive compaction and then retries the same step. */
  exceed?: boolean;
  /** Cache read and write volume. input already contains these two items (same caliber as adapter's inputTokens). */
  cacheRead?: number;
  cacheWrite?: number;
  /** This response returns the guide sent before; without presentation, the steerTurn is directly adjusted like the mailbox. */
  guides?: { input: string; inputPresentation?: RuntimeInputPresentation }[];
}

function contentText(content: ModelInputMessage["content"]): string {
  return typeof content === "string" ? content : JSON.stringify(content);
}

/** All reminder values ​​that appear in the non-leading system part of the request, in order of appearance. */
function reminderValues(request: ModelRequest): number[] {
  const firstNonSystem = request.messages.findIndex((message) => message.role !== "system");
  const body = request.messages
    .slice(firstNonSystem)
    .map((message) => contentText(message.content))
    .join("\n");
  return [...body.matchAll(REMINDER_PATTERN)].map((match) => Number(match[1]));
}

function leadingSystemText(request: ModelRequest): string {
  const firstNonSystem = request.messages.findIndex((message) => message.role !== "system");
  return request.messages
    .slice(0, firstNonSystem)
    .map((message) => contentText(message.content))
    .join("");
}

/**
 * A new round started by background notification: the first request is not collected, and the tool is collected after batches but is not restarted.
 * Real user messages will offset rolled and old anchors together; only such rounds can observe the status of the counter itself.
 */
function runNotificationTurn(runtime: ReturnType<typeof createTestAgentRuntime>) {
  return runtime.executeTurn("<task-notification>background done</task-notification>", undefined, {
    inputSource: "background_task",
    inputVisibility: "model-only",
    inputPresentation: "task_notification",
  });
}

async function fixture(
  options: {
    mcs?: boolean;
    taskType?: "subagent_child" | "workflow_child";
    /** Small context window: auto compaction is triggered when the context is close to 50000. */
    smallWindow?: boolean;
  } = {},
) {
  const root = await mkdtemp(join(tmpdir(), "total-tokens-reminder-"));
  const dbPath = join(root, "session.sqlite");
  let store = await createSqliteSessionStore({ dbPath });
  const sessionId = createSessionId("total-tokens-reminder");
  const mainRequests: ModelRequest[] = [];
  const summaryRequests: ModelRequest[] = [];
  const script: ScriptStep[] = [];
  const runtimes: ReturnType<typeof createTestAgentRuntime>[] = [];
  onTestFinished(async () => {
    for (const runtime of runtimes) await runtime.closeBrowserSession();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await store.createSession({
    id: sessionId,
    projectID: createProjectId("test"),
    slug: "test",
    title: "test",
    directory: root,
    version: "test",
  });
  let toolCallIndex = 0;
  const modelFactory = createTestModelFactory({
    properties: { supportsMidConversationSystem: options.mcs === true },
    async generateText(request) {
      if (JSON.stringify(request.messages).includes(SUMMARY_MARKER)) {
        summaryRequests.push(request);
        return { text: "<summary>Continue the task.</summary>", finishReason: "stop", usage: {} };
      }
      mainRequests.push(request);
      const step = script[0];
      if (!step) throw new Error("script exhausted");
      if (step.exceed) {
        step.exceed = false;
        throw Object.assign(new Error("provider context window exceeded"), {
          code: ModelErrorCode.ModelContextExceeded,
        });
      }
      script.shift();
      const runtime = runtimes.at(-1)!;
      for (const guide of step.guides ?? []) {
        const queued = await runtime.steerTurn({
          delivery: "guide",
          expectedTurnId: runtime.getActiveTurnInfo()?.turnId,
          ...guide,
        });
        expect(queued.kind).toBe("queued");
      }
      const usage = {
        inputTokens: step.input,
        outputTokens: step.output,
        totalTokens: step.input + step.output,
        ...(step.cacheRead !== undefined ? { cacheReadTokens: step.cacheRead } : {}),
        ...(step.cacheWrite !== undefined ? { cacheWriteTokens: step.cacheWrite } : {}),
      };
      if (!step.tool) return { text: "done", finishReason: "stop", usage };
      toolCallIndex += 1;
      return {
        text: "",
        finishReason: "tool-calls",
        toolCalls: [{ id: `inspect-${toolCallIndex}`, name: "Inspect", input: {} }],
        usage,
      };
    },
  });
  const makeRuntime = () => {
    const registry = createToolRegistry();
    registry.register({
      inputSchema: {},
      metadata: {
        name: "Inspect",
        concurrentSafe: true,
        destructive: false,
        needsApproval: false,
        readOnly: true,
        riskLevel: "low",
        sideEffectScope: "none",
      },
      handler: async () => "ok",
    });
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        mode: "yolo",
        maxTurns: 30,
        modelStreaming: "off",
        taskType: options.taskType,
        titleGeneration: { enabled: false },
        workspacePath: root,
        ...reminderConfig(),
        ...(options.smallWindow
          ? {
              compact: { bufferTokens: 10, contextWindow: 50_000, summaryReserveTokens: 0 },
              maxOutputTokens: 1,
            }
          : {}),
      },
      {
        eventStore: createTestSessionEventStore(),
        modelFactory,
        sessionStore: store,
        toolRegistry: registry,
      },
    );
    runtimes.push(runtime);
    return { runtime, internal: runtime as unknown as AgentRuntimeInternal };
  };
  return {
    ...makeRuntime(),
    mainRequests,
    summaryRequests,
    script(...steps: ScriptStep[]) {
      script.push(...steps);
    },
    async reopen() {
      store.close();
      store = await createSqliteSessionStore({ dbPath });
      const next = makeRuntime();
      await next.runtime.resumeFromStore();
      return next;
    },
  };
}

describe("total-tokens budget math", () => {
  it("formats the fixed budget line", () => {
    expect(TOTAL_TOKENS_SYSTEM_LINE).toBe("<total_tokens>15000000 tokens left</total_tokens>");
    expect(formatTotalTokensReminder(14998995)).toBe(
      "<total_tokens>14998995 tokens left</total_tokens>",
    );
  });

  it("counts growth since the anchor, adds rollovers, never goes up and stops at zero", () => {
    let state = reanchorTotalTokensBudget(createTotalTokensBudgetState(), 40_000);
    let step = consumeTotalTokensBudget(state, 40_000);
    expect(step.remaining).toBe(15_000_000);
    step = consumeTotalTokensBudget(step.state, 52_000);
    expect(step.remaining).toBe(14_988_000);
    // The value does not go back up when the context becomes smaller (e.g. microcompact).
    step = consumeTotalTokensBudget(step.state, 30_000);
    expect(step.remaining).toBe(14_988_000);
    state = rollOverTotalTokensBudget(step.state, 180_000);
    step = consumeTotalTokensBudget(state, 30_000);
    expect(step.remaining).toBe(15_000_000 - (180_000 + 30_000 - 40_000));
    step = consumeTotalTokensBudget(reanchorTotalTokensBudget(step.state, 30_000), 30_000);
    expect(step.remaining).toBe(15_000_000);
    expect(consumeTotalTokensBudget(createTotalTokensBudgetState(), 16_000_000).remaining).toBe(0);
  });

  it.each([
    ["turn_input", true, true, { emit: true, reanchor: true }],
    ["turn_input", true, false, { emit: false, reanchor: false }],
    ["turn_input", false, true, { emit: false, reanchor: false }],
    ["tool_batch", true, false, { emit: true, reanchor: false }],
    ["tool_batch", false, false, { emit: true, reanchor: false }],
    ["text_guide", true, true, { emit: true, reanchor: true }],
    ["text_guide", true, false, { emit: true, reanchor: false }],
    ["text_guide", false, true, { emit: true, reanchor: false }],
  ] as const)(
    "decides reason=%s main=%s fromUser=%s",
    (reason, mainSession, fromUser, expected) => {
      expect(decideTotalTokensReminder({ reason, mainSession, fromUser })).toEqual(expected);
    },
  );
});

describe("total-tokens reminder in the turn loop", () => {
  it.each([{ mcs: false }, { mcs: true }])(
    "counts down within a turn, re-anchors on the next prompt and replays after resume %j",
    async ({ mcs }) => {
      const f = await fixture({ mcs });
      f.script(
        { input: 1000, output: 5, tool: true },
        { input: 2400, output: 7, tool: true },
        { input: 2600, output: 9 },
      );
      await f.runtime.executeTurn("first prompt");
      expect(f.mainRequests.map(reminderValues)).toEqual([
        [15_000_000],
        [15_000_000, 14_998_995],
        [15_000_000, 14_998_995, 14_997_593],
      ]);
      expect(
        leadingSystemText(f.mainRequests[0]!).endsWith(`\n\n${TOTAL_TOKENS_SYSTEM_LINE}`),
      ).toBe(true);
      if (mcs) {
        // The first requested reminder under MCS is merged into the same system in the conversation and is ranked before the date.
        const request = f.mainRequests[0]!;
        const firstNonSystem = request.messages.findIndex((message) => message.role !== "system");
        const merged = request.messages
          .slice(firstNonSystem)
          .find(
            (message) =>
              message.role === "system" &&
              contentText(message.content).includes(TOTAL_TOKENS_SYSTEM_LINE),
          );
        expect(contentText(merged!.content)).toContain(
          `${TOTAL_TOKENS_SYSTEM_LINE}\n\nToday's date is`,
        );
      }

      // The next real user message starts from the last response in the previous round (2609).
      f.script({ input: 3000, output: 10, tool: true }, { input: 3100, output: 3 });
      await f.runtime.executeTurn("second prompt");
      expect(f.mainRequests.slice(3).map(reminderValues)).toEqual([
        [15_000_000, 14_998_995, 14_997_593, 15_000_000],
        [15_000_000, 14_998_995, 14_997_593, 15_000_000, 14_999_599],
      ]);

      // Cold recovery: The sent reminder is played back as it is; the counter starts from zero, and the next real message starts from the persistent usage (3103).
      const cold = await f.reopen();
      f.script({ input: 3200, output: 4, tool: true }, { input: 3300, output: 1 });
      await cold.runtime.executeTurn("after resume");
      const resumed = f.mainRequests.slice(5).map(reminderValues);
      expect(resumed).toEqual([
        [15_000_000, 14_998_995, 14_997_593, 15_000_000, 14_999_599, 15_000_000],
        [15_000_000, 14_998_995, 14_997_593, 15_000_000, 14_999_599, 15_000_000, 14_999_899],
      ]);
    },
  );

  it("adds the pre-compaction context on reactive compaction and adds no reminder to the retry", async () => {
    const f = await fixture();
    // The first round leaves digestible history; requests after the second round of tool batches exceed the limit.
    f.script({ input: 1000, output: 5, tool: true }, { input: 1100, output: 5 });
    await f.runtime.executeTurn("build history");
    f.script(
      { input: 1300, output: 5, tool: true },
      { input: 500, output: 5, tool: true, exceed: true },
      { input: 600, output: 2 },
    );
    await f.runtime.executeTurn("compact during the turn");
    expect(f.summaryRequests).toHaveLength(1);
    const values = f.mainRequests.slice(2).map(reminderValues);
    // Starting from 1105 at the beginning of the round; 1305 - 1105 = 200 at the end of the tool batch.
    expect(values[0]!.at(-1)).toBe(15_000_000);
    expect(values[1]!.at(-1)).toBe(14_999_800);
    // A digest request does not generate new reminders: it only contains the digested history, and the one collected just before the limit is exceeded is in the retained tail.
    expect(reminderValues(f.summaryRequests[0]!)).toEqual(values[1]!.slice(0, -1));
    // Retries after compaction are not collected: the last item is still the one collected before compaction, and there is only one item.
    expect(values[2]!.at(-1)).toBe(14_999_800);
    expect(values[2]!.filter((value) => value === 14_999_800)).toHaveLength(1);
    // Next tool batch: rolled 1305 + current 505 - anchor 1105 = 705.
    expect(values[3]!.at(-1)).toBe(15_000_000 - 705);
  });

  it("adds the pre-compaction context on auto compaction after a tool batch", async () => {
    const f = await fixture({ smallWindow: true });
    f.script({ input: 1000, output: 5 });
    await f.runtime.executeTurn("build history");
    f.script(
      { input: 1200, output: 5, tool: true },
      // After this response, the context reaches 49995, and auto compaction is triggered before the next request.
      { input: 49_990, output: 5, tool: true },
      { input: 600, output: 5, tool: true },
      { input: 700, output: 1 },
    );
    await f.runtime.executeTurn("compact during the turn");
    expect(f.summaryRequests).toHaveLength(1);
    const values = f.mainRequests.slice(1).map(reminderValues);
    // Round starts at 1005; after first tool batch 1205 - 1005 = 200.
    expect(values[0]!.at(-1)).toBe(15_000_000);
    expect(values[1]!.at(-1)).toBe(15_000_000 - 200);
    // This item collected before compaction falls at the end of the retention: the digest request only contains the digested history, does not include it, and does not add new information;
    // The first request after compaction is not added either.
    expect(reminderValues(f.summaryRequests[0]!)).toEqual(values[1]);
    expect(values[2]!.at(-1)).toBe(15_000_000 - 48_990);
    expect(values[2]!.filter((value) => value === 15_000_000 - 48_990)).toHaveLength(1);
    // Next tool batch: rolled 49995 + current 605 - anchor 1005 = 49595; still stops at 48990 when not accumulated.
    expect(values[3]!.at(-1)).toBe(15_000_000 - 49_595);
  });

  it("does not add the context of a manual compaction", async () => {
    const f = await fixture();
    f.script({ input: 1000, output: 5, tool: true }, { input: 1200, output: 5 });
    await f.runtime.executeTurn("before manual compaction");
    const result = await f.internal.compactActiveConversation(
      undefined,
      createRootTraceContext(),
      [],
      {},
    );
    expect(result.outcome).toBe("compacted");
    // The notification round does not restart, and the counter retains anchor 0 and used 1005 from the first round.
    f.script({ input: 3000, output: 5, tool: true }, { input: 3100, output: 1 });
    await runNotificationTurn(f.runtime);
    const notification = f.mainRequests.slice(2, 4).map(reminderValues);
    expect(notification[0]).toEqual([]);
    // Not accumulated: used = max(1005, 0 + 3005 - 0) = 3005; if manual compaction accumulates 1205, it will be 4210.
    expect(notification[1]).toEqual([15_000_000 - 3005]);

    // The calculation starts again with the next real message, starting from the last response of the notification round (3101).
    f.script({ input: 3300, output: 4, tool: true }, { input: 3400, output: 1 });
    await f.runtime.executeTurn("after manual compaction");
    const values = f.mainRequests.slice(4).map(reminderValues);
    expect(values[0]!.at(-1)).toBe(15_000_000);
    expect(values[1]!.at(-1)).toBe(15_000_000 - 203);
  });

  it("resets the counter when the same runtime resumes again", async () => {
    const f = await fixture();
    f.script({ input: 1000, output: 5 });
    await f.runtime.executeTurn("first prompt");
    // The second real message moves the anchor to 1005.
    f.script({ input: 2000, output: 5 });
    await f.runtime.executeTurn("second prompt");
    // bootstrap reuses the same runtime and resumes again; restoration is equivalent to starting a new session.
    await f.runtime.resumeFromStore();
    f.script({ input: 3000, output: 5, tool: true }, { input: 3100, output: 1 });
    await runNotificationTurn(f.runtime);
    const notification = f.mainRequests.slice(2).map(reminderValues);
    expect(notification[0]!.at(-1)).toBe(15_000_000);
    // Counting from 0 after clearing: used = 3005; if the anchor 1005 before restoration is used, it will be 2000.
    expect(notification[1]!.at(-1)).toBe(15_000_000 - 3005);
  });

  it("gives a goal continuation no reminder on its first request and keeps the anchor", async () => {
    const f = await fixture();
    f.script({ input: 1000, output: 5 });
    await f.runtime.executeTurn("set the goal");
    f.script({ input: 2000, output: 5, tool: true }, { input: 2100, output: 1 });
    await f.runtime.executeTurn("continue the goal", undefined, {
      inputSource: "goal-continuation",
      inputVisibility: "model-only",
    });
    const values = f.mainRequests.slice(1).map(reminderValues);
    // The first request only carries the reminder for one round.
    expect(values[0]).toEqual([15_000_000]);
    // Without restarting: anchor is still 0, used = 2005; restarting will be 2005 - 1005 = 1000.
    expect(values[1]).toEqual([15_000_000, 15_000_000 - 2005]);
  });

  it.each([
    { name: "a session mailbox guide", guides: [{ input: "mailbox note" }], reanchor: false },
    {
      name: "a user guide",
      guides: [{ input: "user note", inputPresentation: "user_steer" as const }],
      reanchor: true,
    },
    {
      name: "a mailbox guide drained with a user guide",
      guides: [
        { input: "mailbox note" },
        { input: "user note", inputPresentation: "user_steer" as const },
      ],
      reanchor: true,
    },
  ])("re-anchors after a text-only reply only for a user guide: $name", async (testCase) => {
    const f = await fixture();
    f.script({ input: 1000, output: 5, guides: testCase.guides }, { input: 1100, output: 2 });
    await f.runtime.executeTurn("first prompt");
    // The round starts from 0; the context after plain text reply is 1005, and used = 1005 when not restarting.
    expect(f.mainRequests.map(reminderValues)).toEqual([
      [15_000_000],
      [15_000_000, testCase.reanchor ? 15_000_000 : 15_000_000 - 1005],
    ]);
  });

  it("counts cache tokens once because the input already includes them", async () => {
    const f = await fixture();
    f.script(
      { input: 1000, output: 5, tool: true, cacheRead: 800, cacheWrite: 100 },
      { input: 1100, output: 2 },
    );
    await f.runtime.executeTurn("cached prompt");
    // The context is input + output = 1005; adding another cache read and write would be 1905.
    expect(f.mainRequests.map(reminderValues)).toEqual([
      [15_000_000],
      [15_000_000, 15_000_000 - 1005],
    ]);
  });

  it("gives a subagent no reminder on its first request and counts its whole context", async () => {
    const f = await fixture({ taskType: "subagent_child" });
    f.script({ input: 1000, output: 5, tool: true }, { input: 1100, output: 2 });
    await f.runtime.executeTurn("child task");
    expect(f.mainRequests.map(reminderValues)).toEqual([[], [14_998_995]]);
  });

  it("keeps the budget line for a workflow child and never re-anchors it", async () => {
    const f = await fixture({ taskType: "workflow_child" });
    f.script({ input: 1000, output: 5, tool: true }, { input: 1100, output: 2 });
    await f.runtime.executeTurn("workflow step");
    expect(leadingSystemText(f.mainRequests[0]!).endsWith(`\n\n${TOTAL_TOKENS_SYSTEM_LINE}`)).toBe(
      true,
    );
    expect(f.mainRequests.map(reminderValues)).toEqual([[], [14_998_995]]);
  });
});

describe("total-tokens system line", () => {
  it("ends the subagent system prompt after the notes", () => {
    const built = createSubagentContextBuilder({
      agentPrompt: "You are a file search specialist.",
      envInfo: {
        cwd: "/Users/dev/project",
        platform: "darwin",
        shell: "zsh",
        osVersion: "Darwin 24.3.0",
        nodeVersion: "24.14.0",
        isGitRepository: false,
      },
      totalTokensReminder: true,
    }).build();
    const tail = String(built.systemMessages.at(-1)?.content);
    expect(tail.endsWith(`this note is about report files.)\n\n${TOTAL_TOKENS_SYSTEM_LINE}`)).toBe(
      true,
    );
  });
});

/** Remove cache breakpoints: breakpoints are only marked on the latest message and will move with new requests, not the message content. */
function withoutCacheControl(messages: ModelInputMessage[]): ModelInputMessage[] {
  return messages.map(({ cacheControl: _cacheControl, ...message }) => message);
}

function hasTotalTokensText(request: ModelRequest): boolean {
  return JSON.stringify(request.messages).includes("<total_tokens>");
}

describe("total-tokens reminder off by default", () => {
  beforeEach(() => {
    // Do not transfer configuration: the default is to turn it off.
    reminderSwitch.enabled = undefined;
  });

  it.each([{ mcs: false }, { mcs: true }])(
    "adds no budget line and no reminder to a main session, also after resume %j",
    async ({ mcs }) => {
      const f = await fixture({ mcs });
      f.script(
        { input: 1000, output: 5, tool: true },
        { input: 2400, output: 7, tool: true },
        { input: 2600, output: 9 },
      );
      await f.runtime.executeTurn("first prompt");
      f.script({ input: 3000, output: 10, tool: true }, { input: 3100, output: 3 });
      await f.runtime.executeTurn("second prompt");
      const cold = await f.reopen();
      f.script({ input: 3200, output: 4, tool: true }, { input: 3300, output: 1 });
      await cold.runtime.executeTurn("after resume");

      expect(f.mainRequests).toHaveLength(7);
      for (const request of f.mainRequests) {
        expect(hasTotalTokensText(request)).toBe(false);
        expect(leadingSystemText(request).endsWith(DEFAULT_SYSTEM_END)).toBe(true);
      }
    },
  );

  it.each(["subagent_child", "workflow_child"] as const)(
    "adds no budget line and no reminder to a %s",
    async (taskType) => {
      const f = await fixture({ taskType });
      f.script({ input: 1000, output: 5, tool: true }, { input: 1100, output: 2 });
      await f.runtime.executeTurn("child task");
      expect(f.mainRequests).toHaveLength(2);
      for (const request of f.mainRequests) expect(hasTotalTokensText(request)).toBe(false);
    },
  );

  it("ends the subagent system prompt with the notes", () => {
    const built = createSubagentContextBuilder({
      agentPrompt: "You are a file search specialist.",
      envInfo: {
        cwd: "/Users/dev/project",
        platform: "darwin",
        shell: "zsh",
        osVersion: "Darwin 24.3.0",
        nodeVersion: "24.14.0",
        isGitRepository: false,
      },
    }).build();
    const tail = String(built.systemMessages.at(-1)?.content);
    expect(tail.endsWith("this note is about report files.)")).toBe(true);
    expect(JSON.stringify(built.systemMessages)).not.toContain("<total_tokens>");
  });

  it("replays stored reminders unchanged and keeps the snapshot line until the next compaction", async () => {
    // The session written when the switch is on: reminder has been dropped into the library, prompt snapshot with budget line.
    reminderSwitch.enabled = true;
    const f = await fixture();
    f.script({ input: 1000, output: 5, tool: true }, { input: 1100, output: 2 });
    await f.runtime.executeTurn("written while on");
    const lastLive = f.mainRequests.at(-1)!;
    expect(reminderValues(lastLive)).toEqual([15_000_000, 14_998_995]);

    reminderSwitch.enabled = false;
    const cold = await f.reopen();
    f.script({ input: 1200, output: 5, tool: true }, { input: 1300, output: 2 });
    await cold.runtime.executeTurn("after the switch is off");
    const resumed = f.mainRequests.slice(2);
    // Reminders that have been sent are played back according to the original position and bytes, and no new ones are added; messages that have been sent are only appended.
    for (const request of resumed) {
      expect(reminderValues(request)).toEqual([15_000_000, 14_998_995]);
      expect(withoutCacheControl(request.messages.slice(0, lastLive.messages.length))).toEqual(
        withoutCacheControl(lastLive.messages),
      );
      // The budget lines recorded in the snapshot are retained until the next compression, and the system bytes remain unchanged.
      expect(leadingSystemText(request)).toBe(leadingSystemText(lastLive));
    }

    const result = await cold.internal.compactActiveConversation(
      undefined,
      createRootTraceContext(),
      [],
      {},
    );
    expect(result.outcome).toBe("compacted");
    f.script({ input: 1400, output: 5, tool: true }, { input: 1500, output: 2 });
    await cold.runtime.executeTurn("after compaction");
    for (const request of f.mainRequests.slice(4)) {
      expect(leadingSystemText(request)).not.toContain("<total_tokens>");
      expect(leadingSystemText(request).endsWith(DEFAULT_SYSTEM_END)).toBe(true);
      expect(reminderValues(request)).toEqual([]);
    }
  });
});

describe("total-tokens reminder value per runtime", () => {
  it("keeps a snapshot without the line when turned on at resume and adds the line after compaction", async () => {
    // Session written when closed: no reminder, prompt snapshot has no budget line.
    reminderSwitch.enabled = false;
    const f = await fixture();
    f.script({ input: 1000, output: 5, tool: true }, { input: 1100, output: 2 });
    await f.runtime.executeTurn("written while off");
    const lastLive = f.mainRequests.at(-1)!;
    expect(hasTotalTokensText(lastLive)).toBe(false);

    reminderSwitch.enabled = true;
    const cold = await f.reopen();
    f.script({ input: 1200, output: 5, tool: true }, { input: 1300, output: 2 });
    await cold.runtime.executeTurn("after the switch is on");
    const resumed = f.mainRequests.slice(2);
    // Countdown reminders are collected according to the current value: real messages are calculated from the persistent usage (1102), and used = 1205 - 1102 after tool batching.
    expect(resumed.map(reminderValues)).toEqual([[15_000_000], [15_000_000, 14_999_897]]);
    for (const request of resumed) {
      // system sends the original bytes of the snapshot without supplementing the budget line; the sent message is only appended.
      expect(leadingSystemText(request)).toBe(leadingSystemText(lastLive));
      expect(withoutCacheControl(request.messages.slice(0, lastLive.messages.length))).toEqual(
        withoutCacheControl(lastLive.messages),
      );
    }

    const result = await cold.internal.compactActiveConversation(
      undefined,
      createRootTraceContext(),
      [],
      {},
    );
    expect(result.outcome).toBe("compacted");
    f.script({ input: 1400, output: 5 });
    await cold.runtime.executeTurn("after compaction");
    // The snapshot is compressed and the reconstructed system ends with a budget line.
    const afterCompaction = f.mainRequests.at(-1)!;
    expect(leadingSystemText(afterCompaction).endsWith(`\n\n${TOTAL_TOKENS_SYSTEM_LINE}`)).toBe(
      true,
    );
    expect(reminderValues(afterCompaction).at(-1)).toBe(15_000_000);
  });

  it.each([true, false])("a subagent follows the parent runtime value %s", async (enabled) => {
    const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
    const childRequests: ModelRequest[] = [];
    let parentCalls = 0;
    const runtime = createTestAgentRuntime(
      createSessionId(`total-tokens-child-${enabled}`),
      {
        mode: "yolo",
        workingDirectory: "/workspace/project",
        totalTokensReminder: { enabled },
        subagents: {
          profiles: [
            {
              name: "count-child",
              description: "Counts.",
              source: "project",
              systemPrompt: "Count as asked.",
              tools: ["Read"],
            },
          ],
        },
      },
      {
        eventStore: createTestSessionEventStore(),
        sessionStore: createRecordingSubagentSessionStore(),
        modelFactory: createTestModelFactory({
          async generateText(request) {
            if (!(request.tools ?? []).some((tool) => tool.name === "Agent")) {
              childRequests.push(request);
              return { text: "child done", finishReason: "stop", usage };
            }
            parentCalls += 1;
            if (parentCalls > 1) return { text: "parent done", finishReason: "stop", usage };
            return {
              text: "",
              finishReason: "tool-calls",
              toolCalls: [
                {
                  id: "call_child",
                  name: "Agent",
                  input: {
                    description: "Count",
                    prompt: "Count to three.",
                    subagent_type: "count-child",
                    run_in_background: false,
                  },
                },
              ],
              usage,
            };
          },
        }),
      },
    );
    onTestFinished(async () => {
      await runtime.closeBrowserSession();
    });
    await runtime.executeTurn("count");
    expect(childRequests).toHaveLength(1);
    expect(leadingSystemText(childRequests[0]!).includes(TOTAL_TOKENS_SYSTEM_LINE)).toBe(enabled);
  });
});
