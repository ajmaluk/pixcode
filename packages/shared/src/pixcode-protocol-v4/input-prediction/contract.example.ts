/**
 * Standard usage example for remote-input-prediction: mobile validates params before sending request; desktop validates result after returning response.
 */
import {
  emptyInputPredictionResult,
  v4ConversationInputPredictionParamsSchema,
  v4ConversationInputPredictionResultSchema,
  type V4ConversationInputPredictionResult,
} from "./contract.js";

export function exampleRemoteInputPrediction(raw: unknown): V4ConversationInputPredictionResult {
  const params = v4ConversationInputPredictionParamsSchema.safeParse(raw);
  // Do not call the model when params are invalid; return unavailable directly (echo requestId if possible so mobile can discard stale responses).
  if (!params.success) return emptyInputPredictionResult("unavailable");
  return v4ConversationInputPredictionResultSchema.parse(
    emptyInputPredictionResult("suppress_no_context", params.data.requestId),
  );
}
