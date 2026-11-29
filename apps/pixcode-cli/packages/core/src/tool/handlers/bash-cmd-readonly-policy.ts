import { lstatSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, win32 } from "node:path";
import type { ExecutionShellSelection } from "@pixcode/contracts";
import type { ToolRuntimePermissionCapabilityContext } from "../types.js";
import { isGitRuntimeContextUnsafe } from "./bash-git-runtime-safety.js";
import {
  hasDangerousGitGlobalOption,
  isGitReadOnlyCommand,
} from "./bash-readonly-policy-argv-git.js";

// ============================================================
// Read-only determination of Bash commands executed by cmd.exe
// ============================================================
//
// Bash AST cannot prove that the CMD command is read-only (`type # & python x.py` only leaves `type` in Bash), so here press
// CMD syntax is judged separately, and only accepts "a simple command + whitelist program":
// - Only applicable when the actual executor is cmd.exe in the system directory: path with dialect=cmd on Windows, or
//   dialect=legacy-shell fallback ComSpec, realpath must be equal to %SystemRoot%\System32\cmd.exe (or SysWOW64).
//   The POSIX legacy-shell is /bin/sh, which is not applicable.
// - The entire string can only consist of whitelisted characters. CMD command connection, pipeline, redirection, escaping, variable expansion, grouping, @ echo,
//   Quotation marks, delimiters (, ; =), and newlines are not in the whitelist, so word segmentation by spaces/tabs is the argv actually seen by CMD and the program.
// - External programs (findstr/where/git) must prevent programs with the same name in Agent-writable directories: CMD searches the current directory first and then PATH.
//   Neither the current directory nor the directory in PATH located in the workspace can have a program with the same name.
// - UNC, \??\ prefixes and device names (CON, NUL, COM1...) are always rejected: the former will trigger network authentication, the latter will hang or read the console.
// It is judged that it is better to leave it out than to misplace it; if it cannot be judged, it will return false and return the original approval/Plan for rejection.

export interface CmdReadonlyHost {
  platform: NodeJS.Platform | string;
  env: NodeJS.ProcessEnv;
  /** Parse the real path (link, short name) of the shell executable file; return undefined if it does not exist. The default is realpathSync.native. */
  realpath?: (path: string) => string | undefined;
}

const DEFAULT_HOST: CmdReadonlyHost = {
  get platform() {
    return process.platform;
  },
  get env() {
    return process.env;
  },
};

let hostOverrideForTest: CmdReadonlyHost | undefined;

/** For testing: simulate cmd.exe execution environment on non-Windows machines. Pass undefined to restore default. */
export function setCmdReadonlyHostForTest(host: CmdReadonlyHost | undefined): void {
  hostOverrideForTest = host;
}

/** Node will only be started with `/d /s /c "<command>"` for shells matching this regular pattern (lib/child_process.js normalizeSpawnArguments). */
const NODE_CMD_SHELL_PATTERN = /^(?:.*\\)?cmd(?:\.exe)?$/i;

/**
 * The external program only accepts printable ASCII A subset of: non ASCII Character Sutra ANSI code page best-fit After conversion it may become
 * `"` and other metacharacters (such as full-width quotation marks), the command line parsing of different programs is different, and they are all rejected.
 */
const EXTERNAL_COMMAND_CHARS = /^[A-Za-z0-9 \t._\-/\\:*?+~#[\]]*$/;
/** Built-in commands are processed as UTF-16 internally in cmd.exe, additionally allowing letters and combination symbols (such as Chinese file names), excluding numeric symbols. */
const BUILTIN_COMMAND_CHARS = /^[A-Za-z0-9 \t._\-/\\:*?+~#[\]\p{L}\p{M}]*$/u;

/** UNC (\\server, //server, mixed slashes), \\?\ / \\.\ device namespace and \??\ NT path prefix. */
const NETWORK_OR_NT_PATH_PATTERN = /[\\/]{2}|[\\/]\?\?[\\/]/;

const WINDOWS_DEVICE_NAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "CONIN$",
  "CONOUT$",
  "CLOCK$",
  ...Array.from({ length: 10 }, (_, index) => `COM${index}`),
  ...Array.from({ length: 10 }, (_, index) => `LPT${index}`),
]);

type CmdCommandKind = "builtin" | "external";

