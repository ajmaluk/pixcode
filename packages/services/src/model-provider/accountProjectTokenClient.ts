import {
  ApiError,
  ProjectAccessTokenClient,
  ProjectAccessTokenError,
  ProjectAccessTokenHttpStatusError,
  ProjectAccessTokenTransientError,
  projectAccessTokenRetryAfterMs,
  type ApiClient,
} from "@pixcode/shared";
import type { ICredentialService } from "#src/credential/credential.js";
import type { LocalCredentialService } from "#src/credential/credentialService.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { readApiJson } from "#src/providers/api/apiJson.js";

const PROJECT_TOKEN_REQUEST_TIMEOUT_MS = 15_000;
const log = createServiceLogger("project-access-token");

/** The local and old remote additional entries reuse the same HTTP/ID storage constraints, and each authentication owner only holds one instance. */
export function createAccountProjectTokenClient(
  apiClient: ApiClient,
  credentialService: Pick<ICredentialService, "load" | "save" | "delete"> &
    Partial<Pick<LocalCredentialService, "recoverUnreadable">>,
): ProjectAccessTokenClient {
  return new ProjectAccessTokenClient({
    request: async (url, init) => {
      try {
        return await readApiJson(apiClient, url, {
          ...init,
          timeoutMs: PROJECT_TOKEN_REQUEST_TIMEOUT_MS,
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return { code: 404 };
        // Only transport exceptions/internal timeouts and temporary HTTP status are recognized; JSON parsing and unknown exceptions cannot restore old PAT.
        if (error instanceof ApiError) {
          const status = error.status;
          if (status === 429 || (status !== undefined && status >= 500 && status < 600))
            throw new ProjectAccessTokenTransientError({
              kind: "http",
              status,
              ...(status === 429
                ? {
                    retryAfterMs: projectAccessTokenRetryAfterMs(
                      error.responseHeaders?.["retry-after"],
                    ),
                  }
                : {}),
            });
          if (status === undefined && error.cause instanceof TypeError)
            throw new ProjectAccessTokenTransientError({ kind: "network" });
          if (
            status === undefined &&
            error.cause instanceof DOMException &&
            ["AbortError", "TimeoutError"].includes(error.cause.name)
          )
            throw new ProjectAccessTokenTransientError({ kind: "timeout" });
          // Bug reason (ZCT-2111046389485834240): Non-temporary status and 2xx non-JSON were thrown as is,
          // The certificate replacement client can only remember project_token_request_failed. Only the status code/fixed code is retained here, without the response body.
          if (status !== undefined && status >= 200 && status < 300)
            throw new ProjectAccessTokenError("project_token_invalid_response");
          if (status !== undefined) throw new ProjectAccessTokenHttpStatusError(status);
        }
        throw error;
      }
    },
    locationStore: credentialService,
    observe: (event) =>
      log.warn(
        undefined,
        event.code === "project_token_request_retry"
          ? "Project Token issuance temporarily failed, prepare to try again"
          : event.code === "project_token_refresh_deferred"
            ? "Project Token is refreshed in advance and suspended"
            : event.code === "project_token_location_unreadable"
              ? "The project location cache cannot be decrypted, prepare for partial recovery"
              : event.code === "project_token_location_recovery"
                ? "Project location cache review completed"
                : "Failed to obtain project token",
        event,
      ),
  });
}
