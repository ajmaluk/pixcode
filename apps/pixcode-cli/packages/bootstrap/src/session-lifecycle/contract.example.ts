/**
 * session-lifecycle Standard call example:agent If you write code by imitation, what should be imitated here is the one that should be imitated.
 */
import type { SessionLifecycle } from "./contract.js";

export async function exampleSessionLifecycle(contract: SessionLifecycle): Promise<void> {
  await contract.ensureReady("existing-session");
  await contract.getState("existing-session");
  await contract.stop("existing-session");
}
