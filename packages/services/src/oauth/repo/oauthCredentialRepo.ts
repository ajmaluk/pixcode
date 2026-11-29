/* eslint-disable max-lines -- OAuth credential warehousing centrally maintains login image key boundaries. Splitting will make the source of authentication facts more difficult to track. */
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import type {
  OAuthLoginAttribution,
  OAuthAccountAvailability,
  OAuthWebsiteSession,
  OAuthProviderId,
  OAuthTokenSet,
  OAuthUserProfile,
  ProviderFamilyDomain,
} from "@pixcode/shared";
import {
  isCredentialDecryptError,
  OAUTH_SESSION_REVISION_KEY,
  SUPABASE_PROVIDER_ID,
} from "@pixcode/shared";
import type { ICredentialService } from "../../credential/credential.js";
import type { LocalCredentialService } from "#src/credential/credentialService.js";
import { createServiceLogger } from "../../logger/serviceLogger.js";

const ACTIVE_PROVIDER_KEY = "oauth:active_provider";
const LOGIN_ATTRIBUTION_KEY = "oauth:login_attribution";
const PIXCODE_JWT_TOKEN_KEY = "pixcodejwttoken";
const SESSION_REVISION_KEY = OAUTH_SESSION_REVISION_KEY;
const KNOWN_OAUTH_PROVIDER_IDS = [SUPABASE_PROVIDER_ID] as const;
const log = createServiceLogger("oauthCredentialRepo");

interface OAuthCredentialRepoOptions {
  providerIds?: readonly OAuthProviderId[];
  onCorruptOAuthSessionCleared?: (providerIds: readonly OAuthProviderId[]) => Promise<void>;
}

function accessTokenKey(provider: OAuthProviderId): string {
  return `oauth:${provider}:access_token`;
}

function refreshTokenKey(provider: OAuthProviderId): string {
  return `oauth:${provider}:refresh_token`;
}

function userInfoKey(provider: OAuthProviderId): string {
  return `oauth:${provider}:user_info`;
}

function collectKnownOAuthProviderIds(
  providerIds: readonly OAuthProviderId[] = [],
): OAuthProviderId[] {
  const uniqueProviderIds = new Set<OAuthProviderId>(KNOWN_OAUTH_PROVIDER_IDS);
  for (const providerId of providerIds) {
    uniqueProviderIds.add(providerId);
  }
  return [...uniqueProviderIds];
}

