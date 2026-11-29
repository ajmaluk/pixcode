import { getCapturedPixCodeAgentTelemetryEnv } from "@pixcode/shared";
import {
  prepareModelTelemetryEnv,
  shutdownPreparedModelTelemetry,
  type PrepareModelTelemetryOptions,
} from "@pixcode/telemetry";

/**
 * The official CLI asynchronous entry is called before creating the synchronous App; only the prepared device MID is put back into the business env.
 * Private configurations such as OTLP Header are still retained in the in-process capture area and do not enter the Tool/MCP sub-process environment.
 */
export async function preparePixCodeTelemetryEnv(
  env: NodeJS.ProcessEnv = process.env,
  options: PrepareModelTelemetryOptions = {},
): Promise<NodeJS.ProcessEnv> {
  const prepared = await prepareModelTelemetryEnv({
    ...getCapturedPixCodeAgentTelemetryEnv(),
    ...env,
  }, {
    ...options,
    productVersion: options.productVersion ?? env.PIXCODE_APP_VERSION,
  });
  const deviceMid = prepared.PIXCODE_TELEMETRY_DEVICE_MID;
  return deviceMid ? { ...env, PIXCODE_TELEMETRY_DEVICE_MID: deviceMid } : env;
}

/**
 * Symmetrically with preparePixCodeTelemetryEnv, close the Telemetry Owner held by the current process.
 * A single App/Session only allows flush; only the outermost executable entry can call this function.
 */
export async function shutdownPixCodeTelemetry(): Promise<void> {
  await shutdownPreparedModelTelemetry();
}
