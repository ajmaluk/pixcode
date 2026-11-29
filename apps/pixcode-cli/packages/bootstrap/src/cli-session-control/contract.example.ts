import type { CliSessionControlRuntimeOptions } from "./contract.js";
import { createCliSessionControlRuntime } from "./module.js";

/** The assembly first obtains control, then creates and registers the current root; the host awaits close before closing the shared resource. */
export function composeCliSessionControl(options: CliSessionControlRuntimeOptions) {
  return createCliSessionControlRuntime(options);
}
