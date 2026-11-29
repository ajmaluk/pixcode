import { mkdir, readdir, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type {
  CustomCommandRoot,
  PluginComponentGroup,
  PluginComponentItem,
  PluginComponentKind,
  PluginDiagnostic,
  PluginManifest,
  SkillRoot,
} from "@pixcode/contracts";
import {
  directoryExistsAsync,
  fileExistsAsync,
  writePluginTextIfChanged,
  type PluginMaterialReader,
  rethrowPluginMaterialInterrupt,
  isMissingPathAsync,
  parsePathList,
  isRecord,
  resolveInside,
} from "./helpers.js";
import { createHookPluginContext, listPluginHookEventNames } from "./hook-sources.js";
import {
  applyCommandMetadataFrontmatter,
  readMarkdownFrontmatters,
} from "./markdown-frontmatter.js";
import { loadPluginMcpServerDefinitions } from "./mcp.js";
import { scanSkillFilesUnderRoot } from "../skills/scan.js";
import type { LoadedPlugin } from "./types.js";

// The component grouping type definition has been moved up to @pixcode/contracts (PluginMetadata needs to be referenced), and is exported here to keep the external contract stable.
export type { PluginComponentGroup, PluginComponentItem, PluginComponentKind };

/**
 * Enumerate the names and descriptions of various components on the parsed plug-in root directory. Pure file reading, cross-platform only uses node:path/fs.
 * The manifest is passed in after being read by the caller (can be null); the description is skipped or omitted when the directory is missing or there is no frontmatter.
 * Do not block the entire enumeration due to a single component exception.
 */
export async function enumeratePluginComponents(
  rootPath: string,
  manifest: PluginManifest | null,
  options: { diagnostics?: PluginDiagnostic[]; loaded?: LoadedPlugin } = {},
): Promise<PluginComponentGroup[]> {
  const groups: PluginComponentGroup[] = [];
  const agentItems = await collectMarkdownComponents(
    rootPath,
    manifest?.agents,
    "agents",
    options.loaded?.materials,
  );
  if (agentItems.length > 0) groups.push({ kind: "agent", items: agentItems });

  const commandItems = await collectMarkdownComponents(
    rootPath,
    manifest?.commands,
    "commands",
    options.loaded?.materials,
  );
  if (commandItems.length > 0) groups.push({ kind: "command", items: commandItems });

  // Trust boundary: The rootPath of component enumeration is the plug-in root. Scanning unconditionally does not follow symbolic links——
  // It does not depend on whether loaded is complete (the marketplace describe link that fails to parse the manifest will also take effect).
  const skillItems = await collectSkillComponents(
    rootPath,
    manifest?.skills,
    options.loaded?.materials,
  );
  if (skillItems.length > 0) groups.push({ kind: "skill", items: skillItems });

  const hookItems = await collectHookComponents(manifest, options);
  if (hookItems.length > 0) groups.push({ kind: "hook", items: hookItems });

  const mcpItems = await collectMcpComponents(manifest, options);
  if (mcpItems.length > 0) groups.push({ kind: "mcp", items: mcpItems });

  return groups;
}

/** command/agent: the default directory + the .md file in the additional path declared by the manifest, read frontmatter name/description. */
async function collectMarkdownComponents(
  rootPath: string,
  manifestField: unknown,
  defaultDir: "commands" | "agents",
  materials?: PluginMaterialReader,
): Promise<PluginComponentItem[]> {
  const items: PluginComponentItem[] = [];
  const seen = new Set<string>();

  // The object form declaration ({ name: { source|content, description } }) directly takes the description of the declaration.
  if (isRecord(manifestField)) {
    for (const [rawName, rawMeta] of Object.entries(manifestField)) {
      const name = rawName.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const description =
        isRecord(rawMeta) && typeof rawMeta.description === "string"
          ? rawMeta.description.trim()
          : undefined;
      items.push(description ? { name, description } : { name });
    }
  }

  const dirs = await collectComponentDirs(rootPath, manifestField, defaultDir, materials);
  for (const dir of dirs) {
    let entries: string[];
    try {
      entries = (await (materials?.directory(dir) ?? readdir(dir, { withFileTypes: true })))
        .filter((dirent) => dirent.isFile() && dirent.name.endsWith(".md"))
        .map((dirent) => dirent.name);
    } catch (error) {
      rethrowPluginMaterialInterrupt(error);
      continue;
    }
    const frontmatters = await readMarkdownFrontmatters(
      entries.map((name) => join(dir, name)),
      materials,
    );
    for (const [index, fileName] of entries.entries()) {
      const baseName = fileName.slice(0, -".md".length);
      const path = join(dir, fileName);
      const fm = frontmatters[index]!;
      const name = fm.name ?? baseName;
      if (seen.has(name)) continue;
      seen.add(name);
      items.push({
        name,
        ...(fm.description ? { description: fm.description } : {}),
        ...(defaultDir === "agents" ? { path } : {}),
      });
    }
  }
  return items;
}

/**
 * Skill: Only use the declaration path if there is a declaration, otherwise use the default skills directory.
 * Single-skill entry does not scan subdirectories additionally; duplicates are removed based on file path and final name.
 */
async function collectSkillComponents(
  rootPath: string,
  manifestField: unknown,
  materials?: PluginMaterialReader,
): Promise<PluginComponentItem[]> {
  const items: PluginComponentItem[] = [];
  const seenFiles = new Set<string>();
  const seenNames = new Set<string>();
  const dirs = await collectComponentDirs(rootPath, manifestField, "skills", materials);
  for (const dir of dirs) {
    let skillFiles: string[];
    try {
      skillFiles = await (materials?.skillFiles(dir) ??
        scanSkillFilesUnderRoot(dir, { followSymbolicLinks: false, stopAtSkill: true }));
    } catch (error) {
      rethrowPluginMaterialInterrupt(error);
      continue;
    }
    const freshFiles = skillFiles.filter((skillFile) => {
      if (seenFiles.has(skillFile)) return false;
      seenFiles.add(skillFile);
      return true;
    });
    const frontmatters = await readMarkdownFrontmatters(freshFiles, materials);
    for (const [index, skillFile] of freshFiles.entries()) {
      const fallbackName = basename(dirname(skillFile));
      const fm = frontmatters[index]!;
      const name = fm.name ?? fallbackName;
      if (seenNames.has(name)) continue;
      seenNames.add(name);
      items.push(fm.description ? { name, description: fm.description } : { name });
    }
  }
  return items;
}

/** Hook: Reuse the source discovery rules of the loader, but only take the event name for detailed display, and do not construct an executable hook. */
async function collectHookComponents(
  manifest: PluginManifest | null,
  options: { diagnostics?: PluginDiagnostic[]; loaded?: LoadedPlugin },
): Promise<PluginComponentItem[]> {
  if (options.loaded) {
    return (
      await listPluginHookEventNames({
        diagnostics: options.diagnostics ?? [],
        loaded: options.loaded,
      })
    ).map((name) => ({ name }));
  }
  if (!manifest) return [];
  return collectInlineHookEvents(manifest.hooks).map((name) => ({ name }));
}

/** mcp: Reuse loader to read `.mcp.json` + pure read analysis of `manifest.mcpServers`, only displaying the original server name. */
async function collectMcpComponents(
  manifest: PluginManifest | null,
  options: { diagnostics?: PluginDiagnostic[]; loaded?: LoadedPlugin },
): Promise<PluginComponentItem[]> {
  if (options.loaded) {
    return Object.keys(
      await loadPluginMcpServerDefinitions({
        diagnostics: options.diagnostics ?? [],
        loaded: options.loaded,
      }),
    )
      .map((name) => name.trim())
      .filter((name) => name.length > 0)
      .map((name) => ({ name }));
  }
  if (!manifest || !isRecord(manifest.mcpServers)) return [];
  return Object.keys(manifest.mcpServers)
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
    .map((name) => ({ name }));
}

function collectInlineHookEvents(value: unknown): string[] {
  const hooksField =
    isRecord(value) && isRecord((value as Record<string, unknown>).hooks)
      ? ((value as Record<string, unknown>).hooks as Record<string, unknown>)
      : value;
  if (!isRecord(hooksField)) return [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const event of Object.keys(hooksField)) {
    const name = event.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

/** Parse component directories; explicit declarations of skills take precedence, and other components retain the default directory merging rules. */
async function collectComponentDirs(
  rootPath: string,
  manifestField: unknown,
  defaultDir: string,
  materials?: PluginMaterialReader,
): Promise<string[]> {
  const dirs: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string): void => {
    const resolvedPath = resolveInside(rootPath, raw.replace(/^\.\//, ""));
    if (!resolvedPath || seen.has(resolvedPath)) return;
    seen.add(resolvedPath);
    dirs.push(resolvedPath);
  };
  const defaultPath = join(rootPath, defaultDir);
  if (
    (defaultDir !== "skills" || manifestField === undefined) &&
    (await (materials?.directoryExists(defaultPath) ?? directoryExistsAsync(defaultPath)))
  )
    add(defaultDir);
  if (typeof manifestField === "string") add(manifestField);
  else if (Array.isArray(manifestField)) {
    for (const value of manifestField) if (typeof value === "string") add(value);
  }
  return dirs;
}

/**
 * Emit a diagnosis when there are no available skills in the skills path explicitly declared by the manifest to avoid silent failure due to path configuration errors.
 * The declaration set is calculated independently of the roots list. By default, no false alarm will occur when the skills/ directory is empty; if the path is missing, the directory is empty, and
 * Symbolic link out-of-bounds operational diagnostic information is retained separately, and permission errors are reported to the actual scan link.
 */
export async function warnEmptyDeclaredSkillRoots(input: {
  diagnostics: PluginDiagnostic[];
  loaded: LoadedPlugin;
}): Promise<void> {
  const declared = parsePathList(input.loaded.manifest.skills);
  if (declared.length === 0) return;
  const seenPaths = new Set<string>();
  for (const rawPath of declared) {
    const resolved = resolveInside(input.loaded.rootPath, rawPath);
    if (!resolved || seenPaths.has(resolved)) continue;
    seenPaths.add(resolved);
    // Path missing determination only recognizes ENOENT/ENOTDIR (stat precise classification), EACCES and other permissions
    // Errors must not be mistakenly reported as "does not exist" - there is no evidence to draw a conclusion at this time, skip the alarm, and use the skill adapter
    // Skill_scan_failed occurs when scanning the same directory.
    // The message is distinguished by reason: "The path does not exist" is a manifest mismatch, "It exists but there is no skill"
    // It is a content problem, and "symlink escapes from the plug-in root" is a security rejection. The three repair methods are different;
    // The code remains single, and the UI does not need to be classified.
    if (await (input.loaded.materials?.missing(resolved) ?? isMissingPathAsync(resolved))) {
      input.diagnostics.push({
        code: "plugin_skill_root_empty",
        message: `Plugin skills path does not exist: ${rawPath}`,
        path: resolved,
        pluginId: input.loaded.id,
        severity: "warning",
      });
      continue;
    }
    // Trust Boundary: Declare the path to be plugin content and scan does not follow symbolic links (directory-level/file-level escapes
    // Rejected altogether, including Windows junction). Link root/link SKILL.md falls below after scanning is empty
    // "There is no skill" alarm, and no false alarm of "does not exist" (the lexical path itself exists).
    let skillFiles: string[];
    try {
      skillFiles = await (input.loaded.materials?.skillFiles(resolved) ??
        scanSkillFilesUnderRoot(resolved, { followSymbolicLinks: false, stopAtSkill: true }));
    } catch (error) {
      rethrowPluginMaterialInterrupt(error);
      continue;
    }
    if (skillFiles.length > 0) continue;
    input.diagnostics.push({
      code: "plugin_skill_root_empty",
      message: `Plugin skills path does not contain any skills: ${rawPath}`,
      path: resolved,
      pluginId: input.loaded.id,
      severity: "warning",
    });
  }
}

export async function countSkillFiles(
  skillRoots: SkillRoot[],
  materials?: PluginMaterialReader,
): Promise<number> {
  // Skill recognition rules converge to the shared scan helper; overlapping declaration entries still need to be deduplicated according to file paths.
  // By the way, the drift is corrected: only recognizing isDirectory() will miss the symlink skill subdirectory, and unifying the helper will be included.
  // The helper only swallows ENOENT; permission errors (EACCES, etc.) will be thrown. Here, the root is counted as 0 according to the original semantics.
  // The real skill_scan_failed diagnostic is emitted by the skill adapter when it scans the same directory at runtime.
  // Trust boundary: Only plugin roots (products of resolveSkillRoots) are consumed here, and symbolic links are not followed.
  const seenFiles = new Set<string>();
  for (const skillRoot of skillRoots) {
    try {
      const files = await (materials?.skillFiles(skillRoot.path, skillRoot.source !== "plugin") ??
        scanSkillFilesUnderRoot(skillRoot.path, {
          followSymbolicLinks: skillRoot.source !== "plugin",
          stopAtSkill: skillRoot.source === "plugin",
        }));
      for (const file of files) {
        seenFiles.add(file);
      }
    } catch (error) {
      rethrowPluginMaterialInterrupt(error);
      // Overview count is downgraded to 0; scan diagnostics are taken care of by the skill adapter.
    }
  }
  return seenFiles.size;
}

export async function materializeCommandMetadataRoot(
  input: { dataPath: string; diagnostics: PluginDiagnostic[]; loaded: LoadedPlugin },
  priority: number,
): Promise<CustomCommandRoot | null> {
  const spec = input.loaded.manifest.commands;
  if (!isRecord(spec)) return null;

  const generatedRoot = join(input.dataPath, "generated-commands");
  let wroteCommand = false;
  await mkdir(generatedRoot, { recursive: true });

  for (const [rawName, rawMetadata] of Object.entries(spec)) {
    if (!isRecord(rawMetadata)) {
      input.diagnostics.push({
        code: "plugin_manifest_invalid",
        message: `Plugin command metadata must be an object: ${rawName}`,
        path: input.loaded.manifestPath,
        pluginId: input.loaded.id,
        severity: "error",
      });
      continue;
    }

    const name = normalizeGeneratedCommandName(rawName);
    if (!name) {
      input.diagnostics.push({
        code: "plugin_manifest_invalid",
        message: `Invalid plugin command name: ${rawName}`,
        path: input.loaded.manifestPath,
        pluginId: input.loaded.id,
        severity: "error",
      });
      continue;
    }

    const source = typeof rawMetadata.source === "string" ? rawMetadata.source : undefined;
    const content = typeof rawMetadata.content === "string" ? rawMetadata.content : undefined;
    if ((source && content) || (!source && !content)) {
      input.diagnostics.push({
        code: "plugin_manifest_invalid",
        message: `Plugin command '${rawName}' must provide exactly one of source or content`,
        path: input.loaded.manifestPath,
        pluginId: input.loaded.id,
        severity: "error",
      });
      continue;
    }

    let markdown = content;
    if (source) {
      const sourcePath = resolveInside(input.loaded.rootPath, trimRelativePrefix(source));
      if (!sourcePath) {
        input.diagnostics.push({
          code: "plugin_component_path_invalid",
          message: `Plugin command source escapes plugin root: ${source}`,
          path: input.loaded.manifestPath,
          pluginId: input.loaded.id,
          severity: "error",
        });
        continue;
      }
      if (
        !(await (input.loaded.materials?.fileExists(sourcePath) ?? fileExistsAsync(sourcePath)))
      ) {
        input.diagnostics.push({
          code: "plugin_component_path_invalid",
          message: `Plugin command source file not found: ${source}`,
          path: sourcePath,
          pluginId: input.loaded.id,
          severity: "error",
        });
        continue;
      }
      markdown = await (input.loaded.materials?.text(sourcePath) ?? readFile(sourcePath, "utf8"));
    }
    if (markdown === undefined) continue;

    // Market listings support commands object mapping and inline content.
    // PixCode's custom command loader only scans the markdown root directory, so low-risk command content
    // materialize into the plugin data directory; the build path is not exposed outside the plugin root, nor is the command itself executed.
    await writePluginTextIfChanged(
      join(generatedRoot, `${name}.md`),
      applyCommandMetadataFrontmatter(markdown, rawMetadata),
    );
    wroteCommand = true;
  }

  return wroteCommand
    ? {
        path: generatedRoot,
        plugin: createHookPluginContext(input.loaded, input.dataPath),
        priority,
        scope: input.loaded.source === "official" ? "system" : "user",
        source: "plugin",
      }
    : null;
}

function normalizeGeneratedCommandName(name: string): string | null {
  const normalized = name.trim().replace(/^\/+/, "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9_:-]{0,63}$/.test(normalized)) return null;
  return normalized;
}

function trimRelativePrefix(path: string): string {
  return path.replace(/^\.\//, "");
}
