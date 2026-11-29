import { z } from "zod";
import { projectTokenSuccessCodeSchema } from "./project-access-token-response.js";
import { API_KEY_USAGE_SCENE } from "./api-key-usage-scene.js";
import {
  ProjectAccessTokenCache,
  ProjectAccessTokenError,
  ProjectAccessTokenHttpStatusError,
  projectAccessTokenRequestFailureCode,
  ProjectAccessTokenTransientError,
} from "./project-access-token.js";
import { PIXCODE_VERSION } from "./version.js";
import { isCredentialDecryptError } from "./oauth.js";

const MAX_TOKEN_ISSUE_ATTEMPTS = 2;
const MIN_RATE_LIMIT_RETRY_DELAY_MS = 250;
const MAX_RATE_LIMIT_RETRY_DELAY_MS = 1_000;
const DEFAULT_ORGANIZATION_NAME = "Default Organization";
const DEFAULT_PROJECT_NAME = "Default Project";
const customerSchema = z.object({
  organizations: z
    .array(
      z.object({
        organizationId: z.string(),
        organizationName: z.string().nullish(),
        projects: z
          .array(
            z.object({
              projectId: z.string(),
              projectName: z.string().nullish(),
              projectType: z.union([z.string(), z.number()]).nullish(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});
const keySchema = z.object({
  apiKey: z.string().trim().min(1),
  name: z.string().nullish(),
  keyType: z.number().nullish(),
});
const envelopeSchema = z.object({
  code: projectTokenSuccessCodeSchema,
  data: z.unknown(),
});

export interface ProjectAccessTokenInput {
  readonly rejectedProjectTokenFingerprint?: string;
  readonly origin: string;
  readonly family: string;
  readonly loginToken: string;
  readonly accountId: string;
  /** Keep existing project selections for each caller; CLI default projects do not exclude team types. */
  readonly personalProjectSelection?: "non-team" | "default";
  readonly team?: {
    readonly organizationId: string;
    readonly projectId: string;
  };
}

export interface ProjectAccessTokenMaterial {
  readonly token: string;
  readonly apiKeyId: string;
  readonly organizationId: string;
  readonly projectId: string;
}

const locationSchema = z.object({
  organizationId: z.string().min(1),
  projectId: z.string().min(1),
  apiKeyId: z.string().min(1),
});
type KeyLocation = z.infer<typeof locationSchema>;
interface LoginSession {
  token: string;
  generation: string;
  locations: Map<string, Promise<KeyLocation>>;
  cache: ProjectAccessTokenCache;
}

/** Host/CLI each holds an instance; network is injected by existing adapter, credentials do not enter configuration or disk. */
export class ProjectAccessTokenClient {
  readonly #sessions = new Map<string, LoginSession>();
  #generation = 0;

  constructor(
    private readonly options: {
      request(url: string, init: RequestInit): Promise<unknown>;
      observe?(event: { family: string; stage: "resolve"; code: string }): void;
      locationStore?: {
        load(key: string): Promise<string | null>;
        save(key: string, value: string, assertCurrent?: () => void): Promise<void>;
        delete(key: string, assertCurrent?: () => void): Promise<void>;
        recoverUnreadable?(key: string, assertCurrent: () => void): Promise<string | null>;
      };
      now?: () => number;
      random?: () => number;
    },
  ) {}

  clear(): void {
    for (const session of this.#sessions.values()) session.cache.clear();
    this.#sessions.clear();
  }

  async resolve(input: ProjectAccessTokenInput): Promise<ProjectAccessTokenMaterial> {
    const origin = new URL(input.origin).origin;
    const loginToken = input.loginToken.trim().replace(/^Bearer\s+/i, "");
    if (!loginToken || !input.accountId.trim()) throw new Error("project_token_login_required");
    const sessionKey = JSON.stringify([origin, input.family]);
    let session = this.#sessions.get(sessionKey);
    if (!session || session.token !== loginToken) {
      session?.cache.clear();
      session = {
        token: loginToken,
        generation: String(++this.#generation),
        locations: new Map(),
        cache: new ProjectAccessTokenCache({
          now: this.options.now,
          random: this.options.random,
          onRefreshDeferred: () =>
            this.options.observe?.({
              family: input.family,
              stage: "resolve",
              code: "project_token_refresh_deferred",
            }),
        }),
      };
      this.#sessions.set(sessionKey, session);
    }
    const current = session;
    const assertCurrent = () => {
      if (this.#sessions.get(sessionKey) !== current)
        throw new ProjectAccessTokenError("project_token_scope_invalidated");
    };
    const headers = {
      Authorization: `Bearer ${loginToken}`,
      "Content-Type": "application/json",
    };
    const request = async (url: string, init: RequestInit) => {
      assertCurrent();
      const result = await this.options.request(url, init);
      assertCurrent();
      return result;
    };
    try {
      const selection = input.team ? null : (input.personalProjectSelection ?? "non-team");
      const locationKey = JSON.stringify([input.accountId, input.team ?? null, selection]);
      const storageKey = `project-key-location:v1:${encodeURIComponent(JSON.stringify([origin, input.family, input.accountId, input.team ?? null, API_KEY_USAGE_SCENE.CODING_PLAN, selection]))}`;
      let pending = current.locations.get(locationKey);
      if (!pending) {
        pending = (async () => {
          let saved: string | null | undefined;
          try {
            saved = await this.options.locationStore?.load(storageKey);
          } catch (error) {
            // Abnormal branches must also verify the generation first; late failures after clear must not trigger recovery side effects.
            assertCurrent();
            if (!isCredentialDecryptError(error) || !this.options.locationStore?.recoverUnreadable)
              throw error;
            // IO errors may occur on the recovery port itself; retain fixed diagnostics first to avoid losing decryption clues after outer layer errors are normalized.
            this.options.observe?.({
              family: input.family,
              stage: "resolve",
              code: "project_token_location_unreadable",
            });
            // The location is a rebuildable cache, not a login fact. The recovery port rereads within the shared lock and deletes only records that are still bad.
            saved = await this.options.locationStore.recoverUnreadable(storageKey, assertCurrent);
            assertCurrent();
            this.options.observe?.({
              family: input.family,
              stage: "resolve",
              code: "project_token_location_recovery",
            });
          }
          assertCurrent();
          if (saved) {
            let parsed: unknown;
            try {
              parsed = JSON.parse(saved);
            } catch {
              /* Corrupted records are reconstructed through normal metadata processes. */
            }
            const value = locationSchema.safeParse(parsed);
            if (
              value.success &&
              (!input.team ||
                (value.data.organizationId === input.team.organizationId &&
                  value.data.projectId === input.team.projectId))
            )
              return value.data;
          }
          const result = await this.#resolveLocation(input, origin, loginToken, request);
          assertCurrent();
          await this.options.locationStore?.save(storageKey, JSON.stringify(result), assertCurrent);
          assertCurrent();
          return result;
        })();
        current.locations.set(locationKey, pending);
        void pending.catch(() => {
          if (current.locations.get(locationKey) === pending) current.locations.delete(locationKey);
        });
      }
      const location = await pending;
      assertCurrent();
      const value = await current.cache.resolve(
        {
          origin,
          family: input.family,
          accountId: input.accountId,
          ...location,
          usageScene: API_KEY_USAGE_SCENE.CODING_PLAN,
          loginGeneration: current.generation,
        },
        async (hasValidFallback) => {
          let raw: unknown;
          // Temporary failure of the first sign directly terminates the entire round; it is only retried once within the same pending with a known Key ID.
          // Do not include querying/creating Key or OAuth in the retry. If it fails, check the generation first to avoid continuing to issue old accounts.
          for (let attempt = 1; ; attempt++) {
            try {
              raw = await request(
                `${keyListUrl(origin, location)}/${encodeURIComponent(location.apiKeyId)}/access_tokens`,
                {
                  method: "POST",
                  headers,
                  body: JSON.stringify({ clientType: "pixcode", clientVersion: PIXCODE_VERSION }),
                },
              );
              break;
            } catch (error) {
              assertCurrent();
              const failure =
                error instanceof ProjectAccessTokenTransientError ? error.failure : undefined;
              const retryable =
                failure?.kind === "network" ||
                failure?.kind === "timeout" ||
                (failure?.kind === "http" &&
                  (failure.status === 429 || (failure.status >= 500 && failure.status < 600)));
              // When refreshing the available PAT in advance, directly downgrade the same pending to avoid waiting for another round of timeout.
              if (attempt >= MAX_TOKEN_ISSUE_ATTEMPTS || !retryable || hasValidFallback())
                throw error;
              if (failure?.kind === "http" && failure.status === 429) {
                const requestedDelay = failure.retryAfterMs;
                if (requestedDelay !== undefined && requestedDelay > MAX_RATE_LIMIT_RETRY_DELAY_MS)
                  throw error;
                const minimumDelay = Math.max(
                  MIN_RATE_LIMIT_RETRY_DELAY_MS,
                  Number.isFinite(requestedDelay) ? requestedDelay! : 0,
                );
                const random = Math.max(0, Math.min(1, (this.options.random ?? Math.random)()));
                const delay =
                  minimumDelay +
                  Math.floor((MAX_RATE_LIMIT_RETRY_DELAY_MS - minimumDelay) * random);
                // Current limiting cannot be followed by repeated requests; long Retry-After does not truncate the retry and returns it to the upper layer for processing.
                await new Promise((resolve) => setTimeout(resolve, delay));
                assertCurrent();
              }
              this.options.observe?.({
                family: input.family,
                stage: "resolve",
                code: "project_token_request_retry",
              });
            }
          }
          // IDs are only discarded if they clearly do not exist; permission/network/switch errors cannot trigger creation or Key rollback.
          if (raw && typeof raw === "object" && "code" in raw && raw.code === 404) {
            current.locations.delete(locationKey);
            await this.options.locationStore?.delete(storageKey, assertCurrent);
          }
          return raw;
        },
        input.rejectedProjectTokenFingerprint,
      );
      assertCurrent();
      if (!value.enabled) throw new Error("project_token_disabled");
      return { token: value.token, ...location };
    } catch (error) {
      // Upstream error bodies or network exceptions may carry credentials; only fixed error codes are propagated, and the original cause/message is not retained.
      // Adapter Request failures that have been structured into categories are projected by category, and other unknown exceptions are still classified as request_failed.
      const code =
        error instanceof ProjectAccessTokenError
          ? error.code
          : error instanceof ProjectAccessTokenTransientError ||
              error instanceof ProjectAccessTokenHttpStatusError
            ? projectAccessTokenRequestFailureCode(error.failure)
            : error instanceof Error &&
                [
                  "project_token_disabled",
                  "project_token_project_unavailable",
                  "project_token_invalid_response",
                ].includes(error.message)
              ? error.message
              : "project_token_request_failed";
      this.options.observe?.({ family: input.family, stage: "resolve", code });
      throw new Error(code);
    }
  }

  async #resolveLocation(
    input: ProjectAccessTokenInput,
    origin: string,
    loginToken: string,
    request: (url: string, init: RequestInit) => Promise<unknown>,
  ): Promise<KeyLocation> {
    // customerInfo requires a bare business token; rejection of the Bearer format will be misjudged as login failure.
    const headers = {
      Authorization: loginToken,
      "Content-Type": "application/json",
    };
    const customer = customerSchema.safeParse(
      readData(
        await request(`${origin}/api/biz/customer/getCustomerInfo`, {
          method: "GET",
          headers,
        }),
      ),
    );
    if (!customer.success) throw new Error("project_token_invalid_response");
    const organizations = customer.data.organizations;
    let location = input.team;
    if (location) {
      if (
        !organizations.some(
          (org) =>
            org.organizationId.trim() === location!.organizationId.trim() &&
            org.projects.some((p) => p.projectId.trim() === location!.projectId.trim()),
        )
      )
        throw new Error("project_token_project_unavailable");
    } else {
      const personal =
        input.personalProjectSelection === "default"
          ? organizations
          : organizations
              .map((org) => ({
                ...org,
                projects: org.projects.filter((p) => String(p.projectType ?? "").trim() !== "2"),
              }))
              .filter((org) => org.organizationId && org.projects.length);
      const org =
        personal.find((org) => org.organizationName?.includes(DEFAULT_ORGANIZATION_NAME)) ??
        personal[0];
      const project =
        org?.projects.find((p) => p.projectName?.includes(DEFAULT_PROJECT_NAME)) ??
        org?.projects[0];
      if (!org?.organizationId || !project?.projectId)
        throw new Error("project_token_project_unavailable");
      location = {
        organizationId: org.organizationId,
        projectId: project.projectId,
      };
    }
    const url = keyListUrl(origin, location);
    const name = input.team ? "pixcode-team-api-key" : "pixcode-api-key";
    const keyHeaders = input.team
      ? {
          ...headers,
          Authorization: loginToken,
          "account-organization": location.organizationId,
          "account-project": location.projectId,
        }
      : {
          ...headers,
          // Personal Key management retains the existing format, and the authentication convention of customerInfo cannot be applied.
          Authorization: `Bearer ${loginToken}`,
        };
    const list = z
      .array(z.unknown())
      .safeParse(readData(await request(url, { method: "GET", headers: keyHeaders })));
    if (!list.success) throw new Error("project_token_invalid_response");
    // The list may contain irrelevant bad entries. It is prohibited to re-create an individual entry with the same name if it lacks an ID; the team will only reuse valid entries.
    const candidate = list.data.find((entry) => {
      if (!entry || typeof entry !== "object" || !("name" in entry) || entry.name !== name)
        return false;
      if (!input.team) return true;
      const parsed = keySchema.safeParse(entry);
      return parsed.success && parsed.data.keyType === 2;
    });
    const rawKey =
      candidate ??
      readData(
        await request(url, {
          method: "POST",
          headers: keyHeaders,
          body: JSON.stringify({
            name,
            ...(input.team ? { keyType: 2 } : {}),
            usageScene: API_KEY_USAGE_SCENE.CODING_PLAN,
          }),
        }),
      );
    const key = keySchema.safeParse(rawKey);
    if (!key.success || (input.team && (key.data.name !== name || key.data.keyType !== 2)))
      throw new Error("project_token_invalid_response");
    return { ...location, apiKeyId: key.data.apiKey };
  }
}

function keyListUrl(
  origin: string,
  location: { organizationId: string; projectId: string },
): string {
  return `${origin}/api/biz/v1/organization/${encodeURIComponent(location.organizationId)}/projects/${encodeURIComponent(location.projectId)}/api_keys`;
}

function readData(raw: unknown): unknown {
  const value = envelopeSchema.safeParse(raw);
  if (!value.success) throw new Error("project_token_invalid_response");
  return value.data.data;
}
