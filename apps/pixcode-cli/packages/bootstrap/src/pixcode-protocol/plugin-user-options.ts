// `plugins/readUserOptions`: Extend the settings ability to read the valid values ​​​​of the user layer of this plug-in (including sensitive values).
// Specifications: docs/design/v2/plugin-compat.md "App reads extended settings".
// Only for App: no tools visible to the model are entered, and no logs are recorded (the value contains secret).
import {
  PIXCODE_PLUGIN_READ_USER_OPTIONS_ERROR_CODES,
  pixcodePluginsReadUserOptionsParamsSchema,
  type PixCodePluginsReadUserOptionsResult,
} from "@pixcode/shared";
import type { PluginMetadata, PluginOptionValues } from "@pixcode/contracts";
import { createConfigWithPluginMigrations } from "@pixcode/adapters/config";
import { resolvePixCodePlugins } from "../plugins.js";
import {
  ProtocolRequestError,
  parseParams,
  type PixCodeProtocolAgentServerContext,
} from "./server-types.js";

const INVALID_PARAMS_CODE = -32602;

export async function readPluginUserOptions(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsReadUserOptionsResult> {
  const params = parseParams(pixcodePluginsReadUserOptionsParamsSchema, rawParams);
  context.deps?.pluginPreparation?.signal.throwIfAborted();
  // User view: If workingDirectory is not passed, no project configuration layer will be loaded (the extension only recognizes user level, see extension process §13).
  const outcome = await resolvePixCodePlugins({
    configResult: await createConfigWithPluginMigrations({ env: context.deps?.env }),
    logger: context.logger,
    pluginDiscovery: context.deps?.pluginDiscovery,
    pluginPreparation: context.deps?.pluginPreparation,
  });
  context.deps?.pluginPreparation?.signal.throwIfAborted();
  const plugin = outcome.plugins.find((item) => item.id === params.pluginId);
  if (!plugin) {
    throw new ProtocolRequestError(
      INVALID_PARAMS_CODE,
      `Plugin not installed: ${params.pluginId}`,
      {
        code: PIXCODE_PLUGIN_READ_USER_OPTIONS_ERROR_CODES.pluginNotFound,
      },
    );
  }
  return { values: { ...readUserConfigDefaults(plugin), ...plugin.configuredOptions } };
}

function readUserConfigDefaults(plugin: PluginMetadata): PluginOptionValues {
  const defaults: PluginOptionValues = {};
  for (const [key, option] of Object.entries(plugin.userConfig ?? {})) {
    if (option.default !== undefined) defaults[key] = option.default;
  }
  return defaults;
}
