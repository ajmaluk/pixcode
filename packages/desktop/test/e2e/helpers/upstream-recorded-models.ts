// The upstream model used when playing back fixture recordings, is the only default source for E2E vendor models.
// The supplier address, API key and model name are controlled by environment variables: E2E_PROVIDER_BASE_URL, E2E_PROVIDER_API_KEY,
// E2E_PROVIDER_MODEL, E2E_PROVIDER_SECONDARY_MODEL (model only takes effect in capture mode); playback always uses the following recording values.
// The product's built-in model rules match the thinking gear and request form according to the model ID. The fixture is recorded according to these two models. Changing the default value requires re-recording the fixture.
export const RECORDED_UPSTREAM_MODEL = "deepseek-v4-flash";
export const RECORDED_UPSTREAM_SECONDARY_MODEL = "deepseek-v4-pro";

export function resolveUpstreamModels(env: NodeJS.ProcessEnv = process.env) {
  // Fix: Playback must use the model when the recording fixture was used. If the E2E_PROVIDER_MODEL configured locally by the developer for packet capture is also used for playback,
  // The model ID in the request does not match the fixture; the model environment variable only takes effect in capture mode.
  const capture = env.E2E_PROVIDER_HTTP_MODE?.trim() === "capture";
  return {
    model: (capture && env.E2E_PROVIDER_MODEL?.trim()) || RECORDED_UPSTREAM_MODEL,
    secondaryModel:
      (capture && env.E2E_PROVIDER_SECONDARY_MODEL?.trim()) || RECORDED_UPSTREAM_SECONDARY_MODEL,
  };
}