function inferBase64ImageMimeType(decoded: Buffer): string {
  if (
    decoded.length >= 8 &&
    decoded[0] === 0x89 &&
    decoded[1] === 0x50 &&
    decoded[2] === 0x4e &&
    decoded[3] === 0x47
  ) {
    return "image/png";
  }

  if (decoded.length >= 3 && decoded[0] === 0xff && decoded[1] === 0xd8 && decoded[2] === 0xff) {
    return "image/jpeg";
  }

  if (decoded.length >= 6 && decoded.toString("ascii", 0, 3) === "GIF") {
    return "image/gif";
  }

  if (
    decoded.length >= 12 &&
    decoded.toString("ascii", 0, 4) === "RIFF" &&
    decoded.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return "image/png";
}

function toBase64ImageDataUrl(raw: string): string | null {
  const normalized = raw.replace(/\s/g, "");
  if (normalized.length < 16 || !/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
    return null;
  }

  const decoded = Buffer.from(normalized, "base64");
  if (decoded.length === 0) {
    return null;
  }

  const encoded = decoded.toString("base64").replace(/=+$/, "");
  if (encoded !== normalized.replace(/=+$/, "")) {
    return null;
  }

  return `data:${inferBase64ImageMimeType(decoded)};base64,${normalized}`;
}

/** Host’s private request period package material, not used as App login or Renderer return value. */
/** Host internal identity snapshot, excluding package selection; only main business JWT can be used for PixCode requests. */
export interface OAuthIdentityMaterial {
  loginProvider: OAuthProviderId;
  pixcodeUserId: string;
  sessionRevision: string | null;
  pixcodeJwtToken: string;
}

export interface OAuthAccountMaterial {
  family: ProviderFamilyDomain;
  loginProvider: OAuthProviderId;
  pixcodeUserId: string;
  sessionRevision: string | null;
  accountIdentity: string;
  accessToken: string;
  pixcodeJwtToken: string | null;
}

/** Start Plan request period materials: only contains the subject and shared PixCode JWT, and does not carry any package business token. */
export type OAuthStartPlanMaterial = Omit<OAuthAccountMaterial, "accessToken">;

export function isSameOAuthAccountMaterial(
  left: OAuthStartPlanMaterial | null,
  right: OAuthStartPlanMaterial | null,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** OAuth credential warehousing: unified provider namespace */
export class OAuthCredentialRepo {
  private readonly knownProviderIds: OAuthProviderId[];

  constructor(
    private credentialService: ICredentialService,
    options: OAuthCredentialRepoOptions = {},
  ) {
    this.knownProviderIds = collectKnownOAuthProviderIds(options.providerIds);
    this.onCorruptOAuthSessionCleared = options.onCorruptOAuthSessionCleared;
  }

  private readonly onCorruptOAuthSessionCleared?: (
    providerIds: readonly OAuthProviderId[],
  ) => Promise<void>;

  private get localStore(): Pick<
    LocalCredentialService,
    "loadMany" | "updateMany" | "deleteUnreadable"
  > {
    const store = this.credentialService as Partial<LocalCredentialService>;
    if (
      typeof store.loadMany !== "function" ||
      typeof store.updateMany !== "function" ||
      typeof store.deleteUnreadable !== "function"
    )
      throw new Error("OAuth session submission requires Host private bulk credential store");
    return store as Pick<LocalCredentialService, "loadMany" | "updateMany" | "deleteUnreadable">;
  }

  private sessionKeys(): string[] {
    return [
      ACTIVE_PROVIDER_KEY,
      PIXCODE_JWT_TOKEN_KEY,
      SESSION_REVISION_KEY,
      ...this.knownProviderIds.flatMap((provider) => [
        accessTokenKey(provider),
        refreshTokenKey(provider),
        userInfoKey(provider),
      ]),
    ];
  }

  async loadSessionSnapshot(): Promise<Record<string, string | null>> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      let identity: Record<string, string | null>;
      try {
        identity = await this.localStore.loadMany([ACTIVE_PROVIDER_KEY, SESSION_REVISION_KEY]);
      } catch (error) {
        if (!isCredentialDecryptError(error)) throw error;
        await this.clearCorruptOAuthSession([ACTIVE_PROVIDER_KEY, SESSION_REVISION_KEY]);
        continue;
      }
      const provider = identity[ACTIVE_PROVIDER_KEY];
      const keys = [
        ACTIVE_PROVIDER_KEY,
        PIXCODE_JWT_TOKEN_KEY,
        SESSION_REVISION_KEY,
        ...(provider
          ? [accessTokenKey(provider), refreshTokenKey(provider), userInfoKey(provider)]
          : []),
      ];
      try {
        const snapshot = await this.localStore.loadMany(keys);
        if (
          snapshot[ACTIVE_PROVIDER_KEY] === provider &&
          snapshot[SESSION_REVISION_KEY] === identity[SESSION_REVISION_KEY]
        ) {
          return snapshot;
        }
      } catch (error) {
        if (!isCredentialDecryptError(error)) throw error;
        // Cleanup also compares the original identity to the revision; bad passwords from the old channel cannot be deleted from the new login that has been switched.
        await this.clearCorruptOAuthSession(keys, identity);
      }
    }
    throw new Error("OAuth session changed while reading credentials");
  }

  tokenSetFromSnapshot(
    snapshot: Readonly<Record<string, string | null>>,
    provider: OAuthProviderId,
  ): OAuthTokenSet | null {
    const accessToken = snapshot[accessTokenKey(provider)];
    if (!accessToken) return null;
    const refreshToken = snapshot[refreshTokenKey(provider)];
    const pixcodeJwtToken =
      snapshot[PIXCODE_JWT_TOKEN_KEY]?.trim() ||
      (provider === SUPABASE_PROVIDER_ID ? accessToken : undefined);
    return {
      accessToken,
      ...(refreshToken ? { refreshToken } : {}),
      ...(pixcodeJwtToken ? { pixcodeJwtToken } : {}),
    };
  }

  profileFromSnapshot(
    snapshot: Readonly<Record<string, string | null>>,
    provider: OAuthProviderId,
  ): OAuthUserProfile | null {
    return this.parseStoredUserProfile(snapshot[userInfoKey(provider)] ?? null, provider);
  }

  async loadIdentityMaterial(): Promise<OAuthIdentityMaterial | null> {
    const snapshot = await this.loadSessionSnapshot();
    const provider = snapshot[ACTIVE_PROVIDER_KEY];
    const profile = provider ? this.profileFromSnapshot(snapshot, provider) : null;
    const jwt =
      snapshot[PIXCODE_JWT_TOKEN_KEY]?.trim() ||
      (provider === SUPABASE_PROVIDER_ID ? snapshot[accessTokenKey(provider)]?.trim() : undefined);
    if (!provider || !profile || !jwt) return null;
    return {
      loginProvider: provider,
      pixcodeUserId: profile.id,
      sessionRevision: snapshot[SESSION_REVISION_KEY] ?? null,
      pixcodeJwtToken: jwt,
    };
  }

  async loadFamilyMaterial(family: ProviderFamilyDomain): Promise<OAuthAccountMaterial | null> {
    return this.materialFromSnapshot(await this.loadSessionSnapshot(), family);
  }

  async loadStartPlanMaterial(
    family: ProviderFamilyDomain,
  ): Promise<OAuthStartPlanMaterial | null> {
    return this.startPlanMaterialFromSnapshot(await this.loadSessionSnapshot(), family);
  }

  async loadWebsiteSession(): Promise<OAuthWebsiteSession | null> {
    const snapshot = await this.loadSessionSnapshot();
    const provider = snapshot[ACTIVE_PROVIDER_KEY];
    const profile = provider ? this.profileFromSnapshot(snapshot, provider) : null;
    const tokens = provider ? this.tokenSetFromSnapshot(snapshot, provider) : null;
    if (!provider || !profile || !tokens) return null;
    return {
      loginProvider: provider,
      userId: profile.id,
      sessionRevision: snapshot[SESSION_REVISION_KEY] ?? null,
      pixcodeJwtToken: tokens.pixcodeJwtToken ?? null,
      legacyOAuthToken: null,
    };
  }

  async loadAccountAvailability(): Promise<OAuthAccountAvailability> {
    const snapshot = await this.loadSessionSnapshot();
    const provider = snapshot[ACTIVE_PROVIDER_KEY];
    const profile = provider ? this.profileFromSnapshot(snapshot, provider) : null;
    return {
      loginProvider: profile ? (provider ?? null) : null,
      userId: profile?.id ?? null,
      sessionRevision: snapshot[SESSION_REVISION_KEY] ?? null,
      families: [],
    };
  }

  private materialFromSnapshot(
    _snapshot: Readonly<Record<string, string | null>>,
    _family: ProviderFamilyDomain,
  ): OAuthAccountMaterial | null {
    // PixCode does not register any provider family, so there is no family account material.
    return null;
  }

  private startPlanMaterialFromSnapshot(
    _snapshot: Readonly<Record<string, string | null>>,
    _family: ProviderFamilyDomain,
  ): OAuthStartPlanMaterial | null {
    return null;
  }

  async commitSession(
    expected: Readonly<Record<string, string | null>>,
    provider: OAuthProviderId,
    tokenSet: OAuthTokenSet,
    profile: OAuthUserProfile,
    assertCurrent?: () => void,
  ): Promise<boolean> {
    const changes: Record<string, string | null> = Object.fromEntries(
      this.sessionKeys().map((key) => [key, null]),
    );
    Object.assign(changes, {
      [ACTIVE_PROVIDER_KEY]: provider,
      [SESSION_REVISION_KEY]: randomUUID(),
      [PIXCODE_JWT_TOKEN_KEY]:
        tokenSet.pixcodeJwtToken ??
        (provider === SUPABASE_PROVIDER_ID ? tokenSet.accessToken : null),
      [accessTokenKey(provider)]: tokenSet.accessToken,
      [refreshTokenKey(provider)]: tokenSet.refreshToken ?? null,
      [userInfoKey(provider)]: JSON.stringify(profile),
    });
    return this.localStore.updateMany(changes, { expected, assertCurrent });
  }

  async clearSession(expected: Readonly<Record<string, string | null>>): Promise<boolean> {
    return this.localStore.updateMany(
      {
        ...Object.fromEntries(this.sessionKeys().map((key) => [key, null])),
        [SESSION_REVISION_KEY]: randomUUID(),
      },
      { expected },
    );
  }

  async getActiveProvider(): Promise<OAuthProviderId | null> {
    return this.loadActiveProvider();
  }

  async setActiveProvider(provider: OAuthProviderId | null): Promise<void> {
    await this.saveActiveProvider(provider);
  }

  async loadActiveProvider(): Promise<OAuthProviderId | null> {
    try {
      return await this.credentialService.load(ACTIVE_PROVIDER_KEY);
    } catch (error) {
      if (!isCredentialDecryptError(error)) {
        throw error;
      }

      await this.clearCorruptOAuthSession([ACTIVE_PROVIDER_KEY]);
      return this.credentialService.load(ACTIVE_PROVIDER_KEY);
    }
  }

  async saveActiveProvider(provider: OAuthProviderId | null): Promise<void> {
    const snapshot = await this.loadSessionSnapshot();
    if (!provider) {
      if (!(await this.clearSession(snapshot)))
        throw new Error("OAuth session changed before clearing provider");
      return;
    }
    if (
      !(await this.localStore.updateMany(
        {
          [ACTIVE_PROVIDER_KEY]: provider,
          [SESSION_REVISION_KEY]: randomUUID(),
        },
        { expected: snapshot },
      ))
    )
      throw new Error("OAuth session changed before updating provider");
  }

  async loadActiveTokenSet(): Promise<OAuthTokenSet | null> {
    const snapshot = await this.loadSessionSnapshot();
    const provider = snapshot[ACTIVE_PROVIDER_KEY];
    return provider ? this.tokenSetFromSnapshot(snapshot, provider) : null;
  }

  async saveActiveTokenSet(tokenSet: OAuthTokenSet): Promise<void> {
    const snapshot = await this.loadSessionSnapshot();
    const provider = snapshot[ACTIVE_PROVIDER_KEY];
    if (!provider) throw new Error("Active provider is missing before saving current login token");
    if (!(await this.saveTokenSet(provider, tokenSet, snapshot)))
      throw new Error("OAuth session changed before token update");
  }

  async loadActiveUserProfile(): Promise<OAuthUserProfile | null> {
    const snapshot = await this.loadSessionSnapshot();
    const provider = snapshot[ACTIVE_PROVIDER_KEY];
    return provider ? this.profileFromSnapshot(snapshot, provider) : null;
  }

  async saveActiveUserProfile(profile: OAuthUserProfile): Promise<void> {
    const snapshot = await this.loadSessionSnapshot();
    const provider = snapshot[ACTIVE_PROVIDER_KEY];
    if (!provider)
      throw new Error("The active provider is missing before saving the currently logged in user.");
    if (!(await this.saveUserProfile(provider, profile, snapshot)))
      throw new Error("OAuth session changed before profile update");
  }

  async saveLoginAttribution(attribution: OAuthLoginAttribution): Promise<void> {
    const persistAttribution = Object.fromEntries(
      Object.entries(attribution).flatMap(([key, value]) => {
        const trimmed = typeof value === "string" ? value.trim() : "";
        return trimmed ? [[key, trimmed]] : [];
      }),
    );

    if (Object.keys(persistAttribution).length === 0) {
      return;
    }

    await this.credentialService.save(LOGIN_ATTRIBUTION_KEY, JSON.stringify(persistAttribution));
  }

  async loadLoginAttribution(): Promise<OAuthLoginAttribution | null> {
    let raw: string | null;
    try {
      raw = await this.credentialService.load(LOGIN_ATTRIBUTION_KEY);
    } catch (error) {
      if (!isCredentialDecryptError(error)) {
        throw error;
      }
      return null;
    }

    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      // Compatible with the { params, expiresAt } structure saved earlier in this branch; only params is read after canceling TTL.
      const storedParams =
        parsed.params && typeof parsed.params === "object"
          ? (parsed.params as Record<string, unknown>)
          : parsed;

      const params = Object.fromEntries(
        Object.entries(storedParams).flatMap(([key, value]) =>
          (key === "channel_id" || key === "utm_source" || key === "utm_campaign") &&
          typeof value === "string" &&
          value.trim()
            ? [[key, value.trim()]]
            : [],
        ),
      ) as OAuthLoginAttribution;
      if (Object.keys(params).length === 0) {
        await this.credentialService.delete(LOGIN_ATTRIBUTION_KEY);
        return null;
      }
      return params;
    } catch {
      await this.credentialService.delete(LOGIN_ATTRIBUTION_KEY);
      return null;
    }
  }

  async clearActiveSession(expected?: Readonly<Record<string, string | null>>): Promise<boolean> {
    return this.clearSession(expected ?? (await this.loadSessionSnapshot()));
  }

  async loadTokenSet(provider: OAuthProviderId): Promise<OAuthTokenSet | null> {
    return this.tokenSetFromSnapshot(await this.loadSessionSnapshot(), provider);
  }

  async loadCachedSessionTokens(
    provider: OAuthProviderId,
  ): Promise<{ key: string; value: string }[] | null> {
    const snapshot = await this.loadSessionSnapshot();
    if (snapshot[ACTIVE_PROVIDER_KEY] !== provider) return null;
    return [PIXCODE_JWT_TOKEN_KEY, accessTokenKey(provider)].map((key) => ({
      key,
      value: snapshot[key]?.trim() ?? "",
    }));
  }

  async saveTokenSet(
    provider: OAuthProviderId,
    tokenSet: OAuthTokenSet,
    expected?: Readonly<Record<string, string | null>>,
  ): Promise<boolean> {
    return this.localStore.updateMany(
      {
        [accessTokenKey(provider)]: tokenSet.accessToken,
        [refreshTokenKey(provider)]: tokenSet.refreshToken ?? null,
        [PIXCODE_JWT_TOKEN_KEY]:
          tokenSet.pixcodeJwtToken ??
          (provider === SUPABASE_PROVIDER_ID ? tokenSet.accessToken : null),
        [SESSION_REVISION_KEY]: randomUUID(),
      },
      { expected: expected ?? (await this.loadSessionSnapshot()) },
    );
  }

  async loadUserProfile(provider: OAuthProviderId): Promise<OAuthUserProfile | null> {
    return this.profileFromSnapshot(await this.loadSessionSnapshot(), provider);
  }

  private parseStoredUserProfile(
    raw: string | null,
    _provider?: OAuthProviderId,
  ): OAuthUserProfile | null {
    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as Partial<OAuthUserProfile>;
      if (
        typeof parsed.id === "string" &&
        typeof parsed.username === "string" &&
        typeof parsed.displayName === "string"
      ) {
        const avatarUrl = typeof parsed.avatarUrl === "string" ? parsed.avatarUrl : undefined;
        const rawProfile =
          typeof parsed.rawProfile === "object" && parsed.rawProfile !== null
            ? parsed.rawProfile
            : undefined;
        return {
          id: parsed.id,
          username: parsed.username,
          displayName: parsed.displayName,
          ...(avatarUrl ? { avatarUrl } : {}),
          ...(rawProfile ? { rawProfile } : {}),
        };
      }
    } catch {
      // ignore parse error and fallback to null
    }

    return null;
  }

  async saveUserProfile(
    provider: OAuthProviderId,
    profile: OAuthUserProfile,
    expected?: Readonly<Record<string, string | null>>,
  ): Promise<boolean> {
    const persistProfile = profile;

    return this.localStore.updateMany(
      {
        [userInfoKey(provider)]: JSON.stringify(persistProfile),
        [SESSION_REVISION_KEY]: randomUUID(),
      },
      { expected: expected ?? (await this.loadSessionSnapshot()) },
    );
  }

  async clearUserProfile(provider: OAuthProviderId): Promise<void> {
    const snapshot = await this.loadSessionSnapshot();
    if (
      !(await this.localStore.updateMany(
        {
          [userInfoKey(provider)]: null,
          [SESSION_REVISION_KEY]: randomUUID(),
        },
        { expected: snapshot },
      ))
    )
      throw new Error("OAuth session changed before clearing profile");
  }

  async clearProvider(provider: OAuthProviderId): Promise<void> {
    const snapshot = await this.loadSessionSnapshot();
    if (snapshot[ACTIVE_PROVIDER_KEY] === provider) {
      await this.clearSession(snapshot);
      return;
    }
    await this.localStore.updateMany(
      {
        [accessTokenKey(provider)]: null,
        [refreshTokenKey(provider)]: null,
        [userInfoKey(provider)]: null,
        [SESSION_REVISION_KEY]: randomUUID(),
      },
      { expected: snapshot },
    );
  }

  async clearAll(_providers: OAuthProviderId[]): Promise<void> {
    if (!(await this.clearSession(await this.loadSessionSnapshot())))
      throw new Error("OAuth session changed before logout");
  }

  private async clearCorruptOAuthSession(
    keys: readonly string[],
    expected?: Readonly<Record<string, string | null>>,
  ): Promise<void> {
    const deleted = await this.localStore.deleteUnreadable(keys, {
      expected,
      removeKeys: this.sessionKeys(),
      replacements: { [SESSION_REVISION_KEY]: randomUUID() },
    });
    if (!deleted) return;
    try {
      await this.onCorruptOAuthSessionCleared?.(this.knownProviderIds);
    } catch (error) {
      // Failure to clean up the derived model provider cannot prevent OAuth damage state recovery.
      // The primary OAuth credentials have been deleted and the user must be able to return to a non-logged-in state where they can log back in.
      log.warn(undefined, "clear derived provider keys after corrupt OAuth session failed", error);
    }
  }
}
