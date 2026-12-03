import { ApiError, type ApiClient } from "@pixcode/shared";
import { readApiJson } from "../providers/api/apiJson.js";
import { PIXCODE_CLIENT_SCENES_URL } from "../providers/api/apiEndpoints.js";
import { createServiceLogger } from "../logger/serviceLogger.js";
import type { ClientScenesResponse, IClientScenesService } from "./clientScenes.js";

const logger = createServiceLogger("client-scenes");
const CLIENT_SCENES_UNAVAILABLE_TTL_MS = 5 * 60 * 1000;
const EMPTY_CLIENT_SCENES: ClientScenesResponse = { code: 0, msg: "", data: [] };

export function createClientScenesService(dependencies: {
  apiClient: ApiClient;
}): IClientScenesService {
  let unavailableUntil = 0;
  return {
    async list(): Promise<ClientScenesResponse> {
      // A deployment without the endpoint returns 404 on every focus revalidation. Treat that as
      // "feature unavailable" for a bounded window instead of retrying and logging a stack each time.
      if (Date.now() < unavailableUntil) {
        return EMPTY_CLIENT_SCENES;
      }
      try {
        const response = await readApiJson<ClientScenesResponse>(
          dependencies.apiClient,
          PIXCODE_CLIENT_SCENES_URL,
          { method: "GET" },
        );
        unavailableUntil = 0;
        return response;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          unavailableUntil = Date.now() + CLIENT_SCENES_UNAVAILABLE_TTL_MS;
          logger.warn(undefined, "Client scenes endpoint is unavailable; backing off", {
            status: 404,
            retryAfterMs: CLIENT_SCENES_UNAVAILABLE_TTL_MS,
          });
          return EMPTY_CLIENT_SCENES;
        }
        throw error;
      }
    },
  };
}
