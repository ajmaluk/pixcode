// Managed worktree "Created worktree" for new sessions (docs/git/worktree.md §6.6.4):
// It is recorded only once; the first round of placement is the worklog timeline part, and the WorktreeCreated event is issued.
import { describe, expect, it } from "vitest";
import { SessionEventType } from "@pixcode/contracts";
import {
  persistPendingWorktreeCreationTimeline,
  recordPendingWorktreeCreation,
} from "../src/runtime/methods/timeline-persistence.js";

const FACT = {
  path: "/workspace/worktrees/3f2a/source",
  sha: "9e6d2f72d4",
  ref: "origin/main",
  output: "HEAD is now at 9e6d2f7\n",
};

function fakeRuntime() {
  const persisted: Array<Record<string, unknown>> = [];
  const events: Array<{ type: string; payload: unknown }> = [];
  const runtime = {
    sessionId: "sess_worktree_timeline",
    pendingWorktreeCreation: undefined as typeof FACT | undefined,
    async persistAssistantTimelinePartForSession(options: Record<string, unknown>) {
      persisted.push(options);
      return { messageID: "msg", partID: "part" };
    },
    createEvent(type: string, payload: unknown) {
      return { type, payload };
    },
    async appendEvent(event: { type: string; payload: unknown }) {
      events.push(event);
    },
  };
  return { runtime, persisted, events };
}

describe("worktree_creation timeline", () => {
  it("The first record takes effect, and repeated records retain the fact of the first time; the first round is only placed once and the event is issued.", async () => {
    const { runtime, persisted, events } = fakeRuntime();
    recordPendingWorktreeCreation.call(runtime as never, FACT);
    recordPendingWorktreeCreation.call(runtime as never, { ...FACT, sha: "other" });

    const trace = { traceId: "trace" } as never;
    await persistPendingWorktreeCreationTimeline.call(runtime as never, trace);
    await persistPendingWorktreeCreationTimeline.call(runtime as never, trace);

    expect(persisted).toHaveLength(1);
    expect(persisted[0]!.timeline).toMatchObject({
      timelineType: "worktree_creation",
      display: "worklog",
      status: "completed",
      worktreeCreation: FACT,
    });
    expect(events).toEqual([{ type: SessionEventType.WorktreeCreated, payload: FACT }]);
    expect(runtime.pendingWorktreeCreation).toBeUndefined();
  });

  it("When there is no record, the market will not be placed and no event will be generated.", async () => {
    const { runtime, persisted, events } = fakeRuntime();
    await persistPendingWorktreeCreationTimeline.call(runtime as never, { traceId: "t" } as never);
    expect(persisted).toEqual([]);
    expect(events).toEqual([]);
  });
});
