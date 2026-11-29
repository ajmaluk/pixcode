import { describe, expect, it } from "vitest";
import { access, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import {
  OFFICIAL_NODE_REPL_HOST_PLUGIN_NAME,
  OFFICIAL_PLUGIN_DEFINITIONS,
} from "../src/app/official-plugin-definitions.js";

// Seed units that are not user-oriented and do not enter the market: they only carry common runtime products, so there is no listing.
// Entries outside the whitelist must have Chinese descriptions, and missing listings will still be red.
const SEED_ONLY_PLUGIN_NAMES = new Set<string>([OFFICIAL_NODE_REPL_HOST_PLUGIN_NAME]);

describe("bundled Plugin Creator", () => {
  it("ships a default-enabled creator with every referenced resource and localized description", async () => {
    const definition = OFFICIAL_PLUGIN_DEFINITIONS.find((item) => item.name === "plugin-creator");
    expect(definition).toMatchObject({
      defaultEnabled: true,
      version: "0.1.1",
      listing: { displayName_i18n: { } },
    });
    const root = fileURLToPath(new URL("../../plugin-creator-plugin/", import.meta.url));
    const manifest = JSON.parse(await readFile(join(root, ".pixcode-plugin/plugin.json"), "utf8"));
    expect(manifest.version).toBe(definition?.version);
    for (const path of definition?.requiredSeedPaths ?? []) await access(join(root, path));
    const skill = await readFile(join(root, "skills/plugin-creator/SKILL.md"), "utf8");
    expect(skill).toContain("name: plugin-creator");
    expect(skill).toContain("pixcode plugins validate");
  });
  it("provides Chinese descriptions for all bundled entries", () => {
    for (const definition of OFFICIAL_PLUGIN_DEFINITIONS) {
      if (SEED_ONLY_PLUGIN_NAMES.has(definition.name)) {
        // The design of the seed unit is reversely pegged: it must never enter the market, and once someone gives it a listing
        // It means that the attribution has changed, and you should first decide whether it is user-oriented, rather than letting this use case pass silently.
        expect(definition.listing, definition.name).toBeUndefined();
        continue;
      }
      expect(definition.listing?.description_i18n?.["zh-CN"], definition.name).toBeTruthy();
    }
  });
});
