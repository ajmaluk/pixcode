import type { PluginSandboxHandle, PluginSandboxRegisterInput } from "@pixcode/shared/mcp-apps";

/** Host to Main registration request association; only holds pending transfers, does not save sandbox or session facts. */
export interface PluginSandboxRegistrationBridge {
  register(input: PluginSandboxRegisterInput): Promise<PluginSandboxHandle>;
  accept(
    result: Partial<PluginSandboxHandle> & { requestId: string; ok: boolean; error?: string },
  ): void;
  dispose(): void;
}
