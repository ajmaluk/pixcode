import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { test } from "node:test";
import { patchNodePtyPrebuilds } from "./pixcode-distribution/assets.mjs";
import { installScriptSource } from "./pixcode-distribution/installer.mjs";

const exec = promisify(execFile);
const runnerSource = new URL("./pixcode-distribution/runner.mjs", import.meta.url);

async function fixture(t) {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "pixcode-distribution-")));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = join(directory, "pixcode");
  for (const name of ["bin", "agent/provider", "web", "server"]) {
    await mkdir(join(root, name), { recursive: true });
  }
  await cp(runnerSource, join(root, "bin/pixcode.mjs"));
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ name: "pixcode-runtime", type: "module", version: "1.2.3" }),
  );
  await writeFile(join(root, "agent/provider/pixcode-builtin.json"), "{}\n");
  await writeFile(join(root, "web/index.html"), "<!doctype html>\n");
  await writeFile(
    join(root, "agent/pixcode.cjs"),
    `
process.stdout.write(JSON.stringify({ argv: process.argv.slice(2), entry: process.argv[1], cwd: process.cwd() }));
process.exitCode = Number(process.env.FIXTURE_EXIT_CODE || 0);
`,
  );
  await writeFile(
    join(root, "server/entry-http.js"),
    `
import { writeFile } from 'node:fs/promises';
await writeFile(process.env.FIXTURE_WEB_RESULT, JSON.stringify({
  cwd: process.cwd(), port: process.env.PORT, host: process.env.PIXCODE_SERVER_HOST,
  workspace: process.env.PIXCODE_SERVER_WORKSPACE, staticRoot: process.env.PIXCODE_WEB_STATIC_ROOT,
  command: process.env.PIXCODE_AGENT_SERVER_COMMAND, args: JSON.parse(process.env.PIXCODE_AGENT_SERVER_ARGS_JSON),
  token: process.env.PIXCODE_SERVER_AUTH_TOKEN,
}));
process.on('SIGTERM', () => process.exit(0));
setInterval(() => {}, 1000);
`,
  );
  return { directory, root, runner: join(root, "bin/pixcode.mjs") };
}

test("default launch and CLI arguments reuse the Agent entry without starting Web", async (t) => {
  const { runner, root, directory } = await fixture(t);
  for (const args of [[], ["tui"], ["--prompt", "--web"], ["app-server", "--stdio"]]) {
    const result = await exec(process.execPath, [runner, ...args], { cwd: directory });
    assert.deepEqual(JSON.parse(result.stdout), {
      argv: args,
      entry: join(root, "agent/pixcode.cjs"),
      cwd: directory,
    });
  }
  await assert.rejects(
    exec(process.execPath, [runner], { env: { ...process.env, FIXTURE_EXIT_CODE: "17" } }),
    (error) => error.code === 17,
  );
});

test("help exposes Web mode and preserves CLI help; version uses the distribution", async (t) => {
  const { runner } = await fixture(t);
  assert.equal((await exec(process.execPath, [runner, "--version"])).stdout.trim(), "1.2.3");
  const help = (await exec(process.execPath, [runner, "--help"])).stdout;
  assert.match(help, /pixcode --web/);
  assert.match(help, /"argv":\["--help"\]/);
  const webHelp = (await exec(process.execPath, [runner, "--web", "--help"])).stdout;
  assert.match(webHelp, /--workspace/);
  assert.doesNotMatch(webHelp, /"argv"/);
  await assert.rejects(exec(process.execPath, [runner, "--web", "--unknown"]), /Unknown option/);
  await assert.rejects(
    exec(process.execPath, [runner, "--web", "--port", "NaN"]),
    /--port must be an integer/,
  );
});

test("Web startup errors preserve a failing exit code", async (t) => {
  const { runner, directory, root } = await fixture(t);
  await assert.rejects(
    exec(process.execPath, [
      runner,
      "--web",
      "--workspace",
      join(directory, "missing"),
      "--no-open",
    ]),
    /Unable to start Web server/,
  );
  await rm(join(root, "server/entry-http.js"));
  await assert.rejects(
    exec(process.execPath, [runner, "--web", "--no-open"]),
    /Missing runtime file/,
  );
});

