// Plugin Secrets Adapter - Private file for sensitive options and all project options (plugin-compat.md "Sensitive Option Storage").
//
// Startup shares read and hierarchical merge rules with dynamic MCP; which keys are sensitive values ​​when saving is determined by bootstrap.
// Any error message and diagnostic reason returned will have no value.

import { readFile } from "node:fs/promises";
import { dirname, join, resolve, win32 } from "node:path";
import { z } from "zod";
import { atomicWritePrivateTextFile, backupCorruptFile, withFileLock } from "@pixcode/shared/node";

import type { PluginOptionLayer } from "./config-factory.js";

export const PLUGIN_SECRETS_FILE_NAME = "plugin-secrets.json";
const PLUGIN_SECRETS_FILE_VERSION = 1;
const JSON_INDENT = 2;
const WINDOWS_PLATFORM = "win32";

const pluginOptionValueSchema = z.union([z.string(), z.number(), z.boolean()]);
const pluginSecretValuesSchema = z.record(
  z.string(),
  z.record(z.string(), pluginOptionValueSchema),
);
const pluginSecretsFileSchema = z
  .object({
    version: z.literal(PLUGIN_SECRETS_FILE_VERSION),
    user: pluginSecretValuesSchema,
    workspaces: z.record(z.string(), pluginSecretValuesSchema),
  })
  .strict();

export type PluginSecretValue = z.infer<typeof pluginOptionValueSchema>;
/** pluginId → key → value. */
export type PluginSecretValues = z.infer<typeof pluginSecretValuesSchema>;
export type PluginSecretsFile = z.infer<typeof pluginSecretsFileSchema>;
export type PluginSecretsScope = { kind: "user" } | { kind: "workspace"; root: string };

/** Reading results: If the file cannot be read, it will be treated as an empty file. The reasons are only distinguished between "damage" and "I/O failure". */
export type PluginSecretsReadResult =
  | { status: "ok"; file: PluginSecretsFile }
  | { status: "unreadable"; reason: "corrupt" | "io"; file: PluginSecretsFile };

export function createEmptyPluginSecretsFile(): PluginSecretsFile {
  return { version: PLUGIN_SECRETS_FILE_VERSION, user: {}, workspaces: {} };
}

/**
 * Comparison key between plug-in configuration path and workspace root: Windows is not case-sensitive, and the delimiter is uniformly `/`.
 * Workspace configuration path matching shares this rule with the workspace key of private files.
 */
export function normalizePluginConfigPathForComparison(
  path: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform !== WINDOWS_PLATFORM) return resolve(path);
  return win32.resolve(path).replaceAll("\\", "/").toLowerCase();
}

/**
 * Read path (no locks): writes are atomic renames, readers will only see the old file or the new file.
 * When damaged, back up first and then press empty; backup failure does not affect reading (the original file is still there, and will be backed up again before writing next time).
 */
export async function readPluginSecretsFile(path: string): Promise<PluginSecretsReadResult> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (error) {
    if (getErrorCode(error) === "ENOENT") {
      return { status: "ok", file: createEmptyPluginSecretsFile() };
    }
    return { status: "unreadable", reason: "io", file: createEmptyPluginSecretsFile() };
  }
  const parsed = parsePluginSecretsFile(raw);
  if (parsed) return { status: "ok", file: parsed };
  await backupCorruptFile(path).catch(() => undefined);
  return { status: "unreadable", reason: "corrupt", file: createEmptyPluginSecretsFile() };
}

/**
 * Read, modify and write within the file lock. The damaged file will be backed up first (if it fails, an error will be thrown, and unreadable evidence will not be overwritten) and then processed as empty;
 * Read errors other than corruption are thrown upward. When the content remains unchanged and the original file is valid, the disk is not written to avoid creating files for no-op operations.
 */
