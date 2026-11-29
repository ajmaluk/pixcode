#!/usr/bin/env node

import process from "node:process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { runCommand } from "./spawn-command.mjs";
import { clearHoistedPatchedDependencyTargets } from "./bootstrap-patched-dependencies.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(scriptDir, "..");
const gitCommand = "git";
const withRemoteAssets = process.argv.includes("--with-remote");

function prependPathEntries(pathValue, entries) {
  const currentEntries = pathValue ? pathValue.split(delimiter) : [];
  return [...entries, ...currentEntries].join(delimiter);
}

function resolvePinnedNodeBin() {
  if (process.platform === "win32") {
    return undefined;
  }

  const miseConfigPath = resolve(rootDir, "mise.toml");
  if (!existsSync(miseConfigPath)) {
    return undefined;
  }

  const miseConfig = readFileSync(miseConfigPath, "utf8");
  const match = miseConfig.match(/^\s*node\s*=\s*"([^"]+)"/m);
  const version = match?.[1]?.trim();
  if (!version) {
    return undefined;
  }

  const nvmNodeBin = join(homedir(), ".nvm", "versions", "node", `v${version}`, "bin");
  return existsSync(nvmNodeBin) ? nvmNodeBin : undefined;
}

function resolveUserPnpmBin() {
  if (process.platform === "win32") {
    return undefined;
  }

  const pnpmBin = join(homedir(), "Library", "pnpm");
  return existsSync(join(pnpmBin, "pnpm")) ? pnpmBin : undefined;
}

function resolvePnpmCommand() {
  if (!withRemoteAssets) {
    return process.platform === "win32" ? "pnpm.cmd" : "pnpm";
  }

  const userPnpmBin = resolveUserPnpmBin();
  if (userPnpmBin) {
    return join(userPnpmBin, process.platform === "win32" ? "pnpm.cmd" : "pnpm");
  }

  return process.platform === "win32" ? "pnpm.cmd" : "pnpm";
}

function resolveBootstrapWithRemoteEnv(baseEnv = process.env) {
  if (!withRemoteAssets) {
    return {};
  }

  // Fix reason: dev:desktop uses production accounts by default; if remote builds fall back to
  // the generic test default, production credentials are sent to the test model endpoint and return 401.
  // Select the environment once at the entry point and pass it to all build subprocesses.
  const pixcodeEnv = baseEnv.PIXCODE_ENV?.trim().toLowerCase() || "production";
  if (pixcodeEnv !== "test" && pixcodeEnv !== "production") {
    throw new Error(`Invalid PIXCODE_ENV for bootstrap:with-remote: ${pixcodeEnv}`);
  }

  const pathEntries = [resolvePinnedNodeBin(), resolveUserPnpmBin()].filter(Boolean);

  return {
    PIXCODE_ENV: pixcodeEnv,
    // bootstrap:with-remote is a manual remote-asset initialization entry; in non-TTY environments
    // such as automation, pnpm install may prompt to confirm purging node_modules.
    // Disable confirmation only at this entry without changing CI/production build commands.
    HUSKY: "0",
    PNPM_CONFIG_CONFIRM_MODULES_PURGE: "false",
    npm_config_confirm_modules_purge: "false",
    // remote assets and bootstrap build trigger heavy workspace builds in the same run.
    // Cap concurrency only in bootstrap:with-remote subprocesses without altering global build/build:bootstrap semantics.
    PNPM_CONFIG_WORKSPACE_CONCURRENCY: "1",
    PIXCODE_BOOTSTRAP_WITH_REMOTE: "1",
    ...(pathEntries.length > 0
      ? {
          PATH: prependPathEntries(baseEnv.PATH, pathEntries),
        }
      : {}),
  };
}

const bootstrapWithRemoteEnv = resolveBootstrapWithRemoteEnv();
const pnpmCommand = resolvePnpmCommand();

function runGit(args) {
  runCommand(gitCommand, args, {
    cwd: rootDir,
    env: process.env,
  });
}

function runPnpm(args, options = {}) {
  runCommand(pnpmCommand, args, {
    cwd: rootDir,
    env: {
      ...process.env,
      ...bootstrapWithRemoteEnv,
      ...options.env,
    },
  });
}

function runBootstrapServerBuild() {
  const serverDir = resolve(rootDir, "packages/server");

  // Previously, the final build of bootstrap:with-remote reused build:bootstrap, causing @pixcode/server build
  // to nest another `pnpm run build:remote`; on low-memory local machines tsx/esbuild subprocesses easily hang or get killed.
  // We also cannot skip building just because dist files exist: version often stays unchanged during dev, and stale
  // entry-http or remote bundles would leave local/remote running an old protocol. Keep this low-memory optimization
  // by invoking the equivalent entry directly here, leaving CI and production build scripts unchanged.
  runCommand(process.execPath, [resolve(rootDir, "node_modules/tsup/dist/cli-default.js")], {
    cwd: serverDir,
    env: {
      ...process.env,
      ...bootstrapWithRemoteEnv,
    },
  });
  runCommand(
    process.execPath,
    [resolve(rootDir, "node_modules/tsx/dist/cli.mjs"), "build-remote.ts"],
    {
      cwd: serverDir,
      env: {
        ...process.env,
        ...bootstrapWithRemoteEnv,
      },
    },
  );
}

