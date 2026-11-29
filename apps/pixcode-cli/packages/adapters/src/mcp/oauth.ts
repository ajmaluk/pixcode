import { createHash, randomBytes } from "node:crypto";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthClientProvider,
  OAuthDiscoveryState,
  OAuthTokens,
} from "@modelcontextprotocol/client";
import type { Logger, McpOAuthConfig } from "@pixcode/contracts";
import {
  createLocalhostOAuthCallbackServer,
  type LocalhostOAuthCallbackServer,
} from "../auth/localhost-callback.js";
import {
  createSharedPixCodeCredentialStore,
  type SharedPixCodeCredentialStore,
} from "../auth/shared-credentials.js";
import {
  deriveCredentialPair,
  isCanonicalCredentials,
  isRecord,
  MCP_OAUTH_CANONICAL_CREDENTIALS_KEY,
  MCP_OAUTH_SUPPORTED_CREDENTIAL_VERSIONS,
  publishCanonicalCredentials,
  type McpOAuthCanonicalCredentials,
} from "./oauth-credentials.js";
import { createInteractiveAuthorizationRequiredError } from "./oauth-errors.js";
import {
  loadDiscoveryRecord,
  saveDiscoveryRecord,
  type McpOAuthAuthorizationContext,
} from "./oauth-shared.js";

const DEFAULT_MCP_OAUTH_CALLBACK_TIMEOUT_MS = 5 * 60 * 1000;

interface CredentialSnapshot<T> {
  raw: string;
  value: T;
}

interface StoredCredentialPair {
  clientInformation?: OAuthClientInformationMixed;
  source: "canonical" | "legacy";
  tokens?: OAuthTokens;
}

type TransactionClientSource = "canonical" | "legacy" | "registered";
type McpAuthorizationCodeOAuthConfig = Extract<McpOAuthConfig, { type: "authorization_code" }>;

export type { McpOAuthAuthorizationContext };

export interface McpOAuthRuntimeOptions {
  authorizationTimeoutMs?: number;
  credentialStore?: SharedPixCodeCredentialStore;
  onAuthorizationRequired?: (context: McpOAuthAuthorizationContext) => Promise<void> | void;
  openAuthorizationUrl?: (context: McpOAuthAuthorizationContext) => Promise<void> | void;
}

export interface McpOAuthSession {
  close(): Promise<void>;
  readonly provider: OAuthClientProvider;
  readonly timeoutMs: number;
  hasPendingAuthorization(): boolean;
  waitForAuthorizationCallback(): Promise<URLSearchParams>;
}

export async function createMcpAuthorizationCodeOAuthSession(input: {
  adapterInstanceId?: string;
  config: McpAuthorizationCodeOAuthConfig;
  logger?: Logger;
  options?: McpOAuthRuntimeOptions;
  serverName: string;
  serverUrl: string;
}): Promise<McpOAuthSession> {
  const state = randomBytes(24).toString("base64url");
  const callbackPath = normalizeCallbackPath(input.config.redirectPath, input.serverName);
  const callbackServer = await createLocalhostOAuthCallbackServer({
    callbackPath,
    state,
  });
  const credentialStore = input.options?.credentialStore ?? createSharedPixCodeCredentialStore();
  const keyPrefix = createCredentialKeyPrefix(input.serverName, input.serverUrl, input.config);
  const provider = new PixCodeMcpAuthorizationCodeProvider({
    adapterInstanceId: input.adapterInstanceId,
    callbackServer,
    config: input.config,
    credentialStore,
    keyPrefix,
    logger: input.logger,
    onAuthorizationRequired: input.options?.onAuthorizationRequired,
    openAuthorizationUrl: input.options?.openAuthorizationUrl,
    serverName: input.serverName,
    state,
  });

  return {
    close: async () => {
      await callbackServer.close();
      await provider.close();
    },
    provider,
    timeoutMs: input.options?.authorizationTimeoutMs ?? DEFAULT_MCP_OAUTH_CALLBACK_TIMEOUT_MS,
    hasPendingAuthorization: () => provider.hasPendingAuthorization(),
    waitForAuthorizationCallback: async () => {
      const callback = await callbackServer.waitForCallback();
      return new URL(callback.url).searchParams;
    },
  };
}

