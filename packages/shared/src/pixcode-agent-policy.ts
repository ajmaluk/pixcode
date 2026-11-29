import { z } from "zod";
import type { CommandAgentSource } from "./command-types.js";
import type { PixCodeProvider } from "./pixcode-task-types-core.js";

export const PIXCODE_AGENT_PROVIDER = "glm" satisfies PixCodeProvider;
export const PIXCODE_AGENT_PROVIDER_LABEL = "PixCode Agent";
export const PIXCODE_COMMAND_AGENT_SOURCE = "pixcodeAgent" satisfies CommandAgentSource;

/**
 * Provider normalization schema for parsing persisted/relay data:
 * Legacy values of removed third-party providers are retained only as normalized inputs and unified to glm;
 * other invalid values remain rejected, preserving the pre-narrowing validation boundary.
 */
export const legacyPixCodeProviderSchema = z
  .enum(["claude", "opencode", "gemini", "codex", "glm"])
  .transform((): typeof PIXCODE_AGENT_PROVIDER => PIXCODE_AGENT_PROVIDER);

export const PIXCODE_ENABLED_AGENT_PROVIDERS = [
  PIXCODE_AGENT_PROVIDER,
] as const satisfies readonly PixCodeProvider[];

export const PIXCODE_COMMAND_AGENT_SOURCES = [
  PIXCODE_COMMAND_AGENT_SOURCE,
] as const satisfies readonly CommandAgentSource[];

export function normalizeAgentProviderToPixCodeAgent(
  _provider?: PixCodeProvider | null,
): PixCodeProvider {
  return PIXCODE_AGENT_PROVIDER;
}

export function normalizeAgentProvidersToPixCodeAgent(
  _providers?: ReadonlyArray<PixCodeProvider> | null,
): PixCodeProvider[] {
  return [...PIXCODE_ENABLED_AGENT_PROVIDERS];
}

export function normalizeCommandAgentSourceToPixCodeAgent(
  _agentSource?: CommandAgentSource | null,
): CommandAgentSource {
  return PIXCODE_COMMAND_AGENT_SOURCE;
}

export function isPixCodeAgentProvider(
  provider: PixCodeProvider | null | undefined,
): provider is typeof PIXCODE_AGENT_PROVIDER {
  return provider === PIXCODE_AGENT_PROVIDER;
}
