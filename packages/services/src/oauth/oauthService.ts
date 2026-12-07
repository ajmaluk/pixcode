/* eslint-disable max-lines -- OAuthService centrally maintains the OAuth session life cycle and provider switching boundaries. The current review fix only narrows the background migration writing conditions. */
import { randomBytes } from "node:crypto";
import { Emitter } from "@pixcode/rpc";
import {
  formatLogPrefix,
  type ApiClient,
  SUPABASE_PROVIDER_ID,
  type OAuthCallbackResult,
  type OAuthAccountAvailability,
  type OAuthCachedSessionRestoreResult,
  type OAuthProviderId,
  type OAuthProviderMeta,
  type OAuthSessionState,
  type OAuthStartResponse,
  type OAuthTokenSet,
  type OAuthUserProfile,
  type UserInfo,
  resolveJwtExpiration,
} from "@pixcode/shared";
import type { ICredentialService } from "../credential/credential.js";
import type { CredentialFileGuard } from "@pixcode/shared/node";
import { createServiceLogger } from "../logger/serviceLogger.js";
import type { IOAuthService } from "./oauth.js";
import { isCurrentOAuthCredentialRequest } from "#src/oauth/oauthUnauthorizedRequest.js";
import { hasOAuthAuthorizationCode, parseOAuthLoginAttribution } from "./callbackAttribution.js";
import { withProviderProfileSchema } from "./oauthProfileSchema.js";
import { createOAuthProviderAdapters, type OAuthProviderAdapter } from "./providers/index.js";
import { OAuthCredentialRepo } from "./repo/oauthCredentialRepo.js";
import { createOAuthRuntimeConfig } from "./runtimeConfig.js";

/** OAuth timeout (5 minutes) */
const OAUTH_TIMEOUT_MS = 5 * 60 * 1000;
const COMPLETED_STATE_GRACE_MS = 30 * 1000;
const PIXCODE_JWT_TOKEN_KEY = "pixcodejwttoken";
const log = (...args: unknown[]) =>
  console.log(formatLogPrefix("oauthService", process.pid), ...args);
const serviceLog = createServiceLogger("oauthService");

interface PendingState {
  credentialGuard?: CredentialFileGuard;
  state: string;
  provider: OAuthProviderId;
  timeout: NodeJS.Timeout;
  phase: "awaiting-attribution-or-code" | "awaiting-code-after-attribution";
  completions?: Set<Promise<OAuthCallbackResult | null>>;
  expectedSession: Readonly<Record<string, string | null>>;
  redirectUri?: string;
}

interface OAuthServiceDependencies {
  captureCredentialGuard?: () => Promise<CredentialFileGuard>;
  adapters?: OAuthProviderAdapter[];
  apiClient?: ApiClient;
  now?: () => number;
  monotonicNow?: () => number;
  env?: NodeJS.ProcessEnv;
  onProviderLogout?: (provider: OAuthProviderId, accountIdentity?: string | null) => Promise<void>;
}

function callbackParamsFromUrl(url: string): URLSearchParams {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.searchParams);
  const hash = parsed.hash.startsWith("#") ? parsed.hash.slice(1) : parsed.hash;
  for (const [key, value] of new URLSearchParams(hash)) {
    if (!params.has(key)) params.set(key, value);
  }
  return params;
}

function hasCallbackCompletion(params: URLSearchParams): boolean {
  return hasOAuthAuthorizationCode(params) || Boolean(params.get("access_token")?.trim());
}

function toUserInfo(profile: OAuthUserProfile): UserInfo {
  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
  };
}

function isSameOAuthProfile(left: OAuthUserProfile, right: OAuthUserProfile): boolean {
  return (
    left.id === right.id &&
    left.username === right.username &&
    left.displayName === right.displayName &&
    left.avatarUrl === right.avatarUrl &&
    JSON.stringify(left.rawProfile ?? null) === JSON.stringify(right.rawProfile ?? null)
  );
}

/**
 * OAuth authentication service implementation
 *
 * Runs in the host process and manages the complete life cycle of the OAuth process.
 */
export class OAuthService implements IOAuthService {
  private readonly sessionChanges = new Emitter<OAuthSessionState>();
  readonly onDidChangeSession = this.sessionChanges.event;
  private readonly credentialService: ICredentialService;
  private readonly captureCredentialGuard?: () => Promise<CredentialFileGuard>;
  private readonly repo: OAuthCredentialRepo;
  private readonly adapters = new Map<OAuthProviderId, OAuthProviderAdapter>();
  private readonly now: () => number;
  private readonly monotonicNow: () => number;
  private readonly onProviderLogout?: (
    provider: OAuthProviderId,
    accountIdentity?: string | null,
  ) => Promise<void>;
  private readonly apiClient?: ApiClient;
  private readonly env: NodeJS.ProcessEnv;
  private pendingState: PendingState | null = null;
  private oauthFlowStartGeneration = 0;
  private oauthFlowStartProvider: OAuthProviderId | null = null;
  private oauthSessionGeneration = 0;
  private sessionMutationQueue: Promise<unknown> = Promise.resolve();
  private recentlyCompletedState: {
    credentialGuard?: CredentialFileGuard;
    generation: number;
    expiresAt: number;
    provider: OAuthProviderId;
    state: string;
  } | null = null;

