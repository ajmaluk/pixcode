// ============================================================
// Skill scan policy (pure, no I/O)
// ============================================================
//
// Shared policy for scanning skill directories, consumed by both @pixcode/services (desktop recursive scan) and
// @pixcode/adapters in apps/pixcode-cli (agent-side single-level scan), so the two ends do not disagree about
// "which directories to enter".
//
// Must stay pure logic with no node:* dependencies, otherwise the web bundle breaks.

/** Skill definition file name. */
export const SKILL_FILE_NAME = "SKILL.md";

/**
 * Subdirectory names skipped outright during recursive skill directory scanning.
 *
 * Skipping only dot-directories is not enough:
 * content directories such as `node_modules` would otherwise be swallowed by the whole recursive walk,
 * inflating a single `skills.list` call to 69–256s on Windows. These directories never hold user skills, so exclude them uniformly.
 */
export const SKILL_SCAN_EXCLUDED_DIRECTORY_NAMES: ReadonlySet<string> = new Set([
  "node_modules",
  "dist",
  "build",
  "out",
  "target",
  "vendor",
  "coverage",
  ".cache",
  ".next",
  ".turbo",
  ".venv",
  "__pycache__",
]);

/**
 * Maximum recursion depth (relative to the scan root, where the root itself is 0).
 *
 * Real skill layouts are shallow: `root/<name>/SKILL.md`, and at most
 * `root/<group>/<name>/SKILL.md` for grouped cases. Allowing 8 levels leaves plenty of slack while also acting as
 * a fallback brake for extremely deep directory chains created by symlinks/junctions.
 */
export const MAX_SKILL_SCAN_DEPTH = 8;

/**
 * Within skill directories (including ~/.pixcode/skills), subdirectories starting with . are not entered by default,
 * to avoid listing vendored copies such as .agents/.cursor and symlink mirrors twice;
 * content directories such as node_modules are skipped as well.
 */
const SKILL_DISCOVERY_DOT_DIR_ALLOWLIST = new Set([".system"]);

/** Decide whether a recursive scan should descend into a given subdirectory entry. */
export function shouldWalkSkillDirectoryEntry(entryName: string): boolean {
  if (SKILL_SCAN_EXCLUDED_DIRECTORY_NAMES.has(entryName)) {
    return false;
  }
  if (!entryName.startsWith(".")) {
    return true;
  }
  return SKILL_DISCOVERY_DOT_DIR_ALLOWLIST.has(entryName);
}
