import type { ToolResultSettlement } from "./contract.js";

/** Return the original Runtime and the entire batch of results to the same settlement method without copying history or re-executing tools. */
export function exampleToolResultSettlement(
  settle: ToolResultSettlement,
  runtime: ThisParameterType<ToolResultSettlement>,
  ...args: Parameters<ToolResultSettlement>
): Promise<void> {
  return settle.call(runtime, ...args);
}
