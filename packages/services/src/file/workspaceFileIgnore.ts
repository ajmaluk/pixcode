import { open, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import ignoreFactory from "ignore";
import type { Ignore } from "ignore";
import type { ServiceLogger } from "../logger/serviceLogger.js";

/**
 * Workspace file search ignores single source of truth.
 *
 * `.pixcodeignore` (workspace root, gitignore syntax) is the only rules file for the search index:
 * Automatic creation is temporarily disabled: only use root `.gitignore` + default exclusion rules in memory if the file does not exist;
 * Subsequent changes to `.gitignore` no longer affect search, and users can edit through the settings page or "resync from .gitignore".
 *
 * Rule parsing is handed over to the `ignore` npm package (gitignore spec 2.22 reference implementation, same as ESLint):
 * Post-declaration override, `!` inverse selection (including git native constraints that child files cannot be restored after the parent directory is excluded), anchored/basename,
 * `**` cross-layer, directory suffix `/`, character class and escape. Handwritten gitignore parsing is prohibited in this repository.
 */

export const WORKSPACE_FILE_SEARCH_IGNORE_FILE_NAME = ".pixcodeignore";
const GITIGNORE_FILE_NAME = ".gitignore";

type WorkspaceFileIgnoreLogger = Pick<ServiceLogger, "info" | "warn">;

export type WorkspaceFileSearchIgnoreRulesSource =
  | "file"
  | "template"
  | "created-from-gitignore"
  | "created-from-template"
  | "fallback-gitignore"
  | "fallback-builtin";

export interface WorkspaceFileSearchIgnoreRules {
  matcher: Ignore;
  source: WorkspaceFileSearchIgnoreRulesSource;
}

export interface WorkspaceFileSearchIgnoreContent {
  content: string;
  /** file: .pixcodeignore already exists; template: has not been created yet, content is the initial content preview that will be saved after saving. */
  source: "file" | "template";
}

/**
 * Built-in exclusion rules for the default template: inherit the retired part of the old defaultWorkspaceFileSearchFilter directory blacklist,
 * Guaranteed that "created from scratch" workspace behavior is consistent with the old default (node_modules/.git etc. are still pruned).
 * Prefix globbing is expressed in gitignore syntax (cmake-build-*, etc.) and is equivalent to the old SKIPPED_DIRECTORY_PREFIXES.
 */
const BUILTIN_IGNORE_LINES = [
  ".git/",
  ".hg/",
  ".svn/",
  "node_modules/",
  "bower_components/",
  "jspm_packages/",
  "__pycache__/",
  "site-packages/",
  "venv/",
  "coverage/",
  "htmlcov/",
  "lcov-report/",
  "cmakefiles/",
  "cmake-build-*/",
  "bazel-*/",
  "pods/",
  "deriveddata/",
  "storybook-static/",
  "playwright-report/",
  "test-results/",
  "allure-results/",
  "allure-report/",
  "cdk.out/",
  "*.egg-info/",
  "*.dist-info/",
  "eggs/",
  "pip-wheel-metadata/",
  "wheels/",
];

const TEMPLATE_HEADER = [
  "# PixCode workspace file-search ignore rules (.pixcodeignore)",
  "# Syntax matches .gitignore. It only affects PixCode @ file candidates / Command Center / file tree search;",
  "# it does not affect file tree browsing, uploads, or Agent file access.",
  '# Editing .gitignore does not sync here automatically; use "Sync from .gitignore" in Settings.',
  "",
];

/**
 * Partition mark (exact match by row, deleting the mark will cause the corresponding button to degenerate into a whole reconstruction):
 * "Synchronize from .gitignore" only rewrites the content above the SYNC tag;
 * "Restore Default Rules" only rewrites the default exclusion segment between two tags;
 * The custom rules area under the DEFAULTS tag will not be modified by any buttons.
 */
export const WORKSPACE_FILE_SEARCH_IGNORE_SYNC_MARKER =
  '# ===== synced from .gitignore above ("Sync from .gitignore" only rewrites this section) =====';
export const WORKSPACE_FILE_SEARCH_IGNORE_DEFAULTS_MARKER =
  "# ----- PixCode default exclusion rules above (write custom rules below; sync/restore never touches them) -----";

/** Old version Chinese mark: Existing workspace files still have these lines, identifying them prevents user-defined areas from being overwritten by the overall reconstruction. */
const LEGACY_WORKSPACE_FILE_SEARCH_IGNORE_SYNC_MARKER =
  '# ===== ↑ The above is synchronized from .gitignore ("Synchronize from .gitignore" only rewrites the above part) =====';
const LEGACY_WORKSPACE_FILE_SEARCH_IGNORE_DEFAULTS_MARKER =
  "# ----- ↑ The above are PixCode's default exclusion rules (please write custom rules below this line, and they will not be synchronized/restored) -----";

const CUSTOM_SECTION_HINT = "# Write custom rules below (this hint line can be deleted)";

function buildBuiltinDefaultsSection(gitignoreContent: string | null): string {
  // Deduplication when creating/restoring the default: the declared rules in the gitignore area are not repeatedly written to the default section.
  // Ensure that there is at most one copy of each rule in the file - if the user deletes one place, it will be completely released and will not appear.
  // "The default section of node_modules/ has been deleted, but there is still one hidden in the gitignore copy area".
  // The judgment is conservative: lines are equal after trimming, or a single trailing '/' difference is ignored (node_modules overrides node_modules/);
  // Differences in writing such as anchored (/node_modules/) are not considered duplicates. It is better to repeat than to miss the rules.
  if (gitignoreContent === null) {
    return BUILTIN_IGNORE_LINES.join("\n");
  }
  const declared = new Set<string>();
  for (const rawLine of gitignoreContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) {
      continue;
    }
    declared.add(line);
    declared.add(line.replace(/\/$/, ""));
  }
  const deduped = BUILTIN_IGNORE_LINES.filter((line) => {
    const bare = line.replace(/\/$/, "");
    return !declared.has(line) && !declared.has(bare);
  });
  return deduped.join("\n");
}

