import { z } from "zod";
import { pixcodePluginUserConfigOptionSchema } from "@pixcode/shared";
import type { PluginManifest } from "@pixcode/contracts";
import { isRecord } from "../helpers.js";

const DEFAULT_VERSION = "0.0.0";
const PLUGIN_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/;
// The extension fields of the external list cannot penetrate the strict protocol; reuse known field verification, especially sensitive cannot be discarded.
const pluginUserConfigSchema = z.record(z.string(), pixcodePluginUserConfigOptionSchema.strip());

/** The legal plug-in name in the manifest; if it is illegal, undefined is returned. Used diagnostically to still flag plugins when parsing fails. */
export function pluginManifestName(parsed: unknown): string | undefined {
  if (!isRecord(parsed)) return undefined;
  const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
  return PLUGIN_NAME_PATTERN.test(name) ? name : undefined;
}

/** Start discovery of manifest identity and field verification common to MCP configuration loading; throw an error if it is illegal. */
export function parsePluginManifest(parsed: unknown): PluginManifest {
  if (!isRecord(parsed)) throw new Error("Manifest must be a JSON object");
  const name = pluginManifestName(parsed);
  if (name === undefined) {
    const raw = typeof parsed.name === "string" ? parsed.name.trim() : "";
    throw new Error(`Invalid plugin name: ${raw}`);
  }
  return {
    ...parsed,
    name,
    version: typeof parsed.version === "string" ? parsed.version : DEFAULT_VERSION,
    ...(parsed.userConfig !== undefined
      ? { userConfig: pluginUserConfigSchema.parse(parsed.userConfig) }
      : {}),
  } as PluginManifest;
}
