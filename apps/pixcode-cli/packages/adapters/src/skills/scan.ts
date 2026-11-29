import type { Dirent } from "node:fs";
// ============================================================
// Skill root scanning rules (shared implementation)
// ============================================================

// The skills item of the manifest can point to either a single skill directory or a layer of skill collections.
// When the plug-in root directory contains SKILL.md, only the root skill will be loaded, otherwise, one layer of subdirectories will be scanned;
// User-level and project-level roots still recognize root skills and first-level sub-skills at the same time.
// Plug-in discovery shares the same asynchronous implementation as the skill adapter, keeping scan depth and symbolic link rules consistent.
//
// Error contract: only swallow "normal missing" - return an empty array when the path does not exist (ENOENT) or is not a directory; other errors
// (such as EACCES permissions, EMFILE) must be thrown upward, and the caller decides whether to send skill_scan_failed diagnosis or
// Graceful downgrade. The outer catch cannot swallow all errors: permission errors will degenerate into silent empty, skill_scan_failed
// Diagnostics became dead code and the silent failure path was reintroduced.
//
// Trust boundary: plugin-scope content is not trusted, symbolic links (including Windows
// junction - Dirent.isSymbolicLink/lstat returns true for both) can point to anything outside the plugin root
// Directory or file (directory level skills/evil-link -> ../../outside, file level SKILL.md -> ~/.aws/
// credentials). Realpath containment was tried, but the boundaries were spread along the data stream as optional parameters, each
// Remember to verify file contact points (file-level links, relative predicates across drive letters, manifest failure fallback)
// gap). Converged to a single rule: plugin scans never follow symbolic links - root itself, subdirectory candidates,
// The SKILL.md file rejects links at all three granularities (rejection means no escape, no need to determine where the link points).
// User-level skill roots (symlink imports of ~/.pixcode/skills are a supported feature) remain the default to follow.

import { lstat, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { SKILL_FILE_NAME, shouldWalkSkillDirectoryEntry } from "@pixcode/shared";

export interface ScanSkillFilesOptions {
  /**
   * Whether to follow symbolic links (directory level and file level), default true (symlink import of user-level skill root
   * is a supported feature).plugin-scope The scan must be sent false: Links can point outside the plugin root, rejected
   * The link refuses to escape and does not require realpath to determine the direction.
   */
  followSymbolicLinks?: boolean;
  /** Stop when the plug-in entry itself is a skill, and its affiliated directories will not be detected. */
  stopAtSkill?: boolean;
  readDirectory?: (path: string) => Promise<Dirent[]>;
  observe?: (path: string) => Promise<"file" | "directory" | "other" | "missing">;
}

/**
 * Absolute paths of all real SKILL.md in the root directory (including the root itself).
 * An empty array is returned if the root directory does not exist or is not a directory; other errors during scanning (EACCES, etc.) are thrown upward.
 */
export async function scanSkillFilesUnderRoot(
  rootPath: string,
  options: ScanSkillFilesOptions = {},
): Promise<string[]> {
  const followSymlinks = options.followSymbolicLinks ?? true;
  // When the root itself is a link (including junction), the plug-in scan directly determines that it is empty.
  if (!followSymlinks && (await isSymbolicLink(rootPath))) return [];

  if ((await pathKind(rootPath, options.observe)) !== "directory") return [];

  const files: string[] = [];
  const own = join(rootPath, SKILL_FILE_NAME);
  // It is normal that there is no SKILL.md in the root itself. Continue to scan one layer of subdirectories.
  if (await isLoadableSkillFile(own, followSymlinks, options.observe)) {
    files.push(own);
    // Auxiliary directories such as single-skill scripts and agents are not implicit entries to avoid additional discovery and invalid IO.
    if (options.stopAtSkill) return files;
  }

  const entries = await (options.readDirectory?.(rootPath) ??
    readdir(rootPath, { withFileTypes: true }));
  for (const entry of entries) {
    const walkable = entry.isDirectory() || (followSymlinks && entry.isSymbolicLink());
    if (!walkable) continue;
    if (!shouldWalkSkillDirectoryEntry(entry.name)) continue;
    // The path hit by the subdirectory must verify that the file actually exists: classified directory (such as skills/engineering/)
    // It is not a skill directory, and the spelled out path does not exist; parseSkill will skip it silently, but the count is the same as
    // Component enumeration consumes this result, and if it is not verified, "non-existent skills" will be included.
    const candidate = join(rootPath, entry.name, SKILL_FILE_NAME);
    if (await isLoadableSkillFile(candidate, followSymlinks, options.observe))
      files.push(candidate);
  }
  return files;
}

/**
 * SKILL.md candidate loadability determination: only real files will be included. Symlink file when not following link
 * (including junction) are always rejected - this is the line of defense for file-level escape (SKILL.md -> external arbitrary files).
 */
async function isLoadableSkillFile(
  path: string,
  followSymlinks: boolean,
  observe?: ScanSkillFilesOptions["observe"],
): Promise<boolean> {
  if (!followSymlinks && (await isSymbolicLink(path))) return false;
  return (await pathKind(path, observe)) === "file";
}

async function pathKind(path: string, observe: ScanSkillFilesOptions["observe"]) {
  // The material reader has found the file type and reuses this fact to avoid stating each skill again.
  if (observe) return observe(path);
  const info = await stat(path).catch((error) => {
    throwIfUnexpectedScanError(error);
    return null;
  });
  return info?.isFile() ? "file" : info?.isDirectory() ? "directory" : info ? "other" : "missing";
}

async function isSymbolicLink(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isSymbolicLink();
  } catch {
    return false;
  }
}

/** ENOENT (path does not exist) is the normal state of scanning and is swallowed; other errors (EACCES, etc.) are thrown upward. */
function throwIfUnexpectedScanError(error: unknown): void {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  ) {
    return;
  }
  throw error;
}
