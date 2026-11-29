import { localTtftContextSchema } from "./contract.js";

/** Validation entry point only accepts correlation ID and local egress selection, without carrying business content. */
export function validateLocalObservation(value: unknown) {
  return localTtftContextSchema.safeParse(value);
}
