import { readFile } from "node:fs/promises";
import {
  resolvePreinstalledToolsCatalog,
  type PreinstalledToolConfiguration,
} from "@pixcode/shared/preinstalled-tools";
import preinstalledToolCatalog from "@desktop/preinstalled-tools/catalog.json" with { type: "json" };

declare const __PIXCODE_PREINSTALL_TEST_BUILD__: boolean;

/**
 * The legacy zcode CDN remains the official host for the published tool archives. The
 * pixcode.uthakkan.in site domain only serves the marketing site, so pointing the default at
 * `/releases/preinstalled-tools` returned 404 for every resource and every app start failed
 * preparation. Keep the legacy path (rebrand compatibility) and let deployments override it.
 */
export const DEFAULT_PREINSTALLED_TOOLS_CDN_BASE_URL =
  "https://cdn-zcode.z.ai/zcode/preinstalled-tools";
const PREINSTALLED_TOOLS_CDN_BASE_URL_ENV = "PIXCODE_PREINSTALLED_TOOLS_CDN_BASE_URL";

/** If the coverage variable is set, the candidates will be used in writing order; by default, only the official CDN of deployed resources will be used. */
function resolvePreinstalledToolsCdnBaseUrls(): string[] {
  const override = process.env[PREINSTALLED_TOOLS_CDN_BASE_URL_ENV]
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (override?.length) return override;
  return [DEFAULT_PREINSTALLED_TOOLS_CDN_BASE_URL];
}

/**
 * Main only assembles the build configuration; Host does not need to wait for this read or tool initialization.
 * Returning null indicates that the manifest is unavailable: the tool ownership is unknown, and the preinstallation process must not reclaim any entries or catalogs by catalog.
 * Reason for fix: Any previous assembly failure resulted in an empty list in Main, and the preinstallation process treated it as all tools and moved it out of the catalog.
 * Undo the entry and delete the installed resources (including the Python add-on area).
 */
export async function loadPreinstalledToolsCatalog(logger: {
  error(...args: unknown[]): void;
}): Promise<PreinstalledToolConfiguration[] | null> {
  try {
    const catalog: unknown =
      __PIXCODE_PREINSTALL_TEST_BUILD__ && process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_CATALOG
        ? JSON.parse(await readFile(process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_CATALOG, "utf8"))
        : preinstalledToolCatalog;
    const { tools, downloadBaseUrlsError } = resolvePreinstalledToolsCatalog(
      catalog,
      process.platform,
      process.arch,
      resolvePreinstalledToolsCdnBaseUrls(),
    );
    if (downloadBaseUrlsError)
      logger.error(
        `[preinstalled-tools] invalid ${PREINSTALLED_TOOLS_CDN_BASE_URL_ENV}; all tools have no target`,
        downloadBaseUrlsError,
      );
    return tools;
  } catch (error) {
    logger.error("[preinstalled-tools] invalid static target configuration", error);
    return null;
  }
}
