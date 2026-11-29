import { resolve } from "node:path";
import { git, run } from "./process.mjs";
import { checkPushWorktree } from "../check-push-worktree.mjs";

async function commit(root, ref) {
  try {
    return (await git(root, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]))
      .toString()
      .trim();
  } catch (error) {
    throw new Error(`Unable to resolve baseline or commit ${ref}: ${error.message}`, {
      cause: error,
    });
  }
}
async function isAncestor(root, ancestor, head) {
  const check = await run("git", ["merge-base", "--is-ancestor", ancestor, head], {
    cwd: root,
    allowFailure: true,
  });
  return check.code === 0;
}

// After rebase / force-push, the remote SHA is no longer an ancestor of HEAD; using it directly as the base
// would cause Vitest to find no common ancestor and fall back to selecting all tests. Falling back to the merge-base
// of both sides always gives the official selector a real fork point (at worst it selects extra staging-side additions
// compared to the strict push scope, never the entire suite).
async function emptyTreeBase(root) {
  const emptyTree = (await git(root, ["hash-object", "-t", "tree", "/dev/null"])).toString().trim();
  return (await git(root, ["commit-tree", emptyTree, "-m", "empty base"])).toString().trim();
}

async function mergeBaseOrEmpty(root, left, head) {
  const result = await run("git", ["merge-base", left, head], { cwd: root, allowFailure: true });
  return result.code === 0 ? result.stdout.toString().trim() : emptyTreeBase(root);
}

async function resolvePushBase(root, head, remote) {
  if (await isAncestor(root, remote, head)) {
    return remote;
  }

  return mergeBaseOrEmpty(root, remote, head);
}

async function firstPushBase(root, head) {
  // First push has no remote SHA. Prefer the integration branch when it
  // exists; a brand-new repository has none, so fall back to an empty-tree
  // commit, which marks every file changed and lets the caller skip the
  // full-suite selection instead of blocking the push.
  const staging = await run("git", ["rev-parse", "--verify", "origin/staging^{commit}"], {
    cwd: root,
    allowFailure: true,
  });
  if (staging.code === 0) {
    return mergeBaseOrEmpty(root, staging.stdout.toString().trim(), head);
  }
  return emptyTreeBase(root);
}

/** Only resolves the comparison baseline; changed files and affected tests are all selected by Vitest itself. */
export async function resolveScope(root, options = {}, env = process.env) {
  if (options.scope && !["worktree", "push"].includes(options.scope))
    throw new Error(`Unknown scope: ${options.scope}`);
  const explicit = options.base ?? env.PIXCODE_AFFECTED_TEST_BASE ?? env.PIXCODE_PRE_PUSH_BASE;
  if (options.files && (options.scope === "push" || explicit))
    throw new Error("--files cannot be mixed with push or --base");
  if (options.files)
    return { files: [...new Set(options.files.map((file) => resolve(root, file)))], bases: [true] };
  if (options.scope !== "push") return { bases: [explicit ? await commit(root, explicit) : true] };

  await checkPushWorktree(root, env);
  const head = await commit(root, "HEAD");
  const entries = (env.PIXCODE_PRE_PUSH_STDIN ?? "")
    .trim()
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => line.split(/\s+/u));
  const bases = [];
  if (entries.length) {
    for (const entry of entries) {
      if (/^0+$/u.test(entry[1])) continue;
      // The hook used to pass the remote SHA directly, overriding explicit baseline variables; validate the target and prefer the caller-specified baseline.
      bases.push(
        explicit
          ? await commit(root, explicit)
          : /^0+$/u.test(entry[3])
            ? await firstPushBase(root, head)
            : await resolvePushBase(root, head, await commit(root, entry[3])),
      );
    }
    return { bases: [...new Set(bases)], deletedOnly: !bases.length };
  }
  if (explicit) return { bases: [await commit(root, explicit)] };
  const upstream = await run("git", ["rev-parse", "--verify", "@{upstream}^{commit}"], {
    cwd: root,
    allowFailure: true,
  });
  return {
    bases: [
      upstream.code === 0
        ? await resolvePushBase(root, head, upstream.stdout.toString().trim())
        : await firstPushBase(root, head),
    ],
  };
}
