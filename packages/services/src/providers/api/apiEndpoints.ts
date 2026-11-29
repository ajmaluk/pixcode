import { buildRuntimePixCodeApiUrl } from "@pixcode/shared";

export const PIXCODE_CLIENT_SCENES_URL = buildRuntimePixCodeApiUrl(
  process.env,
  "/api/v1/client/scenes",
);
