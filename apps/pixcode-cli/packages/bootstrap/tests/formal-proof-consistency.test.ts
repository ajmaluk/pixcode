// formal-proof full enumeration ↔ projection guard consistency (13-golden-test-mapping § Structural 8).
// The evaluate of packages/formal-proof/src/model.ts is an executable ruling table (02-projection "Rule module sinking");
// This test mechanical reconciliation: Decision of each coherent ProductContext × Candidate combination,
// Must be consistent with projected origin derivation (computeAvailability / computeInputRouting).
//
// For books (v4 Area A Observables, 10 §4.2.2):
//   compact / slashCompact → availability.compact (with reasonCode ↔ ruleId mapping)
//   sendText/setGoal → inputRouting.mode(allow→startNow/enqueue→enqueue/reject→reject)
// Candidates not on the books:
//   forkLatest/forkOld/editLatest/editOld - row-level actions (RowActions §4.4.1), M3 rows guard reconciliation during wiring;
//   system candidate - state advancement is covered by the reducer event flow golden test (product-projection.test.ts).
import { describe, expect, it } from "vitest";
import {
  evaluate,
  userCandidates,
  type Candidate,
  type ProductContext,
} from "@pixcode/formal-proof/model";
import type { SessionEvent } from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import {
  ProductProjection,
  computeAvailability,
  computeInputRouting,
  type SessionAvailabilityContext,
} from "../src/pixcode-protocol-v4/index.js";

// ── ProductContext (formal-proof vocabulary) → AvailabilityContext (v4 guard input surface)──

const RUN_PHASES = ["idle", "running", "completed", "compacting", "goalVerifying"] as const;
const QUEUES = ["empty", "text", "goal", "compact", "mixed"] as const;
const COMPACT_MEMORIES = ["never", "compactable", "justCompacted", "notNeeded"] as const;
const GOALS = ["none", "active", "verifying", "verified", "failed"] as const;
const TURNS = ["latest", "old", "none"] as const;

function toAvailabilityContext(context: ProductContext): SessionAvailabilityContext {
  return {
    phase:
      context.runPhase === "running" || context.runPhase === "goalVerifying"
        ? "running"
        : context.runPhase === "idle"
          ? "draft"
          : "completedSuccess",
    goalStatus:
      context.goal === "none"
        ? null
        : context.goal === "verifying"
          ? "verifying"
          : context.goal === "verified"
            ? "verified"
            : context.goal === "failed"
              ? "failed"
              : "active",
    compacting: context.runPhase === "compacting",
    goalVerifying: context.runPhase === "goalVerifying",
    queueLength: context.queue === "empty" ? 0 : 1,
    // formal-proof no autoDrain dimension; invariant: the queue stuck under completed can only be
    // held queue with autoDrain=false (assistantComplete is consumed when autoDrain=true).
    autoDrain: context.queue === "empty",
    // Only affects availability.rewindFiles, not in this pair (formal-proof no file revocation candidate).
    activeWorkCount:
      context.runPhase === "running" ||
      context.runPhase === "compacting" ||
      context.runPhase === "goalVerifying"
        ? 1
        : 0,
    pendingInteractionCount: 0,
  };
}

// coherent pruning: goal=verifying ⇔ runPhase=goalVerifying (the remaining combined event streams are unreachable,
// Endorsed by feature-boundary pruning rules and not the object of this test reconciliation).
function isCoherent(context: ProductContext): boolean {
  return (context.runPhase === "goalVerifying") === (context.goal === "verifying");
}

// Ruling difference table (explicit registration, silent skipping prohibited):
//   justCompactedNoNeed - v4 ruling: compact remains clickable, noop is expressed by compact marker
//   (10 §4.4.7 noop state; Group G golden test covered), availability is not disabled.
const DECISION_OVERRIDES = new Set(["justCompactedNoNeed"]);

