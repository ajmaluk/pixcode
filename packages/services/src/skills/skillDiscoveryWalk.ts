import { readdir, realpath, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  MAX_SKILL_SCAN_DEPTH,
  SKILL_FILE_NAME,
  shouldWalkSkillDirectoryEntry,
} from "@pixcode/shared";

// The scanning strategy comes from @pixcode/shared and is shared between the desktop side (this package) and the agent side (@pixcode/adapters).
// Avoid disagreements between the two ends about "which directories to enter." Transfer out here and keep the existing import path unchanged.
export {
  MAX_SKILL_SCAN_DEPTH,
  SKILL_FILE_NAME,
  SKILL_SCAN_EXCLUDED_DIRECTORY_NAMES,
  shouldWalkSkillDirectoryEntry,
} from "@pixcode/shared";

export interface WalkSkillMarkdownOptions {
  /** Callback when readdir / stat fails; if not passed, the directory will be silently skipped, and the caller will collect diagnostics on demand. */
  onError?: (path: string, error: unknown) => void;
  /** Plug-in skills are independent entries and no longer implicitly traverse their affiliated directories. */
  stopAtSkill?: boolean;
}

/**
 * Depth-first traversal starting from the root directory produces the absolute path of each SKILL.md.
 *
 * Subject to @pixcode/shared's scanning policy:
 * - Skip content directories such as node_modules and point directories (except .system);
 * - Limit the maximum depth (MAX_SKILL_SCAN_DEPTH), which acts as a backstop for ultra-deep directory chains;
 * - Only use realpath to deduplicate soft link directories to avoid duplicate or infinite scanning caused by Windows junction/loops.
 *   Ordinary directory trees do not form loops, so there is no additional realpath on the hot path.
 *
 */
export async function* walkSkillMarkdownPaths(
  rootPath: string,
  options: WalkSkillMarkdownOptions = {},
): AsyncGenerator<string> {
  const stack: Array<{ dir: string; depth: number }> = [{ dir: rootPath, depth: 0 }];
  const visitedSymlinkTargets = new Set<string>();

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }
    const { dir, depth } = current;

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      options.onError?.(dir, error);
      continue;
    }

    let hasSkillFile = false;
    const childDirectories: string[] = [];
    const childSymlinks: string[] = [];
    for (const entry of entries) {
      // Ordinary files or soft links pointing to files named SKILL.md are considered skill definitions.
      if (entry.name === SKILL_FILE_NAME && !entry.isDirectory()) {
        hasSkillFile = true;
        continue;
      }
      if (!shouldWalkSkillDirectoryEntry(entry.name)) {
        continue;
      }
      const entryPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        childDirectories.push(entryPath);
      } else if (entry.isSymbolicLink()) {
        childSymlinks.push(entryPath);
      }
    }

    if (hasSkillFile) {
      yield join(dir, SKILL_FILE_NAME);
      // Consistent with the Agent's single skill boundary, sub-skills must be declared separately to avoid listing unloadable skills on the page.
      if (options.stopAtSkill) continue;
    }

    if (depth >= MAX_SKILL_SCAN_DEPTH) {
      continue;
    }

    for (const childDirectory of childDirectories) {
      stack.push({ dir: childDirectory, depth: depth + 1 });
    }

    // Soft link directory: first confirm the pointing directory, and then press realpath to remove duplicates to avoid junction/loop duplication or infinite scanning.
    for (const childSymlink of childSymlinks) {
      let targetStat;
      try {
        targetStat = await stat(childSymlink);
      } catch (error) {
        options.onError?.(childSymlink, error);
        continue;
      }
      if (!targetStat.isDirectory()) {
        continue;
      }
      const canonical = await realpath(childSymlink).catch(() => childSymlink);
      if (visitedSymlinkTargets.has(canonical)) {
        continue;
      }
      visitedSymlinkTargets.add(canonical);
      stack.push({ dir: childSymlink, depth: depth + 1 });
    }
  }
}
