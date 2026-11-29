// ============================================================
// AgentRuntime-backed WorkflowDriver: submission bridge for typed results (submit_result)
// ============================================================
// Reason for repair: workflow-driver.ts has reached the upper limit of oxlint max-lines (400 lines), and the session-level submit port has been removed.
// This file becomes a free function and is connected to the upgrade bridge next door (`makeSessionEscalatePort` of workflow-driver-escalation.ts)
// Symmetrical one by one - the two are originally two sequences of the same shape (mid-turn blocking → reporting → engine response → unblocking deferred).
// The public side remains unchanged, there is only one call left on the driver class.
//
// All touches to driver state are passed in explicitly via {@link SubmitBridgeHost} (session table + reporting upward),
// This file does not hold any state of its own - the original method body is retained verbatim, just replacing `this.` with `host.`.

import type {
  SessionId,
  SubmitResultRequest,
  SubmitVerdict as ContractsSubmitVerdict,
  WorkflowSubmitPort,
} from "@pixcode/contracts";
import { WorkflowError, type WorkflowReportSink } from "@pixcode/dynamic-workflow";
import { defer, rejectWith } from "./workflow-driver-helpers.js";
import type { SessionState } from "./workflow-driver-types.js";

/**
 * The driver is handed over to the host side of the submission bridge. Both are references (not copies) of the driver's private state: `sessions` is
 * In the session table in the class, `sink` is the upward reporting surface of Boundary B (`askSubmitAttempted` is processed by the engine in this call stack.
 * The judgment is synchronized, so the two must be the same pair in the same life).
 */
export interface SubmitBridgeHost {
  readonly sessions: ReadonlyMap<string, SessionState>;
  readonly sink: WorkflowReportSink;
}

/**
 * Create a session-level submit port: `submit_result` handler mid-turn calls it and blocks waiting for the decision.
 *
 * closure binds this session, and the model cannot override the routing identity (instance is taken from `currentInstance`).
 */
export function makeSessionSubmitPort(
  host: SubmitBridgeHost,
  sessionId: SessionId,
): WorkflowSubmitPort {
  return {
    respond: (request: SubmitResultRequest): Promise<ContractsSubmitVerdict> => {
      const state = host.sessions.get(sessionId);
      const instance = state?.currentInstance;
      if (state === undefined || instance === undefined) {
        // Wu Zaifei asked but received submit: not routed to the engine, rejected directly (to avoid hanging).
        return Promise.resolve(rejectWith("no active ask is awaiting a submitted result"));
      }
      // Untyped ask guard (phase 1.5 deviation description): spec requires that "fully untyped actors do not register submit_result",
      // However, the driver cannot obtain the aggregated typed information of the actor when creatingActorSession (site graph is required and is not transparently transmitted), so
      // Always register. To not rely on the engine's behavior of "submitAttempted retiring early on untyped" (which would make the deferred hang permanently),
      // Here, it is intercepted directly inside the driver: when untyped ask receives submit, it immediately returns a synthetic rejection to let the model use plain text instead.
      // Never report askSubmitAttempted. Phase 2 should transparently transmit per-actor typed information according to actor-graph projection.
      // Truly skip registration on untyped-only actors (related to prompt-cache's frozen-tools invariant).
      if (!state.currentTyped) {
        return Promise.resolve(
          rejectWith(
            "this ask does not accept submit_result; provide your answer as your final message",
          ),
        );
      }
      // Single-previous instance invariant: at most one pending deferred. If there is already (should not happen), reject the old one first to avoid leakage.
      state.pendingSubmit?.reject(
        new WorkflowError("DriverError", "This submit was superseded by a newer submit."),
      );
      const deferred = defer<ContractsSubmitVerdict>();
      state.pendingSubmit = deferred;
      // Synchronous reporting: The engine verifies in this call stack and returns the decision via respondToSubmit (synchronously unlocking the deferred).
      host.sink.askSubmitAttempted(instance, request.result);
      return deferred.promise;
    },
  };
}