  constructor(credentialService: ICredentialService, dependencies: OAuthServiceDependencies = {}) {
    this.credentialService = credentialService;
    this.captureCredentialGuard = dependencies.captureCredentialGuard;
    this.now = dependencies.now ?? Date.now;
    this.monotonicNow = dependencies.monotonicNow ?? (() => performance.now());
    this.onProviderLogout = dependencies.onProviderLogout;
    this.apiClient = dependencies.apiClient;
    this.env = dependencies.env ?? process.env;

    const adapters =
      dependencies.adapters ??
      createOAuthProviderAdapters(createOAuthRuntimeConfig(dependencies.env), {
        apiClient: dependencies.apiClient,
      });

    for (const adapter of adapters) {
      this.adapters.set(adapter.providerId, adapter);
    }
    this.repo = new OAuthCredentialRepo(credentialService, {
      providerIds: adapters.map((adapter) => adapter.providerId),
      onCorruptOAuthSessionCleared: async (providers) => {
        this.sessionChanges.fire("signed-out");
        // Failure to decrypt local OAuth credentials is equivalent to forcing a logout.
        // The repo can only clear the OAuth namespace, and the derived Start/Coding Plan provider key must be returned to the service layer for cleaning.
        await this.notifyProvidersLogout(providers);
      },
    });
  }

  async getProviders(): Promise<OAuthProviderMeta[]> {
    return [...this.adapters.values()]
      .map((adapter) => adapter.meta)
      .filter((meta) => meta.enabled)
      .sort((a, b) => a.order - b.order);
  }

  async getActiveProvider(): Promise<OAuthProviderId | null> {
    return this.repo.getActiveProvider();
  }

  async getAccountAvailability(): Promise<OAuthAccountAvailability> {
    return this.repo.loadAccountAvailability();
  }

  getWebsiteSession() {
    return this.repo.loadWebsiteSession();
  }

  async refreshAccountProfile(
    expected?: Pick<OAuthAccountAvailability, "loginProvider" | "userId" | "sessionRevision">,
  ): Promise<OAuthAccountAvailability> {
    const snapshot = await this.repo.loadSessionSnapshot();
    const provider = snapshot["oauth:active_provider"];
    const profile = provider ? this.repo.profileFromSnapshot(snapshot, provider) : null;
    // Reject refresh from old business requests: Login or exit may have been completed in another process after classification.
    if (
      expected &&
      (expected.loginProvider !== provider ||
        expected.userId !== profile?.id ||
        expected.sessionRevision !== (snapshot["oauth:session_revision"] ?? null))
    ) {
      return this.getAccountAvailability();
    }
    // The PixCode account has no associated business credentials that need to be supplemented, and the current availability projection is returned directly.
    return this.getAccountAvailability();
  }

  async restoreCachedSession(): Promise<UserInfo | null> {
    const result = await this.restoreCachedSessionState();
    return result.status === "authenticated" ? result.userInfo : null;
  }

  async restoreCachedSessionState(): Promise<OAuthCachedSessionRestoreResult> {
    return this.withCurrentCredentialStore(() => this.restoreCachedSessionStateInternal());
  }

  private async withCurrentCredentialStore<T>(operation: () => Promise<T>): Promise<T> {
    const guard = await this.captureCredentialGuard?.();
    return guard ? guard(operation) : operation();
  }

