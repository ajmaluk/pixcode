/**
 * windows-runtime-host Standard call example:agent If you write code by imitation, what should be imitated here is the one that should be imitated.
 */
import type { WindowsRuntimeHost } from "#src/windows-runtime-host/contract.js";

export async function exampleWindowsRuntimeHost(runtime: WindowsRuntimeHost): Promise<void> {
  runtime.onRootExit(() => {
    /* Root exit does not release Job ownership. */
  });
  await runtime.start();
  await runtime.close(Date.now() + 3250);
}
