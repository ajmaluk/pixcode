import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SOURCE_SERVER_REMOTE_RELEASE_TARGETS,
  beginSourceServerRemoteReleaseGeneration,
  collectSourceServerRemoteReleaseArchives,
} from "./remoteAssetRelease.js";

async function run(
  command: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  await new Promise<void>((resolvePromise, rejectPromise) => {
    // Bug reason: on Windows, pnpm only exists as .cmd/.ps1 shims, which Node cannot resolve without a shell,
    // causing spawn("pnpm") to ENOENT and e2e onPrepare's automatic prepare:remote-assets to fail fatally.
    // Consistent with wdio.conf.ts runPnpmWorkspaceCommand, use a shell only on Windows to resolve shims;
    // current arguments contain no spaces and need no extra escaping.
    const child = spawn(command, [...args], {
      cwd,
      env,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.once("error", rejectPromise);
    child.once("exit", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${command} ${args.join(" ")} exited with code ${code}`));
    });
  });
}

async function main(): Promise<void> {
  const linuxOnly = process.argv.slice(2).includes("--linux");
  // Passed when E2E onPrepare already built the agent bundle in this run: all targets reuse it instead of building a second time.
  const callerBuiltAgent = process.argv.slice(2).includes("--skip-agent-build");
  const targets = linuxOnly
    ? SOURCE_SERVER_REMOTE_RELEASE_TARGETS.filter((target) => target.startsWith("linux-"))
    : SOURCE_SERVER_REMOTE_RELEASE_TARGETS;
  const env = { ...process.env };
  if (linuxOnly) {
    // Linux dev entrypoint shares the `production` default with dev:desktop so remote model config does not fall back to test.
    // The original all-platform entrypoint continues using the generic builder's environment selection rules.
    const pixcodeEnv = env.PIXCODE_ENV?.trim().toLowerCase() || "production";
    if (pixcodeEnv !== "test" && pixcodeEnv !== "production") {
      throw new Error(`Invalid PIXCODE_ENV for prepare:remote-assets:linux: ${pixcodeEnv}`);
    }
    env.PIXCODE_ENV = pixcodeEnv;
  }
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const repoRoot = resolve(packageRoot, "../..");
  const { version } = JSON.parse(await readFile(join(repoRoot, "package.json"), "utf8")) as {
    version: string;
  };
  const versionReleaseDir = join(repoRoot, "packages/desktop/mock-cdn/releases", version);
  await beginSourceServerRemoteReleaseGeneration({ versionReleaseDir });
  await run("pnpm", ["--filter", "@pixcode/server-cli", "build"], repoRoot, env);
  for (const [index, target] of targets.entries()) {
    await run(
      "pnpm",
      [
        "--filter",
        "@pixcode/server-cli",
        "exec",
        "tsx",
        "src/packaging/stageCli.ts",
        "--target",
        target,
        ...(linuxOnly ? ["--skip-component-archives"] : []),
        ...(index === 0 && !callerBuiltAgent ? [] : ["--skip-agent-build"]),
      ],
      repoRoot,
      env,
    );
  }
  const collected = await collectSourceServerRemoteReleaseArchives({
    distReleaseDir: join(packageRoot, "dist-release"),
    versionReleaseDir,
    version,
    targets,
  });
  for (const path of collected) console.log(`[source-server-release] ${path}`);
}

await main();
