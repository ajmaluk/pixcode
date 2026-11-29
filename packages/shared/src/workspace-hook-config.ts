import { createHash } from "node:crypto";
import { constants, existsSync, statSync } from "node:fs";
import { access, open, readFile, stat } from "node:fs/promises";
import { basename, dirname, extname, join, posix, resolve } from "node:path";
import { z } from "zod";

export const WORKSPACE_HOOK_DIGEST_SCHEMA_VERSION = 1 as const;
export const DEFAULT_WORKSPACE_HOOK_TIMEOUT_MS = 60_000;
export const DEFAULT_WORKSPACE_HOOK_MAX_OUTPUT_BYTES = 32_768;
export const WORKSPACE_HOOK_EVENT_NAMES = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "PostToolUseFailure",
  "Stop",
] as const;

export type WorkspaceHookEventName = (typeof WORKSPACE_HOOK_EVENT_NAMES)[number];
export type WorkspaceHookConfigFileKind = "pixcode.json" | ".pixcode/config.json" | "explicit";

const positiveNumberSchema = z.number().finite().positive();

export const workspaceHookProcessConfigSchema = z
  .object({
    type: z.literal("process"),
    command: z.string().min(1),
    enabled: z.boolean().optional(),
    args: z.array(z.string()).optional(),
    timeoutMs: positiveNumberSchema.optional(),
    statusMessage: z.string().min(1).optional(),
    // Whether to release or intercept the hook itself when an error occurs (HookOnError of contracts); only effective for PreToolUse.
    onError: z.enum(["allow", "deny"]).optional(),
  })
  .passthrough();

export const workspaceHookCommandConfigSchema = z
  .object({
    type: z.literal("command"),
    command: z.string().min(1),
    enabled: z.boolean().optional(),
    async: z.boolean().optional(),
    shell: z.union([z.literal(true), z.string().min(1)]).optional(),
    timeout: positiveNumberSchema.optional(),
    timeoutMs: positiveNumberSchema.optional(),
    statusMessage: z.string().min(1).optional(),
    // Whether to release or intercept the hook itself when an error occurs (HookOnError of contracts); only effective for PreToolUse.
    onError: z.enum(["allow", "deny"]).optional(),
  })
  .passthrough();

export const workspaceHookMatcherConfigSchema = z
  .object({
    // The empty string has the same semantics as omitting a field, and the workspace trust summary should also use the same matching condition.
    matcher: z
      .string()
      .transform((matcher) => matcher || undefined)
      .optional(),
    hooks: z
      .array(
        z.discriminatedUnion("type", [
          workspaceHookProcessConfigSchema,
          workspaceHookCommandConfigSchema,
        ]),
      )
      .min(1),
  })
  .strict();

