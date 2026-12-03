#!/usr/bin/env node
// Publish a PixCode desktop release to the update API (Cloudflare Worker + KV + R2).
//
// Usage:
//   node scripts/publish-release.mjs --version 1.0.0 --dir packages/desktop/dist [--channel 1] [--require-all] [--upload]
//
// Without --upload it only generates the per-platform latest.yml manifests and
// prints the wrangler commands. With --upload it runs them (requires wrangler
// authenticated on this machine and the KV namespace id filled in
// workers/update-api/wrangler.toml). CI uses --require-all so a partial build
// can never publish incomplete update manifests.
//
// Artefact names follow electron-builder: PixCode-<version>-<mac|win|linux>-<arch>.<ext>
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ORIGIN = "https://pixcode.uthakkan.in";
const PLATFORM_MAP = { mac: "darwin", win: "windows", linux: "linux" };
const EXPECTED_PLATFORMS = [
  "darwin-arm64",
  "darwin-x64",
  "windows-x64",
  "windows-arm64",
  "linux-x64",
  "linux-arm64",
];
// electron-updater installs the first suitable file; on macOS that must be
// the zip (Squirrel.Mac cannot install from a dmg), so order files with the
// update package first and manual installers after it.
const FILE_PREFERENCE = {
  darwin: ["zip", "dmg"],
  windows: ["exe"],
  linux: ["AppImage", "deb", "rpm", "pkg.tar.zst"],
};

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// electron-builder expands ${arch} per target: AppImage and rpm use x86_64/aarch64,
// deb uses amd64/arm64, and NSIS/macOS use x64/arm64. Normalize the aliases so the
// update manifest for a platform always includes its installable package.
const ARCH_ALIASES = new Map([
  ["x64", "x64"],
  ["x86_64", "x64"],
  ["amd64", "x64"],
  ["arm64", "arm64"],
  ["aarch64", "arm64"],
]);
const ARTIFACT_EXTENSIONS = "dmg|zip|exe|deb|rpm|AppImage|pkg\\.tar\\.zst";

export function resolveArtifactPlatform(fileName, version, productName = "PixCode") {
  const pattern = new RegExp(
    `^${escapeRegExp(productName)}-${escapeRegExp(version)}-(mac|win|linux)-([A-Za-z0-9_]+)\\.(?:${ARTIFACT_EXTENSIONS})$`,
  );
  const match = fileName.match(pattern);
  if (!match) return null;
  const arch = ARCH_ALIASES.get(match[2]);
  return arch ? `${PLATFORM_MAP[match[1]]}-${arch}` : null;
}

function parseArgs(argv) {
  const options = { channel: "1", upload: false, requireAll: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--upload") options.upload = true;
    else if (arg === "--require-all") options.requireAll = true;
    else if (arg === "--version") options.version = argv[++i];
    else if (arg === "--dir") options.dir = argv[++i];
    else if (arg === "--channel") options.channel = argv[++i];
    else if (arg === "--asset-base") options.assetBase = argv[++i];
    else throw new Error(`Unknown option ${arg}`);
  }
  if (!options.version || !options.dir) {
    throw new Error(
      "Usage: node scripts/publish-release.mjs --version <x.y.z> --dir <artefact dir> [--channel 1|3] [--require-all] [--upload]",
    );
  }
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(options.version)) {
    throw new Error(`--version must be a semantic version, got ${options.version}`);
  }
  if (options.channel !== "1" && options.channel !== "3")
    throw new Error("--channel must be 1 (stable) or 3 (preview)");
  if (options.assetBase) options.assetBase = options.assetBase.replace(/\/+$/, "");
  return options;
}

async function sha512Base64(file) {
  const hash = createHash("sha512");
  hash.update(await readFile(file));
  return hash.digest("base64");
}

function fileExtension(name) {
  if (name.endsWith(".pkg.tar.zst")) return "pkg.tar.zst";
  return name.slice(name.lastIndexOf(".") + 1);
}

