/**
 * driver → engine progress report (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
 * "Progress within an ask"): Each time a turn is parsed, there is exactly one `node-progress`, and the turn number starts from 1,
 * nudge round +1, change to ask and reset to zero, the tool count has the same origin as `usage-updated`, and **precedes** the usage of the same turn.
 *
 * Follow the real pipeline (real driver + real AgentRuntime + scripted model), because what is verified is the driver's turn orchestration itself.
 * The method of selecting lastTool and the proportion of target clues are in the single test of workflow-driver-tool-activity.test.ts.
 */

import { describe, expect, it } from "vitest";
import type { RunEvent } from "@pixcode/dynamic-workflow";
import { runDriverScript } from "./workflow-driver.helpers.js";

type ProgressEvent = Extract<RunEvent, { type: "node-progress" }>;

const progressOf = (events: RunEvent[]): ProgressEvent[] =>
  events.filter((e): e is ProgressEvent => e.type === "node-progress");

const TYPED_ASK_SCRIPT = [
  "interface Summary { title: string; points: string[]; }",
  'const worker = agent("worker", "You summarize repos.");',
  'const s = await worker.ask<Summary>("Summarize the repo");',
  "return s;",
].join("\n");

describe("workflow driver — node-progress", () => {
  it("One turn at a time, starting from 1, and ranked immediately before usage-updated", async () => {
    const artifact = { title: "Repo", points: ["a"] };
    const { events } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: { "actor#1@1": [{ kind: "submit", result: artifact }] },
    });

    const progress = progressOf(events);
    expect(progress).toHaveLength(1);
    expect(progress[0]).toMatchObject({
      instance: { siteId: "ask#1", ordinal: 1 },
      turn: 1,
      // submit_result This time the observed number of calls is entered (the same counter as AskStats.toolCalls).
      toolCalls: 1,
      lastTool: { name: "submit_result" },
    });

    // The order is a contract: whoever reads the new amount must have read the progress that earned it.
    const index = events.findIndex((e) => e.type === "node-progress");
    expect(events[index + 1]?.type).toBe("usage-updated");
  });

  it("The new round starting from nudge is the second turn (cumulative within the same ask)", async () => {
    const valid = { title: "Repo", points: ["x"] };
    const { events } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: {
        "actor#1@1": [
          { kind: "text", text: "Here is the summary." },
          { kind: "submit", result: valid },
        ],
      },
    });

    const progress = progressOf(events);
    expect(progress.map((e) => e.turn)).toEqual([1, 2]);
    // The tool count is accumulated across nudge rounds: no tool was tuned in the first round, and the submit_result in the second round made it 1.
    expect(progress.map((e) => e.toolCalls)).toEqual([0, 1]);
    expect(progress[0]).not.toHaveProperty("lastTool");
    expect(progress[1]?.lastTool).toMatchObject({ name: "submit_result" });
  });

  it("Change ask to zero: the second ask of the same subagent starts from turn 1 again", async () => {
    const script = [
      'const worker = agent("worker");',
      'const a = await worker.ask("first");',
      'const b = await worker.ask("second");',
      "return `${a}/${b}`;",
    ].join("\n");

    const { settlement, events } = await runDriverScript(script, {
      actorScripts: {
        "actor#1@1": [
          { kind: "text", text: "A" },
          { kind: "text", text: "B" },
        ],
      },
    });

    expect(settlement).toEqual({ status: "completed", artifact: "A/B" });
    const progress = progressOf(events);
    expect(progress.map((e) => [e.instance.siteId, e.turn, e.toolCalls])).toEqual([
      ["ask#1", 1, 0],
      ["ask#2", 1, 0],
    ]);
  });
});