// formal-proof ruleId → product-protocol guard reasonCode (09 § Vocabulary).
const REASON_CODE_BY_RULE_ID: Record<string, string> = {
  compactingCannotCompact: "compactOperationLock",
  idleCannotCompact: "idleCannotCompact",
  // 2026-07-05 Re-ruling: compacting input enqueue (the original compactingCannotSend reject has been obsolete).
  compactingAcceptsFutureInput: "compactingAcceptsFutureInput",
  goalVerifierAcceptsFutureInput: "goalVerifierAcceptsFutureInput",
  heldQueueInputRequiresChoice: "heldQueueInputRequiresChoice",
};

function* coherentContexts(): Generator<ProductContext> {
  for (const runPhase of RUN_PHASES) {
    for (const queue of QUEUES) {
      for (const compactMemory of COMPACT_MEMORIES) {
        for (const canCompactAgain of [true, false]) {
          for (const goal of GOALS) {
            for (const selectedTurn of TURNS) {
              for (const forked of [true, false]) {
                const context: ProductContext = {
                  runPhase,
                  queue,
                  compactMemory,
                  canCompactAgain,
                  goal,
                  selectedTurn,
                  forked,
                };
                if (isCoherent(context)) yield context;
              }
            }
          }
        }
      }
    }
  }
}

function candidateById(id: string): Candidate {
  const candidate = userCandidates.find((item) => item.id === id);
  if (!candidate) throw new Error(`unknown candidate: ${id}`);
  return candidate;
}