/**
 * Build `.pixcodeignore` initial content: .gitignore rule copy + double-marked partition (segment/custom area excluded by default).
 * The additional default section is a behavioral compatibility requirement: if .gitignore does not declare a warehouse such as node_modules and other directories, it will only be strictly copied.
 * The dependent directory will be scanned in its entirety (the performance problem of the full warehouse scan will appear again); the default segment is included with the file.
 * Leave it to the user to edit, delete it and release it, maintaining the promise of "single source of truth, no code-level union".
 * Before writing the default section, make rules to remove duplication in the gitignore area (see buildBuiltinDefaultsSection).
 */
export function buildWorkspaceFileSearchIgnoreTemplate(gitignoreContent: string | null): string {
  const gitignoreSection =
    gitignoreContent !== null && gitignoreContent.trim().length > 0
      ? gitignoreContent.endsWith("\n")
        ? gitignoreContent
        : `${gitignoreContent}\n`
      : `${TEMPLATE_HEADER.join("\n")}\n`;
  return [
    gitignoreSection,
    WORKSPACE_FILE_SEARCH_IGNORE_SYNC_MARKER,
    buildBuiltinDefaultsSection(gitignoreContent),
    WORKSPACE_FILE_SEARCH_IGNORE_DEFAULTS_MARKER,
    CUSTOM_SECTION_HINT,
    "",
  ].join("\n");
}

interface SplitWorkspaceFileSearchIgnoreSections {
  gitignoreSection: string;
  defaultsSection: string;
  customSection: string;
}

