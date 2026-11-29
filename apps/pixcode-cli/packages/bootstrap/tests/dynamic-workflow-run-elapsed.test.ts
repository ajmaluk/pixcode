/**
 * lineage The sum of activity durations (the "time" grid of the completion card,
 * docs/dynamic-workflow/transcript-and-notifications.md "How long it took").
 *
 * Defects of regression: The duration was only counted as "the lifetime of the process that resolved it", so a process that ran for four hours and was revised once
 * run reports a few seconds on the completion card - resume and revision each restart the in-process clock, and most of that time is cache replay.
 */

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import type { JournalStorePort, RunRecord } from "@pixcode/dynamic-workflow";
import type { DwfRunLifeSpan } from "@pixcode/adapters/storage";
import { runLineageActiveMs } from "../src/app/dynamic-workflow-run-elapsed.js";
import { resolveDynamicWorkflowJournalStore } from "../src/app/dynamic-workflow-run-journal.js";

/** Only implement the two that are read: one to read the world and one to read the lineage pointer. No other methods should be touched by this summation. */
function fakeJournal(input: {
  lives: Record<string, DwfRunLifeSpan[]>;
  resumedFrom?: Record<string, string>;
  omitLifeSpans?: boolean;
}): JournalStorePort & { calls: string[] } {
  const calls: string[] = [];
  const base = {
    calls,
    getRun(runId: string): RunRecord | undefined {
      if (input.lives[runId] === undefined && input.resumedFrom?.[runId] === undefined) {
        return undefined;
      }
      const resumedFrom = input.resumedFrom?.[runId];
      return {
        runId,
        caps: { maxConcurrency: 4 },
        spentTokens: 0,
        status: "completed",
        ...(resumedFrom === undefined ? {} : { resumedFrom }),
      } satisfies RunRecord;
    },
  } as unknown as JournalStorePort & { calls: string[] };
  if (input.omitLifeSpans === true) return base;
  return Object.assign(base, {
    listRunLifeSpans(runId: string): DwfRunLifeSpan[] {
      calls.push(runId);
      return input.lives[runId] ?? [];
    },
  });
}

const HOUR = 3_600_000;

describe("runLineageActiveMs", () => {
  it("Single life run: It is the wall clock of that life", () => {
    const journal = fakeJournal({ lives: { a: [{ startedAt: 1_000, lastActivityAt: 61_000 }] } });

    expect(runLineageActiveMs(journal, "a")).toBe(60_000);
  });

  it("Multi-life run (resume): life after life is added up, and the dead time between lives is not counted.", () => {
    const journal = fakeJournal({
      lives: {
        a: [
          { startedAt: 0, lastActivityAt: HOUR },
          // Resume will not be resumed until after the weekend and will be completed in two minutes.
          { startedAt: 200 * HOUR, lastActivityAt: 200 * HOUR + 120_000 },
        ],
      },
    });

    expect(runLineageActiveMs(journal, "a")).toBe(HOUR + 120_000);
  });

  it("Revision chain: trace back along resumedFrom, and each life of the predecessor is counted.", () => {
    // c revised from b, b revised from a: A third edition of the same work in the eyes of the user.
    const journal = fakeJournal({
      lives: {
        a: [{ startedAt: 0, lastActivityAt: 4 * HOUR }],
        b: [{ startedAt: 10 * HOUR, lastActivityAt: 10 * HOUR + HOUR }],
        // This revised life is almost entirely a cached replay - 12 seconds.
        c: [{ startedAt: 20 * HOUR, lastActivityAt: 20 * HOUR + 12_000 }],
      },
      resumedFrom: { c: "b", b: "a" },
    });

    expect(runLineageActiveMs(journal, "c")).toBe(4 * HOUR + HOUR + 12_000);
    // The predecessor's own card is not affected: it only reports to itself.
    expect(runLineageActiveMs(journal, "b")).toBe(4 * HOUR + HOUR);
    expect(runLineageActiveMs(journal, "a")).toBe(4 * HOUR);
  });

  it("The reading surface is not present (the engine's memory journal): undefined, allowing the caller to return to this world", () => {
    const journal = fakeJournal({
      lives: { a: [{ startedAt: 0, lastActivityAt: HOUR }] },
      omitLifeSpans: true,
    });

    expect(runLineageActiveMs(journal, "a")).toBeUndefined();
  });

  it("None (old run / lines cleaned): undefined, not 0", () => {
    const journal = fakeJournal({ lives: {} });

    expect(runLineageActiveMs(journal, "a")).toBeUndefined();
    // But there is indeed a time when the time period is less than 1 millisecond and the time is 0 - and "cannot tell" are two different things.
    expect(
      runLineageActiveMs(fakeJournal({ lives: { a: [{ startedAt: 5, lastActivityAt: 5 }] } }), "a"),
    ).toBe(0);
  });

  it("The predecessor line has been cleared: the current run is still counted, and the chain will naturally stop at the jump that cannot be read.", () => {
    const journal = fakeJournal({
      lives: { c: [{ startedAt: 0, lastActivityAt: 12_000 }] },
      resumedFrom: { c: "gone" },
    });

    expect(runLineageActiveMs(journal, "c")).toBe(12_000);
  });

  it("The wall clock's backward life is clamped to 0 and does not subtract time from other lives.", () => {
    const journal = fakeJournal({
      lives: {
        a: [
          { startedAt: 1_000, lastActivityAt: 500 },
          { startedAt: 10_000, lastActivityAt: 70_000 },
        ],
      },
    });

    expect(runLineageActiveMs(journal, "a")).toBe(60_000);
  });

  it("Self-referential and looped resumedFrom will not be transferred out, each run can only be read once", () => {
    const selfRef = fakeJournal({
      lives: { a: [{ startedAt: 0, lastActivityAt: 1_000 }] },
      resumedFrom: { a: "a" },
    });
    expect(runLineageActiveMs(selfRef, "a")).toBe(1_000);
    expect(selfRef.calls).toEqual(["a"]);

    const cycle = fakeJournal({
      lives: {
        a: [{ startedAt: 0, lastActivityAt: 1_000 }],
        b: [{ startedAt: 0, lastActivityAt: 2_000 }],
      },
      resumedFrom: { a: "b", b: "a" },
    });
    expect(runLineageActiveMs(cycle, "a")).toBe(3_000);
    expect(cycle.calls).toEqual(["a", "b"]);
  });

  it("The long chain stops at the upper limit of the number of hops (one reading time should not scan any number of lines)", () => {
    const lives: Record<string, DwfRunLifeSpan[]> = {};
    const resumedFrom: Record<string, string> = {};
    // 200-hop chain: capped at 64, so summed up to hop 64.
    for (let index = 0; index < 200; index += 1) {
      lives[`r${index}`] = [{ startedAt: 0, lastActivityAt: 1_000 }];
      resumedFrom[`r${index}`] = `r${index + 1}`;
    }
    const journal = fakeJournal({ lives, resumedFrom });

    expect(runLineageActiveMs(journal, "r0")).toBe(64_000);
    expect(journal.calls).toHaveLength(64);
  });
});

