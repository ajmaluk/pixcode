import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Logger, SkillRoot } from "@pixcode/contracts";
import { DYNAMIC_WORKFLOW_SKILL_NAME } from "@pixcode/contracts";
import { candidateBaseDirs } from "./bundled-plugins.js";

/**
 * Skill bundles built into the CLI (apps/pixcode-cli/packages/bundled-skills).
 *
 * It is not a plug-in: it does not enter the official market directory, has no start/stop switch, cannot be uninstalled, and does not appear on the settings page or `$` reference panel.
 * Tools for product features are registered by the runtime, and the skills to teach the model to use these tools must be equally irremovable -
 * The root cause of the "/workflow disappeared" incident on 2026-09-19 is that the dynamic-workflows skills and commands are in
 * User-uninstallable pixcode-guide plug-in (docs/dynamic-workflow/authoring.md "The `/workflow` command and the skill").
 *
 * The three running modes resolve to the same skills directory:
 * - Development status/Electron desktop: Find `packages/bundled-skills` next to the entrance along the same candidate directory of the official plug-in, and read it in place without copying.
 * - SEA binary: The assets are embedded under the `pixcode-bundled-skills/` prefix, and the content hash is decompressed to
 *   `<cli storage>/bundled-skills/<hash>/`; The directory name is the content identity. Repeated startup is idempotent, and there will only be one winner in the concurrency.
 * - Remote host: prepare-prebuilds stages the directory next to the remote pixcode.cjs, the same as the desktop.
 */

export const BUNDLED_SKILL_PACK_DIRECTORY_NAME = "bundled-skills";
export const BUNDLED_SKILL_PACK_SKILLS_DIRECTORY = "skills";
/** Gates share a name with skill packs: constants live in contracts (core's skill gates also read it), here they are only rolled out. */
export { DYNAMIC_WORKFLOW_SKILL_NAME };

/** Every file in a skill pack is a required asset: missing any one will reject the entire pack, instead of pretending to be a skill with a missing reference file. */
export const BUNDLED_SKILL_PACK_REQUIRED_PATHS = [
  `skills/${DYNAMIC_WORKFLOW_SKILL_NAME}/SKILL.md`,
  `skills/${DYNAMIC_WORKFLOW_SKILL_NAME}/patterns.md`,
  `skills/${DYNAMIC_WORKFLOW_SKILL_NAME}/examples.md`,
] as const;

/** Same shape as rootCandidates of official-plugin-definitions, covering monorepo src/dist, cli/dist and desktop resources/glm layout. */
const BUNDLED_SKILL_PACK_ROOT_CANDIDATES = [
  `packages/${BUNDLED_SKILL_PACK_DIRECTORY_NAME}`,
  `../${BUNDLED_SKILL_PACK_DIRECTORY_NAME}`,
  `../../${BUNDLED_SKILL_PACK_DIRECTORY_NAME}`,
  `../../../${BUNDLED_SKILL_PACK_DIRECTORY_NAME}`,
] as const;

export const SEA_BUNDLED_SKILL_ASSET_PREFIX = "pixcode-bundled-skills/";
const SEA_BUNDLED_SKILL_MANIFEST_ASSET_KEY = `${SEA_BUNDLED_SKILL_ASSET_PREFIX}manifest.json`;
const SEED_MARKER_FILE = ".pixcode-bundled-skills-seed.json";

/**
 * Ranked after all plug-in roots (the plug-in roots of adapters start from FIRST_PLUGIN_PRIORITY): Skills with the same name are listed first in the order of discovery.
 * Skills with the same name in users/projects/plug-ins should override built-in packages, consistent with the 7th file bundled/system in skill.md "priority".
 */
const BUNDLED_SKILL_ROOT_PRIORITY = 1_000_000;

interface SeaBundledSkillManifest {
  files: Array<{ mode?: number; path: string; sha256: string }>;
  hash: string;
  version: 1;
}

type SeaModule = typeof import("node:sea");

export interface ResolveBundledSkillRootsOptions {
  /** `getCliStorageRoot(storage.dir)`; only required for SEA decompression. */
  cliStorageRoot: string;
  logger?: Logger;
}

export function resolveBundledSkillRoots(options: ResolveBundledSkillRootsOptions): SkillRoot[] {
  const packRoot =
    materializeSeaBundledSkillPack(options) ?? resolveFilesystemBundledSkillPackRoot();
  if (!packRoot) {
    // The absence of the built-in skill package means that the model cannot load the skills after /workflow is expanded. This is not a fatal error (the tool description still has the full API),
    // But the diagnosis must be left, otherwise the symptom is just "the quality of the scripts written by the model has deteriorated."
    options.logger?.warn("Bundled skill pack unavailable", {
      module: "bootstrap.bundled_skills",
      requiredPaths: [...BUNDLED_SKILL_PACK_REQUIRED_PATHS],
    });
    return [];
  }
  return [
    {
      path: join(packRoot, BUNDLED_SKILL_PACK_SKILLS_DIRECTORY),
      priority: BUNDLED_SKILL_ROOT_PRIORITY,
      scope: "system",
      source: "bundled",
    },
  ];
}

