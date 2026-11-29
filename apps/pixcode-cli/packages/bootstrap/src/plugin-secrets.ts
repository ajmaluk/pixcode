// Sensitive plug-in options and all project options: superimpose user private files according to the configuration layer when reading, and maintain them when saving, resetting, and uninstalling.
// Specifications: docs/design/v2/plugin-compat.md "Sensitive Option Storage".
// File I/O, schema and reading are combined in adapters; here they are only responsible for saving policies and configuring source projections.
import {
  resolvePluginSecretOverrides,
  readPluginOptionsFromFileConfig,
  readPluginSecretsFile,
  removePluginSecrets,
  setPluginSecrets,
  updatePluginOptionsInFileConfig,
  updatePluginSecretsFile,
  type ConfigResult,
  type PluginSecretValue,
  type PluginSecretsFile,
  type PluginSecretsScope,
} from "@pixcode/adapters/config";
import type { Logger, PluginDiagnostic, PluginMetadata } from "@pixcode/contracts";

const PLUGIN_SECRETS_UNREADABLE_CODE = "plugin_secrets_unreadable";
const PLUGIN_SECRETS_UNREADABLE_MESSAGE =
  "Plugin private options file is unreadable; stored plugin options are ignored until they are saved again";

type PluginOptionValues = Record<string, PluginSecretValue>;

export { resolvePluginSecretsPath } from "@pixcode/adapters/config";

/** Read private files and overlay them into the configuration view. If it cannot be read, it will be treated as empty and a diagnosis without a value will be returned. */
export async function withPluginSecrets(
  configResult: ConfigResult,
  secretsPath: string,
  logger?: Pick<Logger, "warn">,
): Promise<{ configResult: ConfigResult; diagnostics: PluginDiagnostic[] }> {
  const read = await readPluginSecretsFile(secretsPath);
  if (read.status === "ok") {
    return { configResult: applyPluginSecrets(configResult, read.file), diagnostics: [] };
  }
  logger?.warn("Plugin secrets file is unreadable", {
    event: "plugins.secrets.unreadable",
    module: "bootstrap.plugins",
    path: secretsPath,
    reason: read.reason,
  });
  return {
    configResult: applyPluginSecrets(configResult, read.file),
    diagnostics: [
      {
        code: PLUGIN_SECRETS_UNREADABLE_CODE,
        message: PLUGIN_SECRETS_UNREADABLE_MESSAGE,
        path: secretsPath,
        severity: "error",
      },
    ],
  };
}

/**
 * Overlay by layer: user private files take precedence over user configuration old values; workspace only reads private values, and the priority between scopes remains unchanged.
 * (user < project profiles in order of discovery, innermost workspace highest).
 *
 * Only the keys that appear in the private file are recalculated, and the remaining keys use the merged results; the read-only original layer is recalculated, so the same view is repeatedly overlaid.
 * The result remains unchanged.
 */
export function applyPluginSecrets(
  configResult: ConfigResult,
  file: PluginSecretsFile,
): ConfigResult {
  const overrides = resolvePluginSecretOverrides(
    configResult.sources.plugins.optionLayers ?? [],
    file,
  );
  if (overrides.length === 0) return configResult;
  const options = { ...configResult.config.plugins.options };
  const optionSources = { ...configResult.sources.plugins.options };
  for (const { pluginId, key, value, scope } of overrides) {
    options[pluginId] = { ...options[pluginId], [key]: value };
    optionSources[pluginId] = { ...optionSources[pluginId], [key]: scope };
  }
  return {
    ...configResult,
    config: {
      ...configResult.config,
      plugins: { ...configResult.config.plugins, options },
    },
    sources: {
      ...configResult.sources,
      plugins: { ...configResult.sources.plugins, options: optionSources },
    },
  };
}

export interface SavePluginOptionsInput {
  clearOptionKeys: readonly string[];
  configPath: string;
  options: PluginOptionValues;
  plugin: Pick<PluginMetadata, "id" | "userConfig">;
  scope: PluginSecretsScope;
  secretsPath: string;
}

/**
 * Writing of configure: All workspace options and user-sensitive keys are entered into the private file, and user normal keys are entered into config.json.
 *
 * - Migration: Only the old plaintext sensitive keys in user config.json are migrated, including keys not included in this request.
 *   The UI does not return sensitive values, and the request to save only ordinary keys does not have the existing secret; only moving the keys in the request will make the old plaintext
 *   Always stay in the file.
 * - Write the private file first, and then change config.json: If the second step fails, there will be values ​​in both places. The private file will prevail when reading, and the value will not be lost.
 * - Delete the key with the same name in the private file when writing the user normal key: after the list changes the sensitive key back to normal, the old private value cannot cover the new value.
 */
export async function savePluginOptions(input: SavePluginOptionsInput): Promise<void> {
  const workspace = input.scope.kind === "workspace";
  const sensitiveKeys = collectSensitiveKeys(input.plugin);
  const clear = new Set(input.clearOptionKeys);
  const secretValues: PluginOptionValues = {};
  const legacy =
    workspace || sensitiveKeys.size > 0
      ? await readPluginOptionsFromFileConfig(input.configPath, input.plugin.id)
      : {};
  // Repository old values ​​may control the interpreter or request address; saving other keys does not move these values ​​into trusted private storage.
  if (!workspace) {
    for (const [key, value] of Object.entries(legacy)) {
      if (sensitiveKeys.has(key) && !clear.has(key)) secretValues[key] = value;
    }
  }
  const plainValues: PluginOptionValues = {};
  for (const [key, value] of Object.entries(input.options)) {
    if (workspace || sensitiveKeys.has(key)) secretValues[key] = value;
    else plainValues[key] = value;
  }

  const secretClearKeys = unique([...input.clearOptionKeys, ...Object.keys(plainValues)]);
  if (Object.keys(secretValues).length > 0 || secretClearKeys.length > 0) {
    await updatePluginSecretsFile(input.secretsPath, (file) =>
      setPluginSecrets(file, input.scope, input.plugin.id, secretValues, secretClearKeys),
    );
  }
  await updatePluginOptionsInFileConfig(
    input.configPath,
    input.plugin.id,
    plainValues,
    unique([
      ...input.clearOptionKeys,
      ...Object.keys(secretValues),
      ...(workspace ? Object.keys(legacy) : []),
    ]),
  );
}

/** Use reset (user scope) and uninstall: delete the private value of a plug-in in the specified scope or all scopes. */
export async function removeStoredPluginSecrets(
  secretsPath: string,
  pluginId: string,
  scope: PluginSecretsScope | "all",
): Promise<void> {
  await updatePluginSecretsFile(secretsPath, (file) => removePluginSecrets(file, pluginId, scope));
}

function collectSensitiveKeys(plugin: Pick<PluginMetadata, "userConfig">): Set<string> {
  return new Set(
    Object.entries(plugin.userConfig ?? {})
      .filter(([, option]) => option.sensitive === true)
      .map(([key]) => key),
  );
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
