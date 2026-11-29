// ============================================================
// "The main agent is idle and the run still needs to be decided" reminder clock (docs/dynamic-workflow/transcript-and-notifications.md
// "Reminding an idle main agent")
// ============================================================
// Directly fix the clock itself: it measures how long the session has been idle rather than determining how long it has been open; each run can be done at most twice (15 minutes, then 30 minutes);
// What is opened is always read at the moment it reaches the end; it is re-given only when the user speaks or the opening set of the run changes.
// The host is a handwriting pile: manual clock + manual timer, not really waiting for a millisecond.

import { describe, expect, it } from "vitest";
import {
  WorkflowBlockedReminderClock,
  type WorkflowBlockedReminder,
  type WorkflowOpenDecisions,
} from "../src/runtime-task/workflow-blocked-reminder.js";

const MIN = 60_000;
// Use specification time to advance the clock; do not read expected values ​​from the implementation to avoid delays in passing tests after correcting errors.
const FIRST = 15 * MIN;
const SECOND = 30 * MIN;

function question(qid: string, askedAt = 0): WorkflowOpenDecisions["questions"][number] {
  return { qid, actor: "actor#1@1", question: `q ${qid}`, askedAt };
}

function hole(siteId: string, since = 0): WorkflowOpenDecisions["holes"][number] {
  return { siteId, ordinal: 1, name: siteId, type: "Plan", state: "waiting", since };
}

interface Harness {
  clock: WorkflowBlockedReminderClock;
  /** Each run determines what is open at the moment; absent means none. Test it and change it to simulate answering/completion. */
  open: Map<string, WorkflowOpenDecisions>;
  live: Set<string>;
  sent: WorkflowBlockedReminder[];
  reads: string[];
  idle: { value: boolean };
  /** Advance the manual clock and trigger the timer to the point (including the newly scheduled one in the callback), and then let the asynchronous read snapshot settle. */
  advance(ms: number): Promise<void>;
  /** A round begins and ends: the clock stops first and then starts again on the idle edge. */
  turn(durationMs?: number): Promise<void>;
  pendingTimers(): number;
}

function harness(): Harness {
  let now = 0;
  let nextTimerId = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const open = new Map<string, WorkflowOpenDecisions>();
  const live = new Set<string>();
  const sent: WorkflowBlockedReminder[] = [];
  const reads: string[] = [];
  const idle = { value: true };
  const clock = new WorkflowBlockedReminderClock({
    isIdle: () => idle.value,
    liveRunIds: () => [...live],
    now: () => now,
    readOpen: async (runId) => {
      reads.push(runId);
      return open.get(runId);
    },
    remind: (reminder) => {
      sent.push(reminder);
    },
    setTimer: (callback, delayMs) => {
      const id = nextTimerId++;
      timers.set(id, { at: now + delayMs, callback });
      return () => timers.delete(id);
    },
  });
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const advance = async (ms: number): Promise<void> => {
    const target = now + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (due === undefined) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].callback();
      await settle();
    }
    now = target;
    await settle();
  };
  return {
    advance,
    clock,
    idle,
    live,
    open,
    pendingTimers: () => timers.size,
    reads,
    sent,
    turn: async (durationMs = 0) => {
      idle.value = false;
      clock.sessionBusy();
      await advance(durationMs);
      idle.value = true;
      clock.sessionIdle();
    },
  };
}

