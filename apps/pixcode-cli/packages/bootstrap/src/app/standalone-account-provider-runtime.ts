import { createHash } from "node:crypto";
import type { SharedPixCodeCredentialStore } from "@pixcode/adapters/auth";
import type { ProviderRuntimeHeadersPort } from "@pixcode/core";
import {
  createAccountProviderConfigSnapshot,
  ProviderConfig,
  ProviderConfigMap,
  AccountAccessConfig,
  type AccountProviderConfigSnapshot,
  type ProviderConfigLayerSnapshot,
} from "@pixcode/provider";
import {
  NodePixCodeBuiltinProviderConfigSource,
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
} from "@pixcode/provider-node";
import type { ProviderFamilyDomain } from "@pixcode/shared";

export interface StandaloneCodingPlanProvider {
  readonly family: ProviderFamilyDomain;
  readonly modelId: string;
  readonly providerId: string;
}

export async function readStandaloneCodingPlanProviders(
  env: Readonly<Record<string, string | undefined>>,
): Promise<readonly StandaloneCodingPlanProvider[]> {
  return (await readStandaloneCodingPlanCatalog(env)).providers;
}

async function readStandaloneCodingPlanCatalog(
  env: Readonly<Record<string, string | undefined>>,
  config?: Pick<ProviderConfigLayerSnapshot, "revision" | "providers">,
): Promise<{
  readonly pixcodeBuiltinRevision: string;
  readonly providers: readonly StandaloneCodingPlanProvider[];
}> {
  if (config)
    return {
      pixcodeBuiltinRevision: config.revision,
      providers: config.providers.entries().flatMap(([providerId, provider]) => {
        const access = provider.access;
        const modelId = provider.builtinModelIds?.find((candidate) => candidate.trim())?.trim();
        return access?.type === "account" &&
          access.mode === "individual-coding-plan" &&
          access.accountType &&
          modelId
          ? [{ family: access.accountType, modelId, providerId }]
          : [];
      }),
    };
  const filePath = env[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]?.trim();
  if (!filePath) {
    throw new Error(`${PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV} is required for login`);
  }
  const source = new NodePixCodeBuiltinProviderConfigSource({
    bundledFilePath: filePath,
    watch: false,
  });
  try {
    const snapshot = await source.read();
    return readStandaloneCodingPlanCatalog(env, snapshot);
  } finally {
    source.dispose();
  }
}

export async function resolveStandaloneCodingPlanProvider(
  family: ProviderFamilyDomain,
  env: Readonly<Record<string, string | undefined>>,
): Promise<StandaloneCodingPlanProvider> {
  const matches = (await readStandaloneCodingPlanProviders(env)).filter(
    (provider) => provider.family === family,
  );
  if (matches.length !== 1) {
    throw new Error(
      `PixCode Built-in Config must declare a unique Individual Coding Plan Provider for ${family}`,
    );
  }
  return matches[0]!;
}

export function standaloneAccountIdentityCredentialKey(providerId: string): string {
  const normalized = providerId.trim();
  if (!normalized) throw new Error("Standalone Account Provider ID cannot be empty");
  return `account-provider:${normalized}:identity`;
}

export function standaloneAccountAuthSourceCredentialKey(providerId: string): string {
  return `account-provider:${providerId}:auth-source`;
}
function oauthCredentialKey(family: ProviderFamilyDomain): string {
  return `oauth:${family}:access_token`;
}

export interface StandaloneProjectTokenResolver {
  clear(): void;
  resolveMaterial(
    input: {
      readonly accessToken: string;
      readonly accountIdentity: string;
      readonly family: ProviderFamilyDomain;
      readonly rejectedProjectTokenFingerprint?: string;
      readonly trace?: unknown;
    },
    options?: { readonly signal?: AbortSignal },
  ): Promise<{ readonly apiKeyId?: string; readonly token: string }>;
}

const unavailableProjectTokenResolver: StandaloneProjectTokenResolver = {
  clear() {},
  async resolveMaterial() {
    throw new Error("project_token_login_required");
  },
};

/** Standalone Credential Store private key; must not enter Provider Config, Model, or Protocol. */
export function standaloneAccountProviderCredentialKey(input: {
  readonly providerId: string;
  readonly accountIdentity: string;
}): string {
  const providerId = input.providerId.trim();
  const accountIdentity = input.accountIdentity.trim();
  if (!providerId) throw new Error("Standalone Account Provider ID cannot be empty");
  if (!accountIdentity) throw new Error("Standalone Account Identity cannot be empty");
  return `account-provider:coding-plan:${providerId}:account:${encodeURIComponent(accountIdentity)}:api-key`;
}