  private async restoreCachedSessionStateInternal(): Promise<OAuthCachedSessionRestoreResult> {
    const restoreGeneration = this.oauthSessionGeneration;
    const snapshot = await this.repo.loadSessionSnapshot();
    const activeProvider = snapshot["oauth:active_provider"];
    if (!activeProvider) {
      log("restoreCachedSession skipped: no active provider");
      return { status: "signed-out" };
    }

    const adapter = this.adapters.get(activeProvider);
    if (!adapter || !adapter.meta.enabled) {
      log(
        "restoreCachedSession aborted: provider unavailable, clearing active provider:",
        activeProvider,
      );
      if (!(await this.repo.clearActiveSession(snapshot))) return this.restoreCachedSessionState();
      return { status: "signed-out" };
    }

    const profile = this.repo.profileFromSnapshot(snapshot, activeProvider);
    if (!profile) {
      // OAuth token has a limited life cycle. If it relies heavily on remote userinfo verification during startup,
      // Although the user has just logged in, he or she may be misjudged as not logged in because the access_token has expired.
      // Here, the priority is to read the user_info that is persisted when the login is successful. As long as the user does not log out manually, the display state is restored according to the cache.
      log("restoreCachedSession skipped: missing cached user profile:", activeProvider);
      return { status: "signed-out" };
    }

    const tokens = [PIXCODE_JWT_TOKEN_KEY, `oauth:${activeProvider}:access_token`].map((key) => ({
      key,
      value: snapshot[key]?.trim() ?? "",
    }));
    const hasSupabaseRefreshToken =
      activeProvider === SUPABASE_PROVIDER_ID &&
      Boolean(snapshot[`oauth:${activeProvider}:refresh_token`]?.trim());
    const accessTokenValue = snapshot[`oauth:${activeProvider}:access_token`]?.trim() ?? "";
    const expired = tokens.find(
      ({ key, value }) =>
        value &&
        !(
          hasSupabaseRefreshToken &&
          (key === `oauth:${activeProvider}:access_token` ||
            (key === PIXCODE_JWT_TOKEN_KEY && value === accessTokenValue))
        ) &&
        resolveJwtExpiration(value, this.now()).kind === "expired",
    );
    if (expired) {
      serviceLog.info("cached session invalidated because login JWT expired", {
        provider: activeProvider,
        credentialKey: expired.key,
      });
      const invalidated = await this.invalidateExpiredCachedSession(
        restoreGeneration,
        activeProvider,
        profile,
        expired.value,
        snapshot,
        expired.key,
      );
      if (!invalidated) {
        return this.restoreCachedSessionState();
      }
      return { status: "reauthentication-required", reason: "jwt-expired" };
    }

    log("restoreCachedSession restored:", activeProvider, profile.id);
    return { status: "authenticated", userInfo: toUserInfo(profile) };
  }

  private async invalidateExpiredCachedSession(
    expectedGeneration: number,
    expectedProvider: OAuthProviderId,
    expectedProfile: OAuthUserProfile,
    expectedJwt: string,
    expectedSnapshot: Readonly<Record<string, string | null>>,
    credentialKey = PIXCODE_JWT_TOKEN_KEY,
  ): Promise<boolean> {
    const invalidated = await this.runSessionMutation(async () => {
      const snapshot = await this.repo.loadSessionSnapshot();
      const currentProvider = snapshot["oauth:active_provider"];
      const currentProfile = this.repo.profileFromSnapshot(snapshot, expectedProvider);
      const currentJwt = snapshot[credentialKey]?.trim() ?? "";
      if (
        this.oauthSessionGeneration !== expectedGeneration ||
        currentProvider !== expectedProvider ||
        !currentProfile ||
        !isSameOAuthProfile(currentProfile, expectedProfile) ||
        currentJwt !== expectedJwt
      ) {
        // After initiating recovery to read expired credentials, a new login or provider switch may have completed;
        // The old recovery task can only clean up sessions that are still completely consistent with its snapshot, and cannot accidentally delete the new authentication state that was just written.
        serviceLog.info("skipped stale expired JWT session invalidation", {
          provider: expectedProvider,
        });
        return false;
      }
      if (!(await this.repo.clearActiveSession(expectedSnapshot))) return false;
      this.oauthSessionGeneration += 1;
      this.sessionChanges.fire("signed-out");
      return true;
    });
    if (!invalidated) {
      return false;
    }
    await this.cancelPending(expectedProvider);
    try {
      await this.notifyProviderLogout(expectedProvider, expectedProfile.id);
    } catch (error) {
      // When the JWT has expired, the main authentication fact must be invalidated first; the derived provider's cleanup failure cannot leave the UI in a pseudo login state.
      serviceLog.warn("expired JWT derived provider cleanup failed", {
        provider: expectedProvider,
        error,
      });
    }
    return true;
  }

  private runSessionMutation<T>(run: () => Promise<T>): Promise<T> {
    // Backend profile migration, logout, and provider switching will all change OAuth credentials;
    // Must be serialized to avoid old migrations from writing back user_info after exit or switch cleanup.
    const next = this.sessionMutationQueue.catch(() => undefined).then(run);
    this.sessionMutationQueue = next.catch(() => undefined);
    return next;
  }

  private async persistOAuthSession(
    provider: OAuthProviderId,
    tokenSet: OAuthTokenSet,
    profile: OAuthUserProfile,
    expected: Readonly<Record<string, string | null>>,
    isStillCurrent: () => boolean,
  ): Promise<void> {
    const committed = await this.repo.commitSession(
      expected,
      provider,
      tokenSet,
      withProviderProfileSchema(provider, profile),
      () => {
        if (!isStillCurrent()) throw new Error("OAuth flow canceled");
      },
    );
    // A failed condition indicates that another writer has changed the session; rollback cannot be used to overwrite the other party's new login.
    if (!committed) throw new Error("The OAuth session has changed, please re-initiate login.");
    this.oauthSessionGeneration += 1;
    this.sessionChanges.fire("signed-in");
  }

