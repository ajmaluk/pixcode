import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, rm } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import type {
  DataSyncImportItem,
  DataSyncImportResultItem,
  DataSyncListItem,
  SkillDataSyncPayload,
} from "@pixcode/shared";
import { pathExists, updateJsonObjectFile } from "#src/fs/atomicFileUtils.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { checkRemoteSyncDirectoriesWriteAccess } from "#src/remote-sync/remoteSyncWriteAccess.js";
import {
  createSkillSyncArchive,
  extractSkillSyncArchive,
} from "#src/skill-sync/skillSyncArchive.js";
import { createSkillSyncSizeLimitError } from "#src/skill-sync/skillSyncErrors.js";
import { resolveSkillSyncPathWithin } from "#src/skill-sync/skillSyncPath.js";
import {
  collectUserSkillCandidates,
  getUserPixCodeSkillRoot,
  normalizeSkillNameKey,
  parseSkillMetadata,
  readSkillFileOrNull,
  resolveUserHomeDir,
} from "#src/skill-sync/skillSyncService.js";
import type { IDataSyncCategoryService } from "./contract.js";
import {
  hashDirectoryContent,
  hasSymlinkWithin,
  isPathWithin,
  scanDirectoryContent,
} from "./directoryContent.js";
import { errorMessage } from "./syncUtils.js";

const logger = createServiceLogger("skill-data-sync");

const SKILL_FILE_NAME = "SKILL.md";
const SKILL_META_FILE_NAME = "_meta.json";

interface ResolvedUserSkill {
  key: string;
  name: string;
  description: string;
  directoryName: string;
  /** Skill directory (may be a symlink path). */
  directoryPath: string;
  skillFilePath: string;
  location: "pixcode" | "agents";
  /** The skill directory, or an ancestor within the skill root, is a symlink. */
  isSymlink: boolean;
}

function getCliConfigPath(): string {
  return join(resolveUserHomeDir(), ".pixcode", "cli", "config.json");
}

function normalizeSkillConfigPath(path: string): string {
  return path.replaceAll("\\", "/");
}

/** User-level skills aligned by normalized name; on duplicates keep the first candidate in sort order (`.pixcode` takes priority). */
async function resolveUserSkills(): Promise<Map<string, ResolvedUserSkill>> {
  const pixcodeRoot = getUserPixCodeSkillRoot();
  const result = new Map<string, ResolvedUserSkill>();
  for (const candidate of await collectUserSkillCandidates()) {
    const key = normalizeSkillNameKey(candidate.name);
    if (result.has(key)) continue;
    const directoryPath = dirname(candidate.path);
    const location = isPathWithin(pixcodeRoot, directoryPath) ? "pixcode" : "agents";
    result.set(key, {
      key,
      name: candidate.name,
      description: candidate.description,
      directoryName: candidate.directoryName,
      directoryPath,
      skillFilePath: candidate.path,
      location,
      isSymlink:
        location === "pixcode" ? await hasSymlinkWithin(pixcodeRoot, directoryPath) : false,
    });
  }
  return result;
}

/** Read-only display: treat config.json as empty when it is corrupt. Writes go through updateJsonObjectFile. */
async function readSkillEnabledOverrides(): Promise<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(await readFile(getCliConfigPath(), "utf-8")) as unknown;
    const skills =
      parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>).skills : undefined;
    return skills && typeof skills === "object" ? (skills as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function isSkillEnabled(overrides: Record<string, unknown>, skillFilePath: string): boolean {
  const override = overrides[normalizeSkillConfigPath(skillFilePath)];
  return !(
    override &&
    typeof override === "object" &&
    (override as Record<string, unknown>).enable === false
  );
}

/** The version comes only from the skill store install metadata (_meta.json); skip the comparison when absent. */
async function readSkillStoreVersion(directoryPath: string): Promise<string | undefined> {
  try {
    const parsed = JSON.parse(
      await readFile(join(directoryPath, SKILL_META_FILE_NAME), "utf-8"),
    ) as unknown;
    const version =
      parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>).version
        : undefined;
    return typeof version === "string" && version.trim() ? version.trim() : undefined;
  } catch {
    return undefined;
  }
}

/** Skills already written to the target during this import: source relative directory (`/`-separated) → target placement directory. */
interface PlacedSkill {
  directoryName: string;
  path: string;
}

