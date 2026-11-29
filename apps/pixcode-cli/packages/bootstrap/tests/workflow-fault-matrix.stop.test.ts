// ============================================================
// Failure matrix · Stop set rows (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md: B10–B13)
// ============================================================
// The common expectation for these lines is **stopped(provider)**: a deterministic model-side error causing the run to stop like cancel,
// The sibling sub-agent is immediately aborted and settled with the `providerStop` payload (the notification copy is its pure function).
// Corresponds to the terminal-states policy table: auth/quota/model_unavailable/invalid_request.

import type { ModelNetworkStatusEvent } from "@pixcode/contracts";
import type { FaultProgram, Verdict } from "./helpers/fake-provider-server.js";
import { WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE } from "@pixcode/adapters/model";
import { describe, expect, it } from "vitest";
import {
  startFakeProviderServer,
  type FakeProviderServer,
} from "./helpers/fake-provider-server.js";
import {
  AUTH_401,
  INVALID_REQUEST_3001,
  MODEL_NOT_FOUND_3006,
  QUOTA_1308,
  SERVE,
  UNKNOWN_1314,
  always,
  type StatusVerdict,
} from "./helpers/fault-programs.js";
import {
  FAULT_CELL_DEFAULT_CONCURRENCY,
  assertCommonInvariants,
  pause,
  runFaultCell,
  type FaultCellObservation,
} from "./helpers/fault-matrix.js";
import {
  CELL_TIMEOUT_MS,
  POST_SETTLE_GRACE_MS,
  cellName,
  cells,
  type CellCoordinate,
} from "./helpers/fault-matrix-cells.js";
import { FAULT_MODEL_ID, FAULT_PROVIDER_ID } from "./helpers/fault-provider-model.js";

/** The upper limit from the first Stop set response to the run settlement: the brother's abort must be immediate, not waiting for backoff. */
const STOP_LATENCY_MS = 2_000;

interface StopRow {
  id: string;
  title: string;
  verdict: StatusVerdict;
  kind: "auth" | "quota" | "model_unavailable" | "invalid_request";
  quick: CellCoordinate[];
  fullOnly: CellCoordinate[];
}

const STOP_ROWS: StopRow[] = [
  {
    id: "B10",
    title: "authentication failure 401/1006",
    verdict: AUTH_401,
    kind: "auth",
    quick: [{ shape: "W4" }, { shape: "W4", apiFormat: "openai-chat-completions" }],
    fullOnly: [{ shape: "W16" }],
  },
  {
    id: "B11",
    title: "five-hour usage limit 429/1308 (with Retry-After)",
    verdict: QUOTA_1308,
    kind: "quota",
    quick: [{ shape: "W4" }],
    fullOnly: [],
  },
  {
    id: "B12",
    title: "model not in plan 404/3006",
    verdict: MODEL_NOT_FOUND_3006,
    kind: "model_unavailable",
    quick: [{ shape: "W4" }],
    fullOnly: [],
  },
  {
    id: "B13",
    title: "invalid request 400/3001",
    verdict: INVALID_REQUEST_3001,
    kind: "invalid_request",
    quick: [{ shape: "W4" }],
    fullOnly: [],
  },
];

async function runCell(
  server: FakeProviderServer,
  cell: CellCoordinate,
): Promise<FaultCellObservation> {
  const observation = await runFaultCell({
    server,
    shape: cell.shape,
    apiFormat: cell.apiFormat ?? "anthropic-messages",
  });
  await pause(POST_SETTLE_GRACE_MS);
  return observation;
}

