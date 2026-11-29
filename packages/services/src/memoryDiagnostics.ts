import type { IDisposable } from "@pixcode/rpc";
import {
  createMemoryDiagnosticsRegistry,
  type MemoryDiagnosticsProvider,
  type MemoryDiagnosticsRegistry,
} from "@pixcode/shared";

/**
 * services Process-level memory diagnostic counter registry.
 *
 * Each service factory registers a pure read provider when it is created and logs out when disposeAll is used; the Host collects it every 60 seconds.
 * Write local log. It is not placed on the service interface so as not to expose the diagnostic method to the RPC channel.
 */
export const memoryDiagnosticsRegistry: MemoryDiagnosticsRegistry =
  createMemoryDiagnosticsRegistry();

export function registerMemoryDiagnosticsProvider(
  name: string,
  provider: MemoryDiagnosticsProvider,
): IDisposable {
  return memoryDiagnosticsRegistry.register(name, provider);
}

export function collectServiceMemoryDiagnostics(): Record<string, number> {
  return memoryDiagnosticsRegistry.collect();
}
