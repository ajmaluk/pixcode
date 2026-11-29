// OriginMeta synthesis of batch rounds (docs/dynamic-workflow/transcript-and-notifications.md "The pipeline and cold restore").
//
// Single notification: originMeta is transparently transmitted as a whole, and the manifest payload (workflowNotification) is free.
// Batch round (multiple notifications combined into one round, title synthesis `a · b · +N`): **deliberately discarded** workflowNotification——
// The correspondence of "one round ↔ one manifest" does not hold true in batches. Falsifying the payload of the first item is worse than returning the naked header line in the entire round.
// This discipline is nailed down with testing to prevent the subsequent regression of "conveniently synthesizing the load".
import { describe, expect, it } from "vitest";
import { createRootTraceContext, createSessionId } from "@pixcode/contracts";
import type { BackgroundResultOriginMeta } from "@pixcode/contracts";
import { resolveBackgroundTaskNotificationOriginMeta } from "../src/runtime/methods/background-notifications.js";
import {
  createRuntimeCommandId,
  type TaskNotificationRuntimeCommand,
} from "../src/runtime/command-queue.js";

function makeCommand(originMeta?: BackgroundResultOriginMeta): TaskNotificationRuntimeCommand {
  return {
    branchGeneration: 0,
    createdAt: new Date(),
    id: createRuntimeCommandId(),
    mode: "task-notification",
    priority: "next",
    source: "background_task",
    text: "notification body",
    traceContext: createRootTraceContext({ sessionId: createSessionId("bg-notif-test") }),
    ...(originMeta ? { originMeta } : {}),
  };
}

const workflowOriginMeta: BackgroundResultOriginMeta = {
  backgroundSource: "workflow",
  title: "nightly audit",
  workId: "dwfrun-1",
  workflowNotification: {
    kind: "terminal",
    status: "completed",
    summary: "nightly audit",
    result: "done",
    resultForm: "prose",
  },
};

describe("resolveBackgroundTaskNotificationOriginMeta", () => {
  it("Single line: originMeta is fully transparently transmitted, and the manifest payload is retained.", () => {
    const resolved = resolveBackgroundTaskNotificationOriginMeta([makeCommand(workflowOriginMeta)]);
    expect(resolved).toEqual(workflowOriginMeta);
  });

  it("Batch round: synthesize title, deliberately discard workflowNotification (return to three basic fields)", () => {
    const resolved = resolveBackgroundTaskNotificationOriginMeta([
      makeCommand(workflowOriginMeta),
      makeCommand({
        backgroundSource: "workflow",
        title: "hourly sweep",
        workId: "dwfrun-2",
        workflowNotification: {
          kind: "escalation",
          qid: "dwfq-2",
          actor: "poet",
          question: "Continue?",
        },
      }),
    ]);
    // Reuse the display anchor point of the first task, and the title is synthesized into `a · b`.
    expect(resolved).toEqual({
      backgroundSource: "workflow",
      title: "nightly audit · hourly sweep",
      workId: "dwfrun-1",
    });
    // The load must not ride with the batch wheel - "one manifest per round" does not hold true in batches.
    expect(resolved?.workflowNotification).toBeUndefined();
  });
});