export function findMissingBundledSkillPackPaths(packRoot: string): string[] {
  return BUNDLED_SKILL_PACK_REQUIRED_PATHS.filter(
    (requiredPath) => !existsSync(join(packRoot, ...requiredPath.split("/"))),
  );
}

function resolveFilesystemBundledSkillPackRoot(): string | undefined {
  for (const baseDir of candidateBaseDirs()) {
    for (const relativePath of BUNDLED_SKILL_PACK_ROOT_CANDIDATES) {
      const packRoot = resolve(baseDir, relativePath);
      if (
        existsSync(join(packRoot, BUNDLED_SKILL_PACK_SKILLS_DIRECTORY)) &&
        findMissingBundledSkillPackPaths(packRoot).length === 0
      ) {
        return packRoot;
      }
    }
  }
  return undefined;
}

function materializeSeaBundledSkillPack(
  options: ResolveBundledSkillRootsOptions,
): string | undefined {
  const sea = getSeaModule();
  if (!sea?.isSea()) return undefined;
  const manifest = readSeaManifest(sea);
  if (!manifest) return undefined;

  const packsRoot = join(options.cliStorageRoot, BUNDLED_SKILL_PACK_DIRECTORY_NAME);
  const targetRoot = join(packsRoot, manifest.hash);
  if (isSeedComplete(targetRoot, manifest.hash)) return targetRoot;

  // The directory name is the content hash: write to the unique temporary directory and then rename. If the rename fails and the target is complete, the concurrent winner comes first.
  // Direct reuse; otherwise, fallback to any complete old package (skills will still be available if the disk is dropped during the upgrade).
  const temporaryRoot = `${targetRoot}.tmp-${process.pid}-${Date.now()}`;
  try {
    mkdirSync(temporaryRoot, { recursive: true });
    for (const file of manifest.files) {
      const bytes = Buffer.from(sea.getRawAsset(`${SEA_BUNDLED_SKILL_ASSET_PREFIX}${file.path}`));
      if (hashBytes(bytes) !== file.sha256) {
        throw new Error(`Bundled skill asset hash mismatch: ${file.path}`);
      }
      const outputPath = join(temporaryRoot, ...file.path.split("/"));
      mkdirSync(dirname(outputPath), { recursive: true });
      writeFileSync(outputPath, bytes, { mode: file.mode ?? 0o644 });
    }
    writeFileSync(
      join(temporaryRoot, SEED_MARKER_FILE),
      JSON.stringify({ hash: manifest.hash, version: 1 }, null, 2),
    );
    mkdirSync(packsRoot, { recursive: true });
    renameSync(temporaryRoot, targetRoot);
    return targetRoot;
  } catch (error) {
    rmSync(temporaryRoot, { force: true, recursive: true });
    if (isSeedComplete(targetRoot, manifest.hash)) return targetRoot;
    const fallbackRoot = findUsableSeededPack(packsRoot);
    options.logger?.warn("Bundled skill pack seed degraded", {
      error: error instanceof Error ? error.message : String(error),
      fallbackRoot,
      module: "bootstrap.bundled_skills",
      targetRoot,
    });
    return fallbackRoot;
  }
}

function isSeedComplete(targetRoot: string, expectedHash: string): boolean {
  try {
    const marker = JSON.parse(readFileSync(join(targetRoot, SEED_MARKER_FILE), "utf8")) as {
      hash?: unknown;
    };
    if (marker.hash !== expectedHash) return false;
  } catch {
    return false;
  }
  return findMissingBundledSkillPackPaths(targetRoot).length === 0;
}

function findUsableSeededPack(packsRoot: string): string | undefined {
  let entries;
  try {
    entries = readdirSync(packsRoot, { withFileTypes: true });
  } catch {
    return undefined;
  }
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.includes(".tmp-"))
    .map((entry) => join(packsRoot, entry.name))
    .find((packRoot) => {
      try {
        const marker = JSON.parse(readFileSync(join(packRoot, SEED_MARKER_FILE), "utf8")) as {
          hash?: unknown;
        };
        return typeof marker.hash === "string" && isSeedComplete(packRoot, marker.hash);
      } catch {
        return false;
      }
    });
}

function readSeaManifest(sea: SeaModule): SeaBundledSkillManifest | undefined {
  try {
    const manifest = JSON.parse(
      sea.getAsset(SEA_BUNDLED_SKILL_MANIFEST_ASSET_KEY, "utf8"),
    ) as SeaBundledSkillManifest;
    return manifest.version === 1 &&
      typeof manifest.hash === "string" &&
      Array.isArray(manifest.files)
      ? manifest
      : undefined;
  } catch {
    return undefined;
  }
}

function getSeaModule(): SeaModule | undefined {
  const getBuiltinModule = process.getBuiltinModule as ((id: "node:sea") => SeaModule) | undefined;
  try {
    return getBuiltinModule?.("node:sea");
  } catch {
    return undefined;
  }
}

function hashBytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}