export const workspaceHooksConfigSchema = z
  .object({
    enabled: z.boolean().optional(),
    timeoutMs: positiveNumberSchema.optional(),
    maxOutputBytes: positiveNumberSchema.optional(),
    events: z
      .object({
        SessionStart: z.array(workspaceHookMatcherConfigSchema).optional(),
        UserPromptSubmit: z.array(workspaceHookMatcherConfigSchema).optional(),
        PreToolUse: z.array(workspaceHookMatcherConfigSchema).optional(),
        PermissionRequest: z.array(workspaceHookMatcherConfigSchema).optional(),
        PostToolUse: z.array(workspaceHookMatcherConfigSchema).optional(),
        PostToolUseFailure: z.array(workspaceHookMatcherConfigSchema).optional(),
        Stop: z.array(workspaceHookMatcherConfigSchema).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type WorkspaceHookDefinition =
  | z.infer<typeof workspaceHookCommandConfigSchema>
  | z.infer<typeof workspaceHookProcessConfigSchema>;
export type WorkspaceHooksConfig = z.infer<typeof workspaceHooksConfigSchema>;

export interface WorkspaceHookSourceInput {
  canonicalPath: string;
  baseDir: string;
  discoveryOrder: number;
  configFileKind: WorkspaceHookConfigFileKind;
  explicitProjectConfig: boolean;
  editable: boolean;
  hooks: WorkspaceHooksConfig;
}

export interface WorkspaceHookRuntimeRoot {
  enabled: boolean;
  timeoutMs: number;
  maxOutputBytes: number;
}

export interface WorkspaceHookConfigPathRef {
  path: string;
  explicitProjectConfig: boolean;
}

export interface WorkspaceHookSourceReadError {
  path: string;
  error: unknown;
}

export function resolveWorkspaceHookTimeoutMs(
  hook: Pick<WorkspaceHookDefinition, "type" | "timeoutMs"> & { timeout?: number },
  defaultTimeoutMs: number,
): number {
  const timeoutMs =
    hook.timeoutMs ??
    (hook.type === "command" && hook.timeout !== undefined
      ? hook.timeout * 1000
      : defaultTimeoutMs);
  return Math.max(1, Math.round(timeoutMs));
}

export function resolveWorkspaceHookMaxOutputBytes(maxOutputBytes: number): number {
  return Math.max(1, Math.round(maxOutputBytes));
}

/** Mirrors config-merger's hooks root semantics without materializing any callback. */
export function resolveWorkspaceHookRuntimeRoot(
  roots: readonly (
    | Partial<Pick<WorkspaceHooksConfig, "enabled" | "timeoutMs" | "maxOutputBytes">>
    | undefined
  )[],
): WorkspaceHookRuntimeRoot {
  let enabled = false;
  let timeoutMs = DEFAULT_WORKSPACE_HOOK_TIMEOUT_MS;
  let maxOutputBytes = DEFAULT_WORKSPACE_HOOK_MAX_OUTPUT_BYTES;

  for (const root of roots) {
    if (!root) continue;
    if (root.enabled === true) enabled = true;
    if (root.timeoutMs !== undefined) timeoutMs = root.timeoutMs;
    if (root.maxOutputBytes !== undefined) maxOutputBytes = root.maxOutputBytes;
  }

  return {
    enabled,
    timeoutMs: Math.max(1, Math.round(timeoutMs)),
    maxOutputBytes: resolveWorkspaceHookMaxOutputBytes(maxOutputBytes),
  };
}

export function resolveWorkspaceHookConfiguredGates(input: {
  sourceEnabled?: boolean;
  declarationEnabled?: boolean;
  runtimeHooksEnabled: boolean;
}) {
  const sourceRootEnabled = input.sourceEnabled !== false;
  const declarationEnabled = input.declarationEnabled !== false;
  return {
    sourceRootEnabled,
    declarationEnabled,
    runtimeHooksEnabled: input.runtimeHooksEnabled,
    configuredEnabled: sourceRootEnabled && declarationEnabled && input.runtimeHooksEnabled,
  };
}

/**
 * Generate workspace hook candidate file paths from a list of discovered configuration directories.
 * Pure function, sync/async discovery sharing, ensuring that candidate file names and order rules are only maintained here once
 * (sync/async share the same flatMap to avoid differences in the generation rules of candidate paths).
 */
function buildWorkspaceHookCandidatePaths(directories: readonly string[]): string[] {
  return directories.flatMap((directory) => [
    join(directory, "pixcode.json"),
    join(directory, ".pixcode", "config.json"),
  ]);
}

/**
 * Deduplicate the discovered config refs according to the normalized path and retain the first occurrence of the entry.
 *
 * When explicit projectConfigPath happens to point to a file that has been discovered by auto-discovery,
 * The same file will appear twice with different explicitProjectConfig tags, resulting in duplication after entering snapshot
 * sourceFile with duplicate declaration, causing bundleDigest to fork.
 *
 * Deduplication strategy: keep the first occurrence (auto-discovered entries first, explicit last), and discard subsequent duplicates.
 * The relative order of the remaining entries must not be changed - both discoveryOrder and explicitProjectConfig are digest inputs,
 * Any rearrangement will invalidate the existing trust record (the user is re-prompted for all Hooks). For no explicit path
 * In the workspace, auto-discovery itself will not generate duplicates, this function is no-op, and bundleDigest remains unchanged.
 */
function deduplicateWorkspaceHookConfigRefs(
  refs: readonly WorkspaceHookConfigPathRef[],
): WorkspaceHookConfigPathRef[] {
  const seen = new Set<string>();
  const result: WorkspaceHookConfigPathRef[] = [];
  for (const ref of refs) {
    const resolved = resolve(ref.path);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    result.push(ref);
  }
  return result;
}

export function discoverWorkspaceHookConfigPaths(input: {
  workingDirectory: string;
  explicitProjectConfigPath?: string;
}): WorkspaceHookConfigPathRef[] {
  const start = resolve(input.workingDirectory);
  const refs = buildWorkspaceHookCandidatePaths(getProjectConfigDirectories(start))
    .filter((path) => existsSync(path))
    .map((path) => ({ path, explicitProjectConfig: false }));

  if (input.explicitProjectConfigPath) {
    const explicitPath = resolve(input.explicitProjectConfigPath);
    if (existsSync(explicitPath)) refs.push({ path: explicitPath, explicitProjectConfig: true });
  }
  return deduplicateWorkspaceHookConfigRefs(refs);
}

export function createWorkspaceHookSourceInput(input: {
  path: string;
  workingDirectory: string;
  hooks: WorkspaceHooksConfig;
  discoveryOrder: number;
  explicitProjectConfig?: boolean;
}): WorkspaceHookSourceInput {
  const canonicalPath = resolve(input.path);
  const explicitProjectConfig = input.explicitProjectConfig === true;
  const configDirectory = dirname(canonicalPath);
  return {
    canonicalPath,
    baseDir: basename(configDirectory) === ".pixcode" ? dirname(configDirectory) : configDirectory,
    discoveryOrder: input.discoveryOrder,
    configFileKind: explicitProjectConfig
      ? "explicit"
      : basename(canonicalPath) === "pixcode.json"
        ? "pixcode.json"
        : ".pixcode/config.json",
    explicitProjectConfig,
    editable:
      !explicitProjectConfig &&
      canonicalPath === resolve(input.workingDirectory, ".pixcode", "config.json"),
    hooks: input.hooks,
  };
}

export async function readWorkspaceHookProjectSources(input: {
  workingDirectory: string;
  explicitProjectConfigPath?: string;
}): Promise<{ sources: WorkspaceHookSourceInput[]; errors: WorkspaceHookSourceReadError[] }> {
  const refs = await discoverWorkspaceHookConfigPathsAsync(input);
  const sources: WorkspaceHookSourceInput[] = [];
  const errors: WorkspaceHookSourceReadError[] = [];

  for (const [discoveryOrder, ref] of refs.entries()) {
    try {
      const value = JSON.parse(await readFile(ref.path, "utf8")) as unknown;
      if (!isRecord(value) || value.hooks === undefined) continue;
      sources.push(
        createWorkspaceHookSourceInput({
          path: ref.path,
          workingDirectory: input.workingDirectory,
          hooks: workspaceHooksConfigSchema.parse(value.hooks),
          discoveryOrder,
          explicitProjectConfig: ref.explicitProjectConfig,
        }),
      );
    } catch (error) {
      errors.push({ path: ref.path, error });
    }
  }
  return { sources, errors };
}

export async function discoverWorkspaceHookConfigPathsAsync(input: {
  includeMissing?: boolean;
  workingDirectory: string;
  explicitProjectConfigPath?: string;
}): Promise<WorkspaceHookConfigPathRef[]> {
  const start = resolve(input.workingDirectory);
  const candidates = buildWorkspaceHookCandidatePaths(
    await getProjectConfigDirectoriesAsync(start),
  );
  const refs: WorkspaceHookConfigPathRef[] = [];
  for (const path of candidates) {
    if (input.includeMissing || (await pathExists(path)))
      refs.push({ path, explicitProjectConfig: false });
  }
  if (input.explicitProjectConfigPath) {
    const explicitPath = resolve(input.explicitProjectConfigPath);
    if (input.includeMissing || (await pathExists(explicitPath))) {
      refs.push({ path: explicitPath, explicitProjectConfig: true });
    }
  }
  return deduplicateWorkspaceHookConfigRefs(refs);
}

async function getProjectConfigDirectoriesAsync(start: string): Promise<string[]> {
  const directories: string[] = [];
  let current = start;
  while (true) {
    directories.push(current);
    if (await hasWorktreeMarkerAsync(current)) return directories.reverse();
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return [start];
}

async function hasWorktreeMarkerAsync(directory: string): Promise<boolean> {
  try {
    const stats = await stat(join(directory, ".git"));
    return stats.isDirectory() || stats.isFile();
  } catch (error) {
    if (isNodeError(error, "ENOENT")) return false;
    return false;
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}

function getProjectConfigDirectories(start: string): string[] {
  const directories: string[] = [];
  let current = start;
  while (true) {
    directories.push(current);
    if (hasWorktreeMarker(current)) return directories.reverse();
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return [start];
}

function hasWorktreeMarker(directory: string): boolean {
  const marker = join(directory, ".git");
  try {
    if (!existsSync(marker)) return false;
    const stats = statSync(marker);
    return stats.isDirectory() || stats.isFile();
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Hook direct entry script content binding (docs/specs/workspace-hook-trust.md §12.9, D24).
 *
 * Fixed ZP-20261110-06: declaration digest originally did not contain script content, and the old Trust continues to be released when the declaration remains unchanged and only the script is replaced.
 * Here, only the direct entries that can be determined by the declaration itself are recognized, general Shell syntax is not parsed, and files pointed to by other parameters are not read;
 * The recognition results only enter the digest and are reviewed before dispatch, and the actual executed command is not rewritten.
 */

export type WorkspaceHookScriptState =
  | { kind: "file"; sha256: string }
  | { kind: "missing" }
  | { kind: "unverifiable" };

export interface WorkspaceHookScriptEntry {
  /** POSIX path relative to the execution of cwd. */
  path: string;
  state: WorkspaceHookScriptState;
}

const SCRIPT_INTERPRETERS = new Set([
  "sh",
  "bash",
  "zsh",
  "node",
  "python",
  "python3",
  "ruby",
  "perl",
]);
const PROJECT_DIR_VARIABLES = ["PIXCODE_PROJECT_DIR", "CLAUDE_PROJECT_DIR"] as const;
// Process does not go through the shell, `${VAR}` is text-expanded to cwd by the Runtime, passed as a single argv.
const PROCESS_PROJECT_DIR_PREFIXES = PROJECT_DIR_VARIABLES.map((name) => `\${${name}}/`);
// Reason for repair (5th round SG-01): When the command is executed by the shell, the unquoted $VAR will be split by the shell according to the spaces in the cwd;
// ${VAR} is first replaced with text into the command, and the " $ backticks in cwd are still interpreted by the shell. Only "$VAR"/ expanded by the shell within quotes remains.
const COMMAND_PROJECT_DIR_PREFIXES = PROJECT_DIR_VARIABLES.map((name) => `"$${name}"/`);
// Whenever characters outside this character set occur (quotes, $, %, ;, |, &, redirects, wildcards, \, newlines, non-ASCII whitespace, etc.),
// The entire command is not recognized. Command is not recognized on Windows (see below), here it is only narrowed by POSIX shell.
const SAFE_COMMAND_TOKEN = /^[A-Za-z0-9_./@+=:,-]*$/u;
const SCRIPT_PATH_TOKEN = /^[A-Za-z0-9_./-]+$/u;
const MAX_SCRIPT_BYTES = 16 * 1024 * 1024;
const DISCOVERY_READ_BUDGET_MS = 5_000;
// The upper limit of the number of entry scripts read at the same time: when there are a large number of Hooks, avoid opening too many files at one time to trigger EMFILE and affect other I/O in the process;
// Pending reads that cannot be canceled (such as fstat stuck) can also take up to this many handles.
const MAX_CONCURRENT_SCRIPT_READS = 8;

export function workspaceHookReviewItemId(
  sourceFileIndex: number,
  event: string,
  matcherIndex: number,
  hookIndex: number,
): string {
  return `workspace-hook-${sourceFileIndex}-${event}-${matcherIndex}-${hookIndex}`;
}

/** Identify the declared direct entry script; return the relative execution path of cwd, and return undefined if it is not recognized. */
export function identifyWorkspaceHookScriptPath(
  hook: WorkspaceHookDefinition,
  /** The platform where Hook is actually executed; the Settings of the remote workspace are also calculated remotely, consistent on both sides. */
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (hook.type === "process") {
    if (SCRIPT_INTERPRETERS.has(hook.command)) {
      const script = hook.args?.[0];
      if (script === undefined || script.startsWith("-")) return undefined;
      return normalizeScriptPath(script, PROCESS_PROJECT_DIR_PREFIXES, true);
    }
    // Windows presses PATHEXT to add .cmd/.exe, etc. to the path without extension, and the bound file is not executed.
    if (platform === "win32" && !extname(hook.command)) return undefined;
    return normalizeScriptPath(hook.command, PROCESS_PROJECT_DIR_PREFIXES, false);
  }
  // Reason for repair (fourth round CR-01): command on Windows is parsed by cmd.exe, which uses / as a switch and first searches for the same name in cwd
  // .cmd/.bat, expand %VAR%, and use , = as the separator. The first few rounds used character rules to approximate cmd.exe one by one, and new differences were discovered in each round.
  // Now on Windows, command will not recognize the entry and returns to declaration-level trust; when content binding is required, use process instead (spec §12.9).
  if (platform === "win32" || typeof hook.shell === "string") return undefined;
  // Reason for repair (CR SG-01, second round CR-01): only split according to the ASCII space and tab of the shell's default word segmentation.
  // It used to be segmented by \s, and newlines, NBSP, full-width spaces, \v, etc. were swallowed as delimiters and bypassed character checking; but the shell did not segment words according to them.
  // The bound file will be different from the actual executed file. Now they stay within the token and are rejected by SAFE_COMMAND_TOKEN.
  const tokens = hook.command.replace(/^[ \t]+|[ \t]+$/gu, "").split(/[ \t]+/u);
  if (
    tokens.some(
      (token) => !SAFE_COMMAND_TOKEN.test(stripPrefix(token, COMMAND_PROJECT_DIR_PREFIXES).rest),
    )
  ) {
    return undefined;
  }
  const [first, second] = tokens;
  if (first === undefined) return undefined;
  if (SCRIPT_INTERPRETERS.has(first)) {
    if (second === undefined || second.startsWith("-")) return undefined;
    return normalizeScriptPath(second, COMMAND_PROJECT_DIR_PREFIXES, true);
  }
  return normalizeScriptPath(first, COMMAND_PROJECT_DIR_PREFIXES, false);
}

/**
 * Read entry script status. The path is directly spliced ​​under cwd without symbolic link resolution, which is consistent with the semantics of opening a file in a child process.
 * Only ordinary files that have been read completely are `file`; cancellation, timeout, overrun and other errors are handled as `unverifiable`.
 */
export async function readWorkspaceHookScriptState(
  cwd: string,
  path: string,
  signal?: AbortSignal,
): Promise<WorkspaceHookScriptState> {
  if (signal?.aborted) return { kind: "unverifiable" };
  const absolutePath = join(cwd, path);
  try {
    // Run stat first and then open: Open FIFO directly will block the reading thread.
    const info = await stat(absolutePath);
    if (!info.isFile() || info.size > MAX_SCRIPT_BYTES) return { kind: "unverifiable" };
    const handle = await open(absolutePath, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    try {
      // When the caller gives up waiting by the deadline, the late handle is closed directly.
      if (signal?.aborted) return { kind: "unverifiable" };
      const opened = await handle.stat();
      if (!opened.isFile()) return { kind: "unverifiable" };
      const hash = createHash("sha256");
      let total = 0;
      for await (const chunk of handle.createReadStream({ autoClose: false, signal })) {
        total += (chunk as Buffer).length;
        if (total > MAX_SCRIPT_BYTES) return { kind: "unverifiable" };
        hash.update(chunk as Buffer);
      }
      if (signal?.aborted) return { kind: "unverifiable" };
      return { kind: "file", sha256: hash.digest("hex") };
    } finally {
      await handle.close();
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (!signal?.aborted && (code === "ENOENT" || code === "ENOTDIR")) return { kind: "missing" };
    return { kind: "unverifiable" };
  }
}

/**
 * Read the status of all identifiable entries in the workspace root directory, indexed by reviewItemId.
 * Settings, CLI Runtime, toggle reconstruction and CLI trust must all pass through this function to ensure digest parity (D20).
 */
export async function readWorkspaceHookScriptStates(input: {
  workspacePath: string;
  sources: readonly WorkspaceHookSourceInput[];
}): Promise<Map<string, WorkspaceHookScriptState>> {
  const pathsById = new Map<string, string>();
  for (const [sourceFileIndex, source] of input.sources.entries()) {
    for (const event of WORKSPACE_HOOK_EVENT_NAMES) {
      for (const [matcherIndex, matcher] of (source.hooks.events?.[event] ?? []).entries()) {
        for (const [hookIndex, hook] of matcher.hooks.entries()) {
          const path = identifyWorkspaceHookScriptPath(hook);
          if (path === undefined) continue;
          pathsById.set(
            workspaceHookReviewItemId(sourceFileIndex, event, matcherIndex, hookIndex),
            path,
          );
        }
      }
    }
  }
  // Reason for repair (CR-01): stat/open does not respond to the cancellation signal. When the file system is unresponsive, it only sends a signal and still waits indefinitely.
  // Blocks session initialization and Settings loading. Here, each read competes with the deadline, and the expiration is recorded as unverifiable;
  // Late results are ignored, late opened handles are closed by finally of readWorkspaceHookScriptState.
  const deadline = new AbortController();
  const unverifiable: WorkspaceHookScriptState = { kind: "unverifiable" };
  const expired = new Promise<WorkspaceHookScriptState>((resolve) => {
    deadline.signal.addEventListener("abort", () => resolve(unverifiable), { once: true });
  });
  const timer = setTimeout(() => deadline.abort(), DISCOVERY_READ_BUDGET_MS);
  try {
    const pending = [...new Set(pathsById.values())];
    const stateByPath = new Map<string, WorkspaceHookScriptState>();
    const worker = async () => {
      for (let path = pending.shift(); path !== undefined; path = pending.shift()) {
        // After the deadline expires, reads that have not yet started are immediately unverifiable (signal abort).
        stateByPath.set(
          path,
          await Promise.race([
            readWorkspaceHookScriptState(input.workspacePath, path, deadline.signal),
            expired,
          ]),
        );
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(MAX_CONCURRENT_SCRIPT_READS, pending.length) }, worker),
    );
    const states = new Map<string, WorkspaceHookScriptState>();
    for (const [id, path] of pathsById) states.set(id, stateByPath.get(path) ?? unverifiable);
    return states;
  } finally {
    clearTimeout(timer);
    // Reads that are still in progress after completion are cancelled.
    deadline.abort();
  }
}

function normalizeScriptPath(
  value: string,
  prefixes: readonly string[],
  allowBareName: boolean,
): string | undefined {
  const { rest, matched } = stripPrefix(value, prefixes);
  if (!matched && !rest.includes("/")) {
    // The naked name of the execution location is directly searched through PATH, not the workspace file.
    if (!allowBareName) return undefined;
    // The pathless name after the interpreter may be a subcommand (node ​​inspect x.js loads x.js) and must have an extension (fifth round CR).
    if (!extname(rest)) return undefined;
  }
  // The script path only accepts the narrowest character set and does not exclude shell metacharacters one by one ($, \, :, =,,, @, etc. are all outside the set):
  // `KEY=val cmd` assignment prefix, Windows drive letter relative path C:x, NTFS alternate data stream and other writing methods will therefore not be regarded as scripts.
  if (!SCRIPT_PATH_TOKEN.test(rest) || rest.startsWith("/")) return undefined;
  // The parsing order of parent directory segments and symbolic links may change the actual target, without lexical folding, and not recognized directly.
  if (rest.split("/").includes("..")) return undefined;
  const normalized = posix.normalize(rest);
  return normalized === "." ? undefined : normalized;
}

function stripPrefix(
  value: string,
  prefixes: readonly string[],
): { rest: string; matched: boolean } {
  const prefix = prefixes.find((candidate) => value.startsWith(candidate));
  return prefix
    ? { rest: value.slice(prefix.length), matched: true }
    : { rest: value, matched: false };
}
