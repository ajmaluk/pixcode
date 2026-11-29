import type { PluginLoadOutcome } from "@pixcode/contracts";

/** Plugins owned by a process wait for budget; timeout degradation can only be lifted by a new process. */
export interface PluginStartupBudget {
  readonly degraded: boolean;
  resolvePlugins(resolve: () => Promise<PluginLoadOutcome>): Promise<PluginLoadOutcome>;
  dispose(reason: unknown): void;
}

export interface PluginStartupBudgetOptions {
  timeoutMs: number;
  onTimeout(reason: Error): void;
}