  private async runPendingSessionCompletion(
    pending: PendingState,
    complete: () => Promise<{ tokenSet: OAuthTokenSet; profile: OAuthUserProfile }>,
    preserveAttribution?: () => Promise<void>,
  ): Promise<OAuthCallbackResult | null> {
    // The recovery generation is fixed when the flow is initiated; both admission write attribution and final submission follow it, and late results cannot be written back to the new database after recovery.
    const guarded = <T>(operation: () => Promise<T>): Promise<T> =>
      pending.credentialGuard ? pending.credentialGuard(operation) : operation();
    const completion = (async (): Promise<OAuthCallbackResult | null> => {
      const admitted = await this.runSessionMutation(() =>
        guarded(async () => {
          if (this.pendingState !== pending) {
            if (
              !this.pendingState &&
              this.recentlyCompletedState?.state === pending.state &&
              this.recentlyCompletedState.generation === this.oauthFlowStartGeneration
            )
              await preserveAttribution?.();
            return false;
          }
          await preserveAttribution?.();
          return true;
        }),
      );
      if (!admitted) {
        return !this.pendingState &&
          this.recentlyCompletedState?.state === pending.state &&
          this.recentlyCompletedState.generation === this.oauthFlowStartGeneration
          ? { kind: "duplicate", provider: pending.provider }
          : null;
      }
      // The network does not occupy the session queue, and there is no need to wait for slow requests for cancellation; only the final submission and cancellation are linearized in the order of enqueueing.
      const { tokenSet, profile } = await complete();
      return this.runSessionMutation(() =>
        guarded(async () => {
          if (this.pendingState !== pending) {
            return !this.pendingState &&
              this.recentlyCompletedState?.state === pending.state &&
              this.recentlyCompletedState.generation === this.oauthFlowStartGeneration
              ? { kind: "duplicate", provider: pending.provider }
              : null;
          }
          await this.persistOAuthSession(
            pending.provider,
            tokenSet,
            profile,
            pending.expectedSession,
            () => this.pendingState === pending,
          );
          this.clearPendingState();
          this.recentlyCompletedState = {
            credentialGuard: pending.credentialGuard,
            generation: this.oauthFlowStartGeneration,
            expiresAt: this.now() + COMPLETED_STATE_GRACE_MS,
            provider: pending.provider,
            state: pending.state,
          };
          return { kind: "session", provider: pending.provider, userInfo: toUserInfo(profile) };
        }),
      );
    })();
    // A single "last candidate" will miss the slow request that arrives first, and will cancel it early if it fails.
    // Record all candidates in transit; wait for the original candidate rather than each other's error handling to avoid waiting for each other.
    const completions = (pending.completions ??= new Set());
    completions.add(completion);
    void completion.then(
      () => completions.delete(completion),
      () => completions.delete(completion),
    );
    try {
      return await completion;
    } catch (error) {
      if (
        !this.pendingState &&
        this.recentlyCompletedState?.state === pending.state &&
        this.recentlyCompletedState.generation === this.oauthFlowStartGeneration
      )
        return { kind: "duplicate", provider: pending.provider };
      if (this.pendingState !== pending) return null;
      serviceLog.warn(undefined, "OAuth completion candidate failed", {
        provider: pending.provider,
      });
      while (completions.size > 0 && this.pendingState === pending) {
        await Promise.allSettled(completions);
        if (
          !this.pendingState &&
          this.recentlyCompletedState?.state === pending.state &&
          this.recentlyCompletedState.generation === this.oauthFlowStartGeneration
        ) {
          return { kind: "duplicate", provider: pending.provider };
        }
        if (this.pendingState !== pending) return null;
      }
      throw error;
    }
  }

  async restoreSession(): Promise<UserInfo | null> {
    return this.withCurrentCredentialStore(() => this.restoreSessionInternal());
  }

