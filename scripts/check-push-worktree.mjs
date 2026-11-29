import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);

export async function checkPushWorktree(cwd = process.cwd(), env = process.env) {
  const git = async (...args) =>
    (await exec("git", args, { cwd, env, maxBuffer: 16 * 1024 * 1024 })).stdout.trim();
  // Even after retiring the App unit-test selector, we must ensure the checked contents match the pushed revision without auto-stashing or modifying the index.
  if (await git("status", "--porcelain=v1", "-z", "--untracked-files=all"))
    throw new Error(
      "Push worktree is not clean: commit or save staged, unstaged, and untracked changes first",
    );
  const head = await git("rev-parse", "HEAD");
  for (const line of (env.PIXCODE_PRE_PUSH_STDIN ?? "").split(/\r?\n/u).filter((s) => s.trim())) {
    const entry = line.trim().split(/\s+/u);
    if (
      entry.length !== 4 ||
      !/^[\da-f]{40,64}$/iu.test(entry[1]) ||
      !/^[\da-f]{40,64}$/iu.test(entry[3])
    )
      throw new Error("Invalid push ref input");
    if (/^0+$/u.test(entry[1])) continue;
    // Annotated tag SHAs point to tag objects; peel to the commit first so release tags pointing to HEAD are not rejected.
    const target = await git("rev-parse", "--verify", "--end-of-options", `${entry[1]}^{commit}`);
    if (target !== head) throw new Error("Push target is not the current HEAD");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await checkPushWorktree();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
