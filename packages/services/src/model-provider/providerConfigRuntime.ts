import { join } from "node:path";
import {
  NodeProviderConfigRuntime,
  PERSONAL_PROVIDER_CONFIG_FILE_NAME,
  type PersonalProviderConfigRecoveryEvent,
  type NodeProviderConfigRuntimeOptions,
} from "@pixcode/provider-node";
import type { ModelProviderConfig } from "./legacyModelProviderSerialized.js";
import { getAppConfigDir } from "../paths.js";
import { importLegacyPersonalProviderConfig } from "./legacyPersonalProviderConfigImporter.js";

export interface ProviderConfigRuntimeOptions {
  readonly pixcodeBuiltinFilePath: string;
  readonly pixcodeBuiltinActiveFilePath?: string;
  readonly pixcodeBuiltinRemote?: NodeProviderConfigRuntimeOptions["pixcodeBuiltinRemote"];
  readonly pixcodeBuiltinEnvironment?: NodeProviderConfigRuntimeOptions["pixcodeBuiltinEnvironment"];
  readonly onPixCodeBuiltinRefreshError?: (error: unknown) => void;
  readonly onPersonalConfigRecovery?: (event: PersonalProviderConfigRecoveryEvent) => void;
  readonly onPersonalConfigPollingError?: (error: unknown) => void;
  readonly personalFilePath?: string;
  readonly personalPollingIntervalMs?: number | false;
  readonly readLegacyProviders?: () => Promise<readonly ModelProviderConfig[]>;
  readonly watch?: boolean;
}

/**
 * Services assembly layer: Provides a one-time migration entry for the App configuration directory and the old published configuration.
 * Configuration migrations preserve the PixCode user's provider data and are uniquely implemented by @pixcode/provider-node at file runtime.
 */
export class ProviderConfigRuntime {
  readonly configService: NodeProviderConfigRuntime["configService"];
  readonly #runtime: NodeProviderConfigRuntime;

  constructor(options: ProviderConfigRuntimeOptions) {
    const runtimeOptions: NodeProviderConfigRuntimeOptions = {
      pixcodeBuiltinFilePath: options.pixcodeBuiltinFilePath,
      pixcodeBuiltinActiveFilePath: options.pixcodeBuiltinActiveFilePath,
      pixcodeBuiltinRemote: options.pixcodeBuiltinRemote,
      pixcodeBuiltinEnvironment: options.pixcodeBuiltinEnvironment,
      onPixCodeBuiltinRefreshError: options.onPixCodeBuiltinRefreshError,
      onPersonalConfigRecovery: options.onPersonalConfigRecovery,
      onPersonalConfigPollingError: options.onPersonalConfigPollingError,
      personalFilePath:
        options.personalFilePath ?? join(getAppConfigDir(), PERSONAL_PROVIDER_CONFIG_FILE_NAME),
      personalPollingIntervalMs: options.personalPollingIntervalMs,
      watch: options.watch,
      ...(options.readLegacyProviders
        ? {
            importLegacy: async () =>
              importLegacyPersonalProviderConfig({
                legacyProviders: await options.readLegacyProviders!(),
              }),
          }
        : {}),
    };
    this.#runtime = new NodeProviderConfigRuntime(runtimeOptions);
    this.configService = this.#runtime.configService;
  }

  start(): Promise<void> {
    return this.#runtime.start();
  }

  get personalRepository(): NodeProviderConfigRuntime["personalRepository"] {
    return this.#runtime.personalRepository;
  }

  resolvePixCodeBuiltinActiveFilePath(): Promise<string> {
    return this.#runtime.resolvePixCodeBuiltinActiveFilePath();
  }

  refreshPixCodeBuiltin(options?: { readonly force?: boolean }) {
    return this.#runtime.refreshPixCodeBuiltin(options);
  }

  onDidCheckPixCodeBuiltin(listener: () => Promise<void>): () => void {
    return this.#runtime.onDidCheckPixCodeBuiltin(listener);
  }

  dispose(): void {
    this.#runtime.dispose();
  }
}

export function createProviderConfigRuntime(
  options: ProviderConfigRuntimeOptions,
): ProviderConfigRuntime {
  return new ProviderConfigRuntime(options);
}