  private async restoreSessionInternal(): Promise<UserInfo | null> {
    const snapshot = await this.repo.loadSessionSnapshot();
    const activeProvider = snapshot["oauth:active_provider"];
    if (!activeProvider) {
      log("restoreSession skipped: no active provider");
      return null;
    }

    log("restoreSession started:", activeProvider);

    const adapter = this.adapters.get(activeProvider);
    if (!adapter || !adapter.meta.enabled) {
      log(
        "restoreSession aborted: provider unavailable, clearing active provider:",
        activeProvider,
      );
      await this.repo.clearActiveSession(snapshot);
      return null;
    }

    let tokenSet = this.repo.tokenSetFromSnapshot(snapshot, activeProvider);
    if (!tokenSet && adapter.loadLegacyTokenSet) {
      log("restoreSession fallback: trying provider legacy token set:", activeProvider);
      tokenSet = await adapter.loadLegacyTokenSet((key) => this.credentialService.load(key));
    }

    if (
      tokenSet &&
      activeProvider === SUPABASE_PROVIDER_ID &&
      adapter.refreshToken &&
      tokenSet.refreshToken &&
      resolveJwtExpiration(tokenSet.accessToken, this.now()).kind === "expired"
    ) {
      const currentTokenSet = tokenSet;
      try {
        tokenSet = await this.runWithAdapterError(adapter, () =>
          adapter.refreshToken!(currentTokenSet, {
            providerId: activeProvider,
            state: "",
            redirectUri: adapter.redirectUri,
            now: this.now,
          }),
        );
      } catch (error) {
        const normalized = error instanceof Error ? error : new Error(String(error));
        // The refresh exchange happens before userinfo validation. A consumed/revoked refresh
        // token is terminal here too, so the cached login must be cleared instead of rethrown.
        if (this.isUnauthorizedError(normalized)) {
          log(
            "restoreSession refresh unauthorized, logging out:",
            activeProvider,
            normalized.message,
          );
          await this.logoutActiveSession(
            async () =>
              JSON.stringify(await this.repo.loadSessionSnapshot()) === JSON.stringify(snapshot),
          );
          return null;
        }
        throw normalized;
      }
    }

    if (!tokenSet || !adapter.fetchUserInfo) {
      log(
        "restoreSession failed: missing token or user-info capability, logging out:",
        activeProvider,
      );
      await this.logoutActiveSession(
        async () =>
          JSON.stringify(await this.repo.loadSessionSnapshot()) === JSON.stringify(snapshot),
      );
      return null;
    }

    try {
      log("restoreSession validating token with provider userinfo endpoint:", activeProvider);
      const fetchedProfile = await this.runWithAdapterError(adapter, () =>
        adapter.fetchUserInfo!(tokenSet, {
          providerId: activeProvider,
          state: "",
          redirectUri: adapter.redirectUri,
          now: this.now,
        }),
      );

      const profile = fetchedProfile;
      if (
        !(await this.repo.commitSession(
          snapshot,
          activeProvider,
          {
            ...tokenSet,
            pixcodeJwtToken:
              tokenSet.pixcodeJwtToken ??
              snapshot[PIXCODE_JWT_TOKEN_KEY] ??
              (activeProvider === SUPABASE_PROVIDER_ID ? tokenSet.accessToken : undefined),
          },
          withProviderProfileSchema(activeProvider, profile),
        ))
      )
        return null;
      this.sessionChanges.fire("signed-in");
      log("restoreSession validated:", activeProvider, profile.id);
      return toUserInfo(profile);
    } catch (error) {
      const normalized = adapter.normalizeError(error);

      // If you start recovery and only look at local credentials, "expired token" will be misjudged as logged in.
      // When the remote end clearly returns unauthorized (401/403), immediately clear the local login status according to the exit process.
      if (this.isUnauthorizedError(normalized)) {
        log("restoreSession unauthorized, logging out:", activeProvider, normalized.message);
        await this.logoutActiveSession(
          async () =>
            JSON.stringify(await this.repo.loadSessionSnapshot()) === JSON.stringify(snapshot),
        );
        return null;
      }

      log("restoreSession validation error:", activeProvider, normalized.message);

      throw normalized;
    }
  }

  async startOAuth(provider: OAuthProviderId): Promise<OAuthStartResponse> {
    return this.startOAuthInternal(provider);
  }

  async startOAuthWithPolling(provider: OAuthProviderId): Promise<OAuthStartResponse> {
    // Currently, all built-in providers use deep link callbacks and no longer provide backend polling flow.
    return this.startOAuthInternal(provider);
  }

  async pollPendingOAuth(): Promise<OAuthCallbackResult | null> {
    return null;
  }

