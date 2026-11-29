import { readFileSync, readdirSync } from "node:fs";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  findE2EBashOutputPath,
  E2E_RUNTIME_RELATIVE_ROOT,
  E2E_RUNTIME_ROOT_REPLAY_TOKEN,
  createE2EReplayFixtureVariables,
  isE2EHomeDirName,
  isIsolatedE2EHomeDir,
  resolveE2EHomeDir,
  resolveE2EStorageRoot,
  resolveE2ERuntimePath,
  resolveE2ERuntimeRoot,
  resolveE2EShellPath,
  resolveE2EToolPath,
} from "./e2e/helpers/e2e-runtime-paths.js";

const DESKTOP_TEST_DIR = import.meta.dirname;
const E2E_DIR = join(DESKTOP_TEST_DIR, "e2e");
const SOURCE_EXTENSIONS = new Set([".js", ".json", ".mjs", ".ts", ".tsx"]);
// This guard restricts "Desktop E2E's own runtime files must not be located in the local system /tmp".
// The tested object of R3A-BLD-09 happens to be /tmp (8MB noexec tmpfs) of the remote host, and the use case must assert
// There is no pixcode-server residue in the remote mount attribute and /tmp after installation. /tmp here is not the local runtime path.
// New exemptions must be explicitly registered and justified like this to avoid overall wards being relaxed.
const REMOTE_TMP_ASSERTION_SOURCES = new Set([
  // Use case conversion will move the files; the exact path exemption must be updated with the migration, and only the scenarios listed below are still allowed.
  "conversation-session/remote/installation/conversation-session-r3-install-environment.test.ts",
  // The numeric UID of HOME/workdir is located in the Docker container under test; not the runtime file on the Desktop host.
  "conversation-session/remote/connection/conversation-session-r3-docker-transport.test.ts",
  // Reason for fix: The following use case did not register a save when merged on 10-27/11-03, and the guard failed on staging.
  // /tmp in the tested SSH/Docker container: private tmp mount, probe fixture, sampling/kill log, authentication count and installation package.
  "conversation-session/remote/installation/conversation-session-r3-daemon-service-fallback.test.ts",
  "conversation-session/remote/installation/conversation-session-ssh-probe-validation.test.ts",
  "conversation-session/remote/installation/conversation-session-ssh-remote-daemon-starting-reuse.test.ts",
  "conversation-session/remote/installation/conversation-session-ssh-remote-install-killed.test.ts",
  "conversation-session/remote/installation/conversation-session-ssh-remote-legacy-install-handoff.test.ts",
  "helpers/remote-restart-stale-daemon.ts",
  // The native Unix socket requires a short absolute path (sun_path has an upper limit of about 104 characters), which will be too long if placed in the isolation HOME;
  // The file is only the listening address and does not carry the E2E runtime status. It will be deleted when the use case is completed.
  "conversation-session/remote/installation/conversation-session-r3-docker-daemon-unavailable.test.ts",
]);
// Only match the system /tmp as the starting point of the absolute path: it cannot be preceded by path characters, and it cannot be followed by word characters.
// Reason for the defect: Previously, includes("/tmp") substring matching was used to replace the private staging directory of the remote source.
// "$HOME/.pixcode/tmp/prompt-attachments" is also treated as system /tmp (R3 attachments use case is falsely reported).
const SYSTEM_TMP_PATH_PATTERN = /(?<![\w.\-~}$])\/tmp(?![\w-])/u;

