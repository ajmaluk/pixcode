import {
  AccountProviderService,
  MutableAccountProviderConfigSource,
  parseAccountProviderConfigMap,
  type AccountProviderConfigSnapshot,
  type AccountProviderStates,
} from "@pixcode/provider";
import { resolveRuntimePixCodeEndpointOrigin, PIXCODE_VERSION } from "@pixcode/shared";
import { dirname, join } from "node:path";
import {
  NodeModelSelectionConfigRepository,
  NodeProviderRegistryRuntime,
  resolveNodeProviderRuntimePaths,
  downloadPixCodeBuiltinRelease,
  resolvePixCodeBuiltinClientPlatform,
  PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV,
  type PixCodeBuiltinRefreshEvent,
} from "@pixcode/provider-node";
import {
  createSharedPixCodeCredentialStore,
  type SharedPixCodeCredentialStore,
} from "@pixcode/adapters/auth";
import { readLegacyCliPersonalProviderConfig } from "./legacy-cli-personal-provider-config-importer.js";
import {
  createStandaloneProviderRuntimeHeadersPort,
  readStandaloneAccountProviderConfigSnapshot,
} from "./standalone-account-provider-runtime.js";

export interface ProcessProviderRegistryRuntimeOptions {
  /** Standalone Prompt CLI / TUI has its own one-time import of account credentials and old configuration. */
  readonly standalone?: {
    readonly credentialStore?: SharedPixCodeCredentialStore;
    readonly legacyCliUserConfigFilePath?: string;
    readonly onAccountInitializationError?: (error: unknown) => void;
    readonly request?: typeof fetch;
    readonly onBuiltinRefreshError?: (error: unknown) => void;
    readonly onBuiltinRefreshResult?: (event: PixCodeBuiltinRefreshEvent) => void;
  };
}

