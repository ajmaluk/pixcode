import {
  resolvePreinstalledToolsCatalog,
  resolvePreinstalledToolsRelease,
  type PreinstalledToolCatalogEntry,
} from "@pixcode/shared/preinstalled-tools";

export const previewReleaseExample = resolvePreinstalledToolsRelease({
  runtimeEnv: "production",
  productFlavor: "preview",
});

/** Only published entries can be assembled; base URL is provided by the caller per region or override variable. */
export function publishedResourceExample(entry: PreinstalledToolCatalogEntry) {
  return resolvePreinstalledToolsCatalog([entry], "darwin", "arm64", [
    "https://pixcode.uthakkan.in/releases/preinstalled-tools",
  ]).tools;
}