/** Manual Key login without account profile uses stable, irreversible connection identity. */
export function createStandaloneAccountIdentityFromSecret(secret: string): string {
  const normalized = secret.trim();
  if (!normalized) throw new Error("Standalone Account Secret cannot be empty");
  return `key-${createHash("sha256").update(normalized).digest("hex").slice(0, 24)}`;
}

export async function readStandaloneAccountProviderConfigSnapshot(
  credentialStore: Pick<SharedPixCodeCredentialStore, "loadMany">,
  env: Readonly<Record<string, string | undefined>>,
  config?: Pick<ProviderConfigLayerSnapshot, "revision" | "providers">,
): Promise<AccountProviderConfigSnapshot> {
  const catalog = await readStandaloneCodingPlanCatalog(env, config);
  const configuredProviders = catalog.providers;
  const identityKeys = configuredProviders.map(({ providerId }) =>
    standaloneAccountIdentityCredentialKey(providerId),
  );
  const identities = await credentialStore.loadMany(identityKeys);
  const candidates = configuredProviders.flatMap(({ family, providerId }) => {
    const accountIdentity = identities[standaloneAccountIdentityCredentialKey(providerId)]?.trim();
    if (!accountIdentity) return [];
    const credentialKey = standaloneAccountProviderCredentialKey({
      providerId,
      accountIdentity,
    });
    return [{ accountIdentity, credentialKey, family, providerId }] as const;
  });
  const sources = await credentialStore.loadMany(
    candidates.map(({ providerId }) => standaloneAccountAuthSourceCredentialKey(providerId)),
  );
  // First select the read range by source; OAuth does not decrypt old keys, and manual mode does not rely on irrelevant OAuth ciphertext.
  const credentials = await credentialStore.loadMany(
    candidates.map(({ credentialKey, providerId, family }) =>
      sources[standaloneAccountAuthSourceCredentialKey(providerId)] === "manual"
        ? credentialKey
        : oauthCredentialKey(family),
    ),
  );
  const candidateByProviderId = new Map(
    candidates.map((candidate) => [candidate.providerId, candidate]),
  );
  const providers = new ProviderConfigMap(
    configuredProviders.map(({ family, providerId }) => {
      const candidate = candidateByProviderId.get(providerId);
      const source = sources[standaloneAccountAuthSourceCredentialKey(providerId)];
      const requestCredentialKey =
        source === "manual" ? candidate?.credentialKey : oauthCredentialKey(family);
      const authorized = Boolean(requestCredentialKey && credentials[requestCredentialKey]?.trim());
      if (!candidate || !authorized) {
        // Bug root cause: The lack of members in the account Overlay means "no overlay" and cannot express that the account has been disconnected; it must be explicit
        // entitled=false to allow the Built-in Account Provider to exit the Registry after the credentials are deleted.
        return [
          providerId,
          new ProviderConfig({
            access: new AccountAccessConfig({ entitled: false }),
          }),
        ] as const;
      }
      return [
        providerId,
        new ProviderConfig({
          access: new AccountAccessConfig({ entitled: true }),
        }),
      ] as const;
    }),
  );
  return createAccountProviderConfigSnapshot(catalog.pixcodeBuiltinRevision, providers);
}

export async function hasStandaloneCodingPlanAccess(
  credentialStore: Pick<SharedPixCodeCredentialStore, "loadMany">,
  env: Readonly<Record<string, string | undefined>>,
): Promise<boolean> {
  return (await readStandaloneAccountProviderConfigSnapshot(credentialStore, env)).providers
    .entries()
    .some(([, provider]) =>
      provider.access?.type === "account" ? provider.access.entitled === true : false,
    );
}