describe("WorkflowBlockedReminderClock", () => {
  it("There is no running run: nothing is queued along the idle line.", async () => {
    const h = harness();
    h.clock.sessionIdle();
    expect(h.pendingTimers()).toBe(0);
    await h.advance(2 * 60 * MIN);
    expect(h.sent).toEqual([]);
    expect(h.reads).toEqual([]);
  });

  it("After 15 minutes of free time and the run still needs to be decided: there is just a reminder to read the opening episode at the moment of reaching the end.", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [hole("hole#1")] });
    h.clock.sessionIdle();

    await h.advance(FIRST - 1);
    expect(h.sent).toEqual([]);
    // Do not read the snapshot before the point is reached: the clock is not polled.
    expect(h.reads).toEqual([]);

    await h.advance(1);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ runId: "run-a", ordinal: 1, total: 2, now: FIRST });
    expect(h.sent[0]?.open.questions.map((q) => q.qid)).toEqual(["q1"]);
    expect(h.sent[0]?.open.holes.map((entry) => entry.siteId)).toEqual(["hole#1"]);
  });

  it("At this point, there is no decision to open: no reminder, no burning of the number of runs.", async () => {
    const h = harness();
    h.live.add("run-a");
    h.clock.sessionIdle();
    await h.advance(FIRST);
    expect(h.reads).toEqual(["run-a"]);
    expect(h.sent).toEqual([]);

    // After that it really stops (after a round of notifications), and the next free edge is still the 1st time.
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    await h.turn();
    await h.advance(FIRST);
    expect(h.sent.map((r) => r.ordinal)).toEqual([1]);
  });

  it("What is measured is the idle time: the clock is reset to zero at the beginning of any round, and it does not count when deciding how long it has been open.", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();

    await h.advance(FIRST - MIN);
    // A round came at the 14th minute (a 40-minute run): the clock stopped and there was not a single reminder during these 40 minutes.
    await h.turn(40 * MIN);
    expect(h.sent).toEqual([]);

    await h.advance(FIRST - 1);
    expect(h.sent).toEqual([]);
    await h.advance(1);
    expect(h.sent).toHaveLength(1);
  });

  it("The second line will be idle for another 30 minutes after the end of the round of the first line; there will be no more after that.", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();
    await h.advance(FIRST);
    expect(h.sent.map((r) => r.ordinal)).toEqual([1]);

    // Remind yourself to evoke a round (the model ends without answering).
    await h.turn(MIN);
    await h.advance(SECOND - 1);
    expect(h.sent).toHaveLength(1);
    await h.advance(1);
    expect(h.sent.map((r) => r.ordinal)).toEqual([1, 2]);

    await h.turn(MIN);
    await h.advance(24 * 60 * MIN);
    expect(h.sent).toHaveLength(2);
    // Not even a clock is scheduled after two uses: no timer idling in the background.
    expect(h.pendingTimers()).toBe(0);
  });

  it("The round triggered by other background notifications is not a new beginning: the number of times is not cleared", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();
    await h.advance(FIRST);
    await h.turn();
    await h.advance(SECOND);
    expect(h.sent).toHaveLength(2);

    for (let i = 0; i < 5; i++) {
      await h.turn(MIN);
      await h.advance(SECOND);
    }
    expect(h.sent).toHaveLength(2);
  });

  it("The user sends a pair of new reminders to each run", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();
    await h.advance(FIRST);
    await h.turn();
    await h.advance(SECOND);
    expect(h.sent).toHaveLength(2);

    h.clock.userSpoke();
    await h.turn(MIN);
    await h.advance(FIRST);
    expect(h.sent.map((r) => r.ordinal)).toEqual([1, 2, 1]);
  });

  it("The change in the open set of this run gives it a new pair of reminders, and other runs are not affected.", async () => {
    const h = harness();
    h.live.add("run-a");
    h.live.add("run-b");
    h.open.set("run-a", { questions: [question("a1"), question("a2")], holes: [] });
    h.open.set("run-b", { questions: [], holes: [hole("hole#b")] });
    h.clock.sessionIdle();
    await h.advance(FIRST);
    await h.turn();
    await h.advance(SECOND);
    expect(h.sent.map((r) => `${r.runId}:${r.ordinal}`)).toEqual([
      "run-a:1",
      "run-b:1",
      "run-a:2",
      "run-b:2",
    ]);

    // The master agent solved one question of run-a in one round (escalation-resolved).
    h.idle.value = false;
    h.clock.sessionBusy();
    h.open.set("run-a", { questions: [question("a2")], holes: [] });
    h.clock.openSetChanged("run-a");
    h.idle.value = true;
    h.clock.sessionIdle();

    await h.advance(FIRST);
    expect(h.sent.slice(4).map((r) => `${r.runId}:${r.ordinal}`)).toEqual(["run-a:1"]);
  });

  it("Open set changes during idle period: the idle clock restarts from that moment", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();
    await h.advance(FIRST);
    await h.turn();
    await h.advance(SECOND);
    expect(h.sent).toHaveLength(2);
    await h.turn();

    // After 3 hours of idle time, the opening set of this run changed (without passing any rounds).
    await h.advance(180 * MIN);
    h.clock.openSetChanged("run-a");
    await h.advance(FIRST - 1);
    expect(h.sent).toHaveLength(2);
    await h.advance(1);
    expect(h.sent.map((r) => r.ordinal)).toEqual([1, 2, 1]);
  });

  it("The times are counted separately: one run has been used once, the other has not been used, and the delay will be determined accordingly.", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("a1")], holes: [] });
    h.clock.sessionIdle();
    await h.advance(FIRST);
    expect(h.sent.map((r) => `${r.runId}:${r.ordinal}`)).toEqual(["run-a:1"]);

    // run-b gets up and stops on an empty space during the reminder round.
    h.idle.value = false;
    h.clock.sessionBusy();
    h.live.add("run-b");
    h.open.set("run-b", { questions: [], holes: [hole("hole#b")] });
    h.clock.openSetChanged("run-b");
    h.idle.value = true;
    h.clock.sessionIdle();

    await h.advance(FIRST);
    expect(h.sent.slice(1).map((r) => `${r.runId}:${r.ordinal}`)).toEqual(["run-b:1"]);
  });

  it("The conversation was actually not idle at that moment (the clock was not stopped in time): no reading, no sending", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();
    h.idle.value = false;
    await h.advance(FIRST);
    expect(h.reads).toEqual([]);
    expect(h.sent).toEqual([]);
  });

  it("A round came during the snapshot reading: invalidate this time and don’t insert another one next to that round.", async () => {
    let now = 0;
    const timers: { at: number; callback: () => void }[] = [];
    let release: (() => void) | undefined;
    const sent: WorkflowBlockedReminder[] = [];
    const clock = new WorkflowBlockedReminderClock({
      isIdle: () => true,
      liveRunIds: () => ["run-a"],
      now: () => now,
      readOpen: () =>
        new Promise((resolve) => {
          release = () => resolve({ questions: [question("q1")], holes: [] });
        }),
      remind: (reminder) => {
        sent.push(reminder);
      },
      setTimer: (callback, delayMs) => {
        const timer = { at: now + delayMs, callback };
        timers.push(timer);
        return () => {
          const index = timers.indexOf(timer);
          if (index >= 0) timers.splice(index, 1);
        };
      },
    });
    clock.sessionIdle();
    now = FIRST;
    timers.shift()?.callback();
    await Promise.resolve();
    clock.sessionBusy();
    release?.();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(sent).toEqual([]);
  });

  it("An error occurs when reading a snapshot: This run is skipped, and other runs are reminded as usual.", async () => {
    const sent: WorkflowBlockedReminder[] = [];
    let fire: (() => void) | undefined;
    const clock = new WorkflowBlockedReminderClock({
      isIdle: () => true,
      liveRunIds: () => ["run-bad", "run-ok"],
      now: () => FIRST,
      readOpen: async (runId) => {
        if (runId === "run-bad") throw new Error("journal closed");
        return { questions: [question("q1")], holes: [] };
      },
      remind: (reminder) => {
        sent.push(reminder);
      },
      setTimer: (callback) => {
        fire = callback;
        return () => {};
      },
    });
    clock.sessionIdle();
    fire?.();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(sent.map((r) => r.runId)).toEqual(["run-ok"]);
  });

  it("No longer flying run: skip and forget about it times", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();
    await h.advance(FIRST);
    expect(h.sent).toHaveLength(1);

    // The run is settled; the heavy arm with the same ID will be resumed later, and it should be counted from the 1st time.
    h.live.delete("run-a");
    await h.turn();
    await h.advance(SECOND);
    expect(h.sent).toHaveLength(1);

    h.live.add("run-a");
    await h.turn();
    await h.advance(FIRST);
    expect(h.sent.map((r) => r.ordinal)).toEqual([1, 1]);
  });

  it("After stop, everything is silent: no transmission is reached, and idle edges are no longer queued.", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();
    h.clock.stop();
    expect(h.pendingTimers()).toBe(0);
    await h.advance(FIRST);
    h.clock.sessionBusy();
    h.clock.sessionIdle();
    await h.advance(FIRST);
    expect(h.sent).toEqual([]);
  });

  it("Repeated idle edges do not reset the idle duration (queuing once is not a round)", async () => {
    const h = harness();
    h.live.add("run-a");
    h.open.set("run-a", { questions: [question("q1")], holes: [] });
    h.clock.sessionIdle();
    await h.advance(FIRST - MIN);
    h.clock.sessionIdle();
    await h.advance(MIN);
    expect(h.sent).toHaveLength(1);
  });
});
