// Host side master switch for mobile phone remote control input prediction (ghost hint).
// Specification: docs/web-remote-control/mobile-input-prediction.md "Switch".
//
// The same judgment determines two things at the same time, and they must be consistent:
// - v4 hello.capabilities.inputPrediction (the mobile phone decides whether to initiate prediction based on this);
// - Whether conversationInputPredictionV4 is really forwarded to CLI (returns directly to unavailable when closed).

/** Environment variable name: If it is not set or empty, it will default (on); "1" will turn it on; "0" or any other value will turn it off. */
export const REMOTE_INPUT_PREDICTION_ENV = "PIXCODE_REMOTE_INPUT_PREDICTION";

/**
 * Default when environment variables are not set: on.
 * User decision (2026-10-23): All channels for input prediction are turned on by default; the model will be called once for each request, and set to "0" when it needs to be turned off.
 */
export const REMOTE_INPUT_PREDICTION_DEFAULT_ENABLED = true;

export function isRemoteInputPredictionEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  const raw = env[REMOTE_INPUT_PREDICTION_ENV]?.trim();
  if (raw === undefined || raw === "") return REMOTE_INPUT_PREDICTION_DEFAULT_ENABLED;
  return raw === "1";
}
