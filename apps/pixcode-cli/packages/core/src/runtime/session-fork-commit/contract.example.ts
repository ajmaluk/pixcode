import type { ForkIdentityInput } from "./contract.js";
import { createForkIdentityMap } from "./index.js";

/** Assign identities once, and then construct messages, goals, and notices through atomic submission to avoid generating inconsistent references. */
export function prepareForkIdentityExample(input: ForkIdentityInput) {
  return createForkIdentityMap(input);
}