export async function startProcessProviderRegistryRuntime(
  env: Readonly<Record<string, string | undefined>>,
  options: ProcessProviderRegistryRuntimeOptions = {},
) {
  const paths = resolveNodeProviderRuntimePaths(env);
  if (!paths) {
    throw new Error("Missing PixCode Built-in / Personal Config path for process Provider Registry");
  }

  const accountSource = new MutableAccountProviderConfigSource();
  const credentialStore = options.standalone
    ? (options.standalone.credentialStore ?? createSharedPixCodeCredentialStore({ env: { ...env } }))
    : undefined;
  let standaloneAccount: AccountProviderService | undefined;
  const bundledFile = options.standalone
    ? env[PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV]?.trim()
    : undefined;
  const runtime = new NodeProviderRegistryRuntime({
    ...paths,
    ...(bundledFile
      ? {
          pixcodeBuiltinFilePath: bundledFile,
          pixcodeBuiltinActiveFilePath: paths.pixcodeBuiltinFilePath,
          pixcodeBuiltinRemote: {
            controlFilePath: join(
              dirname(paths.pixcodeBuiltinFilePath),
              "pixcode-builtin-refresh.json",
            ),
            resolveEndpointKey: () => resolveRuntimePixCodeEndpointOrigin(env),
            fetchRelease: (endpointOrigin, signal, { reuseUrl }) =>
              downloadPixCodeBuiltinRelease({
                endpointOrigin,
                signal,
                appVersion: PIXCODE_VERSION,
                platform: resolvePixCodeBuiltinClientPlatform(),
                request: options.standalone?.request ?? globalThis.fetch,
                resolvePixCodeJwtToken: () => credentialStore?.load("pixcodejwttoken"),
                ...(reuseUrl ? { reuseUrl } : {}),
              }),
            onRefreshResult: options.standalone?.onBuiltinRefreshResult,
          },
        }
      : {}),
    onPixCodeBuiltinRefreshError: options.standalone?.onBuiltinRefreshError,
    accountSource,
    ...(credentialStore
      ? {
          createAccountSource(configService) {
            standaloneAccount = new AccountProviderService({
              configSource: configService,
              async resolve({ configRevision, configuredProviders }) {
                // Use Built-in captured in this round instead of asynchronously reading another file and then just posting the new revision.
                const snapshot = await readStandaloneAccountProviderConfigSnapshot(
                  credentialStore,
                  env,
                  {
                    revision: configRevision,
                    providers: configuredProviders,
                  },
                );
                return {
                  providers: snapshot.providers,
                  states: snapshot.states ?? {},
                };
              },
            });
            standaloneAccount.onDidRefreshError(({ error }) => {
              try {
                options.standalone?.onAccountInitializationError?.(error);
              } catch {
                /* Observation callbacks cannot change account facts. */
              }
            });
            return standaloneAccount;
          },
        }
      : {}),
    ...(options.standalone
      ? {
          importLegacy: () =>
            readLegacyCliPersonalProviderConfig({
              ...(options.standalone?.legacyCliUserConfigFilePath
                ? { filePath: options.standalone.legacyCliUserConfigFilePath }
                : {}),
            }),
        }
      : {}),
  });
  const disposeRecovery = standaloneAccount
    ? runtime.onDidCheckPixCodeBuiltin(async () => {
        const [config, account] = await Promise.all([
          runtime.configService.read(),
          standaloneAccount!.read(),
        ]);
        if (config.pixcodeBuiltinRevision !== account.basedOnPixCodeBuiltinRevision)
          await standaloneAccount!.refresh("builtin-account-recovery");
      })
    : undefined;
  // Reuse the serial and expired result discarding mechanism of AccountService. Credential changes and Built-in changes cannot be released separately.
  const standaloneHeaders = credentialStore
    ? createStandaloneProviderRuntimeHeadersPort(credentialStore, env)
    : undefined;
  const disposeCredentialSubscription = credentialStore?.onDidChange?.(async () => {
    await standaloneHeaders?.invalidateChangedCredentials();
    await standaloneAccount!.refresh("standalone-credentials-changed");
    await runtime.registryService.refresh("standalone-credentials-barrier");
  });
  try {
    await runtime.start();
    const snapshot = runtime.registryService.getSnapshot()!;
    const modelSelectionConfigRepository = new NodeModelSelectionConfigRepository({
      personalRepository: runtime.personalRepository,
    });
    try {
      const configuredDefaultModelSelection = await modelSelectionConfigRepository.read();
      return Object.freeze({
        accountSource: standaloneAccount ?? accountSource,
        async syncAccountProviderConfig(next: AccountProviderConfigSnapshot): Promise<boolean> {
          if (standaloneAccount)
            throw new Error("Standalone Account is managed by this process and does not receive Host override");
          const changed = accountSource.replace(next, "host-account-config");
          // Source deduplication only proves that it has been collected, not that the last refresh was successful. It will still be refreshed when resubmitting; the supporting configuration has not arrived.
          // Then the Registry retains the complete old snapshot, and the receipt confirmation cannot be passed off as application confirmation.
          await runtime.registryService.refresh("host-account-config");
          return changed;
        },
        dispose() {
          disposeCredentialSubscription?.();
          standaloneHeaders?.clearProjectTokens();
          disposeRecovery?.();
          standaloneAccount?.dispose();
          modelSelectionConfigRepository.dispose();
          runtime.dispose();
        },
        ...(credentialStore
          ? {
              providerRuntimeHeadersPort: standaloneHeaders!,
            }
          : {}),
        runtime,
        snapshot,
        modelSelectionConfigRepository,
        configuredDefaultModelSelection,
      });
    } catch (error) {
      disposeCredentialSubscription?.();
      modelSelectionConfigRepository.dispose();
      throw error;
    }
  } catch (error) {
    disposeCredentialSubscription?.();
    disposeRecovery?.();
    standaloneAccount?.dispose();
    runtime.dispose();
    throw error;
  }
}

/** Parse the protocol envelope into the third layer Account Config Overlay used by the process Registry. */
export function parseProcessAccountProviderConfigSnapshot(input: {
  readonly revision: string;
  readonly basedOnPixCodeBuiltinRevision: string;
  readonly providers: unknown;
  readonly states?: AccountProviderStates;
}): AccountProviderConfigSnapshot {
  const revision = input.revision.trim();
  if (!revision) throw new Error("Account Config revision cannot be empty");
  const basedOnPixCodeBuiltinRevision = input.basedOnPixCodeBuiltinRevision.trim();
  if (!basedOnPixCodeBuiltinRevision) {
    throw new Error("Account Config Built-in revision cannot be empty");
  }
  const providers = parseAccountProviderConfigMap(input.providers);
  for (const [providerId, provider] of providers.entries()) {
    // Only normal account envelopes are constrained for hosted workers; current is not required for standalone CLI, API, and idle time.
    if (
      input.states !== undefined &&
      provider.access?.type === "account" &&
      provider.access.entitled &&
      provider.access.mode !== "off-peak" &&
      !providerId.includes("offpeak") &&
      typeof input.states?.[providerId]?.current !== "boolean"
    ) {
      throw new Error(`Account State is missing current: ${providerId}`);
    }
  }
  return Object.freeze({
    revision,
    basedOnPixCodeBuiltinRevision,
    providers,
    // Belongs to the same snapshot as Overlay; you cannot just update revision but lose the current connection fact.
    ...(input.states ? { states: input.states } : {}),
  });
}