for (const row of STOP_ROWS) {
  describe(`fault matrix · ${row.id} always(${row.verdict.status}/${row.verdict.code}) — ${row.title}`, () => {
    it.each(cells(row.quick, row.fullOnly).map((cell) => [cellName(cell), cell] as const))(
      "%s: stopped(provider), providerStop payload complete, siblings aborted immediately, zero requests after stopping",
      async (_name, cell) => {
        const server = await startFakeProviderServer({ program: always(row.verdict) });
        try {
          const obs = await runCell(server, cell);
          assertCommonInvariants(obs, { status: "stopped", stopReason: "provider", server });

          // Checkout payload: ProviderStop + every field required for notification copy.
          expect(obs.settlement.status).toBe("stopped");
          if (obs.settlement.status !== "stopped") return;
          expect(obs.settlement.error?.code).toBe("ProviderStop");
          const details = obs.settlement.error?.providerStop;
          expect(details?.kind).toBe(row.kind);
          expect(details?.providerId).toBe(FAULT_PROVIDER_ID);
          expect(details?.modelId).toBe(FAULT_MODEL_ID);
          expect(details?.providerCode).toBe(row.verdict.code);
          expect(details?.subagent).toMatch(/^actor#/u);
          expect(details?.subagentName).toBeTruthy();
          expect(details?.rawMessage).toContain(row.verdict.message);
          if (row.kind === "quota") {
            // Retry-After: 120 → resetAt ≈ arrival time of the first 429 + 120 s.
            const firstAt = server.requests[0]?.at ?? 0;
            expect(details!.resetAt! - firstAt).toBeGreaterThanOrEqual(110_000);
            expect(details!.resetAt! - firstAt).toBeLessThanOrEqual(130_000);
          } else {
            expect(details?.resetAt).toBeUndefined();
          }

          // Journal says the same thing as event stream.
          const run = obs.journal.getRun(obs.runId);
          expect(run?.status).toBe("stopped");
          expect(run?.stopReason).toBe("provider");
          expect(run?.failure?.code).toBe("ProviderStop");
          const settled = obs.events.filter((event) => event.type === "run-settled");
          expect(settled).toHaveLength(1);
          expect(settled[0]).toMatchObject({ status: "stopped", stopReason: "provider" });

          // The brothers were immediately aborted: Stop set response number ≤ the current upper bound (the batch that arrived at the same time),
          // Instead of hitting each sub-agent once; from the first to settlement ≤ STOP_LATENCY_MS.
          const stopResponses = server.requests.filter(
            (entry) => entry.verdict.kind === "status" && entry.servedStatus === row.verdict.status,
          );
          expect(stopResponses.length).toBeGreaterThan(0);
          expect(stopResponses.length).toBeLessThanOrEqual(FAULT_CELL_DEFAULT_CONCURRENCY);
          expect(obs.settledAt - stopResponses[0]!.at).toBeLessThanOrEqual(STOP_LATENCY_MS);
          // None of the logical requests ever succeeded: the Stop set stopped on the first request.
          expect(server.requests.every((entry) => entry.verdict.kind === "status")).toBe(true);
          // Each Stop set response is reported as a non-retryable failure and is not retry_scheduled; aborted sibling
          // Report `reason:"cancelled"` (cancelled echo, without business code).
          const failed = obs.statusEvents.filter(
            (event): event is Extract<ModelNetworkStatusEvent, { type: "model_request_failed" }> =>
              event.type === "model_request_failed",
          );
          // The same flying brothers may have received the Stop set response but it was only seen by the runner after abort. At that time, it
          // The report is canceled - so the number of failures with business code ≥ 1 and ≤ the number of Stop set responses does not have to be equal.
          const providerFailed = failed.filter((event) => event.reason !== "cancelled");
          expect(providerFailed.length).toBeGreaterThan(0);
          expect(providerFailed.length).toBeLessThanOrEqual(stopResponses.length);
          expect(failed.every((event) => event.retryable === false)).toBe(true);
          expect(
            providerFailed.every((event) => event.providerErrorCode === row.verdict.code),
          ).toBe(true);
          expect(obs.statusEvents.some((event) => event.type === "model_retry_scheduled")).toBe(
            false,
          );
          expect(obs.governor.snapshot(obs.key)?.inFlight ?? 0).toBe(0);
          // The Stop set is not a concurrent signal: the bucket neither reduces the cap nor cools down, resume (after the quota is restored) the same model is admitted immediately,
          // Instead of waiting silently at the gate until the end of the quota window referred to by Retry-After.
          const snapshot = obs.governor.snapshot(obs.key);
          expect(snapshot?.cooldownUntil).toBeUndefined();
          expect(snapshot?.cap).toBe(snapshot?.initial);
          const resumed = obs.governor.tryAdmit("resumed-run", obs.key);
          expect(resumed).toBeDefined();
          resumed?.release();
        } finally {
          await server.close();
        }
      },
      CELL_TIMEOUT_MS,
    );
  });
}

// B14b (2026-10-19): The business code that the classifier does not recognize keeps failing. Originally infinite retries (decision 10), a deterministic server
// Rejection (1113 of 2026-10-16) makes run hang forever; now it stops when it appears continuously for the Nth time in the same request, kind other,
// Can Resume. B14 (success after several failures) is not affected: each request there does not reach N times.
describe(`fault matrix · B14b always(${UNKNOWN_1314.status}/${UNKNOWN_1314.code}) — stop when unknown business codes fail consecutively up to the limit`, () => {
  it(
    "W4: after in-turn retries reach the limit, stopped(provider), kind other, with business code and original message",
    async () => {
      const server = await startFakeProviderServer({ program: always(UNKNOWN_1314) });
      try {
        const obs = await runCell(server, { shape: "W4" });
        assertCommonInvariants(obs, { status: "stopped", stopReason: "provider", server });

        expect(obs.settlement.status).toBe("stopped");
        if (obs.settlement.status !== "stopped") return;
        expect(obs.settlement.error?.code).toBe("ProviderStop");
        const details = obs.settlement.error?.providerStop;
        expect(details?.kind).toBe("other");
        expect(details?.providerCode).toBe(UNKNOWN_1314.code);
        expect(details?.rawMessage).toContain(UNKNOWN_1314.message);
        expect(details?.resetAt).toBeUndefined();

        // Retry first: At least one request has been tried the maximum number of times, and retries have been scheduled during this period.
        expect(server.requests.length).toBeGreaterThanOrEqual(
          WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE,
        );
        expect(statusCountOf(obs, "model_retry_scheduled")).toBeGreaterThanOrEqual(
          WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE - 1,
        );
        // The stopped report cannot be retried and fails, and it carries this business code.
        const finalFailures = obs.statusEvents.filter(
          (event): event is Extract<ModelNetworkStatusEvent, { type: "model_request_failed" }> =>
            event.type === "model_request_failed" &&
            event.retryable === false &&
            event.reason !== "cancelled",
        );
        expect(finalFailures.length).toBeGreaterThan(0);
        expect(finalFailures.every((event) => event.providerErrorCode === UNKNOWN_1314.code)).toBe(
          true,
        );
        expect(obs.journal.getRun(obs.runId)?.stopReason).toBe("provider");
      } finally {
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

// B14c / B14d (MR !3072 review CR-02): The number of unknown business codes that appear **continuously** is counted, not the number of attempts. network error caught in
// The counting starts from zero in the middle, so the following two mixing sequences should not stop, and the run will be completed as usual. W1 has only one sub-agent, and the arrival sequence number is the first one
// The requested attempt sequence number.
const RESET: Verdict = { kind: "reset" };
const MIXED_ROWS: { id: string; title: string; program: FaultProgram; unknownCount: number }[] = [
  {
    id: "B14c",
    title: "unknown business code after nine network errors",
    program: ({ ordinal }) =>
      ordinal < WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE
        ? RESET
        : ordinal === WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE
          ? UNKNOWN_1314
          : SERVE,
    unknownCount: 1,
  },
  {
    id: "B14d",
    title: "unknown business codes alternating with network errors",
    program: ({ ordinal }) =>
      ordinal > 2 * WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE
        ? SERVE
        : ordinal % 2 === 1
          ? UNKNOWN_1314
          : RESET,
    unknownCount: WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE,
  },
];

for (const row of MIXED_ROWS) {
  describe(`fault matrix · ${row.id} ${row.title} — non-consecutive unknown business codes do not stop`, () => {
    it(
      "W1: completed after in-turn retries",
      async () => {
        const server = await startFakeProviderServer({ program: row.program });
        try {
          const obs = await runCell(server, { shape: "W1" });
          assertCommonInvariants(obs, { status: "completed", server });
          const unknown = server.requests.filter(
            (entry) => entry.verdict.kind === "status" && entry.verdict.code === UNKNOWN_1314.code,
          );
          expect(unknown).toHaveLength(row.unknownCount);
          // The first request has been tried at least N times (the number of attempts will not stop until the upper limit is reached).
          expect(server.requests.length).toBeGreaterThan(
            WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE,
          );
        } finally {
          await server.close();
        }
      },
      CELL_TIMEOUT_MS,
    );
  });
}

function statusCountOf(obs: FaultCellObservation, type: ModelNetworkStatusEvent["type"]): number {
  return obs.statusEvents.filter((event) => event.type === type).length;
}