describe("formal-proof full enumeration ↔ guard homologous derivation consistent", () => {
  it("compact/slashCompact: Decision ↔ availability.compact is consistent across all enumerations", () => {
    let checked = 0;
    for (const context of coherentContexts()) {
      const availability = computeAvailability(toAvailabilityContext(context));
      for (const candidateId of ["compact", "slashCompact"]) {
        const decision = evaluate(context, candidateById(candidateId));
        if (DECISION_OVERRIDES.has(decision.ruleId)) {
          // Judgment differences: see DECISION_OVERRIDES annotation.
          expect(availability.compact.allowed).toBe(true);
          checked += 1;
          continue;
        }
        const label = `${JSON.stringify(context)} × ${candidateId} → ${decision.ruleId}`;
        if (decision.kind === "allow" || decision.kind === "enqueue") {
          // compact enqueue shares the same available entry as immediate execution; the real route is provided by the command admission
          // Read the inputRouting/held queue decision, availability only expresses whether the intent is allowed to be submitted.
          expect(availability.compact, label).toEqual({ allowed: true });
        } else if (decision.kind === "reject") {
          const reasonCode = REASON_CODE_BY_RULE_ID[decision.ruleId];
          expect(reasonCode, `unregistered reject ruleId: ${label}`).toBeDefined();
          expect(availability.compact, label).toEqual({
            allowed: false,
            reasonCode,
          });
        } else {
          throw new Error(`compact candidate has an unexpected verdict kind: ${label}`);
        }
        checked += 1;
      }
    }
    // Full enumeration is non-empty to prevent foolproofing: coherent context × 2 candidates should reach a thousand-level combination.
    expect(checked).toBeGreaterThan(3000);
  });

  it("sendText/setGoal: Decision ↔ inputRouting.mode consistent with all enumerations", () => {
    let checked = 0;
    for (const context of coherentContexts()) {
      const routing = computeInputRouting(toAvailabilityContext(context), "queue");
      for (const candidateId of ["sendText", "setGoal"]) {
        const decision = evaluate(context, candidateById(candidateId));
        const label = `${JSON.stringify(context)} × ${candidateId} → ${decision.ruleId}`;
        if (decision.kind === "allow") {
          expect(routing.mode, label).toBe("startNow");
        } else if (decision.kind === "enqueue") {
          expect(routing.mode, label).toBe("enqueue");
          // Maintenance/verification work must be enqueued with reasonCode (the catalytic UI prompts "Busy, has been enqueued").
          if (
            decision.ruleId === "compactingAcceptsFutureInput" ||
            decision.ruleId === "goalVerifierAcceptsFutureInput"
          ) {
            expect(routing.reasonCode, label).toBe(REASON_CODE_BY_RULE_ID[decision.ruleId]);
          }
        } else if (decision.kind === "choice") {
          // heldQueueInputRequiresChoice (2026-07-05 ruling): held input for user decision.
          expect(routing.mode, label).toBe("choice");
          expect(routing.reasonCode, label).toBe(REASON_CODE_BY_RULE_ID[decision.ruleId]);
        } else if (decision.kind === "reject") {
          expect(routing.mode, label).toBe("reject");
          expect(routing.reasonCode, label).toBe(REASON_CODE_BY_RULE_ID[decision.ruleId]);
        } else if (decision.kind === "undefined") {
          // formal-proof undefined area: not used as a consistency assertion object; registered quantity to prevent foolproofing
          // (The expansion description rule was deleted).
          checked -= 1;
        } else {
          throw new Error(`send candidate has an unexpected verdict kind: ${label}`);
        }
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(2000);
  });
});

// ── Reducer implementation reconciliation: five runPhase prototypes are constructed from real event flows, and the guard is consistent with the ruling table ──

describe("formal-proof prototype ↔ reducer event stream projection consistent", () => {
  let eventSeq = 0;
  function makeEvent(type: SessionEvent["type"], payload: unknown, turnId?: string): SessionEvent {
    eventSeq += 1;
    return {
      id: `event-${eventSeq}`,
      sessionId: "session-1",
      turnId,
      type,
      timestamp: new Date(1_700_000_000_000 + eventSeq * 1000),
      traceId: "trace-1",
      sequenceNumber: eventSeq,
      payload,
    } as SessionEvent;
  }

  function project(events: SessionEvent[]): ProductProjection {
    const projection = new ProductProjection("session-1", "epoch-1");
    for (const event of events) projection.applyEvent(event);
    return projection;
  }

  const created = () =>
    makeEvent(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 1000,
    });
  const turnStarted = () =>
    makeEvent(SessionEventType.TurnStarted, { turnNumber: 1, input: "hi" }, "turn-1");
  const turnDone = () =>
    makeEvent(
      SessionEventType.TurnComplete,
      {
        response: "ok",
        tokenCount: 1,
        toolCallCount: 0,
        duration: 10,
        resultType: "success",
      },
      "turn-1",
    );

  it("idle(draft): compact reject idleCannotCompact, enter startNow", () => {
    const snapshot = project([created()]).getSnapshot();
    expect(snapshot.availability.compact).toEqual({
      allowed: false,
      reasonCode: "idleCannotCompact",
    });
    expect(snapshot.inputRouting.mode).toBe("startNow");
  });

  it("running: compact can be submitted and entered into the typed queue, enter enqueue", () => {
    const snapshot = project([created(), turnStarted()]).getSnapshot();
    expect(snapshot.availability.compact).toEqual({ allowed: true });
    expect(snapshot.inputRouting.mode).toBe("enqueue");
  });

  it("completed: compact release, enter startNow", () => {
    const snapshot = project([created(), turnStarted(), turnDone()]).getSnapshot();
    expect(snapshot.availability.compact).toEqual({ allowed: true });
    expect(snapshot.inputRouting.mode).toBe("startNow");
  });

  it("compacting: compact rejects compactOperationLock, input enqueue (compactingAcceptsFutureInput); final state unlocked", () => {
    const projection = project([
      created(),
      turnStarted(),
      turnDone(),
      makeEvent(SessionEventType.CompactStarted, {
        operationId: "op-1",
        messageId: "msg-1",
        status: "started",
        trigger: "manual",
        display: "separator",
      }),
    ]);
    const during = projection.getSnapshot();
    expect(during.control.activeWorks).toEqual([expect.objectContaining({ kind: "compact" })]);
    expect(during.availability.compact).toEqual({
      allowed: false,
      reasonCode: "compactOperationLock",
    });
    expect(during.inputRouting).toEqual({
      mode: "enqueue",
      reasonCode: "compactingAcceptsFutureInput",
    });

    projection.applyEvent(
      makeEvent(SessionEventType.CompactCompleted, {
        operationId: "op-1",
        messageId: "msg-1",
        status: "completed",
        trigger: "manual",
        display: "separator",
        preCompactTokenCount: 800,
        postCompactTokenCount: 300,
      }),
    );
    const after = projection.getSnapshot();
    expect(after.control.activeWorks).toEqual([]);
    expect(after.availability.compact).toEqual({ allowed: true });
    expect(after.inputRouting.mode).toBe("startNow");
  });

  it("goalVerifying: both messages and compact can be added to the queue; execution will resume immediately after passing the verification", () => {
    const projection = project([
      created(),
      turnStarted(),
      turnDone(),
      makeEvent(SessionEventType.TargetChanged, {
        action: "set",
        source: "command",
        target: {
          sessionID: "session-1",
          targetID: "target-1",
          objective: "make the tests green",
          summaryTitle: null,
          status: "active",
          tokenBudget: null,
          tokensUsed: 0,
          timeUsedSeconds: 0,
          time: { created: 0, updated: 0 },
        },
        previousTarget: null,
      }),
      makeEvent(SessionEventType.TargetCompletionVerification, {
        targetId: "target-1",
        status: "started",
        verificationId: "verify-1",
        goalIteration: 1,
      }),
    ]);
    expect(projection.getSnapshot().availability.compact).toEqual({ allowed: true });
    expect(projection.getSnapshot().inputRouting).toEqual({
      mode: "enqueue",
      reasonCode: "goalVerifierAcceptsFutureInput",
    });

    projection.applyEvent(
      makeEvent(SessionEventType.TargetCompletionVerification, {
        targetId: "target-1",
        status: "completed",
        verificationId: "verify-1",
        goalIteration: 1,
        verification: { passed: true, reason: "ok" },
      }),
    );
    expect(projection.getSnapshot().availability.compact).toEqual({
      allowed: true,
    });
  });

  it("held (stop + residual queue): autoDrain=false, input choice (heldQueueInputRequiresChoice)", () => {
    const projection = project([
      created(),
      turnStarted(),
      makeEvent(
        SessionEventType.TurnSteerQueued,
        {
          pendingInputId: "pi-1",
          input: "add a test while you are here",
          inputPreview: "add a test while you are here",
          inputSize: 6,
          targetTurnId: "turn-1",
          queueLength: 1,
        },
        "turn-1",
      ),
      makeEvent(
        SessionEventType.TurnComplete,
        {
          response: "",
          tokenCount: 0,
          toolCallCount: 0,
          duration: 100,
          resultType: "cancelled",
        },
        "turn-1",
      ),
    ]);
    const snapshot = projection.getSnapshot();
    // stopKeepsQueueAndDisablesAutoDrain:queue is left as is + does not consume automatically.
    expect(snapshot.queue.items).toHaveLength(1);
    expect(snapshot.queue.autoDrain).toBe(false);
    // heldQueueInputRequiresChoice (2026-07-05 ruling): Do not join the queue silently and let the user decide.
    expect(snapshot.inputRouting).toEqual({
      mode: "choice",
      reasonCode: "heldQueueInputRequiresChoice",
    });

    // One of the held resolution paths: After the queue is cleared, return to startNow (the projection of choice=clearQueueAndSend).
    projection.applyEvent(
      makeEvent(
        SessionEventType.TurnSteerDiscarded,
        { pendingInputIds: ["pi-1"], reason: "user_cleared" },
        "turn-1",
      ),
    );
    expect(projection.getSnapshot().inputRouting.mode).toBe("startNow");
  });
});