interface CmdReadonlyCommand {
  kind: CmdCommandKind;
  /** The main name (excluding the extension) of the external program when searching in the directory, used for checking programs with the same name. */
  lookupName?: string;
  isReadOnlyArgs(args: readonly string[], context: CmdReadonlyContext): boolean;
}

interface CmdReadonlyContext {
  workingDirectory?: string;
  workspaceRoot?: string;
}

const CMD_READONLY_COMMANDS = new Map<string, CmdReadonlyCommand>([
  // All switches of dir are read-only (stdin is NUL while /p waits for a keypress, which returns immediately).
  ["dir", { kind: "builtin", isReadOnlyArgs: () => true }],
  ["type", { kind: "builtin", isReadOnlyArgs: () => true }],
  // findstr does not have a switch for writing files (/F and /G only read list files); when there is no file, stdin is read, and the execution end stdin is NUL.
  ["findstr", { kind: "external", lookupName: "findstr", isReadOnlyArgs: () => true }],
  ["findstr.exe", { kind: "external", lookupName: "findstr", isReadOnlyArgs: () => true }],
  ["where", { kind: "external", lookupName: "where", isReadOnlyArgs: () => true }],
  ["where.exe", { kind: "external", lookupName: "where", isReadOnlyArgs: () => true }],
  ["git", { kind: "external", lookupName: "git", isReadOnlyArgs: isCmdGitReadOnly }],
  ["git.exe", { kind: "external", lookupName: "git", isReadOnlyArgs: isCmdGitReadOnly }],
]);

/**
 * Whether this Bash call will be handed off to cmd.exe (or unconfirmed ComSpec) for execution: `cmd`, or fallback to ComSpec on Windows
 * `legacy-shell`. When true the Bash AST does not represent the actual syntax. The `legacy-shell` on POSIX is /bin/sh and is not listed here.
 * Only used for Memory strategies without approval, so that it maintains the pre-repair Bash AST judgment in /bin/sh. Frontend (bash.ts) for all
 * `legacy-shell` is not read-only, and is intentionally more strict; switching to this function in the frontend will allow POSIX `legacy-shell` to start exempting approval and decentralizing the plan.
 */
export function mayExecuteThroughCmd(
  selection: ExecutionShellSelection | undefined,
  host: CmdReadonlyHost = activeHost(),
): boolean {
  if (selection?.dialect === "cmd") return true;
  return selection?.dialect === "legacy-shell" && host.platform === "win32";
}

/** Whether the actual executor is cmd.exe (aligned with adapters/src/exec's shell parsing and Node spawn rules). */
export function isCmdExecutedShellSelection(
  selection: ExecutionShellSelection | undefined,
  host: CmdReadonlyHost = activeHost(),
): boolean {
  if (host.platform !== "win32" || !selection) return false;
  if (selection.dialect === "cmd") {
    // The cmd selection without path is not in the form produced by the resolver, and the executor cannot be confirmed, so it is treated as non-CMD.
    return selection.path !== undefined && isTrustedSystemCmd(selection.path, host);
  }
  if (selection.dialect === "legacy-shell") {
    // legacy-shell on Windows uses `shell: ComSpec ?? "cmd.exe"`; the naked name when ComSpec is missing is also not trusted.
    return isTrustedSystemCmd(readEnv(host.env, "ComSpec") ?? "cmd.exe", host);
  }
  return false;
}

/**
 * The shell must be cmd.exe in the system directory: the file name determines whether Node uses `/d /s /c`, but the file itself may not be CMD.
 * - Must be a full path with a drive letter. The naked name `cmd.exe` (fallback when ComSpec is missing) is given by libuv first in the child process cwd, that is
 *   Search in the workspace and the Agent can replace the entire executor by writing a file with the same name without approval in Edit mode.
 * - realpath (resolved link, short name) must be equal to `%SystemRoot%\System32\cmd.exe` or `SysWOW64\cmd.exe`;
 *   SystemRoot comes from the process environment (windir is used when missing), also via realpath. If it cannot be judged, return false.
 */