describe("Desktop E2E runtime paths", () => {
  it("keeps runtime files below the isolated Agent execution workspace", () => {
    const e2eHomeDir = resolve("root", "isolated-e2e-home");

    expect(resolveE2ERuntimeRoot(e2eHomeDir)).toBe(
      join(e2eHomeDir, "PixCodeProject", ".pixcode-e2e"),
    );
    expect(resolveE2ERuntimePath("bg25", "release-child-bash")).toBe(
      join(resolveE2ERuntimeRoot(), "bg25", "release-child-bash"),
    );
  });

  it("uses portable absolute tool paths and workspace-relative shell paths", () => {
    expect(resolveE2EToolPath("bg25", "continued-work.txt")).toBe(
      resolveE2ERuntimePath("bg25", "continued-work.txt").replaceAll("\\", "/"),
    );
    expect(resolveE2EShellPath("bg25", "release-child-bash")).toBe(
      ".pixcode-e2e/bg25/release-child-bash",
    );
    expect(E2E_RUNTIME_RELATIVE_ROOT).toBe(".pixcode-e2e");
    expect(E2E_RUNTIME_ROOT_REPLAY_TOKEN).toBe("{{e2eRuntimeRoot}}");
    expect(createE2EReplayFixtureVariables(resolve("root", "fixture-home"))).toEqual({
      e2eRuntimeRoot: resolveE2ERuntimeRoot(resolve("root", "fixture-home")).replaceAll("\\", "/"),
    });
  });

  it("uses the existing E2E HOME precedence", () => {
    expect(
      resolveE2EHomeDir({
        cwd: resolve("root", "desktop"),
        env: { PIXCODE_DATA_BASE_DIR: resolve("root", "data-base") },
      }),
    ).toBe(resolve("root", "data-base"));
    expect(
      resolveE2EHomeDir({
        cwd: resolve("root", "desktop"),
        env: {
          PIXCODE_DATA_BASE_DIR: resolve("root", "data-base"),
          PIXCODE_E2E_HOME_DIR: resolve("root", "explicit-home"),
        },
      }),
    ).toBe(resolve("root", "explicit-home"));
  });

  it("keeps the E2E CLI storage under the legacy .pixcode directory", () => {
    const homeDir = resolve("root", "isolated-e2e-home");

    expect(resolveE2EStorageRoot(homeDir)).toBe(join(homeDir, ".pixcode"));
  });

  it("accepts only runner-isolated E2E HOME directories for fixture-writing guards", () => {
    expect(isIsolatedE2EHomeDir(resolve("repo", "desktop", ".e2e-home"))).toBe(true);
    expect(isIsolatedE2EHomeDir(resolve("repo", "desktop", ".e2e-home-run1"))).toBe(true);
    expect(isIsolatedE2EHomeDir(resolve("repo", "desktop", ".e2e-home-run1-shard-2"))).toBe(true);
    // When the explicit root directory name contains .e2e-home, sharded subdirectories are also allowed.
    expect(isIsolatedE2EHomeDir(resolve("srv", ".e2e-home", "run1", "shard-1-of-2"))).toBe(true);
    // The explicit root directory name without .e2e-home cannot be distinguished from the real directory, and the guard will reject it conservatively.
    expect(isIsolatedE2EHomeDir(resolve("srv", "e2e-root", "run1", "shard-1-of-2"))).toBe(false);
    expect(isIsolatedE2EHomeDir(resolve("Users", "dev"))).toBe(false);
    expect(isIsolatedE2EHomeDir(undefined)).toBe(false);
    expect(isIsolatedE2EHomeDir("  ")).toBe(false);
    // Directories with the same prefix but not runner layout (mismatched backup directories, etc.) cannot be used as isolation HOME.
    expect(isIsolatedE2EHomeDir(resolve("repo", "desktop", ".e2e-homebackup"))).toBe(false);
  });

  it("matches only the exact .e2e-home name or a dash-suffixed run directory", () => {
    expect(isE2EHomeDirName(".e2e-home")).toBe(true);
    expect(isE2EHomeDirName(".e2e-home-run1")).toBe(true);
    expect(isE2EHomeDirName(".e2e-homebackup")).toBe(false);
    expect(isE2EHomeDirName(".e2e-home2")).toBe(false);
    expect(isE2EHomeDirName("e2e-home")).toBe(false);
  });

  it("does not allow raw system /tmp paths in Desktop E2E runtime sources", () => {
    const offenders = collectSourceFiles(E2E_DIR)
      .filter((path) => SYSTEM_TMP_PATH_PATTERN.test(readFileSync(path, "utf-8")))
      .map((path) => relative(E2E_DIR, path).replaceAll("\\", "/"))
      .filter((path) => !REMOTE_TMP_ASSERTION_SOURCES.has(path));

    expect(offenders).toEqual([]);
  });
});

function collectSourceFiles(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      return collectSourceFiles(path);
    }
    const extension = entry.name.slice(entry.name.lastIndexOf("."));
    return SOURCE_EXTENSIONS.has(extension) ? [path] : [];
  });
}

it("Bash output lookup isolating by session/tool, distinguishing cleanup completion from multiple actual files", async () => {
  const root = await mkdtemp(join(tmpdir(), "e2e-output-path-"));
  const storageRoot = join(root, "storage");
  const sessionId = "session_current";
  const toolCallId = "tool_current";
  const create = async (dir: string, session = sessionId) => {
    const path = join(root, dir, session, `${toolCallId}-stdout.log`);
    await mkdir(join(root, dir, session), { recursive: true });
    await writeFile(path, "output");
    return path;
  };
  try {
    await create("pixcode-bash-other", "session_other");
    const options = { tempRoot: root, storageRoot };
    expect(await findE2EBashOutputPath(sessionId, toolCallId, options)).toBeNull();
    const path = await create("pixcode-bash-current");
    expect(await findE2EBashOutputPath(sessionId, toolCallId, options)).toBe(path);
    await create("pixcode-bash-duplicate");
    await expect(findE2EBashOutputPath(sessionId, toolCallId, options)).rejects.toThrow(
      "no unique actual output file",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
