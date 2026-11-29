/**
 * The plug-in id is in the form of `<name>@<marketplace>`; only the name part is displayed to the user. Pure function, shared by source tags and confirmation boxes.
 */
export function formatPluginDisplayName(pluginId: string): string {
  const at = pluginId.indexOf("@");
  const name = at > 0 ? pluginId.slice(0, at) : pluginId;
  return name.trim() || pluginId;
}
