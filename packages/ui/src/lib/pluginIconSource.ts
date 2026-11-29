import androidEmulatorIconUrl from "@/assets/plugin-icons/android-emulator.png";
import browserUseIconUrl from "@/assets/plugin-icons/browser-use.png";
import computerUseIconUrl from "@/assets/plugin-icons/computer-use.png";
import designIconUrl from "@/assets/plugin-icons/design.png";
import iosSimulatorIconUrl from "@/assets/plugin-icons/ios-simulator.png";
import nodeReplHostIconUrl from "@/assets/plugin-icons/node-repl-host.png";
import pixcodeGuideIconUrl from "@/assets/plugin-icons/pixcode-guide.png";
import pixcodeSiteIconUrl from "@/assets/plugin-icons/pixcode-site.png";
import restoreLegacySessionsIconUrl from "@/assets/plugin-icons/restore-legacy-sessions.png";
import skillCreatorIconUrl from "@/assets/plugin-icons/skill-creator.png";
import documentsIconUrl from "@/assets/plugin-icons/documents.png";
import imageSearchIconUrl from "@/assets/plugin-icons/image-search.png";
import pdfIconUrl from "@/assets/plugin-icons/pdf.png";
import pluginCreatorIconUrl from "@/assets/plugin-icons/plugin-creator.png";
import presentationsIconUrl from "@/assets/plugin-icons/presentations.png";
import spreadsheetsIconUrl from "@/assets/plugin-icons/spreadsheets.png";
import visualizeIconUrl from "@/assets/plugin-icons/visualize.png";
import githubIconUrl from "@/assets/plugin-icons/github.png";
import gitlabIconUrl from "@/assets/plugin-icons/gitlab.png";
import canvaIconUrl from "@/assets/plugin-icons/canva.png";
import { isTrustedImageUrl } from "@/lib/trustedImageUrl.js";

const OFFICIAL_PLUGIN_ICON_BY_SLUG: Readonly<Record<string, string>> = {
  "android-emulator": androidEmulatorIconUrl,
  "browser-use": browserUseIconUrl,
  canva: canvaIconUrl,
  "computer-use": computerUseIconUrl,
  "pixcode-cua": computerUseIconUrl,
  design: designIconUrl,
  documents: documentsIconUrl,
  "document-skills": documentsIconUrl,
  github: githubIconUrl,
  gitlab: gitlabIconUrl,
  "image-search": imageSearchIconUrl,
  "ios-simulator": iosSimulatorIconUrl,
  "node-repl-host": nodeReplHostIconUrl,
  pdf: pdfIconUrl,
  "pixcode-guide": pixcodeGuideIconUrl,
  "pixcode-site": pixcodeSiteIconUrl,
  "plugin-creator": pluginCreatorIconUrl,
  presentations: presentationsIconUrl,
  "restore-legacy-sessions": restoreLegacySessionsIconUrl,
  "skill-creator": skillCreatorIconUrl,
  spreadsheets: spreadsheetsIconUrl,
  visualize: visualizeIconUrl,
};

const OFFICIAL_PLUGIN_ICON_BY_ID: Readonly<Record<string, string>> = {
  "android-emulator@pixcode-plugins-official": androidEmulatorIconUrl,
  "browser-use@pixcode-plugins-official": browserUseIconUrl,
  "computer-use@pixcode-plugins-official": computerUseIconUrl,
  "design@pixcode-plugins-official": designIconUrl,
  "ios-simulator@pixcode-plugins-official": iosSimulatorIconUrl,
  "node-repl-host@pixcode-plugins-official": nodeReplHostIconUrl,
  "pixcode-guide@pixcode-plugins-official": pixcodeGuideIconUrl,
  "pixcode-site@pixcode-plugins-official": pixcodeSiteIconUrl,
  "restore-legacy-sessions@pixcode-plugins-official": restoreLegacySessionsIconUrl,
  "skill-creator@pixcode-plugins-official": skillCreatorIconUrl,
  "documents@pixcode-plugins-official": documentsIconUrl,
  "image-search@pixcode-plugins-official": imageSearchIconUrl,
  "pdf@pixcode-plugins-official": pdfIconUrl,
  "plugin-creator@pixcode-plugins-official": pluginCreatorIconUrl,
  "presentations@pixcode-plugins-official": presentationsIconUrl,
  "spreadsheets@pixcode-plugins-official": spreadsheetsIconUrl,
  "visualize@pixcode-plugins-official": visualizeIconUrl,
  "github@pixcode-plugins-official": githubIconUrl,
  "gitlab@pixcode-plugins-official": gitlabIconUrl,
  "canva@pixcode-plugins-official": canvaIconUrl,
};

const OFFICIAL_PLUGIN_ASSET_ICON_PATTERN =
  /^https:\/\/pixcode\.uthakkan\.in\/plugins\/assets\/([^/?#]+)\/icon\.png(?:[?#].*)?$/u;

const TRUSTED_BUNDLED_PLUGIN_ICONS = new Set(Object.values(OFFICIAL_PLUGIN_ICON_BY_ID));

/** Resolve bundled icons by full plugin identity so every surface uses the same source. */
export function resolvePluginIconSource(
  pluginId: string | undefined,
  icon?: string,
): string | undefined {
  if (pluginId) {
    const bundledIcon = OFFICIAL_PLUGIN_ICON_BY_ID[pluginId];
    if (bundledIcon) return bundledIcon;
    // When there is no marketplace suffix or the formula name is quoted, the local packaging icon is parsed according to the built-in official slug to avoid external link 404.
    if (!pluginId.includes("@")) {
      const slugIcon = OFFICIAL_PLUGIN_ICON_BY_SLUG[pluginId];
      if (slugIcon) return slugIcon;
    }
  }
  if (
    icon &&
    (!pluginId || !pluginId.includes("@") || pluginId.endsWith("@pixcode-plugins-official"))
  ) {
    const assetMatch = OFFICIAL_PLUGIN_ASSET_ICON_PATTERN.exec(icon);
    const assetSlug = assetMatch?.[1];
    if (assetSlug) {
      const assetIcon = OFFICIAL_PLUGIN_ICON_BY_SLUG[assetSlug];
      if (assetIcon) return assetIcon;
    }
  }
  return isTrustedImageUrl(icon) ? icon : undefined;
}

/** Session projections are identity-matched; only bundled assets and trusted URLs are allowed. */
export function isTrustedPluginIconSource(icon: string | undefined): icon is string {
  return Boolean(icon && TRUSTED_BUNDLED_PLUGIN_ICONS.has(icon)) || isTrustedImageUrl(icon);
}
