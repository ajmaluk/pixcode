// ============================================================
// Failure Matrix · Lifecycle Rows (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md: B15–B19)
// ============================================================
// These lines require the real path of the run service: `service.resume` (B15) after the Stop set, not once in 20 minutes
// Successful stall notification (B16), backing off `service.cancel` (B17), in-flight host `service.close()` (B18),
// Write the final state line (B19) for other processes while flying. assembly is createFaultServiceHarness: true
// createDynamicWorkflowRunService + true governor + scaling clock, assertCommonInvariants from progress
// RunEvent view of payload restoration is broken.

import { describe, expect, it } from "vitest";
import type { RunEvent } from "@pixcode/dynamic-workflow";
import { startFakeProviderServer, type FaultProgram } from "./helpers/fake-provider-server.js";
import { AUTH_401, BUSY_3008, SERVE, always, healthy } from "./helpers/fault-programs.js";
import {
  FAULT_CELL_STALL_AFTER_MS,
  FAULT_CELL_TURNS,
  askNodes,
  assertCommonInvariants,
  createFaultServiceHarness,
  pause,
  statusCount,
  type FaultServiceHarness,
} from "./helpers/fault-matrix.js";
import {
  CELL_TIMEOUT_MS,
  POST_SETTLE_GRACE_MS,
  cellName,
  cells,
  type CellCoordinate,
} from "./helpers/fault-matrix-cells.js";
import { FAULT_MATRIX_SHAPES } from "./helpers/fault-matrix-scripts.js";

/** Poll for a condition until it is met or times out. */
async function waitFor(predicate: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await pause(20);
  }
}

function settledEvents(
  harness: FaultServiceHarness,
  runId: string,
): Extract<RunEvent, { type: "run-settled" }>[] {
  return harness
    .eventsOf(runId)
    .filter(
      (event): event is Extract<RunEvent, { type: "run-settled" }> => event.type === "run-settled",
    );
}