/** Split the file by double markers; if any marker is missing (old format/user deleted), null is returned, and the caller degenerates into a whole reconstruction. */
function splitWorkspaceFileSearchIgnoreSections(
  content: string,
): SplitWorkspaceFileSearchIgnoreSections | null {
  const lines = content.split(/\r?\n/);
  const isSyncMarker = (line: string) =>
    line.trim() === WORKSPACE_FILE_SEARCH_IGNORE_SYNC_MARKER ||
    line.trim() === LEGACY_WORKSPACE_FILE_SEARCH_IGNORE_SYNC_MARKER;
  const isDefaultsMarker = (line: string) =>
    line.trim() === WORKSPACE_FILE_SEARCH_IGNORE_DEFAULTS_MARKER ||
    line.trim() === LEGACY_WORKSPACE_FILE_SEARCH_IGNORE_DEFAULTS_MARKER;
  const syncIndex = lines.findIndex(isSyncMarker);
  const defaultsIndex = lines.findIndex(isDefaultsMarker);
  if (syncIndex === -1 || defaultsIndex === -1 || defaultsIndex <= syncIndex) {
    return null;
  }
  return {
    gitignoreSection: lines.slice(0, syncIndex).join("\n"),
    defaultsSection: lines
      .slice(syncIndex + 1, defaultsIndex)
      .join("\n")
      .trim(),
    customSection: lines
      .slice(defaultsIndex + 1)
      .join("\n")
      .replace(/^\n+/, ""),
  };
}

/**
 * "Synchronize from .gitignore": Only rewrite the content above the SYNC tag to the current .gitignore.
 * The default excluded section and custom area are retained as they are (user's deletion of the default section will not be affected).
 * Reduced to overall initial content reconstruction when markers are missing (unable to structure-locate partitions).
 */
export function syncWorkspaceFileSearchIgnoreFromGitignore(
  currentContent: string,
  gitignoreContent: string | null,
): string {
  const sections = splitWorkspaceFileSearchIgnoreSections(currentContent);
  if (!sections) {
    return buildWorkspaceFileSearchIgnoreTemplate(gitignoreContent);
  }
  const gitignoreSection =
    gitignoreContent !== null && gitignoreContent.trim().length > 0
      ? gitignoreContent.endsWith("\n")
        ? gitignoreContent
        : `${gitignoreContent}\n`
      : `${TEMPLATE_HEADER.join("\n")}\n`;
  return [
    gitignoreSection,
    WORKSPACE_FILE_SEARCH_IGNORE_SYNC_MARKER,
    sections.defaultsSection,
    WORKSPACE_FILE_SEARCH_IGNORE_DEFAULTS_MARKER,
    sections.customSection,
  ]
    .join("\n")
    .replace(/\n+$/, "\n");
}

/**
 * "Restore default rules": Only reset the default excluded section to the built-in list, leaving the gitignore area and custom area as they are.
 * Reduced to global initial content reconstruction when markers are missing.
 */
export function resetWorkspaceFileSearchIgnoreDefaults(
  currentContent: string,
  gitignoreContent: string | null,
): string {
  const sections = splitWorkspaceFileSearchIgnoreSections(currentContent);
  if (!sections) {
    return buildWorkspaceFileSearchIgnoreTemplate(gitignoreContent);
  }
  // Restore the default and de-calculate according to the current gitignore area rules: lines declared by gitignore will not be repeatedly written back to the default section;
  // If the user has deleted node_modules, etc. from .gitignore, the default section will make it up during recovery (recovery).
  return [
    sections.gitignoreSection,
    WORKSPACE_FILE_SEARCH_IGNORE_SYNC_MARKER,
    buildBuiltinDefaultsSection(sections.gitignoreSection),
    WORKSPACE_FILE_SEARCH_IGNORE_DEFAULTS_MARKER,
    sections.customSection,
  ]
    .join("\n")
    .replace(/\n+$/, "\n");
}

