import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { parse } from "yaml";
import { stampMacosUpdateManifests } from "../scripts/macos-update-manifest.mjs";

const roots: string[] = [];
const macosManifestNames = ["latest", "preview"].flatMap((channel) =>
  ["", "-arm64", "-x64"].flatMap((arch) =>
    ["yml", "yaml"].map((extension) => `${channel}-mac${arch}.${extension}`),
  ),
);
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function fixture(name = "latest-mac.yml") {
  const outputDir = await mkdtemp(join(tmpdir(), "pixcode-update-manifest-"));
  roots.push(outputDir);
  const file = join(outputDir, name);
  const manifest =
    "version: 3.15.1\nfiles:\n  - url: PixCode.zip\n    sha512: checksum\nreleaseNotes: release notes\n";
  await writeFile(file, manifest);
  return { outputDir, file, manifest };
}

it.each(macosManifestNames)(
  "%s preserves download and log fields and writes the Darwin 22 minimum",
  async (name) => {
    const { outputDir, file, manifest } = await fixture(name);
    await stampMacosUpdateManifests({ outputDir, platform: "mac" });
    expect(parse(await readFile(file, "utf8"))).toEqual({
      ...parse(manifest),
      minimumSystemVersion: "22.0.0",
    });
  },
);

it.each(["win", "linux"])("%s does not change the update manifest", async (platform) => {
  const { outputDir, file, manifest } = await fixture();
  await stampMacosUpdateManifests({ outputDir, platform });
  expect(await readFile(file, "utf8")).toBe(manifest);
});

it.each(macosManifestNames)(
  "%s preserves a stricter system minimum and leaves non-update YAML untouched",
  async (name) => {
    const { outputDir, file } = await fixture(name);
    await writeFile(file, "version: 3.15.1\nminimumSystemVersion: 23.0.0\n");
    const debug = join(outputDir, "builder-debug.yml");
    await writeFile(debug, "debug: true\n");
    await stampMacosUpdateManifests({ outputDir, platform: "mac" });
    expect(parse(await readFile(file, "utf8")).minimumSystemVersion).toBe("23.0.0");
    expect(await readFile(debug, "utf8")).toBe("debug: true\n");
  },
);

it("macOS build does not modify the Windows/Linux manifest in the same output directory and overrides the preview channel", async () => {
  const { outputDir, manifest } = await fixture();
  const windows = join(outputDir, "latest.yml");
  const linux = join(outputDir, "latest-linux.yml");
  const preview = join(outputDir, "preview-mac.yml");
  await Promise.all([windows, linux, preview].map((file) => writeFile(file, manifest)));
  await stampMacosUpdateManifests({ outputDir, platform: "mac" });
  expect(await readFile(windows, "utf8")).toBe(manifest);
  expect(await readFile(linux, "utf8")).toBe(manifest);
  expect(parse(await readFile(preview, "utf8")).minimumSystemVersion).toBe("22.0.0");
});
