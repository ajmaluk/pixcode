import type { PixCodePluginInfo, PixCodePluginUserConfigOption } from "@pixcode/shared";

export type PluginOptionDraftValue = string | number | boolean | null;

export interface PluginConfigPatch {
  options: Record<string, string | number | boolean>;
  clearOptionKeys: string[];
}

/**
 * Construct the Plugin configuration and write it into the patch.
 *
 * `configuredOptions` is the effective value of the current scope and cannot be regarded as the entire draft when saving.
 * Write back; otherwise the Workspace page only modifies one field and will also solidify other fields of User/default into
 * Workspace override. Only fields that explicitly generate draft belong to this write.
 */
export function buildPluginConfigPatch(
  plugin: Pick<PixCodePluginInfo, "userConfig">,
  drafts: Record<string, PluginOptionDraftValue | undefined>,
): PluginConfigPatch {
  const options: Record<string, string | number | boolean> = {};
  const clearOptionKeys: string[] = [];

  for (const [key, option] of Object.entries(plugin.userConfig ?? {}) as [
    string,
    PixCodePluginUserConfigOption,
  ][]) {
    const draft = drafts[key];
    if (draft === undefined) continue;
    if (draft === null) {
      clearOptionKeys.push(key);
      continue;
    }

    // The empty string of Sensitive still means "do not modify the existing value", and only null is explicitly cleared.
    if (option.sensitive && draft === "") continue;

    if (option.type === "number") {
      const numeric = typeof draft === "number" ? draft : Number(draft);
      if (Number.isFinite(numeric)) options[key] = numeric;
      continue;
    }
    options[key] = draft;
  }

  return { options, clearOptionKeys };
}
