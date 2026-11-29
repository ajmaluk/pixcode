import { z } from "zod";

// Sent with Account State; must share the enum with the strict protocol to avoid rejecting the entire snapshot.
// credential-failed indicates credential acquisition/verification failed and cannot be used to conclude OAuth is invalid.
export const accountProviderUnavailableReasonSchema = z.enum([
  "not-authenticated",
  "not-connected",
  "credential-failed",
  "not-entitled",
]);
export type AccountProviderUnavailableReason = z.infer<
  typeof accountProviderUnavailableReasonSchema
>;
