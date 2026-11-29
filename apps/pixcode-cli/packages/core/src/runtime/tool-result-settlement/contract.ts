/** The entire batch of results first enters the runtime history, and then waits for existing persistence; the original caller, error and cancellation semantics are retained. */
export type ToolResultSettlement =
  typeof import("../methods/tool-result-settlement.js").settleToolResults;
export type { ToolResultPart } from "../methods/tool-result-settlement.js";
