// Mobile phone remote control input prediction Host switch (docs/web-remote-control/mobile-input-prediction.md "switch").
import { describe, expect, it } from "vitest";
import {
  REMOTE_INPUT_PREDICTION_DEFAULT_ENABLED,
  REMOTE_INPUT_PREDICTION_ENV,
  isRemoteInputPredictionEnabled,
} from "../src/pixcode-agent/inputPredictionSwitch.js";

describe("isRemoteInputPredictionEnabled", () => {
  it('default enabled, "1" enables, "0" or other values disable', () => {
    expect(REMOTE_INPUT_PREDICTION_ENV).toBe("PIXCODE_REMOTE_INPUT_PREDICTION");
    expect(REMOTE_INPUT_PREDICTION_DEFAULT_ENABLED).toBe(true);
    expect(isRemoteInputPredictionEnabled({})).toBe(true);
    expect(isRemoteInputPredictionEnabled({ [REMOTE_INPUT_PREDICTION_ENV]: "" })).toBe(true);
    expect(isRemoteInputPredictionEnabled({ [REMOTE_INPUT_PREDICTION_ENV]: "  " })).toBe(true);
    expect(isRemoteInputPredictionEnabled({ [REMOTE_INPUT_PREDICTION_ENV]: "0" })).toBe(false);
    expect(isRemoteInputPredictionEnabled({ [REMOTE_INPUT_PREDICTION_ENV]: " 0 " })).toBe(false);
    expect(isRemoteInputPredictionEnabled({ [REMOTE_INPUT_PREDICTION_ENV]: "true" })).toBe(false);
    expect(isRemoteInputPredictionEnabled({ [REMOTE_INPUT_PREDICTION_ENV]: "1" })).toBe(true);
    expect(isRemoteInputPredictionEnabled({ [REMOTE_INPUT_PREDICTION_ENV]: " 1 " })).toBe(true);
  });
});
