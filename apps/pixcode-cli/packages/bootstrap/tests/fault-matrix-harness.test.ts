// ============================================================
// Self-certification of fault matrix assembly (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Verification")
// ============================================================
// The matrix grid itself lives in workflow-fault-matrix.*.test.ts; only three things are nailed here:
//   1. All eight script shapes can be compiled correctly (the asks count of the shape table is consistent with the site table);
//   2. Driver-level assembly runs through B1 healthy @ W2: completed, number of requests = 2 × (K + 1), gate and clock are connected;
//   3. Run service-level assembly through the same grid: use submit / waitForTask, and the observation surface is the same shape.

import { describe, expect, it } from "vitest";
import { collectSites, createWorkflowProgram } from "@pixcode/dynamic-workflow";
import { startFakeProviderServer } from "./helpers/fake-provider-server.js";
import { healthy } from "./helpers/fault-programs.js";
import {
  FAULT_CELL_TURNS,
  assertCommonInvariants,
  createFaultServiceHarness,
  pause,
  runFaultCell,
  statusCount,
} from "./helpers/fault-matrix.js";
import { FAULT_MATRIX_SHAPES, FAULT_MATRIX_SHAPE_IDS } from "./helpers/fault-matrix-scripts.js";

describe("fault matrix harness — script shape", () => {
  it.each(FAULT_MATRIX_SHAPE_IDS)("%s passes real compilation and the ask-site count matches the shape table", (shape) => {
    const spec = FAULT_MATRIX_SHAPES[shape];
    const program = createWorkflowProgram(spec.script);
    const table = collectSites(program);
    // Each site only appears once in the script (ask in the map callback is one site and multiple instances), so the number of sites
    // It is not equal to the number of instances; here only pin "at least one ask site, and the number of instances of the shape table ≥ the number of sites".
    expect(table.asks.length).toBeGreaterThan(0);
    expect(spec.asks).toBeGreaterThanOrEqual(table.asks.length);
  });
});

describe("fault matrix harness — B1 healthy @ W2", () => {
  it(
    "driver level: completed, request count = logical request count, gate and clock wired",
    async () => {
      const server = await startFakeProviderServer({ program: healthy() });
      try {
        const cell = await runFaultCell({
          server,
          shape: "W2",
          apiFormat: "anthropic-messages",
        });
        await pause(200);
        assertCommonInvariants(cell, { status: "completed", server });
        expect(cell.logicalRequests).toBe(2 * (FAULT_CELL_TURNS + 1));
        expect(server.requests.length).toBe(cell.logicalRequests);
        expect(statusCount(cell.statusEvents, "model_request_completed")).toBe(cell.logicalRequests);
        expect(statusCount(cell.statusEvents, "model_request_failed")).toBe(0);
        // The gate is really in charge: the governor has seen this key (bucket built).
        expect(cell.governor.snapshot(cell.key)).toBeDefined();
        expect(cell.governor.snapshot(cell.key)?.inFlight).toBe(0);
      } finally {
        await server.close();
      }
    },
    30_000,
  );

  it(
    "run service level: the same cell goes through real submit / waitForTask with the same observable shape",
    async () => {
      const server = await startFakeProviderServer({ program: healthy() });
      const harness = createFaultServiceHarness({ server, apiFormat: "anthropic-messages" });
      try {
        const runId = await harness.submit("W2");
        const snapshot = await harness.settle(runId);
        await pause(200);
        expect(snapshot?.status).toBe("completed");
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
        expect(server.requests.length).toBe(2 * (FAULT_CELL_TURNS + 1));
        expect(harness.eventsOf(runId).some((event) => event.type === "run-settled")).toBe(true);
      } finally {
        await harness.dispose();
        await server.close();
      }
    },
    30_000,
  );
});
