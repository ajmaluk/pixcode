import { join, posix, resolve } from "node:path";
import { readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";

export const E2E_RUNTIME_RELATIVE_ROOT = ".pixcode-e2e";
export const E2E_RUNTIME_ROOT_REPLAY_TOKEN = "{{e2eRuntimeRoot}}";
const E2E_AGENT_WORKSPACE_NAME = "PixCodeProject";

interface ResolveE2EHomeDirOptions {
  cwd?: string;
  env?: Record<string, string | undefined>;
}

export function resolveE2EHomeDir({
  cwd = process.cwd(),
  env = process.env,
}: ResolveE2EHomeDirOptions = {}): string {
  const configuredHome =
    env.PIXCODE_E2E_HOME_DIR?.trim() ||
    env.PIXCODE_DATA_BASE_DIR?.trim() ||
    env.PIXCODE_DESKTOP_HOME_DIR?.trim();
  return resolve(cwd, configuredHome || ".e2e-home");
}

/**
 * Determine whether the HOME is an isolated E2E HOME allocated by the runner, which can be used as a security guard for cases that directly rewrite the disk fixture.
 * Bug root cause: The old guard only checks whether basename starts with `.e2e-home-`; directly run wdio's default `.e2e-home`
 * Rejected by mistake. Change any path segment to satisfy `isE2EHomeDirName`: overwrite `.e2e-home`, `.e2e-home-<runId>[-shard-N]`,
 * and an explicit PIXCODE_E2E_HOME_DIR shard subdirectory with `.e2e-home` in the root directory name.
 * An explicit HOME without `.e2e-home` in the root directory name cannot be distinguished from the real directory and is conservatively rejected; cases that need to rewrite the fixture should use the root with this prefix.
 */
export function isIsolatedE2EHomeDir(home: string | undefined): home is string {
  if (!home?.trim()) return false;
  return resolve(home).split(/[\\/]/u).some(isE2EHomeDirName);
}

/**
 * The runner's isolated HOME directory name has only two layouts: `.e2e-home` and `.e2e-home-<runId>[-shard-N]`.
 * Reason for repair: The naked prefix `.e2e-home` will allow mismatched directories such as `.e2e-homebackup` and `.e2e-home2`.
 * Destructive fixture steps continue execution rather than failing early; therefore only exact names or `-` separated suffixes are accepted.
 */
export function isE2EHomeDirName(name: string): boolean {
  return /^\.e2e-home(?:-|$)/u.test(name);
}

export function resolveE2EStorageRoot(e2eHomeDir = resolveE2EHomeDir()): string {
  // Bug root cause: The path helper that is still relied upon by the E2E use case was deleted when the storage profile was rolled back.
  // E2E continues to isolate HOME, but the CLI root uses the history directory .pixcode and no longer distinguishes between dev/stable profiles.
  return join(e2eHomeDir, ".pixcode");
}

export function resolveE2ERuntimeRoot(e2eHomeDir = resolveE2EHomeDir()): string {
  // Bug root cause: The actual cwd of conversation E2E's Agent is under the isolation HOME
  // PixCodeProject instead of conversation backing workspace. If Node writes the latter,
  // Bash's relative path will never wait for the same file, and shell path differences will be superimposed on Windows.
  return join(e2eHomeDir, E2E_AGENT_WORKSPACE_NAME, E2E_RUNTIME_RELATIVE_ROOT);
}

export function resolveE2ERuntimePath(...segments: string[]): string {
  return join(resolveE2ERuntimeRoot(), ...segments);
}

export function resolveE2EToolPath(...segments: string[]): string {
  // Bug root cause: Windows Node and Git Bash will resolve the bare POSIX temporary root into different directories.
  // Tool parameters retain absolute paths, but are unified into the forward slash format also accepted by the Windows File API.
  // Make the JSON replay fixture unnecessary to guess drive letter escaping or Git Bash mount.
  return resolveE2ERuntimePath(...segments).replaceAll("\\", "/");
}

export function resolveE2EShellPath(...segments: string[]): string {
  return posix.join(E2E_RUNTIME_RELATIVE_ROOT, ...segments);
}

export function createE2EReplayFixtureVariables(
  e2eHomeDir = resolveE2EHomeDir(),
): Readonly<Record<string, string>> {
  return {
    e2eRuntimeRoot: resolveE2ERuntimeRoot(e2eHomeDir).replaceAll("\\", "/"),
  };
}

/** No tool_result while front Bash is still running; find unique output by real session/tool, can't pin the old HOME root. */
export async function findE2EBashOutputPath(
  sessionId: string,
  toolCallId: string,
  {
    tempRoot = tmpdir(),
    storageRoot = resolveE2EStorageRoot(),
  }: { tempRoot?: string; storageRoot?: string } = {},
): Promise<string | null> {
  const directories = (await readdir(tempRoot, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("pixcode-bash-"))
    .map((entry) => join(tempRoot, entry.name));
  const candidates = [...directories, join(storageRoot, "cli", "exec")].map((root) =>
    join(root, sessionId, `${toolCallId}-stdout.log`),
  );
  const existing = (
    await Promise.all(
      candidates.map(async (path) => {
        try {
          return (await stat(path)).isFile() ? path : null;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
          throw error;
        }
      }),
    )
  ).filter((path): path is string => path !== null);
  if (existing.length > 1)
    throw new Error(
      `Bash has no unique actual output file: ${sessionId}/${toolCallId}; ${JSON.stringify(existing)}`,
    );
  return existing[0] ?? null;
}