function directoryDepth(directoryName: string | undefined): number {
  return directoryName ? directoryName.split("/").length : 0;
}

/** Nearest already-placed skill whose source directory contains `directoryName`. */
function findPlacedAncestor(
  placed: readonly PlacedSkill[],
  directoryName: string,
): PlacedSkill | undefined {
  let nearest: PlacedSkill | undefined;
  for (const candidate of placed) {
    if (
      directoryName.startsWith(`${candidate.directoryName}/`) &&
      (!nearest || candidate.directoryName.length > nearest.directoryName.length)
    ) {
      nearest = candidate;
    }
  }
  return nearest;
}

/** Nearest skill on the same side whose directory contains this skill's directory (the list's parentKey). */
function findParentSkill(
  skill: ResolvedUserSkill,
  skills: readonly ResolvedUserSkill[],
): ResolvedUserSkill | undefined {
  let nearest: ResolvedUserSkill | undefined;
  for (const other of skills) {
    if (
      other !== skill &&
      isPathWithin(other.directoryPath, skill.directoryPath) &&
      (!nearest || isPathWithin(nearest.directoryPath, other.directoryPath))
    ) {
      nearest = other;
    }
  }
  return nearest;
}

export function createSkillDataSyncMethods(options: {
  maxItemBytes: number;
}): IDataSyncCategoryService<SkillDataSyncPayload> {
  const { maxItemBytes } = options;

  async function listItem(
    skill: ResolvedUserSkill,
    overrides: Record<string, unknown>,
    parentKey: string | undefined,
  ): Promise<DataSyncListItem> {
    const contentRoot = await realpath(skill.directoryPath);
    const [scan, version] = await Promise.all([
      scanDirectoryContent(contentRoot),
      readSkillStoreVersion(contentRoot),
    ]);
    return {
      key: skill.key,
      name: skill.name,
      description: skill.description,
      ...(parentKey ? { parentKey } : {}),
      ...(version ? { version } : {}),
      signature: { fileCount: scan.fileCount, totalBytes: scan.totalBytes },
      enabled: isSkillEnabled(overrides, skill.skillFilePath),
      ...(scan.totalBytes > maxItemBytes
        ? { exportBlockedReason: "size-limit" as const }
        : scan.containsSymlink
          ? { exportBlockedReason: "contains-symlink" as const }
          : {}),
      ...(skill.location === "agents"
        ? { overwriteBlockedReason: "compat-directory" as const }
        : skill.isSymlink
          ? { overwriteBlockedReason: "target-symlink" as const }
          : {}),
    };
  }

  /** Over-limit items skip hashing (performance measure 3). */
  async function hashSkill(skill: ResolvedUserSkill): Promise<string | undefined> {
    const contentRoot = await realpath(skill.directoryPath);
    const scan = await scanDirectoryContent(contentRoot);
    return scan.totalBytes > maxItemBytes ? undefined : await hashDirectoryContent(contentRoot);
  }

  async function importOne(params: {
    item: DataSyncImportItem;
    index: number;
    payloadItem: SkillDataSyncPayload["items"][number] | undefined;
    incomingRoot: string;
    tempRoot: string;
    targetRoot: string;
    current: Map<string, ResolvedUserSkill>;
    /** Nearest ancestor already written to the target in this import whose source directory contains this directory. */
    placedAncestor: PlacedSkill | undefined;
    /** Called when restoring the backup fails: the temp directory still holds the original content, so it must not be deleted. */
    keepTempRoot: () => void;
  }): Promise<DataSyncImportResultItem & { createdPath?: string }> {
    const { item, payloadItem, current, placedAncestor } = params;
    const failed = (error: string) => ({ key: item.key, status: "failed" as const, error });
    if (!payloadItem) return failed("skill is missing from the sync payload");
    // This directory lies inside an already-placed ancestor: its files were written along with the ancestor directory, so the position is the ancestor placement path + relative path.
    const followedPath = placedAncestor
      ? resolveSkillSyncPathWithin(
          placedAncestor.path,
          payloadItem.directoryName.slice(placedAncestor.directoryName.length + 1),
        )
      : undefined;
    const extractedPath =
      followedPath ?? resolveSkillSyncPathWithin(params.incomingRoot, payloadItem.directoryName);
    const content = await readSkillFileOrNull(join(extractedPath, SKILL_FILE_NAME));
    if (content === null) return failed("SKILL.md is missing");
    // Fix: the default name used to take the full directoryName (e.g. `group/plain`) while the scan side took the
    // last path segment (`plain`), so nested skills without a frontmatter name always had mismatched keys and every import failed. Both sides now take the last segment; key validation is retained.
    const metadata = parseSkillMetadata(content, posix.basename(payloadItem.directoryName));
    if (normalizeSkillNameKey(metadata.name) !== item.key) {
      return failed("skill name does not match the sync key");
    }
    const existing = current.get(item.key);

    if (followedPath) {
      // The target already had this skill (in another directory): do not overwrite it; the copy written along with the ancestor stays in the ancestor directory.
      if (existing) {
        return failed(
          `written along with its parent skill, but the target already has this skill at ${existing.directoryPath}; it was not overwritten`,
        );
      }
      return { key: item.key, status: "created", createdPath: followedPath };
    }

    if (item.mode === "createOnly") {
      // A skill with the same name appeared on the target after the list was loaded: do not write, ask the user to refresh and retry.
      if (existing) return { key: item.key, status: "conflict" };
      const targetPath = resolveSkillSyncPathWithin(params.targetRoot, payloadItem.directoryName);
      // Fix: it used to check with a synchronous existsSync before renaming. existsSync follows symlinks, so a dangling symlink was treated as a free slot,
      // and there was also a race between the check and the write. Now rename directly: it fails when the target is a non-empty directory, a file, or a symlink,
      // and only after the failure does lstat decide whether it was "already occupied" (an empty directory is replaced directly, with nothing inside to lose).
      try {
        await mkdir(dirname(targetPath), { recursive: true });
        await rename(extractedPath, targetPath);
        return { key: item.key, status: "created", createdPath: targetPath };
      } catch (error) {
        if (await pathExists(targetPath))
          return failed(`target path already exists: ${targetPath}`);
        return failed(errorMessage(error));
      }
    }

    if (!existing) return { key: item.key, status: "conflict" };
    if (existing.location !== "pixcode" || existing.isSymlink) {
      return failed(`target cannot be overwritten: ${existing.directoryPath}`);
    }
    // Fix: an overwrite replaces the whole directory, but other skills nested inside that directory on the target (e.g. parent/child) were not checked;
    // after the replacement those standalone entries were deleted or rewritten by the source version (when the source also has child but the user did not select child).
    // The parent directory hash includes subdirectories, so expectedTargetHash could not prevent this. Now it is rejected before the hash check: that item fails and the directory is untouched.
    const nested = [...current.values()].find(
      (skill) => skill !== existing && isPathWithin(existing.directoryPath, skill.directoryPath),
    );
    if (nested) {
      return failed(`target directory contains another skill: ${nested.directoryPath}`);
    }
    const currentHash = await hashDirectoryContent(existing.directoryPath);
    if (!item.expectedTargetHash || currentHash !== item.expectedTargetHash) {
      return { key: item.key, status: "conflict" };
    }
    // Overwrite: the new directory is already extracted into a temp directory on the same disk; rename the original directory to a backup first, then swap the new one in.
    // If the swap fails, rename the backup back so the target stays as it was; on success the backup is deleted together with the temp directory.
    const backupPath = join(params.tempRoot, `backup-${params.index}`);
    try {
      await rename(existing.directoryPath, backupPath);
    } catch (error) {
      return failed(errorMessage(error));
    }
    try {
      await rename(extractedPath, existing.directoryPath);
      return { key: item.key, status: "updated" };
    } catch (error) {
      const message = errorMessage(error);
      try {
        await rename(backupPath, existing.directoryPath);
      } catch (restoreError) {
        // Fix: the error used to be thrown directly when the restore failed, and finally then deleted the temp directory, losing the backup (original content) with it.
        // Now the temp directory is kept, the item fails, and the reason states where the backup is so the user can restore it manually.
        params.keepTempRoot();
        logger.error(
          undefined,
          "Skill overwrite failed and the backup could not be restored; the backup was kept",
          {
            target: existing.directoryPath,
            backupPath,
            error: message,
            restoreError: errorMessage(restoreError),
          },
        );
        return failed(
          `${message}; restoring the original failed, original content kept at ${backupPath}`,
        );
      }
      return failed(message);
    }
  }

  return {
    async listSyncItems() {
      const [skills, overrides] = await Promise.all([
        resolveUserSkills(),
        readSkillEnabledOverrides(),
      ]);
      const all = [...skills.values()];
      return {
        items: await Promise.all(
          all.map((skill) => listItem(skill, overrides, findParentSkill(skill, all)?.key)),
        ),
        homeDir: resolveUserHomeDir(),
      };
    },

    async getSyncContentHashes(params) {
      const skills = await resolveUserSkills();
      const hashes: Record<string, string> = {};
      await Promise.all(
        params.keys.map(async (key) => {
          const skill = skills.get(key);
          const hash = skill ? await hashSkill(skill) : undefined;
          if (hash) hashes[key] = hash;
        }),
      );
      return { hashes };
    },

    async checkSyncWriteAccess() {
      return await checkRemoteSyncDirectoriesWriteAccess([
        getUserPixCodeSkillRoot(),
        dirname(getCliConfigPath()),
      ]);
    },

    async exportSyncItems(params) {
      const [skills, overrides] = await Promise.all([
        resolveUserSkills(),
        readSkillEnabledOverrides(),
      ]);
      const selected = params.keys.map((key) => {
        const skill = skills.get(key);
        if (!skill) throw new Error(`skill sync item not found: ${key}`);
        return skill;
      });
      // Fix (F2): when a parent and child skill were selected together, the child directory used to be packed again separately, duplicating the child's bytes in the archive.
      // The child's files are already inside the parent directory, so now only the topmost selected directories are packed; payload items still list every selected item.
      const packed = selected.filter(
        (skill) =>
          !selected.some(
            (other) => other !== skill && isPathWithin(other.directoryPath, skill.directoryPath),
          ),
      );
      const entries = await Promise.all(
        packed.map(async (skill) => {
          const sourcePath = await realpath(skill.directoryPath);
          const scan = await scanDirectoryContent(sourcePath);
          if (scan.totalBytes > maxItemBytes) {
            throw createSkillSyncSizeLimitError({
              actualBytes: scan.totalBytes,
              maxBytes: maxItemBytes,
              phase: "selected-content",
            });
          }
          return { sourcePath, archivePath: skill.directoryName };
        }),
      );
      const archive = await createSkillSyncArchive(entries);
      if (archive.byteLength > maxItemBytes) {
        throw createSkillSyncSizeLimitError({
          actualBytes: archive.byteLength,
          maxBytes: maxItemBytes,
          phase: "archive",
        });
      }
      return {
        archive,
        sourceHomeDir: resolveUserHomeDir(),
        items: selected.map((skill) => ({
          key: skill.key,
          name: skill.name,
          directoryName: skill.directoryName,
          enabled: isSkillEnabled(overrides, skill.skillFilePath),
        })),
      };
    },

    async importSyncItems(params) {
      if (params.payload.archive.byteLength > maxItemBytes) {
        throw createSkillSyncSizeLimitError({
          actualBytes: params.payload.archive.byteLength,
          maxBytes: maxItemBytes,
          phase: "archive",
        });
      }
      const targetRoot = getUserPixCodeSkillRoot();
      await mkdir(targetRoot, { recursive: true });
      // The temp directory lives inside the skill root so rename is an atomic replace on the same disk. Dot directories are never read by skill scanning.
      const tempRoot = join(targetRoot, `.sync-tmp-${randomUUID()}`);
      const incomingRoot = join(tempRoot, "incoming");
      let keepTempRoot = false;
      try {
        await extractSkillSyncArchive(params.payload.archive, incomingRoot, {
          maxExtractedBytes: maxItemBytes,
        });
        const current = await resolveUserSkills();
        const payloadByKey = new Map(params.payload.items.map((item) => [item.key, item]));
        const results: Array<DataSyncImportResultItem & { createdPath?: string }> = [];
        // Fix (F2): each item used to rename its own subtree out of the same extracted tree in the given order. With nested sources
        // (parent and parent/child both pushed): handling child first creates target/parent, then renaming parent onto a non-empty directory fails;
        // handling parent first carries the child's files away, and child then fails to find SKILL.md. The service is the boundary and must not depend on UI order:
        // now items are processed from the shallower source directory to the deeper one, recording placed ancestors; when a child lies inside a placed ancestor,
        // its files were written along with the ancestor, so the result is confirmed by "ancestor placement path + relative path" (see importOne).
        const placed: PlacedSkill[] = [];
        const ordered = [...params.items.entries()].sort(
          ([, left], [, right]) =>
            directoryDepth(payloadByKey.get(left.key)?.directoryName) -
            directoryDepth(payloadByKey.get(right.key)?.directoryName),
        );
        for (const [index, item] of ordered) {
          const payloadItem = payloadByKey.get(item.key);
          const result = await importOne({
            item,
            index,
            payloadItem,
            incomingRoot,
            tempRoot,
            targetRoot,
            current,
            placedAncestor: payloadItem
              ? findPlacedAncestor(placed, payloadItem.directoryName)
              : undefined,
            keepTempRoot: () => {
              keepTempRoot = true;
            },
          });
          results[index] = result;
          const placedPath =
            result.status === "created"
              ? result.createdPath
              : result.status === "updated"
                ? current.get(item.key)?.directoryPath
                : undefined;
          if (payloadItem && placedPath) {
            placed.push({ directoryName: payloadItem.directoryName, path: placedPath });
          }
        }
        await applyCreatedEnabledState(results, payloadByKey);
        return { results: results.map(({ createdPath: _createdPath, ...result }) => result) };
      } finally {
        if (!keepTempRoot) await rm(tempRoot, { recursive: true, force: true });
      }
    },
  };
}