class PixCodeMcpAuthorizationCodeProvider implements OAuthClientProvider {
  private readonly adapterInstanceId?: string;
  private readonly callbackServer: LocalhostOAuthCallbackServer;
  private readonly config: McpAuthorizationCodeOAuthConfig;
  private readonly credentialStore: SharedPixCodeCredentialStore;
  private readonly keyPrefix: string;
  private readonly logger?: Logger;
  private readonly onAuthorizationRequired?: (
    context: McpOAuthAuthorizationContext,
  ) => Promise<void> | void;
  private readonly openAuthorizationUrl?: (
    context: McpOAuthAuthorizationContext,
  ) => Promise<void> | void;
  private readonly serverName: string;
  private readonly stateValue: string;
  private readonly transactionId: string;
  private canonicalSnapshot?: CredentialSnapshot<McpOAuthCanonicalCredentials>;
  private credentialSnapshotsLoaded = false;
  private legacyClientSnapshot?: CredentialSnapshot<OAuthClientInformationMixed>;
  private legacyTokensSnapshot?: CredentialSnapshot<OAuthTokens>;
  private storedCredentialPair?: StoredCredentialPair;
  private storedCredentialPairLoaded = false;
  private pendingAuthorization = false;
  private transactionClientInformation?: OAuthClientInformationMixed;
  private transactionClientSource?: TransactionClientSource;
  private verifierPersisted = false;

  constructor(input: {
    adapterInstanceId?: string;
    callbackServer: LocalhostOAuthCallbackServer;
    config: McpAuthorizationCodeOAuthConfig;
    credentialStore: SharedPixCodeCredentialStore;
    keyPrefix: string;
    logger?: Logger;
    onAuthorizationRequired?: (context: McpOAuthAuthorizationContext) => Promise<void> | void;
    openAuthorizationUrl?: (context: McpOAuthAuthorizationContext) => Promise<void> | void;
    serverName: string;
    state: string;
  }) {
    this.adapterInstanceId = input.adapterInstanceId;
    this.callbackServer = input.callbackServer;
    this.config = input.config;
    this.credentialStore = input.credentialStore;
    this.keyPrefix = input.keyPrefix;
    this.logger = input.logger;
    this.onAuthorizationRequired = input.onAuthorizationRequired;
    this.openAuthorizationUrl = input.openAuthorizationUrl;
    this.serverName = input.serverName;
    this.stateValue = input.state;
    this.transactionId = createHash("sha256").update(input.state).digest("hex");
  }

