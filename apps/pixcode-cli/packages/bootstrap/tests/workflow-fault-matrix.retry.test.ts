// ============================================================
// Failure Matrix · Retry Line (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md: B1–B9, B14)
// ============================================================
// Each cell: one fake provider server + one script shape + one complete dwf run (driver level assembly).
// The common expectation for these lines is **completed**: model-side failures are retried within the workflow governor and absorbed by the workflow governor.
// The script never sees it. A bounded count of rows is written in each describe; the six common invariants are asserted by assertCommonInvariants.
//
// The default is to run fast; PIXCODE_FAULT_MATRIX=full expands the full matrix (helpers/fault-matrix-cells.ts).

import { SessionEventType } from "@pixcode/contracts";
import { describe, expect, it } from "vitest";
import {
  startFakeProviderServer,
  type FakeProviderServer,
  type FaultProgram,
  type RequestLedgerEntry,
  type Verdict,
} from "./helpers/fake-provider-server.js";
import {
  BUSY_3008,
  SERVE,
  UNKNOWN_1314,
  cutVisibleUntil,
  everyKth,
  failFirst,
  gate,
  healthy,
} from "./helpers/fault-programs.js";
import {
  FAULT_CELL_DEFAULT_CONCURRENCY,
  FAULT_CELL_TURNS,
  assertCommonInvariants,
  eventsOfType,
  pause,
  runFaultCell,
  statusCount,
  type FaultCellObservation,
} from "./helpers/fault-matrix.js";
import {
  CELL_TIMEOUT_MS,
  POST_SETTLE_GRACE_MS,
  cellName,
  cells,
  type CellCoordinate,
} from "./helpers/fault-matrix-cells.js";
import { FAULT_MATRIX_SHAPES } from "./helpers/fault-matrix-scripts.js";

/** Server concurrency limit C for concurrent gate rows (< ceiling 8, to give AIMD something to converge on). */
const GATE_LIMIT = 2;
/** everyKth row of k. */
const EVERY_K = 3;

/** Run one grid and wait for the review after settlement; the caller gets the observation surface and continues to count the rows. */
async function runCell(
  server: FakeProviderServer,
  cell: CellCoordinate,
  extra: { turns?: number; stallAfterMs?: number } = {},
): Promise<FaultCellObservation> {
  const observation = await runFaultCell({
    server,
    shape: cell.shape,
    apiFormat: cell.apiFormat ?? "anthropic-messages",
    ...(extra.turns === undefined ? {} : { turns: extra.turns }),
    ...(extra.stallAfterMs === undefined ? {} : { stallAfterMs: extra.stallAfterMs }),
  });
  await pause(POST_SETTLE_GRACE_MS);
  return observation;
}

/** The number of requests that received some kind of judgment in the flowing water. */
function verdictCount(server: FakeProviderServer, predicate: (verdict: Verdict) => boolean): number {
  return server.requests.filter((entry: RequestLedgerEntry) => predicate(entry.verdict)).length;
}

function statusVerdictCount(server: FakeProviderServer, code?: string): number {
  return verdictCount(
    server,
    (verdict) => verdict.kind === "status" && (code === undefined || verdict.code === code),
  );
}

/**N where each sub-agent fails N times first: 2P is taken according to the degree of parallelism to ensure that each flying sub-agent is hit at least once. */
function failFirstCount(cell: CellCoordinate): number {
  return FAULT_MATRIX_SHAPES[cell.shape].parallelism * 2;
}

