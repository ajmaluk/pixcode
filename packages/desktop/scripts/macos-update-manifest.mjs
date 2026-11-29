import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gte } from "semver";
import { parseDocument } from "yaml";

// electron-updater compares os.release(); macOS 13 corresponds to Darwin 22, and marketing version 13 cannot be entered.
const MINIMUM_DARWIN_VERSION = "22.0.0";

export async function stampMacosUpdateManifests({ outputDir, platform }) {
  if (platform !== "mac") return;
  const entries = await readdir(outputDir, { withFileTypes: true });
  for (const entry of entries) {
    // Only matching -mac.yml will miss the architecture suffix and .yaml, causing the system minimum to be lost after CI collection; the macOS list is still limited to avoid rewriting other platforms.
    if (!entry.isFile() || !/-mac(?:-(?:arm64|x64))?\.ya?ml$/.test(entry.name)) continue;
    const file = join(outputDir, entry.name);
    const document = parseDocument(await readFile(file, "utf8"));
    if (document.errors.length > 0) throw document.errors[0];
    if (typeof document.get("version") !== "string") continue;
    const current = document.get("minimumSystemVersion");
    if (typeof current === "string" && gte(current, MINIMUM_DARWIN_VERSION)) continue;
    document.set("minimumSystemVersion", MINIMUM_DARWIN_VERSION);
    await writeFile(file, document.toString(), "utf8");
  }
}