test("Web mode passes its runtime configuration and terminates its child on shutdown", async (t) => {
  const { directory, runner, root } = await fixture(t);
  const resultPath = join(directory, "web-result.json");
  const child = spawn(
    process.execPath,
    [
      runner,
      "--web",
      "--workspace",
      directory,
      "--host",
      "127.0.0.1",
      "--port",
      "3041",
      "--no-open",
      "--no-token",
    ],
    {
      env: {
        ...process.env,
        FIXTURE_WEB_RESULT: resultPath,
        PIXCODE_SERVER_AUTH_TOKEN: "stale-token",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  t.after(() => {
    if (child.exitCode === null) child.kill();
  });
  let result;
  for (let attempt = 0; attempt < 100; attempt++) {
    result = await readFile(resultPath, "utf8")
      .then(JSON.parse)
      .catch(() => undefined);
    if (result) break;
    await setTimeout(20);
  }
  assert.deepEqual(result, {
    cwd: directory,
    port: "3041",
    host: "127.0.0.1",
    workspace: directory,
    staticRoot: join(root, "web"),
    command: process.execPath,
    args: [join(root, "agent/pixcode.cjs"), "app-server", "--stdio"],
    token: "",
  });
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  assert.deepEqual(await exited, [0, null]);
});

test("installer creates pixcode and the installed command defaults to CLI", async (t) => {
  const { directory, root } = await fixture(t);
  const downloads = join(directory, "downloads");
  const releaseDir = join(downloads, "releases/1.2.3");
  await mkdir(releaseDir, { recursive: true });
  const tarball = join(releaseDir, "pixcode-1.2.3.tar.gz");
  await exec("tar", ["-czf", tarball, "-C", directory, "pixcode"]);
  const sha256 = createHash("sha256")
    .update(await readFile(tarball))
    .digest("hex");
  await writeFile(
    join(downloads, "latest.json"),
    JSON.stringify({ version: "1.2.3", tarball: "pixcode-1.2.3.tar.gz", sha256 }),
  );
  const installer = join(directory, "install.sh");
  await writeFile(installer, installScriptSource(`file://${downloads}/`));
  const installRoot = join(directory, "installed");
  const bin = join(directory, "bin");
  await exec("sh", [installer], {
    env: {
      ...process.env,
      PIXCODE_DIST_BASE_URL: `file://${downloads}/`,
      PIXCODE_DIST_HOME: installRoot,
      PIXCODE_DIST_BIN_DIR: bin,
    },
  });
  await rm(root, { recursive: true });
  const result = await exec(join(bin, "pixcode"), [], { cwd: directory });
  assert.deepEqual(JSON.parse(result.stdout).argv, []);
  const webHelp = await exec(join(bin, "pixcode"), ["--web", "--help"]);
  assert.match(webHelp.stdout, /pixcode --web/);
  assert.equal((await exec(join(bin, "pixcode"), ["--version"])).stdout.trim(), "1.2.3");
});

test("installer rejects archive members outside the release root", async (t) => {
  const { directory } = await fixture(t);
  const downloads = join(directory, "downloads-unsafe");
  const releaseDir = join(downloads, "releases/1.2.3");
  await mkdir(releaseDir, { recursive: true });
  await writeFile(join(directory, "escape.txt"), "escape\n");
  const tarball = join(releaseDir, "pixcode-1.2.3.tar.gz");
  await exec("tar", ["-czf", tarball, "-C", directory, "pixcode", "escape.txt"]);
  const sha256 = createHash("sha256")
    .update(await readFile(tarball))
    .digest("hex");
  await writeFile(
    join(downloads, "latest.json"),
    JSON.stringify({ version: "1.2.3", tarball: "pixcode-1.2.3.tar.gz", sha256 }),
  );
  const installer = join(directory, "install.sh");
  await writeFile(installer, installScriptSource(`file://${downloads}/`));
  const installRoot = join(directory, "installed-unsafe");
  await assert.rejects(
    exec("sh", [installer], {
      env: {
        ...process.env,
        PIXCODE_DIST_BASE_URL: `file://${downloads}/`,
        PIXCODE_DIST_HOME: installRoot,
        PIXCODE_DIST_BIN_DIR: join(directory, "bin-unsafe"),
      },
    }),
    /unsafe path/,
  );
  await assert.rejects(readFile(join(installRoot, "current/package.json")));
});

test("installer rejects a release missing the provider catalog", async (t) => {
  const { directory, root } = await fixture(t);
  await rm(join(root, "agent/provider"), { recursive: true, force: true });
  const downloads = join(directory, "downloads-missing-provider");
  const releaseDir = join(downloads, "releases/1.2.3");
  await mkdir(releaseDir, { recursive: true });
  const tarball = join(releaseDir, "pixcode-1.2.3.tar.gz");
  await exec("tar", ["-czf", tarball, "-C", directory, "pixcode"]);
  const sha256 = createHash("sha256")
    .update(await readFile(tarball))
    .digest("hex");
  await writeFile(
    join(downloads, "latest.json"),
    JSON.stringify({ version: "1.2.3", tarball: "pixcode-1.2.3.tar.gz", sha256 }),
  );
  const installer = join(directory, "install.sh");
  await writeFile(installer, installScriptSource(`file://${downloads}/`));
  const installRoot = join(directory, "installed-missing-provider");
  await assert.rejects(
    exec("sh", [installer], {
      env: {
        ...process.env,
        PIXCODE_DIST_BASE_URL: `file://${downloads}/`,
        PIXCODE_DIST_HOME: installRoot,
        PIXCODE_DIST_BIN_DIR: join(directory, "bin-missing-provider"),
      },
    }),
    /missing agent\/provider\/pixcode-builtin\.json/,
  );
  await assert.rejects(readFile(join(installRoot, "current/package.json")));
});

test("node-pty prebuild patch keeps the official native that matches the official JS", async (t) => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "pixcode-distribution-pty-")));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const prebuilds = join(directory, "node_modules/node-pty/prebuilds");
  await mkdir(join(prebuilds, "darwin-arm64"), { recursive: true });
  await writeFile(join(prebuilds, "darwin-arm64/pty.node"), "official-1.1.0");
  await patchNodePtyPrebuilds(directory);
  // Bug regression: The old patch uses the darwin native of platform package 1.2.0-beta.10 to cover the official 1.1.0 native.
  // The official JS only passes 3 resize parameters, the new native requires 5, and the macOS terminal resize will inevitably fail.
  assert.equal(await readFile(join(prebuilds, "darwin-arm64/pty.node"), "utf8"), "official-1.1.0");
  // Platforms missing from official packages are still filled in by platform packages.
  assert.ok((await readFile(join(prebuilds, "linux-x64/pty.node"))).length > 0);
});