/**
 * Enabled state: new items carry the source's enabled state, with the key translated to the target SKILL.md path; updated items are left as-is and keep the target state.
 * When writing config.json fails (e.g. the file is corrupt), delete the new directories that needed a state write and mark them failed, so the remote does not end up with skills in the wrong state.
 *
 * Fix: it used to write `{ enable: false }` only for new items disabled at the source; same-path leftovers on the target (`enable:false`, e.g. left by a
 * skill deleted earlier) were not cleared, so new items enabled at the source stayed disabled on the remote, and since the list hash excludes enabled state it still showed "synced".
 * Now, consistent with subagentDataSync: read the target's current override first and handle only new items whose source state differs from the target state
 * (disabled at source → write `{ enable: false }`; enabled at source → delete that key; the enabled state is not persisted, see writeSkillEnabledMap in skillsService).
 * New items that are enabled at the source with no leftover are not written to config: when the file is corrupt everything is read as enabled, so these items are created as usual.
 */
async function applyCreatedEnabledState(
  results: Array<DataSyncImportResultItem & { createdPath?: string }>,
  payloadByKey: Map<string, SkillDataSyncPayload["items"][number]>,
): Promise<void> {
  const overrides = await readSkillEnabledOverrides();
  const entries = results.flatMap((result) => {
    if (result.status !== "created" || !result.createdPath) return [];
    const skillFilePath = join(result.createdPath, SKILL_FILE_NAME);
    const disabled = payloadByKey.get(result.key)?.enabled === false;
    return disabled === !isSkillEnabled(overrides, skillFilePath)
      ? []
      : [{ result, configKey: normalizeSkillConfigPath(skillFilePath), disabled }];
  });
  if (entries.length === 0) return;
  try {
    await updateJsonObjectFile(getCliConfigPath(), (config) => {
      const next = { ...config };
      const skills =
        config.skills && typeof config.skills === "object" && !Array.isArray(config.skills)
          ? { ...(config.skills as Record<string, unknown>) }
          : {};
      for (const { configKey, disabled } of entries) {
        if (disabled) skills[configKey] = { enable: false };
        else delete skills[configKey];
      }
      if (Object.keys(skills).length > 0) next.skills = skills;
      else delete next.skills;
      return next;
    });
  } catch (error) {
    const removed = entries.map(({ result }) => result.createdPath!);
    for (const { result } of entries) {
      await rm(result.createdPath!, { recursive: true, force: true });
      result.status = "failed";
      result.error = errorMessage(error);
    }
    // Child new items written along with a deleted ancestor directory no longer have files either, so mark them failed too.
    for (const result of results) {
      if (
        result.status === "created" &&
        result.createdPath &&
        removed.some((path) => isPathWithin(path, result.createdPath!))
      ) {
        result.status = "failed";
        result.error = errorMessage(error);
      }
    }
  }
}
