import {
  normalizeAgentProviderToPixCodeAgent,
  PIXCODE_AGENT_PROVIDER,
  type PixCodeProvider,
} from "@pixcode/shared";
import { PIXCODE_AGENT_PROVIDERS } from "./pixcodeProviders.js";

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const LAST_SELECTED_AGENT_PROVIDER_STORAGE_KEY = "pixcode-last-agent-provider";

function getBrowserStorage(): StorageLike | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isAgentProvider(value: unknown): value is PixCodeProvider {
  return typeof value === "string" && PIXCODE_AGENT_PROVIDERS.includes(value as PixCodeProvider);
}

export function readLastSelectedAgentProvider(
  storage: StorageLike | null = getBrowserStorage(),
): PixCodeProvider | null {
  const rawValue = storage?.getItem(LAST_SELECTED_AGENT_PROVIDER_STORAGE_KEY);
  if (!isAgentProvider(rawValue)) {
    return PIXCODE_AGENT_PROVIDER;
  }

  // Bugfix: After a single PixCode Agent is migrated, the third-party provider value that has been removed from the old local storage can no longer participate in first-screen preheating.
  // Otherwise, the UI will briefly initiate prepare/create with the old provider as the source of fact, causing a race condition with the glm state of the agent server.
  return normalizeAgentProviderToPixCodeAgent(rawValue);
}

export function persistLastSelectedAgentProvider(
  provider: PixCodeProvider,
  storage: StorageLike | null = getBrowserStorage(),
) {
  // Bugfix: After migrating to a single PixCode Agent, the removed third-party provider may still be saved in the old local storage.
  // If you continue to read it, the draft warm-up and first createTask will temporarily go to the wrong provider in the UI layer. Here uniform convergence to glm is achieved.
  storage?.setItem(
    LAST_SELECTED_AGENT_PROVIDER_STORAGE_KEY,
    normalizeAgentProviderToPixCodeAgent(provider),
  );
}
