import { requiresRequestVerification, type RequestVerificationConfig } from "./contract.js";

/** Host first determines whether the account requires interaction, then decides delivery using the same read configuration snapshot. */
export function exampleRequestVerificationPolicy(snapshot: RequestVerificationConfig): boolean {
  return requiresRequestVerification({ mode: "start-plan" }, snapshot);
}