function sortFiles(platform, files) {
  const os = platform.split("-")[0];
  const preference = FILE_PREFERENCE[os] ?? [];
  const rank = (file) => {
    const index = preference.indexOf(fileExtension(file.name));
    return index === -1 ? preference.length : index;
  };
  return [...files].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

const MACOS_MINIMUM_SYSTEM_VERSION = "22.0.0";

function manifestYaml(version, files, assetBase, platform) {
  const lines = [`version: ${version}`, "files:"];
  for (const file of files) {
    lines.push(`  - url: ${assetBase}/${file.name}`);
    lines.push(`    sha512: ${file.sha512}`);
    lines.push(`    size: ${file.size}`);
  }
  lines.push(`path: ${files[0].name}`);
  lines.push(`sha512: ${files[0].sha512}`);
  lines.push(`releaseDate: '${new Date().toISOString()}'`);
  // electron-builder stamps this on latest-mac.yml; regenerating the manifest here must not drop it,
  // or electron-updater offers an incompatible build to an older macOS.
  if (platform.startsWith("darwin-"))
    lines.push(`minimumSystemVersion: '${MACOS_MINIMUM_SYSTEM_VERSION}'`);
  return lines.join("\n") + "\n";
}

function run(command, args) {
  console.log(`[publish] ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} failed`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const dir = resolve(options.dir);
  // Preview builds use the "PixCode Preview" product identity, while stable builds use "PixCode".
  const artifactProductName = options.channel === "3" ? "PixCode Preview" : "PixCode";
  const byPlatform = new Map();
  for (const name of (await readdir(dir)).sort()) {
    const platform = resolveArtifactPlatform(name, options.version, artifactProductName);
    if (!platform) continue;
    const file = join(dir, name);
    const info = await stat(file);
    if (!info.isFile() || info.size === 0)
      throw new Error(`Artefact ${name} is empty or not a file`);
    const entry = { name, size: info.size, sha512: await sha512Base64(file) };
    byPlatform.set(platform, [...(byPlatform.get(platform) ?? []), entry]);
  }
  if (byPlatform.size === 0)
    throw new Error(`No ${artifactProductName}-${options.version} artefacts found in ${dir}`);
  if (options.requireAll) {
    const missing = EXPECTED_PLATFORMS.filter((platform) => !byPlatform.has(platform));
    if (missing.length > 0) throw new Error(`Missing artefacts for: ${missing.join(", ")}`);
  }

  const outDir = resolve("dist-release", "manifests");
  await mkdir(outDir, { recursive: true });
  const commands = [];
  for (const platform of [...byPlatform.keys()].sort()) {
    const files = sortFiles(platform, byPlatform.get(platform));
    const manifestPath = join(outDir, `${platform}.yml`);
    await writeFile(
      manifestPath,
      manifestYaml(
        options.version,
        files,
        options.assetBase ?? `${ORIGIN}/releases/${options.version}`,
        platform,
      ),
    );
    for (const file of files) {
      commands.push([
        "wrangler",
        [
          "r2",
          "object",
          "put",
          `pixcode-releases/${options.version}/${file.name}`,
          "--file",
          join(dir, file.name),
        ],
      ]);
    }
    commands.push([
      "wrangler",
      [
        "kv",
        "key",
        "put",
        "--binding",
        "MANIFESTS",
        `manifest:${options.channel}:${platform}`,
        "--path",
        manifestPath,
      ],
    ]);
  }
  if (options.upload) {
    for (const [command, args] of commands) run(command, args);
    console.log(`[publish] PixCode ${options.version} published on channel ${options.channel}`);
  } else {
    console.log("Manifests written to dist-release/manifests. Run with --upload, or run:");
    for (const [command, args] of commands) console.log(`  ${command} ${args.join(" ")}`);
  }
}

const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entryHref === import.meta.url) {
  await main();
}
