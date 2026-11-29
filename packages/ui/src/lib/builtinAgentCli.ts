import {
  normalizeAgentProviderToPixCodeAgent,
  normalizeAgentProvidersToPixCodeAgent,
  type PixCodeProvider,
  type AppSettings,
} from "@pixcode/shared";
const INSTALLABLE_AGENT_CLI_PROVIDERS: PixCodeProvider[] = [];

export type BuiltinAgentCliStatus = "enabled" | "enabling" | "disabling" | "disabled";

function normalizeEnabledBuiltinAgentCliProviders(
  providers?: ReadonlyArray<PixCodeProvider>,
): PixCodeProvider[] {
  return normalizeAgentProvidersToPixCodeAgent(providers);
}

export function getEnabledBuiltinAgentCliProviders(
  settings: Pick<AppSettings, "enabledBuiltinAgentCliProviders"> | null | undefined,
): PixCodeProvider[] {
  return normalizeEnabledBuiltinAgentCliProviders(settings?.enabledBuiltinAgentCliProviders);
}

export function requiresBuiltinAgentCliInstall(provider: PixCodeProvider): boolean {
  return INSTALLABLE_AGENT_CLI_PROVIDERS.includes(provider);
}

export function resolveBuiltinAgentCliStatus(params: {
  provider: PixCodeProvider;
  enabledProviders: readonly PixCodeProvider[];
  enablingProvider: PixCodeProvider | null;
  disablingProvider: PixCodeProvider | null;
}): BuiltinAgentCliStatus {
  // Bugfix: The non-installed built-in agent provider is already provided by the current runtime and does not depend on settings.enabledBuiltinAgentCliProviders.
  // Here, enabled is returned uniformly to avoid setting default, hot update or old configuration to misjudge glm as disabled and lock the sending entrance.
  if (!requiresBuiltinAgentCliInstall(params.provider)) {
    return "enabled";
  }

  if (params.enablingProvider === params.provider) {
    return "enabling";
  }

  if (params.disablingProvider === params.provider) {
    return "disabling";
  }

  return params.enabledProviders.includes(params.provider) ? "enabled" : "disabled";
}

export function getEffectiveBuiltinAgentCliProvider(
  _settings: Pick<AppSettings, "enabledBuiltinAgentCliProviders"> | null | undefined,
  provider: PixCodeProvider,
): PixCodeProvider {
  // Bugfix: selectedProvider in workspace/store may retain old third-party providers.
  // If the UI continues to consume this value directly, menus and task creation will treat the old agent as available.
  // Here, we fall back to glm, which is always available, to avoid bifurcation of UI state and the agent server's single source of truth.
  return normalizeAgentProviderToPixCodeAgent(provider);
}