export async function updatePluginSecretsFile(
  path: string,
  mutate: (file: PluginSecretsFile) => PluginSecretsFile,
): Promise<void> {
  await withFileLock(path, async () => {
    const current = await readPluginSecretsFileForWrite(path);
    const next = prunePluginSecretsFile(mutate(current.file));
    if (!current.corrupt && JSON.stringify(next) === JSON.stringify(current.file)) return;
    await atomicWritePrivateTextFile(path, `${JSON.stringify(next, null, JSON_INDENT)}\n`);
  });
}

/** The private value of all plug-ins under a certain scope; workspace is matched according to the normalized root. */
export function getPluginSecretsForScope(
  file: PluginSecretsFile,
  scope: PluginSecretsScope,
): PluginSecretValues {
  if (scope.kind === "user") return file.user;
  const target = normalizePluginConfigPathForComparison(scope.root);
  const merged: PluginSecretValues = {};
  // Key press normalized comparison, compatible with case or delimiter differences left by manual editing.
  for (const [root, values] of Object.entries(file.workspaces)) {
    if (normalizePluginConfigPathForComparison(root) !== target) continue;
    for (const [pluginId, pluginValues] of Object.entries(values)) {
      merged[pluginId] = { ...merged[pluginId], ...pluginValues };
    }
  }
  return merged;
}

/** Write the private value of a plug-in in a certain scope: delete clearKeys first, and then write values ​​(consistent with the merge semantics of config.json). */
export function setPluginSecrets(
  file: PluginSecretsFile,
  scope: PluginSecretsScope,
  pluginId: string,
  values: Record<string, PluginSecretValue>,
  clearKeys: readonly string[],
): PluginSecretsFile {
  const clear = new Set(clearKeys);
  const current = getPluginSecretsForScope(file, scope)[pluginId] ?? {};
  const nextPluginValues = {
    ...Object.fromEntries(Object.entries(current).filter(([key]) => !clear.has(key))),
    ...values,
  };
  if (scope.kind === "user") {
    return { ...file, user: { ...file.user, [pluginId]: nextPluginValues } };
  }
  const target = normalizePluginConfigPathForComparison(scope.root);
  const scopeValues = { ...getPluginSecretsForScope(file, scope), [pluginId]: nextPluginValues };
  return {
    ...file,
    workspaces: {
      ...withoutWorkspaceRoot(file.workspaces, target),
      [target]: scopeValues,
    },
  };
}

/** Delete a plugin's private value: specify scope, or `"all"` (user and all workspaces, for uninstallation). */
export function removePluginSecrets(
  file: PluginSecretsFile,
  pluginId: string,
  scope: PluginSecretsScope | "all",
): PluginSecretsFile {
  const removeFrom = (values: PluginSecretValues): PluginSecretValues =>
    Object.fromEntries(Object.entries(values).filter(([id]) => id !== pluginId));
  if (scope === "all") {
    return {
      ...file,
      user: removeFrom(file.user),
      workspaces: Object.fromEntries(
        Object.entries(file.workspaces).map(([root, values]) => [root, removeFrom(values)]),
      ),
    };
  }
  if (scope.kind === "user") return { ...file, user: removeFrom(file.user) };
  const target = normalizePluginConfigPathForComparison(scope.root);
  return {
    ...file,
    workspaces: Object.fromEntries(
      Object.entries(file.workspaces).map(([root, values]) => [
        root,
        normalizePluginConfigPathForComparison(root) === target ? removeFrom(values) : values,
      ]),
    ),
  };
}

function withoutWorkspaceRoot(
  workspaces: PluginSecretsFile["workspaces"],
  normalizedRoot: string,
): PluginSecretsFile["workspaces"] {
  return Object.fromEntries(
    Object.entries(workspaces).filter(
      ([root]) => normalizePluginConfigPathForComparison(root) !== normalizedRoot,
    ),
  );
}