  private async startOAuthInternal(provider: OAuthProviderId): Promise<OAuthStartResponse> {
    const adapter = this.getEnabledAdapter(provider);

    // When clicking different providers in the same window quickly and continuously, if the old state is not canceled first,
    // Two concurrent processes will share the same callback channel, causing the later callback to preempt the previous callback and trigger state mismatch.
    const start = await this.runSessionMutation(async () => {
      this.oauthFlowStartGeneration += 1;
      this.oauthFlowStartProvider = null;
      this.clearPendingState();
      // First fix the recovery generation and then read the session snapshot to ensure that both come from the same generation credential store.
      const credentialGuard = await this.captureCredentialGuard?.();
      return {
        generation: this.oauthFlowStartGeneration,
        credentialGuard,
        expectedSession: await this.repo.loadSessionSnapshot(),
      };
    });
    if (start.generation !== this.oauthFlowStartGeneration)
      throw new Error("OAuth flow has been replaced by new login request");

    const state = randomBytes(32).toString("hex");
    const timeout = setTimeout(() => {
      void this.runSessionMutation(async () => {
        if (this.pendingState?.state === state) this.clearPendingState();
      });
    }, OAUTH_TIMEOUT_MS);

    this.pendingState = {
      credentialGuard: start.credentialGuard,
      state,
      expectedSession: start.expectedSession,
      provider: adapter.providerId,
      timeout,
      phase: "awaiting-attribution-or-code",
    };

    const authorizeUrl = adapter.buildAuthorizeUrl({
      providerId: adapter.providerId,
      state,
      redirectUri: adapter.redirectUri,
      now: this.now,
    });

    return {
      provider: adapter.providerId,
      authorizeUrl,
      state,
    };
  }

  async handleCallback(url: string): Promise<OAuthCallbackResult | null> {
    const pending = this.pendingState;
    if (!pending) {
      const callbackState = callbackParamsFromUrl(url).get("state")?.trim();
      const completed = this.recentlyCompletedState;
      if (
        callbackState &&
        completed?.state === callbackState &&
        completed.generation === this.oauthFlowStartGeneration &&
        this.now() < completed.expiresAt
      ) {
        const attribution = parseOAuthLoginAttribution(callbackParamsFromUrl(url));
        await this.runSessionMutation(async () => {
          // Reason for fix: Browser attribution still needs to be saved when login is completed first, and login deduplication cannot be regarded as discarding the entire callback.
          if (
            !this.pendingState &&
            this.recentlyCompletedState === completed &&
            completed.generation === this.oauthFlowStartGeneration &&
            attribution
          ) {
            const save = () => this.repo.saveLoginAttribution(attribution);
            await (completed.credentialGuard ? completed.credentialGuard(save) : save());
          }
        });
        return { kind: "duplicate", provider: completed.provider };
      }
      throw new Error("OAuth state does not match or has expired");
    }

    const callbackParams = callbackParamsFromUrl(url);
    const state = callbackParams.get("state");
    if (!state || state !== pending.state) {
      throw new Error("OAuth state does not match or has expired");
    }

    const attribution = parseOAuthLoginAttribution(callbackParams);
    if (attribution && !hasCallbackCompletion(callbackParams)) {
      if (pending.phase === "awaiting-code-after-attribution") {
        throw new Error("OAuth attribution callback handled");
      }

      // Reason for repair: Pure attribution callback is a transit step before the final authorization code, and the state that still needs to be logged in cannot be cleared;
      // However, if the phase is not explicitly advanced, the same state can be repeatedly written and attributed and the pending life cycle is implicitly reused.
      pending.phase = "awaiting-code-after-attribution";
      try {
        // Ordinary save will receive the new generation after recovery; pure attribution must also use the old generation of pending to avoid late callbacks written back to the new database.
        const save = () => this.repo.saveLoginAttribution(attribution);
        await (pending.credentialGuard ? pending.credentialGuard(save) : save());
      } catch (error) {
        if (this.pendingState === pending) {
          pending.phase = "awaiting-attribution-or-code";
        }
        throw error;
      }
      return {
        kind: "attribution",
        provider: pending.provider,
        attribution,
      };
    }

    const adapter = this.getAdapter(pending.provider);
    const fallbackProfile: OAuthUserProfile = {
      id: "unknown",
      username: "user",
      displayName: "User",
    };

    return this.runPendingSessionCompletion(
      pending,
      async () => {
        const callback = adapter.parseCallbackParams(url);
        const context = {
          providerId: adapter.providerId,
          state: callback.state,
          redirectUri: pending.redirectUri ?? adapter.redirectUri,
          now: this.now,
        };
        const tokenSet = await this.runWithAdapterError(adapter, () =>
          adapter.exchangeToken(callback, context),
        );
        let profile = fallbackProfile;
        if (adapter.fetchUserInfo) {
          try {
            profile = await this.runWithAdapterError(adapter, () =>
              adapter.fetchUserInfo!(tokenSet, context),
            );
          } catch (error) {
            if (pending.provider === SUPABASE_PROVIDER_ID) throw error;
            // Failure to obtain user information does not block login
          }
        }
        return { tokenSet, profile };
      },
      attribution ? () => this.repo.saveLoginAttribution(attribution) : undefined,
    );
  }

  async refreshToken(provider?: OAuthProviderId): Promise<void> {
    return this.withCurrentCredentialStore(() => this.refreshTokenInternal(provider));
  }