/**
 * The tripwire of the production wiring (complementary to the single test above this document): take the real sqlite session store, that is, the production line
 * `resolveDynamicWorkflowJournalStore` path.
 *
 * The reading surface is **capability detected** (it is not on the engine's `JournalStorePort`), so once the method name or signature drifts,
 * There will be no compilation errors - only the duration will be silently returned to "this life", that is, the bug that was fixed will be returned.
 *
 * The time is called `Date.now()` by `appendEvent`, so only `Date` is false here (the timer is not moved: the store may schedule it by itself),
 * Let a run that "runs for one hour → is interrupted by restart → resumes after two days → completes after two minutes" is completely determined in milliseconds.
 */
describe("runLineageActiveMs — against the real sqlite journal", () => {
  const CAPS = { maxConcurrency: 4 };
  const T0 = Date.UTC(2026, 8, 18, 9, 0, 0);

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Append an event at a given moment. */
  function appendAt(
    journal: JournalStorePort,
    runId: string,
    at: number,
    event: "start" | "log" | "settle",
  ): void {
    vi.setSystemTime(at);
    journal.appendEvent(
      runId,
      event === "start"
        ? { type: "run-started", runId, caps: CAPS }
        : event === "log"
          ? { type: "log", message: "working" }
          : { type: "run-settled", status: "completed" },
    );
  }

  it("Multiple lifetimes + revision chain: The sum on the real library only counts the living periods", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-elapsed-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    try {
      const journal = resolveDynamicWorkflowJournalStore(store as never);
      expect(journal).toBeDefined();
      vi.useFakeTimers({ toFake: ["Date"] });

      // Precursor: The process dies after running for one hour in the first life (without run-settled), resumes after two days, and completes after two minutes.
      journal!.createRun({ runId: "dwfrun-pred", caps: CAPS, spentTokens: 0, status: "running" });
      appendAt(journal!, "dwfrun-pred", T0, "start");
      appendAt(journal!, "dwfrun-pred", T0 + 3_600_000, "log");
      appendAt(journal!, "dwfrun-pred", T0 + 48 * 3_600_000, "start");
      appendAt(journal!, "dwfrun-pred", T0 + 48 * 3_600_000 + 120_000, "settle");

      // Revision: New runId, resumedFrom points to predecessor, this time 12 seconds (almost all cached replay).
      journal!.createRun({
        runId: "dwfrun-amended",
        caps: CAPS,
        spentTokens: 0,
        status: "running",
        resumedFrom: "dwfrun-pred",
      });
      appendAt(journal!, "dwfrun-amended", T0 + 72 * 3_600_000, "start");
      appendAt(journal!, "dwfrun-amended", T0 + 72 * 3_600_000 + 12_000, "settle");

      // Precursor self: one hour + two minutes (not counting the 47 hours of dead time between lifetimes).
      expect(runLineageActiveMs(journal!, "dwfrun-pred")).toBe(3_600_000 + 120_000);
      // Revision: Entire lineage. Fixed bugs will be reported here as 12_000.
      expect(runLineageActiveMs(journal!, "dwfrun-amended")).toBe(3_600_000 + 120_000 + 12_000);
    } finally {
      vi.useRealTimers();
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });
});
