import { z } from "zod";
import { projectTokenSuccessCodeSchema } from "./project-access-token-response.js";
import type { ApiKeyCreationUsageScene } from "./api-key-usage-scene.js";

const SECOND_MS = 1_000;
const REFRESH_LEAD_MS = 120 * SECOND_MS;
const REFRESH_JITTER_MS = 60 * SECOND_MS;
const REFRESH_RETRY_BACKOFF_MS = 5 * SECOND_MS;

const responseSchema = z.preprocess(
  (raw) => {
    if (
      raw &&
      typeof raw === "object" &&
      "data" in raw &&
      raw.data &&
      typeof raw.data === "object" &&
      !("enable" in raw.data)
    ) {
      return { ...raw, data: { ...raw.data, enable: true } };
    }
    return raw;
  },
  z.object({
    code: projectTokenSuccessCodeSchema,
    data: z.discriminatedUnion("enable", [
      z.object({ enable: z.literal(false) }),
      z.object({
        enable: z.literal(true),
        accessToken: z.string().trim().min(1),
        tokenType: z.literal("Bearer"),
        expiresIn: z.number().finite().positive(),
        expiresAt: z.number().finite().positive(),
      }),
    ]),
  }),
);

export interface ProjectAccessTokenScope {
  readonly origin: string;
  readonly family: string;
  readonly accountId: string;
  readonly organizationId: string;
  readonly projectId: string;
  readonly apiKeyId: string;
  readonly usageScene: ApiKeyCreationUsageScene;
  /** The login life cycle identifier cannot use the original Token or the hash of the short-term Token. */
  readonly loginGeneration: string;
}

export type ProjectAccessTokenResult =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly token: string;
      readonly expiresAt: number;
    };

export class ProjectAccessTokenError extends Error {
  constructor(readonly code: "project_token_invalid_response" | "project_token_scope_invalidated") {
    // Responses contain credentials; do not put zod issues, raw responses, or tokens into exceptions/log.
    super(code);
    this.name = "ProjectAccessTokenError";
  }
}

/**
 * The request failure category confirmed by the I/O adapter; only retains the category and HTTP status code, and does not carry the original response, URL, Token or cause.
 * For the failure code mapping, see docs/model-provider-project-access-token.md "Error code for certificate replacement failure".
 */
export type ProjectAccessTokenRequestFailure =
  | { readonly kind: "network" }
  | { readonly kind: "timeout" }
  | { readonly kind: "http"; readonly status: number; readonly retryAfterMs?: number };

/** Only the current limit waiting amount is retained, and the original text of the response header is not included in the error or log. */
export function projectAccessTokenRetryAfterMs(
  value: string | null | undefined,
  now = Date.now(),
): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const milliseconds = Number(text) * SECOND_MS;
    return Number.isFinite(milliseconds) ? milliseconds : undefined;
  }
  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : undefined;
}

/** Temporary failure confirmed by I/O adapter; does not carry original response, URL, Token or cause. */
export class ProjectAccessTokenTransientError extends Error {
  constructor(readonly failure?: ProjectAccessTokenRequestFailure) {
    super("project_token_transient_failure");
    this.name = "ProjectAccessTokenTransientError";
  }
}

/** Non-temporary HTTP status (such as 401/403) confirmed by the I/O adapter; only the status code is retained and does not trigger the downgrade of the old PAT. */
export class ProjectAccessTokenHttpStatusError extends Error {
  readonly failure: ProjectAccessTokenRequestFailure;

  constructor(status: number) {
    super("project_token_http_status");
    this.name = "ProjectAccessTokenHttpStatusError";
    this.failure = { kind: "http", status };
  }
}

export const PROJECT_TOKEN_NETWORK_ERROR_CODE = "project_token_network_error";
export const PROJECT_TOKEN_TIMEOUT_CODE = "project_token_timeout";

/**
 * Only these two fixed codes represent temporary transmission failures of "the request did not get an HTTP response", which can be given to the model retry budget;
 * 429/5xx and other temporary failures maintain the existing rules of the PAT issuance layer. See docs/model-provider-project-access-token.md.
 */
export function isProjectTokenTransportFailureCode(code: string): boolean {
  return code === PROJECT_TOKEN_NETWORK_ERROR_CODE || code === PROJECT_TOKEN_TIMEOUT_CODE;
}

/**
 * Bug reason: The certificate replacement catch once suppressed the network, timeout, and 401/403/5xx into project_token_request_failed.
 * The remote feedback (ZCT-2111046389485834240) can only see the same code, and cannot distinguish between proxy/disconnection and authentication rejection.
 * Here only structured categories are projected into fixed codes; status codes are not credentials, and out-of-bounds values ​​still return to unclassified codes.
 */
export function projectAccessTokenRequestFailureCode(
  failure: ProjectAccessTokenRequestFailure | undefined,
): string {
  if (failure?.kind === "network") return PROJECT_TOKEN_NETWORK_ERROR_CODE;
  if (failure?.kind === "timeout") return PROJECT_TOKEN_TIMEOUT_CODE;
  if (
    failure?.kind === "http" &&
    Number.isInteger(failure.status) &&
    failure.status >= 100 &&
    failure.status <= 599
  )
    return `project_token_http_${failure.status}`;
  return "project_token_request_failed";
}