  private async refreshTokenInternal(provider?: OAuthProviderId): Promise<void> {
    const generation = this.oauthSessionGeneration;
    const targetProvider = await this.resolveProvider(provider);
    if (!targetProvider) {
      throw new Error("There are currently no available login providers");
    }

    const adapter = this.getEnabledAdapter(targetProvider);
    if (!adapter.refreshToken) {
      throw new Error(
        `${adapter.meta.displayName} OAuth does not provide refresh token exchange interface yet, please log in again`,
      );
    }

    const snapshot = await this.repo.loadSessionSnapshot();
    const activeProvider = snapshot["oauth:active_provider"];
    if (targetProvider !== activeProvider) {
      throw new Error("Only the current App login provider can be refreshed, please log in again");
    }

    const tokenSet = this.repo.tokenSetFromSnapshot(snapshot, targetProvider);
    if (!tokenSet?.refreshToken) {
      throw new Error("The current account is missing refresh_token, please log in again");
    }

    const refreshed = await this.runWithAdapterError(adapter, () =>
      adapter.refreshToken!(tokenSet, {
        providerId: targetProvider,
        state: "",
        redirectUri: adapter.redirectUri,
        now: this.now,
      }),
    );

    await this.runSessionMutation(async () => {
      if (this.oauthSessionGeneration !== generation) return;
      const saved = await this.repo.saveTokenSet(
        targetProvider,
        {
          ...tokenSet,
          ...refreshed,
          pixcodeJwtToken:
            refreshed.pixcodeJwtToken ??
            tokenSet.pixcodeJwtToken ??
            (targetProvider === SUPABASE_PROVIDER_ID ? refreshed.accessToken : undefined),
        },
        snapshot,
      );
      if (saved) this.sessionChanges.fire("signed-in");
    });
  }

  /** Host local 401 submission entry does not extend the cross-terminal contract of IOAuthService. */
  logoutIfCurrentCredentialRequest(input: string | URL, headers: Headers): Promise<boolean> {
    return this.withCurrentCredentialStore(() =>
      this.logoutActiveSession(() =>
        isCurrentOAuthCredentialRequest({
          input,
          headers,
          credentialService: this.credentialService,
          env: this.env,
        }),
      ),
    );
  }

  private async logoutActiveSession(isCurrent?: () => Promise<boolean>): Promise<boolean> {
    const result = await this.runSessionMutation(async () => {
      // True for async classification is not a cleanup authorization; credential review and cleanup must share the same queue as the login write.
      const snapshot = await this.repo.loadSessionSnapshot();
      if (isCurrent && !(await isCurrent())) return null;
      const activeProvider = snapshot["oauth:active_provider"];
      // Merge boundary: Keep the original account identity before cleaning. You cannot return to clean only by platform or guess the identity after exiting.
      const accountIdentity = activeProvider
        ? (this.repo.profileFromSnapshot(snapshot, activeProvider)?.id ?? null)
        : null;
      if (!(await this.repo.clearActiveSession(snapshot))) return null;
      this.oauthSessionGeneration += 1;
      // Logout has taken effect: Even if subsequent provider/setting cleanup fails, the authenticated remote control connection must be revoked first.
      this.sessionChanges.fire("signed-out");
      return { activeProvider, accountIdentity };
    });
    if (!result) return false;
    if (result.activeProvider) {
      await this.cancelPending(result.activeProvider);
      try {
        await this.notifyProviderLogout(result.activeProvider, result.accountIdentity);
      } catch (error) {
        if (!isCurrent) throw error;
        // The credentials have been cleared. Failure to derive the configuration cannot swallow the original expiration prompt; manual exit still retains the original error semantics.
        serviceLog.warn("Unauthorized session provider cleanup failed", { error });
      }
    }
    return true;
  }

  async logout(provider?: OAuthProviderId): Promise<void> {
    return this.withCurrentCredentialStore(() => this.logoutInternal(provider));
  }

  private async logoutInternal(provider?: OAuthProviderId): Promise<void> {
    if (!provider) {
      if (!(await this.logoutActiveSession()))
        throw new Error("The OAuth session has changed, please log out again");
      return;
    }

    const loggedOutIdentity = await this.runSessionMutation(async () => {
      const snapshot = await this.repo.loadSessionSnapshot();
      const activeProvider = snapshot["oauth:active_provider"];
      if (provider !== activeProvider) {
        return undefined;
      }
      const accountIdentity = this.repo.profileFromSnapshot(snapshot, provider)?.id ?? null;
      // Only the current active provider represents the login fact, preventing the old unlink path from accidentally deleting non-current provider tokens.
      if (!(await this.repo.clearActiveSession(snapshot)))
        throw new Error("The OAuth session has changed, please log out again");
      this.oauthSessionGeneration += 1;
      this.sessionChanges.fire("signed-out");
      return accountIdentity;
    });
    if (loggedOutIdentity !== undefined) {
      await this.notifyProviderLogout(provider, loggedOutIdentity);
    }
    await this.cancelPending(provider);
  }

