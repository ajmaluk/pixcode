#!/usr/bin/env node
// Pre-work baseline freshness check — fails immediately if the current branch is behind its own remote
// or (when not on a feature branch) behind origin/main beyond the threshold, preventing analysis, tests,
// or fixes on an outdated architecture for issues that no longer exist.
//
// Background: local pixcode-cua was once 140 commits behind origin/main (local Skill was still 558 lines while
// main had converged to 128 lines), and an integration branch was once 29 commits behind its own remote,
// both leading to work on stale baselines. Run this script before starting any session (use its Python equivalent in pixcode-cua).
//
// Rules:
//   1) Behind its own remote tracking branch (by any count) -> fail: run `git merge --ff-only <upstream>` first.
//   2) ahead==0 and behind origin/main beyond threshold -> fail: local main-like branch is purely stale.
//   3) ahead>0 (feature/MR branch) and behind origin/main beyond threshold -> warn without failing: divergence is normal,
//      but print the numbers so you can decide whether to rebase (do not blindly rebase when there are unmerged draft changes).
//
// Usage: node scripts/check-workspace-freshness.mjs [--max-behind-main 50] [--no-fetch]

import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";

const execFile = promisify(execFileCallback);
const args = process.argv.slice(2);
const maxBehindMainIndex = args.indexOf("--max-behind-main");
const maxBehindMain = maxBehindMainIndex >= 0 ? Number(args[maxBehindMainIndex + 1]) : 50;
if (!Number.isInteger(maxBehindMain) || maxBehindMain < 0) {
  console.error("[freshness] --max-behind-main requires a non-negative integer");
  process.exit(2);
}
const doFetch = !args.includes("--no-fetch");

async function git(...gitArgs) {
  const { stdout } = await execFile("git", gitArgs, { encoding: "utf8" });
  return stdout.trim();
}

if (doFetch) {
  await git("fetch", "origin", "--prune");
}

const branch = await git("rev-parse", "--abbrev-ref", "HEAD");
let upstream = null;
try {
  upstream = await git("rev-parse", "--abbrev-ref", "@{upstream}");
} catch {
  console.warn(
    `[freshness] ${branch} has no remote tracking branch; skipping behind-remote check (did you forget push -u?)`,
  );
}

const failures = [];
if (upstream) {
  const behindRemote = Number(await git("rev-list", "--count", `HEAD..${upstream}`));
  if (behindRemote > 0) {
    failures.push(
      `${branch} is ${behindRemote} commit(s) behind ${upstream}: run \`git merge --ff-only ${upstream}\` first`,
    );
  }
}

let mainReport = "";
try {
  await git("rev-parse", "--verify", "origin/main^{commit}");
  const aheadMain = Number(await git("rev-list", "--count", `origin/main..HEAD`));
  const behindMain = Number(await git("rev-list", "--count", `HEAD..origin/main`));
  mainReport = `vs origin/main: ahead ${aheadMain} / behind ${behindMain} (threshold ${maxBehindMain})`;
  if (behindMain > maxBehindMain) {
    const message = `${behindMain} commit(s) behind origin/main, exceeding threshold ${maxBehindMain}`;
    if (aheadMain === 0) {
      failures.push(`${message}: run \`git merge --ff-only origin/main\` or recreate the branch`);
    } else {
      console.warn(
        `[freshness] Warning: ${message}. This is a feature/MR branch (ahead ${aheadMain}), ` +
          `so divergence is expected; check the MR status before aligning with main (do not blindly rebase a frozen Draft MR).`,
      );
    }
  }
} catch {
  console.warn("[freshness] Repository has no origin/main; skipping main distance check.");
}

if (failures.length > 0) {
  console.error(
    `[freshness] Baseline is stale; refusing to start work on an outdated architecture (current branch: ${branch}):`,
  );
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(
  `[freshness] Baseline is fresh: ${branch}${upstream ? ` (synced with ${upstream})` : ""}${
    mainReport ? `, ${mainReport}` : ""
  }`,
);