// ————————————————————————————————————————————————————————————————
// B15: Stop set to stop → server rollover health → resume completed
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B15 flip — provider resumes from breakpoint after stopping", () => {
  it.each(
    cells([{ shape: "W4" }], [{ shape: "S-phase" }]).map((cell) => [cellName(cell), cell] as const),
  )(
    "%s: the first segment stopped(provider); after the flip resume completes and a settled ask is not requested again",
    async (_name, cell: CellCoordinate) => {
      // First release K+1 requests (just let one sub-agent complete the process), and then always 401: when the first paragraph stops
      // There are both completed asks and aborted ones in the journal.
      const turns = FAULT_CELL_TURNS;
      const firstSegment: FaultProgram = (request) =>
        request.ordinal <= turns + 1 ? SERVE : AUTH_401;
      const server = await startFakeProviderServer({ program: firstSegment });
      const harness = createFaultServiceHarness({
        server,
        apiFormat: cell.apiFormat ?? "anthropic-messages",
      });
      try {
        const runId = await harness.submit(cell.shape);
        const first = await harness.settle(runId);
        await pause(POST_SETTLE_GRACE_MS);
        expect(first?.runStatus).toBe("stopped");
        expect(first?.stopReason).toBe("provider");
        const settledAt = harness.settledAt(runId);
        expect(settledAt).toBeDefined();
        assertCommonInvariants(
          {
            runId,
            settlement: { status: "stopped", reason: "provider" },
            events: harness.eventsOf(runId),
            statusEvents: harness.statusEvents,
            journal: harness.journal,
            settledAt: settledAt!,
          },
          { status: "stopped", stopReason: "provider", server },
        );
        const completedBefore = askNodes(harness.journal, runId).filter(
          (node) => node.status === "completed",
        ).length;
        const requestsBefore = server.requests.length;
        const asks = FAULT_MATRIX_SHAPES[cell.shape].asks;
        expect(completedBefore).toBeLessThan(asks);

        // Flip → resume.
        server.setProgram(healthy());
        // resume is an optional capability on the port; the service of this assembly always has it, and its absence means it is installed incorrectly.
        const resume = harness.service.resume;
        const resumed = await resume!(runId);
        expect(resumed).toMatchObject({ ok: true, runId });
        await waitFor(
          () => settledEvents(harness, runId).length >= 2,
          CELL_TIMEOUT_MS - 5_000,
          "second run-settled",
        );
        await pause(POST_SETTLE_GRACE_MS);
        const second = await harness.service.getTask(runId);
        expect(second?.runStatus).toBe("completed");
        const settled = settledEvents(harness, runId);
        expect(settled).toHaveLength(2);
        expect(settled[1]).toMatchObject({ status: "completed" });

        // The second paragraph only re-asks the unfinished ask: the completed ask is played back from the journal without a single request (Decision 13).
        const secondSegment = server.requests.length - requestsBefore;
        expect(secondSegment).toBe((asks - completedBefore) * (turns + 1));
        for (const node of askNodes(harness.journal, runId)) {
          expect(node.status).toBe("completed");
        }
        // The zero provider failed in the second section (the canceled ones before and after the settlement in the first section are the echoes of brothers being aborted, and do not count).
        const lateFailures = harness.statusEvents.filter(
          (event) =>
            event.type === "model_request_failed" &&
            event.reason !== "cancelled" &&
            Date.parse(event.timestamp) > settledAt!,
        );
        expect(lateFailures).toEqual([]);
      } finally {
        await harness.dispose();
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

// ————————————————————————————————————————————————————————————————
// B16: stall - continuous current limit, no success → exactly one run-stalled; completed after flipping
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B16 stall — no successful retry segment is notified exactly once", () => {
  it.each(cells([{ shape: "W4" }]).map((cell) => [cellName(cell), cell] as const))(
    "%s: one run-stalled (sinceMs >= window, reason rate_limited); after the flip it completes and no longer stalls",
    async (_name, cell: CellCoordinate) => {
      const server = await startFakeProviderServer({ program: always(BUSY_3008) });
      const harness = createFaultServiceHarness({
        server,
        apiFormat: cell.apiFormat ?? "anthropic-messages",
      });
      try {
        const runId = await harness.submit(cell.shape);
        const stalled = () =>
          harness.eventsOf(runId).filter((event) => event.type === "run-stalled");
        await waitFor(() => stalled().length >= 1, 10_000, "run-stalled");
        // Wait for another window: No second notification (one per stall segment).
        await pause(FAULT_CELL_STALL_AFTER_MS + 100);
        expect(stalled()).toHaveLength(1);
        const info = stalled()[0] as Extract<RunEvent, { type: "run-stalled" }>;
        expect(info.reason).toBe("rate_limited");
        expect(info.cap).toBeDefined();
        // sinceMs is the amount of driver clock (virtual milliseconds), ≥ virtual window; only "not less than the configured window" is nailed here.
        expect(info.sinceMs).toBeGreaterThan(0);
        // Never succeeded.
        expect(statusCount(harness.statusEvents, "model_request_completed")).toBe(0);
        expect(statusCount(harness.statusEvents, "model_retry_scheduled")).toBeGreaterThan(0);

        server.setProgram(healthy());
        const snapshot = await harness.settle(runId);
        await pause(POST_SETTLE_GRACE_MS);
        expect(snapshot?.runStatus).toBe("completed");
        expect(stalled()).toHaveLength(1);
        assertCommonInvariants(
          {
            runId,
            settlement: { status: "completed", artifact: undefined },
            events: harness.eventsOf(runId),
            statusEvents: harness.statusEvents,
            journal: harness.journal,
            settledAt: harness.settledAt(runId)!,
          },
          { status: "completed", server },
        );
      } finally {
        await harness.dispose();
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

// ————————————————————————————————————————————————————————————————
// B17: The user cancels during retreat → stopped(user), settle immediately, and zero requests thereafter
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B17 cancel — Cancel and stop immediately during retreat", () => {
  it.each(cells([{ shape: "W8" }]).map((cell) => [cellName(cell), cell] as const))(
    "%s: stopped(user); cancellation to settlement takes <= 1 s and there are zero requests after settlement",
    async (_name, cell: CellCoordinate) => {
      const server = await startFakeProviderServer({ program: always(BUSY_3008) });
      const harness = createFaultServiceHarness({
        server,
        apiFormat: cell.apiFormat ?? "anthropic-messages",
      });
      try {
        const runId = await harness.submit(cell.shape);
        await waitFor(
          () => statusCount(harness.statusEvents, "model_retry_scheduled") >= 1,
          10_000,
          "first retry_scheduled",
        );
        const cancelledAt = Date.now();
        expect(await harness.service.cancel(runId, "user")).toBe(true);
        const snapshot = await harness.settle(runId);
        const settledAt = harness.settledAt(runId);
        expect(settledAt).toBeDefined();
        expect(settledAt! - cancelledAt).toBeLessThanOrEqual(1_000);
        expect(snapshot?.runStatus).toBe("stopped");
        expect(snapshot?.stopReason).toBe("user");
        await pause(POST_SETTLE_GRACE_MS);
        assertCommonInvariants(
          {
            runId,
            settlement: { status: "stopped", reason: "user" },
            events: harness.eventsOf(runId),
            statusEvents: harness.statusEvents,
            journal: harness.journal,
            settledAt: settledAt!,
          },
          { status: "stopped", stopReason: "user", server },
        );
        expect(statusCount(harness.statusEvents, "model_request_completed")).toBe(0);
        // All backoff timers are revoked: wait for a while after settlement, and there are still zero requests.
        const after = server.requests.length;
        await pause(500);
        expect(server.requests.length).toBe(after);
      } finally {
        await harness.dispose();
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

// ————————————————————————————————————————————————————————————————
// B18: Host close → stopped(interrupted) while in flight; zero events after shutdown; new service resumes on the same journal
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B18 close — The host closes and stops its own run. It can continue running the next time it is activated.", () => {
  it.each(cells([{ shape: "W4" }]).map((cell) => [cellName(cell), cell] as const))(
    "%s: stopped(interrupted) is fully written before close resolves; no events follow; resume on the same journal completes",
    async (_name, cell: CellCoordinate) => {
      // Continuous throttling keeps run stable in flight (same as B17), close must therefore fall on a truly alive engine.
      const server = await startFakeProviderServer({ program: always(BUSY_3008) });
      const first = createFaultServiceHarness({
        server,
        apiFormat: cell.apiFormat ?? "anthropic-messages",
      });
      const journal = first.journal;
      let runId = "";
      try {
        runId = await first.submit(cell.shape);
        await waitFor(
          () => statusCount(first.statusEvents, "model_retry_scheduled") >= 1,
          10_000,
          "first retry_scheduled",
        );

        await first.service.close();

        // 1) The stroke of close parsing has already been written: the engine’s own finishRun tail is not filled by service.
        const snapshot = await first.service.getTask(runId);
        expect(snapshot?.runStatus).toBe("stopped");
        expect(snapshot?.stopReason).toBe("interrupted");
        expect(journal.getRun(runId)?.failure?.code).toBe("Interrupted");
        const settled = settledEvents(first, runId);
        expect(settled).toHaveLength(1);
        expect(settled[0]).toMatchObject({ status: "stopped", stopReason: "interrupted" });

        const settledAt = first.settledAt(runId);
        expect(settledAt).toBeDefined();
        // 2) Zero events and zero new requests after close. The server may receive the previously sent and
        // Canceled packets; the arrival count is not the start count, and it cannot be misjudged based on this and is still being retried.
        const eventsAtClose = first.runEvents.length;
        const requestsStartedAtClose = statusCount(first.statusEvents, "model_request_started");
        expect(requestsStartedAtClose).toBeGreaterThan(0);
        await pause(POST_SETTLE_GRACE_MS);
        expect(first.runEvents.length).toBe(eventsAtClose);
        expect(statusCount(first.statusEvents, "model_request_started")).toBe(
          requestsStartedAtClose,
        );
        // Wait until the observation window ends before checking late requests and cancellation echoes to avoid null-checking invariants before the message arrives.
        assertCommonInvariants(
          {
            runId,
            settlement: { status: "stopped", reason: "interrupted" },
            events: first.eventsOf(runId),
            statusEvents: first.statusEvents,
            journal,
            settledAt: settledAt!,
          },
          { status: "stopped", stopReason: "interrupted", server },
        );

        // The launch after shutdown is a wiring error, not a business rejection.
        await expect(first.service.resume!(runId)).rejects.toThrow(/service is closed/);
      } finally {
        await first.dispose();
      }

      // 3) Next activation: A **new** service resumes on the same journal and runs from the breakpoint.
      server.setProgram(healthy());
      const second = createFaultServiceHarness({
        server,
        apiFormat: cell.apiFormat ?? "anthropic-messages",
        journal,
      });
      try {
        const resume = second.service.resume;
        expect(await resume!(runId)).toMatchObject({ ok: true, runId });
        await waitFor(
          () => settledEvents(second, runId).length >= 1,
          CELL_TIMEOUT_MS - 5_000,
          "run-settled after resume",
        );
        await pause(POST_SETTLE_GRACE_MS);
        expect((await second.service.getTask(runId))?.runStatus).toBe("completed");
        // The continuation clears the Interrupted residue left by the shutdown: a line cannot be both completed and failed.
        const record = journal.getRun(runId);
        expect(record?.status).toBe("completed");
        expect(record?.failure).toBeUndefined();
        expect(record?.stopReason).toBeUndefined();
        for (const node of askNodes(journal, runId)) {
          expect(node.status).toBe("completed");
        }
      } finally {
        await second.dispose();
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

// ————————————————————————————————————————————————————————————————
// B19: Foreign final state line under live engine → does not generate final state snapshot; only true completion counts, line without stale failure
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B19 foreign row — Final rows written by other processes cannot overwhelm the living engine", () => {
  it.each(cells([{ shape: "W4" }]).map((cell) => [cellName(cell), cell] as const))(
    "%s: a foreign stopped(interrupted) does not produce run-settled; only a real completed does, and the row retains no failure",
    async (_name, cell: CellCoordinate) => {
      // Continuous throttling keeps the run stable in flight (same as B17/B18), so foreign writes must fall on the live engine.
      const server = await startFakeProviderServer({ program: always(BUSY_3008) });
      const harness = createFaultServiceHarness({
        server,
        apiFormat: cell.apiFormat ?? "anthropic-messages",
      });
      try {
        const runId = await harness.submit(cell.shape);
        await waitFor(
          () => statusCount(harness.statusEvents, "model_retry_scheduled") >= 1,
          10_000,
          "first retry_scheduled",
        );

        // The second example of orphan convergence: writing to the journal directly, without the registry of this process knowing anything about it.
        harness.journal.updateRunStatus(runId, "stopped", {
          stopReason: "interrupted",
          failure: { code: "Interrupted", message: "owning process exited" },
        });
        expect(harness.journal.getRun(runId)?.status).toBe("stopped");

        // The external write is not a settlement: it does not go through the engine, so no progress event is generated.
        await pause(POST_SETTLE_GRACE_MS);
        expect(settledEvents(harness, runId)).toHaveLength(0);
        expect(harness.settledAt(runId)).toBeUndefined();
        // The tracker still reads "running" - this is what causes it to continue polling instead of notifying the model that the run has ended.
        expect((await harness.service.getTask(runId))?.status).toBe("running");

        // The engine runs as usual and its own settlement overwrites that line.
        server.setProgram(healthy());
        const snapshot = await harness.settle(runId);
        await pause(POST_SETTLE_GRACE_MS);
        expect(snapshot?.runStatus).toBe("completed");
        const settled = settledEvents(harness, runId);
        expect(settled).toHaveLength(1);
        expect(settled[0]).toMatchObject({ status: "completed" });

        const record = harness.journal.getRun(runId);
        expect(record?.status).toBe("completed");
        // Stale failure does not coexist with products (the "clears a stale failure..." half of the journal contract on the true path).
        expect(record?.failure).toBeUndefined();
        expect(record?.stopReason).toBeUndefined();

        const settledAt = harness.settledAt(runId);
        expect(settledAt).toBeDefined();
        assertCommonInvariants(
          {
            runId,
            settlement: { status: "completed", artifact: undefined },
            events: harness.eventsOf(runId),
            statusEvents: harness.statusEvents,
            journal: harness.journal,
            settledAt: settledAt!,
          },
          { status: "completed", server },
        );
      } finally {
        await harness.dispose();
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});