export function createStandaloneProviderRuntimeHeadersPort(
  credentialStore: Pick<SharedPixCodeCredentialStore, "load" | "loadMany" | "save" | "delete">,
  _env: Readonly<Record<string, string | undefined>>,
  injectedResolver?: StandaloneProjectTokenResolver,
): ProviderRuntimeHeadersPort & {
  clearProjectTokens(): void;
  invalidateChangedCredentials(): Promise<void>;
} {
  const resolver = injectedResolver ?? unavailableProjectTokenResolver;
  const authSnapshots = new Map<string, string>();
  return {
    clearProjectTokens() {
      authSnapshots.clear();
      resolver.clear();
    },
    async invalidateChangedCredentials() {
      const values = await credentialStore.loadMany([...authSnapshots.keys()]);
      if ([...authSnapshots].some(([key, value]) => values[key]?.trim() !== value)) {
        authSnapshots.clear();
        resolver.clear();
      }
    },
    shouldRefreshBeforeModelRequest() {
      return true;
    },
    async refreshBeforeModelRequest(input) {
      input.abortSignal?.throwIfAborted();
      const providerId = input.providerId.trim();
      const access = input.accountAccess;
      if (!access || access.mode !== "individual-coding-plan") {
        throw new Error(`Standalone Account Provider request identity is invalid: ${providerId}`);
      }
      const currentIdentity = (
        await credentialStore.load(standaloneAccountIdentityCredentialKey(providerId))
      )?.trim();
      if (!currentIdentity)
        throw new Error(`Standalone Account Provider credentials have expired: ${providerId}`);
      const family = access.accountType;
      if (!family) throw new Error("project_token_account_required");
      const sourceKey = standaloneAccountAuthSourceCredentialKey(providerId);
      const source = await credentialStore.load(sourceKey);
      const oauthKey = oauthCredentialKey(family);
      const oauth =
        source === "manual" ? undefined : (await credentialStore.load(oauthKey))?.trim();
      const useOAuth = source === "oauth" || (source !== "manual" && Boolean(oauth));
      let apiKey: string | undefined;
      let apiKeyId: string | undefined;
      let accountScope: string | undefined;
      if (useOAuth) {
        if (!oauth) {
          resolver.clear();
          throw new Error("project_token_login_required");
        }
        accountScope = createHash("sha256")
          .update(JSON.stringify([providerId, family, currentIdentity, oauth]))
          .digest("hex");
        if (
          (input.expectedAccountScope && input.expectedAccountScope !== accountScope) ||
          (input.rejectedProjectTokenFingerprint && !input.expectedAccountScope)
        )
          throw new Error("project_token_scope_invalidated");
        if (source !== "oauth") await credentialStore.save(sourceKey, "oauth");
        authSnapshots.set(oauthKey, oauth);
        authSnapshots.set(standaloneAccountIdentityCredentialKey(providerId), currentIdentity);
        authSnapshots.set(sourceKey, "oauth");
        const material = await resolver.resolveMaterial(
          {
            family,
            accessToken: oauth,
            accountIdentity: currentIdentity,
            rejectedProjectTokenFingerprint: input.rejectedProjectTokenFingerprint,
            trace: input.traceContext,
          },
          { signal: input.abortSignal },
        );
        apiKey = material.token;
        apiKeyId = material.apiKeyId;
        // During the request period, only the token of the current account will be delivered; late issuance cannot cover the logged out/switched login state.
        if (
          (await credentialStore.load(oauthKey))?.trim() !== oauth ||
          (
            await credentialStore.load(standaloneAccountIdentityCredentialKey(providerId))
          )?.trim() !== currentIdentity ||
          (await credentialStore.load(sourceKey)) !== "oauth"
        ) {
          resolver.clear();
          throw new Error("project_token_scope_invalidated");
        }
      } else if (source === "manual") {
        if (input.expectedAccountScope || input.rejectedProjectTokenFingerprint)
          throw new Error("project_token_scope_invalidated");
        apiKey = (
          await credentialStore.load(
            standaloneAccountProviderCredentialKey({
              providerId,
              accountIdentity: currentIdentity,
            }),
          )
        )?.trim();
      }
      if (!useOAuth && source !== "manual") {
        // The old format cannot distinguish between manual and OAuth derived keys; when there is no login state, it requires re-selecting the login method and prohibits guessing and fallback.
        resolver.clear();
        throw new Error("project_token_login_required");
      }
      input.abortSignal?.throwIfAborted();
      if (!apiKey) {
        throw new Error(`Standalone Account Provider Missing request credentials: ${providerId}`);
      }
      return {
        headersApplied: true,
        requestAuth: {
          apiKey,
          ...(apiKeyId ? { apiKeyId } : {}),
          ...(accountScope ? { accountScope } : {}),
        },
      };
    },
  };
}