// The index.d.ts of the ignore package resolves the default import into the module namespace (no call signature) under nodenext.
// The runtime default is exactly the factory function itself (Node ESM interop actual test). This explicitly narrows back to the factory signature.
const createIgnoreMatcher: () => Ignore = ignoreFactory as unknown as () => Ignore;

function buildIgnoreMatcher(content: string): Ignore {
  return createIgnoreMatcher().add(content);
}

function isNotFoundError(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "ENOENT";
}

async function readOptionalFile(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isNotFoundError(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * Atomic write: write a temporary file in the target directory (flush + close) and then replace it with rename, refer to
 * The mode of workspace-hook-mutation.ts ensures that the Runtime/settings page will not observe half of the rule files.
 */
async function atomicWriteIgnoreFile(path: string, content: string): Promise<void> {
  const directory = dirname(path);
  const tempPath = resolve(
    directory,
    `.${basename(path)}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`,
  );
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(tempPath, "wx", 0o644);
    await handle.writeFile(content, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(tempPath, path);
  } catch (error) {
    await handle?.close().catch(() => undefined);
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Load `.pixcodeignore` rules before scanning; automatic creation of temporary annotations disabled:
 * The file does not exist → the memory uses .gitignore + default exclusion rules and does not drop to disk;
 * Failed to read (permissions, etc.) → memory usage .gitignore content → use built-in default rules for further failures.
 * Warn only once for any downgrade and never let the @ panel fail a scan due to an unavailable rules file.
 */
export async function loadWorkspaceFileSearchIgnoreRules(
  rootPath: string,
  logger?: WorkspaceFileIgnoreLogger,
): Promise<WorkspaceFileSearchIgnoreRules> {
  const ignorePath = resolve(rootPath, WORKSPACE_FILE_SEARCH_IGNORE_FILE_NAME);

  const degradeToInMemory = async (
    reason: string,
    error: unknown,
  ): Promise<WorkspaceFileSearchIgnoreRules> => {
    const gitignoreContent = await readOptionalFile(resolve(rootPath, GITIGNORE_FILE_NAME)).catch(
      () => null,
    );
    if (gitignoreContent !== null) {
      logger?.warn(
        undefined,
        `[workspace-file-ignore] ${reason}, downgrade to runtime using .gitignore rules`,
        error,
      );
      return {
        matcher: buildIgnoreMatcher(gitignoreContent),
        source: "fallback-gitignore",
      };
    }
    logger?.warn(
      undefined,
      `[workspace-file-ignore] ${reason}, downgrade to built-in default ignore rule`,
      error,
    );
    const template = buildWorkspaceFileSearchIgnoreTemplate(null);
    return {
      matcher: buildIgnoreMatcher(template),
      source: "fallback-builtin",
    };
  };

  let existing: string | null;
  try {
    existing = await readOptionalFile(ignorePath);
  } catch (error) {
    return degradeToInMemory(`Failed to read ${WORKSPACE_FILE_SEARCH_IGNORE_FILE_NAME}`, error);
  }
  if (existing !== null) {
    return { matcher: buildIgnoreMatcher(existing), source: "file" };
  }

  const gitignoreContent = await readOptionalFile(resolve(rootPath, GITIGNORE_FILE_NAME)).catch(
    () => null,
  );
  const initialContent = buildWorkspaceFileSearchIgnoreTemplate(gitignoreContent);
  // The management entrance has been temporarily hidden, but the automatic creation logic will still write files to the user project, so comment and disable it first.
  // The original creation and log logic are retained and can be re-enabled when the entry is restored later; currently only rules are used in memory.
  /*
  try {
    await atomicWriteIgnoreFile(ignorePath, initialContent);
  } catch (error) {
    // Creation failure does not affect scanning: the initial content is deterministically known, and the memory is executed directly according to the initial content.
    //The source tag inherits the original content source (.gitignore copy/built-in template) to express fail-open degradation.
    logger?.warn(
      undefined,
      `[workspace-file-ignore] Automatic creation of ${WORKSPACE_FILE_SEARCH_IGNORE_FILE_NAME} failed, downgraded to runtime use of ${
        gitignoreContent !== null ? ".gitignore" : "Built-in default"
      }Rules`,
      error,
    );
    return {
      matcher: buildIgnoreMatcher(initialContent),
      source: gitignoreContent !== null ? "fallback-gitignore" : "fallback-builtin",
    };
  }
  logger?.info(
    undefined,
    `[workspace-file-ignore] automatically created ${WORKSPACE_FILE_SEARCH_IGNORE_FILE_NAME} (Source: ${
      gitignoreContent !== null ? ".gitignore copy" : "Default template"
    })`,
  );
  */
  return {
    matcher: buildIgnoreMatcher(initialContent),
    // source: gitignoreContent !== null ? "created-from-gitignore" : "created-from-template",
    source: "template",
  };
}

/**
 * Determines whether relative paths are ignored. The directory must be passed as a path with a trailing slash (the gitignore dirOnly rule only matches directories),
 * relativePath is guaranteed to be a posix delimiter by the caller (fileService's normalizeRelativePath has converted it).
 */
export function isWorkspaceFileSearchPathIgnored(
  rules: WorkspaceFileSearchIgnoreRules,
  relativePath: string,
  type: "file" | "directory",
): boolean {
  return type === "directory"
    ? rules.matcher.ignores(`${relativePath}/`)
    : rules.matcher.ignores(relativePath);
}

/** Setting page reading: When the file does not exist, it returns to the initial content preview (source: template) and does not save the file. */
export async function readWorkspaceFileSearchIgnore(
  rootPath: string,
): Promise<WorkspaceFileSearchIgnoreContent> {
  const ignorePath = resolve(rootPath, WORKSPACE_FILE_SEARCH_IGNORE_FILE_NAME);
  const existing = await readOptionalFile(ignorePath);
  if (existing !== null) {
    return { content: existing, source: "file" };
  }
  const gitignoreContent = await readOptionalFile(resolve(rootPath, GITIGNORE_FILE_NAME)).catch(
    () => null,
  );
  return {
    content: buildWorkspaceFileSearchIgnoreTemplate(gitignoreContent),
    source: "template",
  };
}

export type WorkspaceFileSearchIgnoreTransform = "sync-gitignore" | "reset-defaults";

/**
 * Set page partition operation (return to fill in the edit box with new content, save and then save):
 * sync-gitignore only rewrites the gitignore synchronization area; reset-defaults only resets the default excluded section;
 * Both retain user content outside of markup, see the contract of each pure function for details.
 */
export async function transformWorkspaceFileSearchIgnore(
  rootPath: string,
  transform: WorkspaceFileSearchIgnoreTransform,
): Promise<{ content: string }> {
  const ignorePath = resolve(rootPath, WORKSPACE_FILE_SEARCH_IGNORE_FILE_NAME);
  const existing = await readOptionalFile(ignorePath).catch(() => null);
  const gitignoreContent = await readOptionalFile(resolve(rootPath, GITIGNORE_FILE_NAME)).catch(
    () => null,
  );
  const currentContent = existing ?? buildWorkspaceFileSearchIgnoreTemplate(gitignoreContent);
  const content =
    transform === "sync-gitignore"
      ? syncWorkspaceFileSearchIgnoreFromGitignore(currentContent, gitignoreContent)
      : resetWorkspaceFileSearchIgnoreDefaults(currentContent, gitignoreContent);
  return { content };
}

/** Setting page saving: write the entire file atomically, and the next scan will be the new content. */
export async function writeWorkspaceFileSearchIgnore(
  rootPath: string,
  content: string,
): Promise<void> {
  const ignorePath = resolve(rootPath, WORKSPACE_FILE_SEARCH_IGNORE_FILE_NAME);
  await atomicWriteIgnoreFile(ignorePath, content);
}