  async logoutAll(): Promise<void> {
    return this.withCurrentCredentialStore(() => this.logoutAllInternal());
  }

  private async logoutAllInternal(): Promise<void> {
    const providers = [...this.adapters.keys()];
    const accountIdentities = await this.runSessionMutation(async () => {
      const snapshot = await this.repo.loadSessionSnapshot();
      const identities = new Map<OAuthProviderId, string | null>();
      for (const provider of providers) {
        identities.set(provider, this.repo.profileFromSnapshot(snapshot, provider)?.id ?? null);
      }
      if (!(await this.repo.clearSession(snapshot)))
        throw new Error("The OAuth session has changed, please log out again");
      this.oauthSessionGeneration += 1;
      this.sessionChanges.fire("signed-out");
      return identities;
    });
    if (!accountIdentities) return;
    await this.cancelPending();
    await this.notifyProvidersLogout(providers, accountIdentities);
  }

  async cancelPending(provider?: OAuthProviderId): Promise<void> {
    await this.runSessionMutation(async () => {
      if (!this.pendingState) {
        if (provider && this.oauthFlowStartProvider && this.oauthFlowStartProvider !== provider)
          return;
      } else if (provider && this.pendingState.provider !== provider) return;
      this.oauthFlowStartGeneration += 1;
      this.oauthFlowStartProvider = null;
      this.clearPendingState();
    });
  }

  private clearPendingState(): void {
    if (!this.pendingState) {
      return;
    }

    clearTimeout(this.pendingState.timeout);
    this.pendingState = null;
  }

  private async notifyProviderLogout(
    provider: OAuthProviderId,
    accountIdentity?: string | null,
  ): Promise<void> {
    if (!this.onProviderLogout) {
      return;
    }

    await this.onProviderLogout(provider, accountIdentity);
  }

  private async notifyProvidersLogout(
    providers: readonly OAuthProviderId[],
    accountIdentities: ReadonlyMap<OAuthProviderId, string | null> = new Map(),
  ): Promise<void> {
    await Promise.all(
      providers.map((provider) =>
        this.notifyProviderLogout(provider, accountIdentities.get(provider)),
      ),
    );
  }

  private getAdapter(provider: OAuthProviderId): OAuthProviderAdapter {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new Error(`Unsupported OAuth provider: ${provider}`);
    }

    return adapter;
  }

  private getEnabledAdapter(provider: OAuthProviderId): OAuthProviderAdapter {
    const adapter = this.getAdapter(provider);
    if (!adapter.meta.enabled) {
      throw new Error(`OAuth provider is not enabled: ${provider}`);
    }

    return adapter;
  }

  private async resolveProvider(provider?: OAuthProviderId): Promise<OAuthProviderId | null> {
    if (provider) {
      return provider;
    }

    return this.repo.getActiveProvider();
  }

  private async runWithAdapterError<T>(
    adapter: OAuthProviderAdapter,
    run: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run();
    } catch (error) {
      throw adapter.normalizeError(error);
    }
  }

  private isUnauthorizedError(error: Error): boolean {
    return isOAuthSessionAuthenticationError(error);
  }
}

/**
 * Supabase rotation reuse detection returns HTTP 400 for a consumed refresh token. Treat that
 * terminal credential state exactly like 401/403 so the caller clears the cached login instead of
 * keeping a misleading signed-in user that cannot refresh or open remote control.
 */
export function isOAuthSessionAuthenticationError(error: Error): boolean {
  const lowerMessage = error.message.toLowerCase();
  const invalidRefreshToken =
    lowerMessage.includes("invalid refresh token") ||
    (lowerMessage.includes("refresh token") &&
      (lowerMessage.includes("already used") ||
        lowerMessage.includes("not found") ||
        lowerMessage.includes("revoked") ||
        lowerMessage.includes("expired")));
  return (
    /\b401\b|\b403\b/.test(lowerMessage) ||
    lowerMessage.includes("unauthorized") ||
    lowerMessage.includes("forbidden") ||
    invalidRefreshToken
  );
}

/**
 * Factory function: Create OAuthService instance
 */
export function createOAuthService(
  credentialService: ICredentialService,
  dependencies: Omit<OAuthServiceDependencies, "adapters"> = {},
): OAuthService {
  return new OAuthService(credentialService, {
    ...dependencies,
    adapters: createOAuthProviderAdapters(createOAuthRuntimeConfig(dependencies.env), {
      apiClient: dependencies.apiClient,
    }),
  });
}
