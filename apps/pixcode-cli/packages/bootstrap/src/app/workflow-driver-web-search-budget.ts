/**
 * WebSearch budget port per ask (packages/dynamic-workflow/docs/execution-engine.md "Search budget").
 *
 * Cause: After a subagent degraded in a long turn, it sent WebSearch about 2000 times in 77 minutes (the query degraded to void / halt /
 * schema field name) until the user manually stops it; the loop is designed to have no limit on the number of times the tool is used, and the stall clock only depends on whether the request is successful.
 * Nothing can make it stop. The budget caps the search volume of an ask, and internal model requests will no longer be sent if excess calls are made.
 *
 * Same family as upgrade budget: the count is in the driver's session state (the only data source), startAsk is reset to zero, nudge/repair round
 * Shared; the port is bound by session closure, and the model cannot change the routing.
 */

import { DEFAULT_WEB_SEARCH_BUDGET_PER_ASK, type PersonaSpec } from "@pixcode/dynamic-workflow";
import type {
  SessionId,
  WebSearchBudgetCharge,
  WorkflowWebSearchBudgetPort,
} from "@pixcode/contracts";
import type { SessionState } from "./workflow-driver-types.js";

/** Error copyback to model when budget is exhausted. Requirements to be stated in the results are the only way for the main agent and users to know that the budget has been filled. */
export function webSearchBudgetExhaustedMessage(limit: number): string {
  return (
    `Search budget exhausted: at most ${limit} WebSearch calls per task. ` +
    "Do not call WebSearch again in this task. Finish from the information you already have, " +
    "and state in your result that your search was cut short by the search budget."
  );
}

/** The upper limit of each ask of this subagent: if persona is written (the engine has verified it to be a legal integer), use it, otherwise the default value. */
export function webSearchLimitOf(persona: PersonaSpec): number {
  return persona.budget?.webSearch ?? DEFAULT_WEB_SEARCH_BUDGET_PER_ASK;
}

/**
 * Create a session-level budget port. `sessions` is the driver's session table: the session state is created after the port, so it is checked later by id.
 * No deductions or blocks on flying ask (which should not happen) - without ask there is no budget to attribute.
 */
export function makeWebSearchBudgetPort(
  sessions: ReadonlyMap<string, SessionState>,
  sessionId: SessionId,
): WorkflowWebSearchBudgetPort {
  return {
    charge: (): WebSearchBudgetCharge => {
      const state = sessions.get(sessionId);
      if (state === undefined || state.currentInstance === undefined) return { kind: "charged" };
      if (state.webSearchesUsed >= state.webSearchLimit) {
        return {
          kind: "exhausted",
          limit: state.webSearchLimit,
          message: webSearchBudgetExhaustedMessage(state.webSearchLimit),
        };
      }
      state.webSearchesUsed++;
      return { kind: "charged" };
    },
  };
}
