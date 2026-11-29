/**
 * Standard plugin-host-queries call example: App validates the result of plugins/readUserOptions,
 * or branches on failed data by stable error code (without reading error text).
 */
import {
  PIXCODE_PLUGIN_READ_USER_OPTIONS_ERROR_CODES,
  pixcodePluginQueryErrorDataSchema,
  pixcodePluginsReadUserOptionsResultSchema,
  type PixCodePluginsReadUserOptionsResult,
} from "./contract.js";

export function exampleReadUserOptionsResult(raw: unknown): PixCodePluginsReadUserOptionsResult {
  // Values may contain sensitive data: pass only to this plugin's extension and do not log.
  return pixcodePluginsReadUserOptionsResultSchema.parse(raw);
}

export function exampleIsPluginNotFound(errorData: unknown): boolean {
  const parsed = pixcodePluginQueryErrorDataSchema.safeParse(errorData);
  return (
    parsed.success &&
    parsed.data.code === PIXCODE_PLUGIN_READ_USER_OPTIONS_ERROR_CODES.pluginNotFound
  );
}