function runBootstrapE2eReportBuild() {
  const e2eReportDir = resolve(rootDir, "packages/e2e-report");
  // Bugfix: the final build of bootstrap:with-remote must not nest `pnpm build:node`.
  // In low-memory environments, pnpm shim + tsc can be SIGKILLed; invoke the equivalent entry directly only in the bootstrap runner.
  runCommand(
    process.execPath,
    [resolve(rootDir, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.json"],
    {
      cwd: e2eReportDir,
      env: {
        ...process.env,
        ...bootstrapWithRemoteEnv,
      },
    },
  );
  runCommand(process.execPath, [resolve(rootDir, "node_modules/vite/bin/vite.js"), "build"], {
    cwd: e2eReportDir,
    env: {
      ...process.env,
      ...bootstrapWithRemoteEnv,
    },
  });
}

function runBootstrapStreamAnimateBuild() {
  const streamAnimateDir = resolve(rootDir, "packages/stream-animate");
  // Bugfix: during the serial final build of bootstrap:with-remote, running stream-animate's tsc via pnpm
  // can still hit the shim and get SIGKILLed; invoke the equivalent entry directly only in the bootstrap runner.
  runCommand(
    process.execPath,
    [resolve(rootDir, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.server.json"],
    {
      cwd: streamAnimateDir,
      env: {
        ...process.env,
        ...bootstrapWithRemoteEnv,
      },
    },
  );
  runCommand(process.execPath, [resolve(rootDir, "node_modules/vite/bin/vite.js"), "build"], {
    cwd: streamAnimateDir,
    env: {
      ...process.env,
      ...bootstrapWithRemoteEnv,
    },
  });
}

function runBootstrapDesktopBuild() {
  const desktopDir = resolve(rootDir, "packages/desktop");
  // bootstrap:with-remote aims to finish initializing remote assets and the local runtime.
  // Triggering the desktop app bundle would enter the production tsup/vite path and get SIGKILLed in low-memory local environments.
  // Keep only build metadata generation in the bootstrap runner; production/CI build:no-runtime-assets keeps its original semantics.
  runCommand(process.execPath, ["scripts/build-metadata.mjs"], {
    cwd: desktopDir,
    env: {
      ...process.env,
      ...bootstrapWithRemoteEnv,
    },
  });
  console.log("[bootstrap:with-remote] skip desktop app bundle build; runtime assets are prepared");
}

function runBootstrapWithRemoteBuild() {
  for (const filter of ["@pixcode/rpc", "@pixcode/web", "@pixcode/formal-proof"]) {
    // `pnpm -r` would concurrently spawn multiple Vite/esbuild/tsup processes during the final build stage of bootstrap:with-remote.
    // Remote assets already hit a memory peak, so serialize package builds explicitly here without changing build:bootstrap/CI commands.
    runPnpm(["--filter", filter, "build"]);
  }
  runBootstrapE2eReportBuild();
  runBootstrapStreamAnimateBuild();
  runBootstrapServerBuild();
  runBootstrapDesktopBuild();
}

runGit(["submodule", "update", "--init", "--recursive", "apps/pixcode-cli"]);

const clearedPatchedDependencies = await clearHoistedPatchedDependencyTargets({
  rootDir,
  packageJsonPath: resolve(rootDir, "package.json"),
});
if (clearedPatchedDependencies.length > 0) {
  console.log(
    `[bootstrap] refreshed hoisted patched dependencies: ${clearedPatchedDependencies.join(", ")}`,
  );
}

runPnpm(withRemoteAssets ? ["install", "--config.confirmModulesPurge=false"] : ["install"]);

// Desktop runtime entry only prepares local assets; Source Server archive is handled by the explicit remote entry below.
runPnpm(["prepare:desktop-runtime"]);

if (withRemoteAssets) {
  runBootstrapWithRemoteBuild();
  // Bug cause: R3 first-time installation only consumes the Source Server archive, while the old bootstrap only generated
  // legacy manifest/components, causing dev mode to keep hitting stale gitignored dist-release files.
  // Run this after the final workspace build so the archive collects the latest build outputs from this run.
  runPnpm(["--filter", "@pixcode/server-cli", "stage:remote-assets"]);
} else {
  runPnpm(["run", "build:bootstrap"]);
}