  get redirectUrl(): string {
    return this.callbackServer.callbackUrl;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: this.config.clientName ?? `PixCode ${this.serverName}`,
      grant_types: ["authorization_code", "refresh_token"],
      redirect_uris: [this.redirectUrl],
      response_types: ["code"],
      ...(this.config.clientSecret ? { token_endpoint_auth_method: "client_secret_basic" } : {}),
      ...(this.config.scope ? { scope: this.config.scope } : {}),
    };
  }

  state(): string {
    return this.stateValue;
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    if (this.config.clientId) {
      return {
        client_id: this.config.clientId,
        ...(this.config.clientSecret ? { client_secret: this.config.clientSecret } : {}),
      };
    }
    if (this.transactionClientInformation) {
      return this.transactionClientInformation;
    }

    const storedPair = await this.loadStoredCredentialPair();
    if (storedPair?.clientInformation) {
      this.transactionClientInformation = storedPair.clientInformation;
      this.transactionClientSource = storedPair.source;
      return this.transactionClientInformation;
    }

    // Reason for repair (transition seam of root cause 2): Returning undefined will cause the SDK to do a dynamic registration immediately, and DCR's
    // Attribution has been transferred to Phase 2 as a whole. Without client, there is no refresh token. Originally, only interactive authorization is possible.
    // Therefore, interactiveRequired is thrown directly here to avoid leaving a registration on the authorization server that will never be used.
    throw createInteractiveAuthorizationRequiredError({
      reason: "no_credentials",
      serverName: this.serverName,
    });
  }

  async saveClientInformation(clientInformation: OAuthClientInformationMixed): Promise<void> {
    // Reason for fix: MCP SDK will read the provider again during authorization code exchange.
    // The dynamic registration result must be fixed in the provider instance corresponding to the current state; at the same time, it must be written to the legacy client first
    // As the recovery seed after the provider is rebuilt. Subsequent read-only memory values ​​of the current transaction will not be overwritten by concurrent registration.
    await this.credentialStore.save(
      this.key("client_information"),
      JSON.stringify(clientInformation),
    );
    this.transactionClientInformation = clientInformation;
    this.transactionClientSource = "registered";
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    return (await this.loadStoredCredentialPair())?.tokens;
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    const clientInformation = await this.clientInformation();
    if (!clientInformation) {
      throw new Error(`Missing MCP OAuth client information for ${this.serverName}`);
    }
    const previousTokens = this.storedCredentialPair?.tokens;
    // Publish through shared helper to ensure that Phase 2 is completely consistent with the canonical form written by this provider
    // (Including the unique generation for each publication). client and refresh token must come from the same authorization,
    // The three keys are still written atomically in the same cross-process read-modify-write critical section.
    const published = await publishCanonicalCredentials(this.credentialStore, this.keyPrefix, {
      clientInformation,
      publishedBy: this.transactionId,
      tokens,
    });
    this.canonicalSnapshot = { raw: published.raw, value: published.canonical };
    this.legacyClientSnapshot = { raw: published.legacyClientRaw, value: clientInformation };
    this.legacyTokensSnapshot = { raw: published.legacyTokensRaw, value: tokens };
    this.credentialSnapshotsLoaded = true;
    this.storedCredentialPair = {
      clientInformation,
      source: "legacy",
      tokens,
    };
    this.storedCredentialPairLoaded = true;
    this.transactionClientSource = "canonical";
    // Reason for repair: Authorization and refresh failed in the past, and only authorization.required can be seen in the log.
    // It is impossible to determine whether a refresh was successful or not. Only the security identification and form are recorded, and no token plain text is recorded.
    this.logger?.info("MCP OAuth credentials published", {
      event: "mcp.oauth.credentials.published",
      ...this.logContext(),
      clientIdHash: hashIdentifier(clientInformation.client_id),
      grantKind: previousTokens ? "refresh" : "authorization_code",
      hasRefreshToken: Boolean(tokens.refresh_token),
      publishedGeneration: published.generation.slice(0, 12),
      refreshTokenRotated: Boolean(
        previousTokens?.refresh_token &&
          tokens.refresh_token &&
          previousTokens.refresh_token !== tokens.refresh_token,
      ),
      status: "completed",
      tokenExpiresInSeconds: tokens.expires_in,
    });
  }

  async redirectToAuthorization(authorizationUrl: URL): Promise<void> {
    this.pendingAuthorization = true;
    // Reason to fix (transition seam for root cause 2): This provider reuses the persistent DCR client, and its redirect_uris
    // Locked at the random port at the time of registration, `authorizationUrl` may contain "old client_id + new redirect_uri".
    // The authorization server prohibits bounces and rendering error pages in place according to RFC 6749 §4.1.2.1. The callback never arrives and retries never heal themselves.
    // So the URL is no longer projected and the browser is not opened. Instead, interactiveRequired is thrown and the adapter orchestration layer
    // Move fresh DCR authorization transactions into Phase 2 (see docs/mcp-oauth-two-phase.md §4.7).
    this.logger?.warn("MCP OAuth authorization handed off to interactive transaction", {
      event: "mcp.oauth.authorization.handoff",
      ...this.logContext(),
      callbackPort: Number(new URL(this.redirectUrl).port),
      status: "cancelled",
    });
    void authorizationUrl;
    throw createInteractiveAuthorizationRequiredError({
      reason: "legacy_provider_seam",
      serverName: this.serverName,
    });
  }

  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    await this.credentialStore.save(this.verifierKey(), codeVerifier);
    this.verifierPersisted = true;
  }

  async codeVerifier(): Promise<string> {
    const codeVerifier = await this.credentialStore.load(this.verifierKey());
    if (!codeVerifier) {
      throw new Error(`Missing MCP OAuth PKCE verifier for ${this.serverName}`);
    }
    this.verifierPersisted = true;
    return codeVerifier;
  }

  async saveDiscoveryState(state: OAuthDiscoveryState): Promise<void> {
    // Share the same timestamped discovery record with Phase 2: otherwise one side refreshes the AS metadata, and the other side
    // It is still possible to use the old cache without TTL.
    await saveDiscoveryRecord(this.credentialStore, this.keyPrefix, state);
  }

  async discoveryState(): Promise<OAuthDiscoveryState | undefined> {
    return await loadDiscoveryRecord(this.credentialStore, this.keyPrefix);
  }

  async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery") {
    // Reason for repair: In the past, refresh failures were only classified within the SDK, without leaving any traces on the PixCode side, and could not be distinguished afterwards.
    // Token expiration, revoked, client mismatch and temporary server-side errors (see docs/analysis for observability gaps).
    // The SDK does not pass the OAuth error code to the provider, but the invalidation scope corresponds to one:
    // tokens ← invalid_grant; client/all ← invalid_client / unauthorized_client.
    this.logger?.warn("MCP OAuth credentials invalidated", {
      event: "mcp.oauth.credentials.invalidated",
      ...this.logContext(),
      invalidationScope: scope,
      status: "failed",
    });
    if (scope === "all" || scope === "client" || scope === "tokens") {
      await this.invalidateCredentialSnapshot(scope);
    }
    if (scope === "all" || scope === "verifier") {
      await this.clearVerifier();
    }
    if (scope === "all" || scope === "discovery") {
      await this.credentialStore.delete(this.key("discovery_state"));
    }
  }

  hasPendingAuthorization(): boolean {
    return this.pendingAuthorization;
  }

  async close(): Promise<void> {
    // Reason for fix: PKCE verifier only belongs to the current state. This transaction must be cleaned up when the adapter times out or is closed.
    // A verifier that is pending for another concurrent authorization under the same MCP configuration can no longer be deleted. Cleaning is best-effort:
    // When the token exchange has been successful, a lock timeout or corrupted file cannot reverse the primary link to a connection failure.
    try {
      await this.clearVerifier();
    } catch (error) {
      this.logger?.warn("MCP OAuth verifier cleanup failed", {
        event: "mcp.oauth.verifier.cleanup_failed",
        adapterInstanceId: this.adapterInstanceId,
        error: error instanceof Error ? error.message : String(error),
        mcpServerName: this.serverName,
        oauthStateId: this.transactionId.slice(0, 16),
        processId: process.pid,
        status: "failed",
      });
    }
    this.transactionClientInformation = undefined;
    this.transactionClientSource = undefined;
    this.resetCredentialSnapshots();
  }

  private async invalidateCredentialSnapshot(scope: "all" | "client" | "tokens"): Promise<void> {
    await this.loadCredentialSnapshots();
    const canonicalSnapshot = this.canonicalSnapshot;
    const expectedValues: Record<string, string> = {};
    if (canonicalSnapshot) {
      expectedValues[this.key(MCP_OAUTH_CANONICAL_CREDENTIALS_KEY)] = canonicalSnapshot.raw;
    }
    if ((scope === "all" || scope === "client") && this.legacyClientSnapshot) {
      expectedValues[this.key("client_information")] = this.legacyClientSnapshot.raw;
    }
    if (
      (scope === "all" || scope === "client" || scope === "tokens") &&
      this.legacyTokensSnapshot
    ) {
      expectedValues[this.key("tokens")] = this.legacyTokensSnapshot.raw;
    }
    const deleted = await this.credentialStore.deleteIfValues(expectedValues);
    const canonicalDeleted = canonicalSnapshot
      ? deleted[this.key(MCP_OAUTH_CANONICAL_CREDENTIALS_KEY)]
      : undefined;
    this.logger?.warn("MCP OAuth credential snapshot invalidation resolved", {
      event: "mcp.oauth.credentials.invalidate_snapshot",
      ...this.logContext(),
      canonicalDeleted,
      // canonicalDeleted=false means compare-and-delete failed: another transaction has published a new pair,
      // The winner must be retained for this invalidation. This is a normal result of concurrent closure and is not an error.
      hadCanonicalSnapshot: Boolean(canonicalSnapshot),
      invalidationScope: scope,
      legacyClientDeleted: deleted[this.key("client_information")],
      legacyTokensDeleted: deleted[this.key("tokens")],
      status: canonicalDeleted === false ? "cancelled" : "completed",
    });

    if (scope === "all" || scope === "client") {
      this.transactionClientInformation = undefined;
      this.transactionClientSource = undefined;
    } else if (
      this.transactionClientSource === "canonical" ||
      (canonicalSnapshot && this.transactionClientSource === "legacy")
    ) {
      if (canonicalDeleted === false) {
        // Reason for repair: When the current snapshot has been replaced by other processes, the failed party cannot delete the new pair; clear the local cache,
        // Have the same retry of the SDK re-read the client/tokens issued by the winning transaction.
        this.transactionClientInformation = undefined;
        this.transactionClientSource = undefined;
      } else if (canonicalDeleted === true) {
        // The token has expired but the dynamic client can still be used for re-authorization with the current provider.
        this.transactionClientSource = "registered";
      }
    }

    this.resetCredentialSnapshots();
  }

  private async loadCredentialSnapshots(): Promise<void> {
    if (this.credentialSnapshotsLoaded) return;
    const canonicalKey = this.key(MCP_OAUTH_CANONICAL_CREDENTIALS_KEY);
    const legacyClientKey = this.key("client_information");
    const legacyTokensKey = this.key("tokens");
    const values = await this.credentialStore.loadMany([
      canonicalKey,
      legacyClientKey,
      legacyTokensKey,
    ]);
    const parsedCanonicalSnapshot = await this.parseJsonSnapshot<McpOAuthCanonicalCredentials>(
      canonicalKey,
      values[canonicalKey],
    );
    let canonicalSnapshot: CredentialSnapshot<McpOAuthCanonicalCredentials> | undefined;
    if (
      parsedCanonicalSnapshot &&
      isRecord(parsedCanonicalSnapshot.value) &&
      typeof parsedCanonicalSnapshot.value.version === "number" &&
      !MCP_OAUTH_SUPPORTED_CREDENTIAL_VERSIONS.has(parsedCanonicalSnapshot.value.version)
    ) {
      // Reason for fix: CLI and desktop will be upgraded independently but share the credentials file. Older versions can only ignore unknown versions,
      // A canonical pair written with a new version cannot be deleted as corrupted data.
    } else if (parsedCanonicalSnapshot && !isCanonicalCredentials(parsedCanonicalSnapshot.value)) {
      await this.credentialStore.deleteIfValue(canonicalKey, parsedCanonicalSnapshot.raw);
    } else {
      canonicalSnapshot = parsedCanonicalSnapshot;
    }
    const legacyClientSnapshot = await this.parseJsonSnapshot<OAuthClientInformationMixed>(
      legacyClientKey,
      values[legacyClientKey],
    );
    const legacyTokensSnapshot = await this.parseJsonSnapshot<OAuthTokens>(
      legacyTokensKey,
      values[legacyTokensKey],
    );

    // Reason for fix: Shared credential reading may throw an error due to lock timeout or temporary I/O failure. Only after the full snapshot is successful
    // Only the cache and loaded flags are released to ensure that the next call to the same provider will still be retried.
    this.canonicalSnapshot = canonicalSnapshot;
    this.legacyClientSnapshot = legacyClientSnapshot;
    this.legacyTokensSnapshot = legacyTokensSnapshot;
    this.credentialSnapshotsLoaded = true;
  }

  private async parseJsonSnapshot<T>(
    key: string,
    raw: string | null | undefined,
  ): Promise<CredentialSnapshot<T> | undefined> {
    if (!raw) return undefined;
    try {
      return { raw, value: JSON.parse(raw) as T };
    } catch {
      await this.credentialStore.deleteIfValue(key, raw);
      return undefined;
    }
  }

  private async loadStoredCredentialPair(): Promise<StoredCredentialPair | undefined> {
    if (this.storedCredentialPairLoaded) return this.storedCredentialPair;
    await this.loadCredentialSnapshots();
    // Delegate to shared pure functions: There can only be one copy of the cross-compatibility rules for canonical and legacy images, so you must write them in both places.
    // diverge. Derived from the snapshot that has been read, the credential file will not be read again; the snapshot itself still remains in this class, because
    // compare-and-delete requires the original value read by the initiator.
    const pair = deriveCredentialPair({
      canonicalRaw: this.canonicalSnapshot?.raw,
      legacyClientRaw: this.legacyClientSnapshot?.raw,
      legacyTokensRaw: this.legacyTokensSnapshot?.raw,
    });
    this.storedCredentialPair = pair
      ? {
          ...(pair.clientInformation ? { clientInformation: pair.clientInformation } : {}),
          source: pair.source,
          ...(pair.tokens ? { tokens: pair.tokens } : {}),
        }
      : undefined;
    this.storedCredentialPairLoaded = true;
    return this.storedCredentialPair;
  }


  private resetCredentialSnapshots(): void {
    this.canonicalSnapshot = undefined;
    this.credentialSnapshotsLoaded = false;
    this.legacyClientSnapshot = undefined;
    this.legacyTokensSnapshot = undefined;
    this.storedCredentialPair = undefined;
    this.storedCredentialPairLoaded = false;
  }

  private async loadJson<T>(name: string): Promise<T | undefined> {
    const raw = await this.credentialStore.load(this.key(name));
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      await this.credentialStore.deleteIfValue(this.key(name), raw);
      return undefined;
    }
  }

  private async saveJson(name: string, value: unknown): Promise<void> {
    await this.credentialStore.save(this.key(name), JSON.stringify(value));
  }

  private key(name: string): string {
    return `${this.keyPrefix}:${name}`;
  }

  /** Concurrent diagnostic logs only allow security identifiers: PID, adapter id, credential key prefix, state short hash. */
  private logContext(): Record<string, unknown> {
    return {
      adapterInstanceId: this.adapterInstanceId,
      credentialKeyPrefix: this.keyPrefix,
      mcpServerName: this.serverName,
      oauthStateId: this.transactionId.slice(0, 16),
      processId: process.pid,
    };
  }

  private verifierKey(): string {
    return this.key(`code_verifier:${this.stateValue}`);
  }

  private async clearVerifier(): Promise<void> {
    if (!this.verifierPersisted) return;
    await this.credentialStore.delete(this.verifierKey());
    this.verifierPersisted = false;
  }
}