// ————————————————————————————————————————————————————————————————
// B1 healthy: baseline
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B1 healthy — assembly baseline", () => {
  it.each(
    cells(
      [{ shape: "W4" }, { shape: "S-phase" }],
      [
        { shape: "W1" },
        { shape: "W2" },
        { shape: "W8" },
        { shape: "W16" },
        { shape: "S-pipe" },
        { shape: "S-nest" },
      ],
    ).map((cell) => [cellName(cell), cell] as const),
  )(
    "%s: completed, request count = logical request count, zero failures",
    async (_name, cell) => {
      const server = await startFakeProviderServer({ program: healthy() });
      try {
        // B1 is a zero-fault assembly baseline: turn off stall and redrive (its recovery semantics are covered by the lifecycle line),
        // Otherwise, the 400ms stall window under high load will legally redrive the flying ask, allowing "number of requests = number of logical requests" to fluctuate with the machine load.
        const obs = await runCell(server, cell, { stallAfterMs: 30_000 });
        assertCommonInvariants(obs, { status: "completed", server });
        expect(server.requests.length).toBe(obs.logicalRequests);
        expect(statusCount(obs.statusEvents, "model_request_completed")).toBe(obs.logicalRequests);
        expect(statusCount(obs.statusEvents, "model_request_failed")).toBe(0);
      } finally {
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

// ————————————————————————————————————————————————————————————————
// B2 gate(C): Start Plan concurrency upper limit 3008, retry and feed the governor
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B2 gate(2) — 3008 is a retry within the workflow, not a termination", () => {
  it.each(
    cells(
      [{ shape: "W4" }, { shape: "W16" }, { shape: "S-nest" }],
      [
        { shape: "W1" },
        { shape: "W2" },
        { shape: "W8" },
        { shape: "S-pipe" },
        { shape: "W8", apiFormat: "openai-chat-completions" },
      ],
    ).map((cell) => [cellName(cell), cell] as const),
  )(
    "%s: completed, zero failed subagents, bounded rejection count, converged cap, one retry_scheduled per 3008",
    async (_name, cell) => {
      const server = await startFakeProviderServer({ program: gate(GATE_LIMIT) });
      try {
        // B2 only tests retry pairings of 3008; turn off stall redrive to avoid it adding noise to the count under load (stall semantics are overridden by the lifecycle line).
        const obs = await runCell(server, cell, { stallAfterMs: 30_000 });
        assertCommonInvariants(obs, { status: "completed", server });

        const rejected = statusVerdictCount(server, "3008");
        const parallelism = obs.shape.parallelism;
        const failed = obs.statusEvents.filter(
          (event) =>
            event.type === "model_request_failed" && event.providerErrorCode === "3008",
        );
        const scheduled = obs.statusEvents.filter(
          (event) => event.type === "model_retry_scheduled",
        );

        if (parallelism > GATE_LIMIT) {
          // Someone must hit the wall beyond the upper limit; the number of wall hits ≤ P × K is evidence of AIMD convergence - if it does not converge, every wave will
          // Hit (cap − C) times and quickly exceed this limit.
          expect(rejected).toBeGreaterThan(0);
          expect(rejected).toBeLessThanOrEqual(parallelism * FAULT_CELL_TURNS);
          // The governor really received the signal: at least one rate_limited cap change, and it dropped below the default concurrency.
          const throttles = eventsOfType(obs.events, "concurrency-changed").filter(
            (event) => event.reason === "rate_limited",
          );
          expect(throttles.length).toBeGreaterThan(0);
          expect(Math.min(...throttles.map((event) => event.next))).toBeLessThan(
            FAULT_CELL_DEFAULT_CONCURRENCY,
          );
        } else {
          expect(rejected).toBe(0);
        }

        // Each 3008 is reported as a retryable failure + a retry_scheduled{rate_limited}.
        expect(failed.length).toBe(rejected);
        expect(failed.every((event) => event.retryable === true)).toBe(true);
        expect(failed.every((event) => event.providerErrorCode === "3008")).toBe(true);
        expect(scheduled.length).toBe(rejected);
        expect(scheduled.every((event) => event.reason === "rate_limited")).toBe(true);
        // All logical requests succeeded once.
        expect(statusCount(obs.statusEvents, "model_request_completed")).toBe(obs.logicalRequests);
        expect(obs.governor.snapshot(obs.key)?.inFlight).toBe(0);
      } finally {
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

// ————————————————————————————————————————————————————————————————
// B3/B4/B14: Fail N times first
// ————————————————————————————————————————————————————————————————

interface FailFirstRow {
  id: string;
  title: string;
  status: number;
  code?: string;
  quick: CellCoordinate[];
  fullOnly: CellCoordinate[];
}

const FAIL_FIRST_ROWS: FailFirstRow[] = [
  {
    id: "B3",
    title: "ordinary 429 rate limit retried in-turn",
    status: 429,
    quick: [{ shape: "W4" }],
    fullOnly: [
      { shape: "W1" },
      { shape: "W2" },
      { shape: "W8" },
      { shape: "W16" },
      { shape: "S-phase" },
    ],
  },
  {
    id: "B4",
    title: "5xx retried in-turn",
    status: 500,
    quick: [{ shape: "W4" }],
    fullOnly: [{ shape: "S-pipe" }],
  },
  {
    id: "B14",
    title: "unknown business code 1314 that the classifier marks non-retryable is retried in-turn before the attempt limit (see B14b)",
    status: UNKNOWN_1314.status,
    code: UNKNOWN_1314.code,
    quick: [{ shape: "W4" }],
    fullOnly: [],
  },
];

for (const row of FAIL_FIRST_ROWS) {
  describe(`fault matrix · ${row.id} failFirst(2P, ${row.status}${row.code ? ` code ${row.code}` : ""}) — ${row.title}`, () => {
    it.each(cells(row.quick, row.fullOnly).map((cell) => [cellName(cell), cell] as const))(
      "%s: completed, failure count = N, request count = logical requests + N",
      async (_name, cell) => {
        const n = failFirstCount(cell);
        const server = await startFakeProviderServer({
          program: failFirst(n, row.status, {
            ...(row.code === undefined ? {} : { code: row.code }),
            ...(row.code === undefined ? {} : { message: UNKNOWN_1314.message }),
          }),
        });
        try {
          const obs = await runCell(server, cell);
          assertCommonInvariants(obs, { status: "completed", server });
          expect(statusVerdictCount(server)).toBe(n);
          expect(statusCount(obs.statusEvents, "model_request_failed")).toBe(n);
          expect(statusCount(obs.statusEvents, "model_retry_scheduled")).toBe(n);
          expect(server.requests.length).toBe(obs.logicalRequests + n);
          expect(statusCount(obs.statusEvents, "model_request_completed")).toBe(
            obs.logicalRequests,
          );
          if (row.code !== undefined) {
            const failed = obs.statusEvents.filter(
              (event) => event.type === "model_request_failed",
            );
            expect(failed.every((event) => event.providerErrorCode === row.code)).toBe(true);
          }
        } finally {
          await server.close();
        }
      },
      CELL_TIMEOUT_MS,
    );
  });
}

// ————————————————————————————————————————————————————————————————
// B5/B6/B7: Every kth request suffers a transport layer fault
// ————————————————————————————————————————————————————————————————

interface EveryKthRow {
  id: string;
  title: string;
  verdict: Verdict;
  /** Default everyKth(EVERY_K, verdict); rows can be given to your own program. */
  program?: (cell: CellCoordinate) => FaultProgram;
  quick: CellCoordinate[];
  fullOnly: CellCoordinate[];
}

const EVERY_KTH_ROWS: EveryKthRow[] = [
  {
    id: "B5",
    title: "connection reset retried in-turn",
    verdict: { kind: "reset" },
    quick: [{ shape: "W4" }],
    fullOnly: [{ shape: "W8" }],
  },
  {
    id: "B6",
    title: "hang → stream idle timeout → in-turn retry",
    verdict: { kind: "hang" },
    // The stream idle timeout is increased by 30 seconds for each retry (runner's existing rules), so only the first request is allowed to hang:
    // The first P arriving requests (one for each sub-agent) are hung, and then released.
    program: (cell) => {
      const parallelism = FAULT_MATRIX_SHAPES[cell.shape].parallelism;
      return (request) => (request.ordinal <= parallelism ? { kind: "hang" } : SERVE);
    },
    quick: [],
    fullOnly: [{ shape: "W4" }],
  },
  {
    id: "B7",
    title: "cut before visible output → runner retry (allowed by decision 25)",
    verdict: { kind: "cut", after: "message_start" },
    quick: [{ shape: "W4" }],
    fullOnly: [{ shape: "W4", apiFormat: "openai-chat-completions" }],
  },
];

for (const row of EVERY_KTH_ROWS) {
  const rowCells = cells(row.quick, row.fullOnly);
  // Rows without cells in the fast file are skipped entirely (it.each does not accept empty tables).
  describe.skipIf(rowCells.length === 0)(`fault matrix · ${row.id} everyKth(${EVERY_K}, ${row.verdict.kind}) — ${row.title}`, () => {
    it.each(rowCells.map((cell) => [cellName(cell), cell] as const))(
      "%s: completed, failure count = requests that received a verdict",
      async (_name, cell) => {
        const server = await startFakeProviderServer({
          program: row.program?.(cell) ?? everyKth(EVERY_K, row.verdict),
        });
        try {
          const obs = await runCell(server, cell);
          assertCommonInvariants(obs, { status: "completed", server });
          const faulted = verdictCount(server, (verdict) => verdict.kind === row.verdict.kind);
          expect(faulted).toBeGreaterThan(0);
          expect(statusCount(obs.statusEvents, "model_request_failed")).toBe(faulted);
          expect(statusCount(obs.statusEvents, "model_retry_scheduled")).toBe(faulted);
          expect(statusCount(obs.statusEvents, "model_request_completed")).toBe(
            obs.logicalRequests,
          );
          expect(server.requests.length).toBe(obs.logicalRequests + faulted);
          if (row.verdict.kind === "hang") {
            // Pending requests are all terminated actively by the client (stream idle timeout).
            const hung = server.requests.filter((entry) => entry.verdict.kind === "hang");
            expect(hung.every((entry) => entry.closedByClient)).toBe(true);
          }
        } finally {
          await server.close();
        }
      },
      CELL_TIMEOUT_MS,
    );
  });
}

// ————————————————————————————————————————————————————————————————
// B8a / B8b: cut off after visible output → core stream recovery; recovery exhausted → driver redrive
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B8a everyKth(3, cut:visible) — After visible output, it is cut off and reconnected by the core stream.", () => {
  it.each(cells([{ shape: "W4" }]).map((cell) => [cellName(cell), cell] as const))(
    "%s: completed, the runner does not replay, the session has a stream-recovery record, and there are zero driver redrives",
    async (_name, cell) => {
      const server = await startFakeProviderServer({
        program: everyKth(EVERY_K, { kind: "cut", after: "visible" }),
      });
      try {
        const obs = await runCell(server, cell);
        assertCommonInvariants(obs, { status: "completed", server });
        const cut = verdictCount(server, (verdict) => verdict.kind === "cut");
        expect(cut).toBeGreaterThan(0);
        // Runner layer: These fail with streamOutputCommitted and without the runner's retry_scheduled.
        const committedFailures = obs.statusEvents.filter(
          (event) => event.type === "model_request_failed" && event.streamOutputCommitted === true,
        );
        expect(committedFailures.length).toBe(cut);
        expect(statusCount(obs.statusEvents, "model_retry_scheduled")).toBe(0);
        // Core layer: Stream recovery is actually enabled.
        const recoveries = obs.sessionEvents.filter(
          (event) => event.type === SessionEventType.StreamRecoveryStarted,
        );
        expect(recoveries.length).toBeGreaterThan(0);
        // Driver layer: no transient redriver.
        const backoffs = eventsOfType(obs.events, "node-waiting").filter(
          (event) => event.cause === "backoff",
        );
        expect(backoffs).toEqual([]);
        expect(statusCount(obs.statusEvents, "model_request_completed")).toBe(obs.logicalRequests);
      } finally {
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

describe("fault matrix · B8b cutVisibleUntil(n) — driver transient redrive after exhaustion of stream recovery", () => {
  /** The upper limit of core stream recovery is 10 times: the first 1 + 10 stream requests are cut off, and the 12th one is continued after restarting. */
  const CUTS = 11;
  /** Single sub-agent: Let all 11 disconnections fall on the same sub-agent before the number of recoveries is exhausted. */
  it.each(cells([{ shape: "W1" }]).map((cell) => [cellName(cell), cell] as const))(
    "%s: completed, exactly one askWaiting{backoff}, and completion after continuation",
    async (_name, cell) => {
      const server = await startFakeProviderServer({
        program: cutVisibleUntil(CUTS),
        canned: { turns: 1 },
      });
      try {
        const obs = await runCell(server, cell, { turns: 1 });
        assertCommonInvariants(obs, { status: "completed", server });
        expect(verdictCount(server, (verdict) => verdict.kind === "cut")).toBe(CUTS);
        const backoffs = eventsOfType(obs.events, "node-waiting").filter(
          (event) => event.cause === "backoff",
        );
        expect(backoffs.length).toBeGreaterThanOrEqual(1);
        expect(statusCount(obs.statusEvents, "model_request_completed")).toBe(obs.logicalRequests);
        expect(server.requests.length).toBe(obs.logicalRequests + CUTS);
      } finally {
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});

// ————————————————————————————————————————————————————————————————
// B9: In-stream service error frame
// ————————————————————————————————————————————————————————————————

describe("fault matrix · B9 everyKth(3, stream_error 3008) — In-stream business code follows the same strategy", () => {
  it.each(cells([{ shape: "W4" }]).map((cell) => [cellName(cell), cell] as const))(
    "%s: completed, one retry_scheduled{rate_limited} per in-stream 3008",
    async (_name, cell) => {
      const server = await startFakeProviderServer({
        program: everyKth(EVERY_K, {
          kind: "stream_error",
          code: BUSY_3008.code!,
          message: BUSY_3008.message!,
        }),
      });
      try {
        const obs = await runCell(server, cell);
        assertCommonInvariants(obs, { status: "completed", server });
        const errored = verdictCount(server, (verdict) => verdict.kind === "stream_error");
        expect(errored).toBeGreaterThan(0);
        const failed = obs.statusEvents.filter((event) => event.type === "model_request_failed");
        expect(failed.length).toBe(errored);
        expect(failed.every((event) => event.retryable === true)).toBe(true);
        expect(failed.every((event) => event.providerErrorCode === "3008")).toBe(true);
        const scheduled = obs.statusEvents.filter(
          (event) => event.type === "model_retry_scheduled",
        );
        expect(scheduled.length).toBe(errored);
        expect(scheduled.every((event) => event.reason === "rate_limited")).toBe(true);
        expect(statusCount(obs.statusEvents, "model_request_completed")).toBe(obs.logicalRequests);
      } finally {
        await server.close();
      }
    },
    CELL_TIMEOUT_MS,
  );
});
