// ============================================================
// Workflow WebSearch Budget Port - WebSearch count budget per ask for dynamic workflow subagent
// ============================================================
// The count, upper limit and reset are all owned by the driver (reset to zero by ask, shared by nudge/repair wheels); the WebSearch handler only issues internal
// Before requesting, ask "Can you still search this time?" Port absent = no budget (main session, agent subagent).
// Specification: packages/dynamic-workflow/docs/execution-engine.md "Search budget".

/** Error code of WebSearch failure result when budget is exhausted (code used for process judgment, no copywriting required). */
export const WEB_SEARCH_BUDGET_EXHAUSTED_ERROR_CODE = 2;

/**
 * The end of a deduction. `charged`: has been charged to this ask, search as usual. `exhausted`: The budget for this ask has been exhausted,
 * Without sending a request, `message` becomes the error text seen by the model.
 */
export type WebSearchBudgetCharge =
  | { kind: "charged" }
  | {
      kind: "exhausted";
      /** The upper limit for this ask (persona's `budget.webSearch` or default). */
      limit: number;
      /** Model-oriented copywriting: The budget has been exhausted, do not adjust it again, use existing information to complete and explain it in the results. */
      message: string;
    };

export interface WorkflowWebSearchBudgetPort {
  /**
   * Deducted once for a WebSearch call. **Synchronization**: The same batch of parallel calls are deducted one by one on a single thread, with accurate counting.
   * It will not happen that both calls see "One more time left".
   */
  charge(): WebSearchBudgetCharge;
}