/** Log desensitization summary: client_id and other identifiers only record the hash prefix, not the original value. */
function hashIdentifier(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

function normalizeCallbackPath(value: string | undefined, serverName: string): string {
  const fallback = `/oauth/callback/mcp/${encodeURIComponent(serverName)}`;
  if (!value) return fallback;
  return value.startsWith("/") ? value : `/${value}`;
}

export function createCredentialKeyPrefix(
  serverName: string,
  serverUrl: string,
  config: McpAuthorizationCodeOAuthConfig,
): string {
  // OAuth token and dynamic client registration both rely on authorization semantics, and must be re-authorized when scope/client/redirect changes.
  const hash = createHash("sha256")
    .update(
      [
        serverName,
        serverUrl,
        config.clientId ?? "",
        config.scope ?? "",
        config.redirectPath ?? "",
      ].join("\n"),
    )
    .digest("hex")
    .slice(0, 24);
  return `mcp:oauth:${hash}`;
}

export async function clearMcpServerOAuthCredentials(input: {
  credentialStore?: SharedPixCodeCredentialStore;
  env?: Record<string, string | undefined>;
  oauth?: McpAuthorizationCodeOAuthConfig;
  serverName: string;
  serverUrl: string;
}): Promise<void> {
  const credentialStore =
    input.credentialStore ?? createSharedPixCodeCredentialStore({ env: input.env });
  const keyPrefix = createCredentialKeyPrefix(
    input.serverName,
    input.serverUrl,
    input.oauth ?? { type: "authorization_code" },
  );
  await Promise.all([
    credentialStore.delete(`${keyPrefix}:${MCP_OAUTH_CANONICAL_CREDENTIALS_KEY}`),
    credentialStore.delete(`${keyPrefix}:client_information`),
    credentialStore.delete(`${keyPrefix}:tokens`),
    credentialStore.delete(`${keyPrefix}:pending_authorization`),
    credentialStore.delete(`${keyPrefix}:discovery_state`),
    credentialStore.delete(`${keyPrefix}:discovery_fetched_at`),
  ]);
}