function isTrustedSystemCmd(shellPath: string, host: CmdReadonlyHost): boolean {
  if (!NODE_CMD_SHELL_PATTERN.test(shellPath) || !WINDOWS_DRIVE_PATH.test(shellPath)) return false;
  const realpath = host.realpath ?? realpathNative;
  const shell = realpath(shellPath);
  const systemRootValue = readEnv(host.env, "SystemRoot") ?? readEnv(host.env, "windir");
  const systemRoot =
    systemRootValue && WINDOWS_DRIVE_PATH.test(systemRootValue)
      ? realpath(systemRootValue)
      : undefined;
  if (!shell || !systemRoot) return false;
  return ["System32", "SysWOW64"].some(
    (directory) =>
      win32.join(systemRoot, directory, "cmd.exe").toLowerCase() ===
      win32.normalize(shell).toLowerCase(),
  );
}

function realpathNative(path: string): string | undefined {
  try {
    return realpathSync.native(path);
  } catch {
    return undefined;
  }
}

/**
 * Whether Bash calls to cmd/legacy-shell can be treated as read-only.
 * Always return false when the actual executor is not cmd.exe (such as POSIX legacy-shell), keeping !3566 tight.
 */
export function isCmdShellReadOnlyCommand(
  command: string,
  context: ToolRuntimePermissionCapabilityContext | undefined,
  host: CmdReadonlyHost = activeHost(),
): boolean {
  if (!isCmdExecutedShellSelection(context?.bashShellSelection, host)) return false;

  const words = command.split(/[ \t]+/).filter((word) => word.length > 0);
  const name = words[0];
  if (!name) return false;
  const policy = CMD_READONLY_COMMANDS.get(name.toLowerCase());
  if (!policy) return false;

  const allowedChars = policy.kind === "builtin" ? BUILTIN_COMMAND_CHARS : EXTERNAL_COMMAND_CHARS;
  if (!allowedChars.test(command)) return false;
  if (NETWORK_OR_NT_PATH_PATTERN.test(command)) return false;

  const args = words.slice(1);
  if (args.some(referencesWindowsDevice)) return false;

  const runtime: CmdReadonlyContext = {
    workingDirectory: context?.workingDirectory,
    workspaceRoot: context?.workspaceRoot,
  };
  if (policy.kind === "external") {
    if (!policy.lookupName) return false;
    if (!isExternalLookupSafe(name, policy.lookupName, runtime, host)) return false;
  }
  return policy.isReadOnlyArgs(args, runtime);
}

function activeHost(): CmdReadonlyHost {
  return hostOverrideForTest ?? DEFAULT_HOST;
}

function isCmdGitReadOnly(args: readonly string[], context: CmdReadonlyContext): boolean {
  // Git for Windows splits the command line according to MSVCRT rules: when there are no quotes, the backslash is a literal value, and the whitespace segmentation is consistent with this.
  // Wildcards may be expanded by git itself or pre-expanded into other parameters by the C runtime, which will be rejected uniformly.
  if (args.some((arg) => /[*?[\]]/.test(arg))) return false;
  const argv = ["git", ...args];
  if (hasDangerousGitGlobalOption(argv)) return false;
  if (!isGitReadOnlyCommand(argv)) return false;
  return !isGitRuntimeContextUnsafe(context);
}

/** If the main name of any path component (split by \ / :) in the parameter is a device name, it will be rejected, such as con, src\nul.txt, /g:con. */
function referencesWindowsDevice(arg: string): boolean {
  return arg.split(/[\\/:]/).some((component) => {
    const stem = component.split(".")[0] ?? "";
    return WINDOWS_DEVICE_NAMES.has(stem.toUpperCase());
  });
}

/** Default value for cmd.exe when PATHEXT is missing. */
const DEFAULT_PATHEXT = ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC";

/**
 * Prevent "A program with the same name is placed in the writable directory of Agent". CMD first looks at the current directory when searching for external programs (does not depend on
 * NoDefaultCurrentDirectoryInExePath), and then in PATH order; try the original name and each extension of PATHEXT in each directory.
 * - The PATH entry must be a full path with a drive letter (`C:\…`). Relative entries, root relative entries (`\bin`) and drive letter relative entries (`C:bin`)
 *   Parsed by cmd.exe by execution directory (and its drive letter), which may be different from the parsing basis of this process; entries starting with `\\` or `//`
 *   (UNC, `\\?\`, `\\.\` device namespace, `\\localhost\C$` alias) There is no way to prove not pointing to a workspace without access to the network.
 *   These are directly rejected, which is consistent with "rejection when double slashes appear" in the command parameters.
 * - Directories to check: the current directory, and entries in PATH that are within the workspace or the current directory (for example, when starting from npm script
 *   `node_modules\.bin`, `.venv\Scripts` after activating venv). Writing workspace files in Edit mode is exempt from approval. The files in these directories
 *   A program with the same name can be written first and then executed with a read-only command, so as long as there is a candidate file in any directory, it will be rejected, regardless of its order in PATH.
 * - Candidate files are probed one by one with lstat, directories are not enumerated: case and 8.3 short names are matched by the file system according to the same rules as CMD,
 *   The cost also does not grow with directory size. The capability determines that the interface is synchronous, so only synchronous IO can be used here.
 */