interface CacheEntry {
  fingerprint?: string;
  value?: Extract<ProjectAccessTokenResult, { enabled: true }>;
  refreshAt?: number;
  pending?: Promise<ProjectAccessTokenResult>;
}

/**
 * The pure memory state of the account authentication owner, excluding network, storage, timers or global singletons.
 * Host and Standalone hold instances respectively; issuance is injected by their existing I/O adapter.
 */
export class ProjectAccessTokenCache {
  readonly #entries = new Map<string, CacheEntry>();
  readonly #now: () => number;
  readonly #random: () => number;
  readonly #onRefreshDeferred?: () => void;

  constructor(
    options: { now?: () => number; random?: () => number; onRefreshDeferred?: () => void } = {},
  ) {
    this.#now = options.now ?? Date.now;
    this.#random = options.random ?? Math.random;
    this.#onRefreshDeferred = options.onRefreshDeferred;
  }

  async resolve(
    scope: ProjectAccessTokenScope,
    issue: (hasValidFallback: () => boolean) => Promise<unknown>,
    rejectedFingerprint?: string,
  ): Promise<ProjectAccessTokenResult> {
    const key = scopeKey(scope);
    let entry = this.#entries.get(key);
    // Only the rejected generation of PATs is cleaned up; a late 401 must not discard new credentials or interrupt an ongoing renewal.
    if (rejectedFingerprint && entry?.fingerprint === rejectedFingerprint) {
      entry.value = undefined;
      entry.refreshAt = undefined;
    }
    if (entry?.pending) return entry.pending;
    if (entry?.value && this.#now() < Math.min(entry.refreshAt!, entry.value.expiresAt)) {
      return entry.value;
    }
    if (!entry) {
      entry = {};
      this.#entries.set(key, entry);
    }
    const current = entry;
    const startedAt = this.#now();
    // Delay the issuance of the microtask execution and register the pending first to ensure that only one request is generated during synchronous reentry.
    const pending = Promise.resolve()
      .then(() => {
        // Exit may occur before the microtask is issued; at this time, even network requests from the old login state must not be issued.
        if (this.#entries.get(key) !== current) {
          throw new ProjectAccessTokenError("project_token_scope_invalidated");
        }
        // Whether it can be downgraded is always judged by the cache owner based on the current validity period and cannot be frozen to the Boolean value at the beginning of the request.
        return issue(
          () =>
            this.#entries.get(key) === current &&
            current.value !== undefined &&
            this.#now() < current.value.expiresAt,
        );
      })
      .then(async (raw) => {
        if (this.#entries.get(key) !== current) {
          throw new ProjectAccessTokenError("project_token_scope_invalidated");
        }
        const response = responseSchema.safeParse(raw);
        if (!response.success) throw new ProjectAccessTokenError("project_token_invalid_response");
        const data = response.data.data;
        if (!data.enable) {
          this.#entries.delete(key);
          return Object.freeze({ enabled: false } as const);
        }
        // expiresIn is calculated conservatively from the time when the issuance request is issued, and the network time cannot be turned into an additional validity period.
        const expiresAt = Math.min(
          data.expiresAt * SECOND_MS,
          startedAt + data.expiresIn * SECOND_MS,
        );
        if (!Number.isFinite(expiresAt) || expiresAt <= this.#now()) {
          throw new ProjectAccessTokenError("project_token_invalid_response");
        }
        const jitter = Math.max(0, Math.min(1, this.#random())) * REFRESH_JITTER_MS;
        const fingerprint = await projectAccessTokenFingerprint(data.accessToken);
        if (this.#entries.get(key) !== current)
          throw new ProjectAccessTokenError("project_token_scope_invalidated");
        current.fingerprint = fingerprint;
        current.value = Object.freeze({
          enabled: true,
          token: data.accessToken,
          expiresAt,
        });
        current.refreshAt = expiresAt - REFRESH_LEAD_MS - jitter;
        return current.value;
      })
      .catch((error: unknown) => {
        if (this.#entries.get(key) !== current)
          throw new ProjectAccessTokenError("project_token_scope_invalidated");
        // Only PATs that are still valid and have not been cleared by a 401 fingerprint are retained; authentication rejections and format errors must fail.
        // Downgrading belongs to the same pending, so that all concurrent calls can obtain consistent results without extending the original validity period.
        if (
          error instanceof ProjectAccessTokenTransientError &&
          current.value &&
          this.#now() < current.value.expiresAt
        ) {
          current.refreshAt = Math.min(
            this.#now() + REFRESH_RETRY_BACKOFF_MS,
            current.value.expiresAt,
          );
          this.#onRefreshDeferred?.();
          return current.value;
        }
        this.#entries.delete(key);
        throw error;
      })
      .finally(() => {
        if (current.pending === pending) current.pending = undefined;
      });
    current.pending = pending;
    return pending;
  }

  invalidate(scope: ProjectAccessTokenScope): void {
    this.#entries.delete(scopeKey(scope));
  }

  clear(): void {
    this.#entries.clear();
  }
}

/** It is only used to reject the comparison of a certain generation of PAT. It is not used as the account identity and is not passed to the model upstream. */
export async function projectAccessTokenFingerprint(token: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function scopeKey(scope: ProjectAccessTokenScope): string {
  return JSON.stringify([
    scope.origin,
    scope.family,
    scope.accountId,
    scope.organizationId,
    scope.projectId,
    scope.apiKeyId,
    scope.usageScene,
    scope.loginGeneration,
  ]);
}
