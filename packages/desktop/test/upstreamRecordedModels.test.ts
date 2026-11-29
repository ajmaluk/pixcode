import { describe, expect, it } from "vitest";
import {
  RECORDED_UPSTREAM_MODEL,
  RECORDED_UPSTREAM_SECONDARY_MODEL,
  resolveUpstreamModels,
} from "./e2e/helpers/upstream-recorded-models.js";

describe("E2E upstream model", () => {
  it("Playback always uses the model when the fixture was recorded and is not affected by local model environment variables.", () => {
    expect(
      resolveUpstreamModels({
        E2E_PROVIDER_HTTP_MODE: "replay",
        E2E_PROVIDER_MODEL: "local-model",
        E2E_PROVIDER_SECONDARY_MODEL: "local-secondary",
      }),
    ).toEqual({
      model: RECORDED_UPSTREAM_MODEL,
      secondaryModel: RECORDED_UPSTREAM_SECONDARY_MODEL,
    });
    expect(resolveUpstreamModels({ E2E_PROVIDER_MODEL: "local-model" }).model).toBe(
      RECORDED_UPSTREAM_MODEL,
    );
  });

  it("The capture mode uses the model specified by the environment variable. If not specified, it returns to the recording model.", () => {
    expect(
      resolveUpstreamModels({
        E2E_PROVIDER_HTTP_MODE: "capture",
        E2E_PROVIDER_MODEL: "model-a",
      }),
    ).toEqual({ model: "model-a", secondaryModel: RECORDED_UPSTREAM_SECONDARY_MODEL });
  });
});