function isExternalLookupSafe(
  token: string,
  lookupName: string,
  context: CmdReadonlyContext,
  host: CmdReadonlyHost,
): boolean {
  const workingDirectory = context.workingDirectory;
  if (!workingDirectory) return false;
  const pathEntries = splitPathEntries(readEnv(host.env, "PATH"));
  if (!pathEntries.every(isDriveQualifiedPathEntry)) return false;

  const writableRoots = [workingDirectory, context.workspaceRoot]
    .filter((root): root is string => Boolean(root))
    .map((root) => canonicalDirectory(root) ?? resolve(root));
  const searchDirectories = [workingDirectory];
  for (const entry of pathEntries) {
    const directory = canonicalDirectory(entry);
    if (directory === undefined) continue;
    if (writableRoots.some((root) => isWithin(directory, root, host))) {
      searchDirectories.push(entry);
      continue;
    }
    // When the drive letter entry falls into the UNC/device namespace (mapped disk, pointing to shared junction) via realpath,
    // Text comparison cannot prove that it does not point back to the workspace (such as \\localhost\C$), so it will be rejected.
    if (/^[\\/]{2}/.test(directory)) return false;
  }
  const candidates = executableCandidates(token, lookupName, readEnv(host.env, "PATHEXT"));
  return !searchDirectories.some((directory) =>
    candidates.some((name) => isExistingNonDirectory(join(directory, name))),
  );
}

function executableCandidates(
  token: string,
  lookupName: string,
  pathext: string | undefined,
): string[] {
  const extensions = (pathext || DEFAULT_PATHEXT)
    .split(";")
    .map((extension) => extension.trim().toLowerCase())
    .filter((extension) => extension.startsWith("."));
  const lowerToken = token.toLowerCase();
  return [
    ...new Set([
      lookupName,
      lowerToken,
      ...extensions.map((extension) => `${lookupName}${extension}`),
      ...extensions.map((extension) => `${lowerToken}${extension}`),
    ]),
  ];
}

function isExistingNonDirectory(path: string): boolean {
  try {
    return !lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

const WINDOWS_DRIVE_PATH = /^[A-Za-z]:[\\/]/;

/** Windows PATH entries accepted by this policy: only full paths with drive letters (`C:\…`), UNC and `\\?\`, `\\.\` prefixes are not accepted. */
export function isDriveQualifiedWindowsPathEntry(entry: string): boolean {
  return WINDOWS_DRIVE_PATH.test(entry);
}

function isDriveQualifiedPathEntry(entry: string): boolean {
  if (isDriveQualifiedWindowsPathEntry(entry)) return true;
  // Only the test will reach this point in a non-Windows process (the host is simulated as win32, and the directory is on the POSIX file system): it is processed according to the native absolute path.
  return process.platform !== "win32" && entry.startsWith("/") && !entry.startsWith("//");
}

function splitPathEntries(pathValue: string | undefined): string[] {
  if (!pathValue) return [];
  return pathValue
    .split(";")
    .map((entry) => entry.trim().replaceAll('"', ""))
    .filter((entry) => entry.length > 0);
}

/** Parse symbolic links / junction and short names; return undefined if the directory does not exist (there is no executable file in it). */
function canonicalDirectory(path: string): string | undefined {
  try {
    return realpathSync.native(resolve(path));
  } catch {
    return undefined;
  }
}

function isWithin(path: string, root: string, host: CmdReadonlyHost): boolean {
  const fold = (value: string) => (host.platform === "win32" ? value.toLowerCase() : value);
  const relation = relative(fold(root), fold(path));
  return relation === "" || (!relation.startsWith("..") && !isAbsolute(relation));
}

function readEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const lowerKey = key.toLowerCase();
  const actualKey = Object.keys(env).find((candidate) => candidate.toLowerCase() === lowerKey);
  return actualKey ? env[actualKey] : undefined;
}
