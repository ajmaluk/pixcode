import { PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE, type SkillRoot } from "@pixcode/contracts";

const VISUALIZE_PLUGIN_ID = `visualize@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`;

export function filterVisualizeSkillRoots(
  roots: readonly SkillRoot[],
  includeVisualize = false,
): SkillRoot[] {
  // The built-in plugin enabled by default allowed terminal sessions to also discover visualize, but the terminal did not have an inline view host.
  // Only official plug-in identities are filtered to avoid accidental damage to user/project-customized skills with the same name; the protocol entry is explicitly retained.
  return roots.filter((root) => includeVisualize || root.pluginId !== VISUALIZE_PLUGIN_ID);
}
