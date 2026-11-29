import { toolSearchComparisonMessages, type OpenAiMessage } from "./contract.js";

/** The comparison copy is kept separately from the original request, and the exporter continues to use original. */
export function exampleToolSearchComparison(original: readonly OpenAiMessage[]) {
  return { original, comparison: toolSearchComparisonMessages(original) };
}
