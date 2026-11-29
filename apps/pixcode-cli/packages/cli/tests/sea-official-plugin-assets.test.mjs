import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  collectSeaOfficialPluginAssets,
  officialSeaPlugins,
} from "../scripts/sea-official-plugin-assets.mjs";

test("includes the document judge agent in official SEA assets", async () => {
  const stagingDirectory = await mkdtemp(join(tmpdir(), "pixcode-sea-document-agent-"));
  const root = join(import.meta.dirname, "../../..");

  try {
    const { manifest } = await collectSeaOfficialPluginAssets({
      root,
      stagingDirectory,
    });
    assert.equal(
      manifest.plugins.some((plugin) => plugin.name === "document-skills"),
      false,
    );
    for (const [name, skill] of [
      ["documents", "docx"],
      ["pdf", "pdf"],
      ["presentations", "pptx"],
      ["spreadsheets", "xlsx"],
    ]) {
      const plugin = manifest.plugins.find((plugin) => plugin.name === name);
      assert.ok(plugin, `missing ${name} SEA manifest entry`);
      for (const path of [
        `skills/${skill}/SKILL.md`,
        "scripts/pixcode_libreoffice.py",
        "scripts/libreoffice-profile/user/registrymodifications.xcu",
        "scripts/libreoffice-profile/user/basic/Standard/PixCode.xba",
      ])
        assert.ok(
          plugin.files.some((file) => file.path === path),
          `${name}: ${path}`,
        );
    }
    const creator = manifest.plugins.find((plugin) => plugin.name === "plugin-creator");
    assert.ok(creator, "missing plugin-creator SEA manifest entry");
    for (const path of [
      ".pixcode-plugin/plugin.json",
      "skills/plugin-creator/SKILL.md",
      "skills/plugin-creator/scripts/create-basic-plugin.mjs",
      "skills/plugin-creator/scripts/marketplace-files.mjs",
      "skills/plugin-creator/scripts/upsert-dev-marketplace.mjs",
      "skills/plugin-creator/scripts/scaffold-files.mjs",
      "skills/plugin-creator/scripts/validate-plugin.mjs",
      "skills/plugin-creator/references/plugin-json-spec.md",
      "skills/plugin-creator/references/installing-and-updating.md",
    ])
      assert.ok(
        creator.files.some((file) => file.path === path),
        `missing ${path}`,
      );
    // SEA manifest version must be consistent with package package.json: runtime matches exactly by (name, version)
    // For SEA assets, a backward list will cause the entire plug-in to not be seeded under SEA. Previously the assertion was hardcoded "0.1.6",
    // After the version evolved, it expired and became red with no one to fix it; instead, it was dynamically read from the package, making drift itself the only cause of failure.
    for (const entry of officialSeaPlugins) {
      if (entry.targets) continue;
      const manifestPlugin = manifest.plugins.find((plugin) => plugin.name === entry.name);
      assert.ok(manifestPlugin, `missing ${entry.name} SEA manifest entry`);
      const packageVersion = JSON.parse(
        await readFile(join(root, entry.rootPath, "package.json"), "utf8"),
      ).version;
      assert.equal(
        manifestPlugin.version,
        packageVersion,
        `${entry.name}: SEA manifest version drifted from package.json`,
      );
    }
  } finally {
    await rm(stagingDirectory, { force: true, recursive: true });
  }
});

for (const missing of [
  "skills/docx/SKILL.md",
  "scripts/libreoffice-profile/user/basic/Standard/PixCode.xba",
]) {
  test(`rejects a documents SEA seed missing ${missing}`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "pixcode-sea-document-missing-"));
    const root = join(directory, "root");
    const stagingDirectory = join(directory, "staging");
    try {
      // The fixture must cover the seed assets of all entries in the list, leaving only documents missing target files: collect by list
      // Verify the manifest and seed assets one by one in sequence. If the entries before documents are missing, other errors will be thrown first.
      // The rejection path of documents that this test wants to cover will never be reached (this is historically the case after visualize is ranked first).
      for (const plugin of officialSeaPlugins) {
        await writeTestFile(root, `${plugin.rootPath}/.pixcode-plugin/plugin.json`, "{}");
        for (const path of plugin.requiredSeedPaths ?? []) {
          if (plugin.name === "documents" && path === missing) continue;
          await writeTestFile(root, `${plugin.rootPath}/${path}`, "fixture");
        }
      }
      await assert.rejects(collectSeaOfficialPluginAssets({ root, stagingDirectory }), (error) => {
        assert.ok(error.message.includes("Missing documents required seed asset"));
        assert.ok(error.message.replaceAll("\\", "/").endsWith(missing));
        return true;
      });
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  });
}

async function writeTestFile(root, relativePath, content) {
  const filePath = join(root, ...String(relativePath).split("/"));
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf8");
}
