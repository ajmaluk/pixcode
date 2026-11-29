/**
 * Unit test for session silent ledger (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
 * "What is imported" line of "Amend-resume").
 *
 * What is being tested is a bounded wait: the replaced predecessor has just been abort, and its turn may still be missing the last few messages; amend is only for
 * **already written** is a continuation of the conversation on the fly ask. Clock injection, so there's not really a millisecond of sleep here.
 */

import { describe, expect, it } from "vitest";
import {
  AMEND_TRANSCRIPT_QUIESCE_MS,
  createActorSessionQuiescence,
  releaseActorSessions,
} from "../src/app/workflow-driver-quiescence.js";

/** Manual clock: Write down the scheduled alarm and test yourself to determine if it goes off. */
function manualSchedule(): {
  clock: { schedule: (callback: () => void, delayMs: number) => () => void };
  /** All alarm clock delays that have not been canceled or triggered. */
  pending: () => number[];
  /** Trigger all scheduled alarms (simulating "it's time"). */
  fire: () => void;
} {
  const alarms = new Map<number, { callback: () => void; delayMs: number }>();
  let next = 0;
  return {
    clock: {
      schedule(callback, delayMs) {
        const id = next++;
        alarms.set(id, { callback, delayMs });
        return () => alarms.delete(id);
      },
    },
    pending: () => [...alarms.values()].map((alarm) => alarm.delayMs),
    fire: () => {
      // Snapshot first and then trigger: the callback will change the alarms (cancel the alarm clock), and changing while traversing is undefined behavior.
      const firing = [...alarms.values()];
      alarms.clear();
      for (const alarm of firing) alarm.callback();
    },
  };
}

/** A turn ending chain that can be tested to determine when to land. */
function deferredTurn(): { promise: Promise<void>; settle: () => void } {
  let settle!: () => void;
  const promise = new Promise<void>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

describe("createActorSessionQuiescence", () => {
  it("Sessions that are not in flight are immediately silenced (no alarm clock is scheduled)", async () => {
    const timer = manualSchedule();
    const ledger = createActorSessionQuiescence({ clock: timer.clock });
    ledger.noteDisposed("sess-a", undefined);
    ledger.noteDisposed("sess-b", undefined);

    expect(await ledger.quietSessions()).toEqual(new Set(["sess-a", "sess-b"]));
    expect(timer.pending()).toEqual([]);
  });

  it("A turn that lands within the upper boundary is counted as silent and the alarm clock is removed.", async () => {
    const timer = manualSchedule();
    const ledger = createActorSessionQuiescence({ clock: timer.clock });
    const turn = deferredTurn();
    ledger.noteDisposed("sess-a", turn.promise);

    const asked = ledger.quietSessions();
    expect(timer.pending()).toEqual([AMEND_TRANSCRIPT_QUIESCE_MS]);
    turn.settle();
    expect(await asked).toEqual(new Set(["sess-a"]));
    // The alarm must be dismissed: a setTimeout that has not yet sounded will drag the CLI exit to the upper limit.
    expect(timer.pending()).toEqual([]);
  });

  // Turn closing chain reject is also considered silent: success or failure has nothing to do with "whether this session is still written or not".
  it("The landing method is reject, which is also considered silent.", async () => {
    const timer = manualSchedule();
    const ledger = createActorSessionQuiescence({ clock: timer.clock });
    ledger.noteDisposed("sess-a", Promise.reject(new Error("turn blew up")));

    expect(await ledger.quietSessions()).toEqual(new Set(["sess-a"]));
  });

  // A session that has not landed at this point is not treated as a silent continuation - it just doesn't get inFlight (the behavior before this feature).
  it("Not yet reached the point → No silence, the rest of the conversation will be silent as usual", async () => {
    const timer = manualSchedule();
    const ledger = createActorSessionQuiescence({ clock: timer.clock });
    const slow = deferredTurn();
    const quick = deferredTurn();
    ledger.noteDisposed("sess-slow", slow.promise);
    ledger.noteDisposed("sess-quick", quick.promise);
    ledger.noteDisposed("sess-idle", undefined);

    const asked = ledger.quietSessions();
    quick.settle();
    timer.fire();

    expect(await asked).toEqual(new Set(["sess-quick", "sess-idle"]));
  });

  // What is handed over is a snapshot: sessions that are launched after the point are not allowed to increase the size of the collection behind the caller's back.
  it("The surrendered collection will not grow larger after subsequent landings.", async () => {
    const timer = manualSchedule();
    const ledger = createActorSessionQuiescence({ clock: timer.clock });
    const slow = deferredTurn();
    ledger.noteDisposed("sess-slow", slow.promise);

    const asked = ledger.quietSessions();
    timer.fire();
    const quiet = await asked;
    expect(quiet).toEqual(new Set());

    slow.settle();
    await Promise.resolve();
    expect(quiet).toEqual(new Set());
  });

  it("Can be asked repeatedly (there is no other reader except amend, but the ledger will not be invalidated by one inquiry)", async () => {
    const timer = manualSchedule();
    const ledger = createActorSessionQuiescence({ clock: timer.clock });
    ledger.noteDisposed("sess-a", undefined);

    expect(await ledger.quietSessions()).toEqual(new Set(["sess-a"]));
    expect(await ledger.quietSessions()).toEqual(new Set(["sess-a"]));
  });
});

it("owner drain waits beyond actor turn for resource cleanup and propagates failure", async () => {
  const ledger = createActorSessionQuiescence();
  const turn = deferredTurn();
  const cleanup = deferredTurn();
  let entered = false;
  const release = releaseActorSessions(
    {} as never,
    [
      {
        sessionId: "closing-actor",
        turn: turn.promise,
        modelActivity: { unsubscribe() {} },
        runtime: {
          beginShutdown() {},
          closeOwnedWork: async () => {},
          close: async () => {
            await turn.promise;
            entered = true;
            await cleanup.promise;
            throw new Error("actor cleanup failed");
          },
        },
      },
    ] as never,
    ledger,
  );
  let drained = false;
  const drain = ledger.drain().then(() => {
    drained = true;
  });
  const failed = expect(drain).rejects.toThrow("actor cleanup failed");
  turn.settle();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  expect(entered).toBe(true);
  expect(drained).toBe(false);
  cleanup.settle();
  await failed;
  await expect(release).rejects.toThrow("actor cleanup failed");
});

it("retries the owned actor resource without replaying its completed turn", async () => {
  const ledger = createActorSessionQuiescence();
  let attempts = 0;
  const close = async () => {
    if (++attempts === 1) throw new Error("temporary browser failure");
  };
  const released = releaseActorSessions(
    {} as never,
    [
      {
        sessionId: "retry",
        modelActivity: { unsubscribe() {} },
        runtime: { beginShutdown() {}, close },
      },
    ] as never,
    ledger,
  );
  await expect(released).rejects.toThrow("temporary browser failure");
  await expect(ledger.drain()).resolves.toBeUndefined();
  await ledger.drain();
  expect(attempts).toBe(2);
});