/** Remove empty plug-in entries and empty workspace entries, so that no empty shells are left after uninstalling or clearing. */
function prunePluginSecretsFile(file: PluginSecretsFile): PluginSecretsFile {
  const pruneValues = (values: PluginSecretValues): PluginSecretValues =>
    Object.fromEntries(
      Object.entries(values).filter(([, pluginValues]) => Object.keys(pluginValues).length > 0),
    );
  return {
    version: PLUGIN_SECRETS_FILE_VERSION,
    user: pruneValues(file.user),
    workspaces: Object.fromEntries(
      Object.entries(file.workspaces)
        .map(([root, values]) => [root, pruneValues(values)] as const)
        .filter(([, values]) => Object.keys(values).length > 0),
    ),
  };
}

async function readPluginSecretsFileForWrite(
  path: string,
): Promise<{ file: PluginSecretsFile; corrupt: boolean }> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (error) {
    if (getErrorCode(error) === "ENOENT") {
      return { file: createEmptyPluginSecretsFile(), corrupt: false };
    }
    throw error;
  }
  const parsed = parsePluginSecretsFile(raw);
  if (parsed) return { file: parsed, corrupt: false };
  await backupCorruptFile(path);
  return { file: createEmptyPluginSecretsFile(), corrupt: true };
}

function parsePluginSecretsFile(raw: string): PluginSecretsFile | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const parsed = pluginSecretsFileSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

/**
 * Private files are at the same level as the plug-in storage directory `plugins/`. The default is `<cli storage root>/plugin-secrets.json`;
 * When the caller overwrites the plug-in storage directory (testing, embedding), the file follows it and will not be written to the real user directory.
 */
export function resolvePluginSecretsPath(pluginStorageRoot: string): string {
  return join(dirname(pluginStorageRoot), PLUGIN_SECRETS_FILE_NAME);
}

/** Startup and dynamic reloading share the same set of source priorities; warehouse files cannot be the source of running parameters. */
export function resolvePluginSecretOverrides(
  layers: readonly PluginOptionLayer[],
  file: PluginSecretsFile,
) {
  const layerSecrets = layers.map((layer) => getPluginSecretsForScope(file, toSecretsScope(layer)));
  const overrides: Array<{
    pluginId: string;
    key: string;
    scope: PluginOptionLayer["scope"];
    value: PluginSecretValue;
  }> = [];
  for (const [pluginId, keys] of collectSecretKeys(layerSecrets)) {
    for (const key of keys) {
      const winner = resolveLayeredValue(layers, layerSecrets, pluginId, key);
      if (winner) overrides.push({ pluginId, key, ...winner });
    }
  }
  return overrides;
}

function toSecretsScope(layer: PluginOptionLayer): PluginSecretsScope {
  return layer.scope === "workspace" && layer.workspaceRoot
    ? { kind: "workspace", root: layer.workspaceRoot }
    : { kind: "user" };
}

function collectSecretKeys(layerSecrets: readonly PluginSecretValues[]): Map<string, Set<string>> {
  const touched = new Map<string, Set<string>>();
  for (const secrets of layerSecrets) {
    for (const [pluginId, values] of Object.entries(secrets)) {
      const keys = touched.get(pluginId) ?? new Set<string>();
      for (const key of Object.keys(values)) keys.add(key);
      touched.set(pluginId, keys);
    }
  }
  return touched;
}

function resolveLayeredValue(
  layers: readonly PluginOptionLayer[],
  layerSecrets: readonly PluginSecretValues[],
  pluginId: string,
  key: string,
): { scope: PluginOptionLayer["scope"]; value: PluginSecretValue } | undefined {
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = layers[index];
    if (!layer) continue;
    const secret = layerSecrets[index]?.[pluginId]?.[key];
    if (secret !== undefined) return { scope: layer.scope, value: secret };
    // The project file does not provide any runtime options, and user-private values ​​cannot be overwritten even if the caller passes in an old configuration snapshot.
    const plain = layer.scope === "user" ? layer.options[pluginId]?.[key] : undefined;
    if (plain !== undefined) return { scope: layer.scope, value: plain };
  }
  return undefined;
}
