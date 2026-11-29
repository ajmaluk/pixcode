import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { DEFAULT_WORKSPACE } from "./desktop-app.js";

/**
 * Workspace Hook Trust audit entry fixture for managed worktrees (HK20, ZP-20261110-06).
 *
 * The source warehouse submits the v1 entry script, and then changes it to the unsubmitted v2 in the workspace: the source warehouse discovers v2, and the worktree checks out v1.
 * The declaration digest on both sides is different (D23, D24). Same as hook-trust-fixture, must be in the first agent
 * Before the process is cold started, reset it (wdio.conf.ts resetE2EHome), otherwise the SessionStart soft access control of the source warehouse task will not take effect.
 */

export const HOOK_TRUST_WORKTREE_ENTRY_LABEL = "hook-trust-worktree-entry";

const execGit = promisify(execFile);
const PIXCODE_DIR = join(DEFAULT_WORKSPACE, ".pixcode");
const CONFIG_RELATIVE_PATH = join(".pixcode", "config.json");
// The node entry with a relative path will be recognized as a direct entry script, and the content will participate in digest (D24).
const SCRIPT_RELATIVE_PATH = ".pixcode/hook-trust-worktree.mjs";

async function git(...args: string[]): Promise<void> {
  await execGit("git", args, { cwd: DEFAULT_WORKSPACE });
}

export async function installHookTrustWorktreeFixture(): Promise<void> {
  await mkdir(PIXCODE_DIR, { recursive: true });
  await writeFile(
    join(DEFAULT_WORKSPACE, CONFIG_RELATIVE_PATH),
    `${JSON.stringify(
      {
        hooks: {
          enabled: true,
          events: {
            SessionStart: [
              {
                matcher: "startup",
                hooks: [
                  {
                    type: "process",
                    command: "node",
                    args: [SCRIPT_RELATIVE_PATH, HOOK_TRUST_WORKTREE_ENTRY_LABEL],
                    enabled: true,
                    timeoutMs: 10000,
                  },
                ],
              },
            ],
          },
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  const scriptPath = join(DEFAULT_WORKSPACE, SCRIPT_RELATIVE_PATH);
  await writeFile(scriptPath, "// hook-trust-worktree v1\n", "utf8");
  await git("init", "-q", "-b", "main");
  await git("config", "user.email", "pixcode-e2e@example.invalid");
  await git("config", "user.name", "PixCode E2E");
  await git("add", CONFIG_RELATIVE_PATH, SCRIPT_RELATIVE_PATH);
  await git("commit", "-qm", "test: workspace hook v1");
  // Uncommitted v2 only exists in the source warehouse; the newly created worktree checks out the committed v1.
  await writeFile(scriptPath, "// hook-trust-worktree v2\n", "utf8");
}
