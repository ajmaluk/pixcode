import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import {
  formatSlashCommandHelp,
  listSlashCommandSuggestions,
  parseSlashCommand,
} from "../src/command-center.js";
import { formatCliHelp } from "../src/help.js";
import {
  resolveCliDistribution,
  runCliUpdateCommand,
  runCliUpdateSlash,
} from "../src/update-command.js";

const exec = promisify(execFile);
const posixOnly = process.platform === "win32" ? "POSIX release layout is required" : false;

function capture() {
  let output = "";
  return {
    output: () => output,
    stdout: { write: (value: string) => (output += value) },
    stderr: { write: (value: string) => (output += value) },
  };
}

async function writeRuntimeRelease(
  root: string,
  version: string,
  baseUrl: string,
  directoryName = version,
) {
  const release = join(root, directoryName);
  await mkdir(join(release, "agent/provider"), { recursive: true });
  await mkdir(join(release, "bin"), { recursive: true });
  await mkdir(join(release, "server"), { recursive: true });
  await mkdir(join(release, "web"), { recursive: true });
  await writeFile(
    join(release, "package.json"),
    JSON.stringify({
      name: "pixcode-runtime",
      private: true,
      type: "module",
      version,
      distribution: { baseUrl },
    }),
  );
  await writeFile(join(release, "agent/pixcode.cjs"), "// agent\n");
  await writeFile(join(release, "agent/provider/pixcode-builtin.json"), "{}\n");
  await writeFile(join(release, "bin/pixcode.mjs"), "// runner\n");
  await writeFile(join(release, "server/entry-http.js"), "// server\n");
  await writeFile(join(release, "web/index.html"), "<!doctype html>\n");
  return release;
}

async function createInstalledCli(
  t: { after: (fn: () => Promise<void>) => void },
  baseUrl: string,
  currentVersion = "1.0.1",
) {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const installRoot = join(directory, "runtime");
  const releasesRoot = join(installRoot, "releases");
  await mkdir(releasesRoot, { recursive: true });
  const release = await writeRuntimeRelease(releasesRoot, currentVersion, baseUrl);
  await symlink(join("releases", currentVersion), join(installRoot, "current"), "dir");
  return {
    directory,
    entryPath: join(release, "agent/pixcode.cjs"),
    installRoot,
    release,
  };
}

async function createReleaseArchive(directory: string, version: string, baseUrl: string) {
  const packageParent = join(directory, "package");
  await mkdir(packageParent, { recursive: true });
  await writeRuntimeRelease(packageParent, version, baseUrl, "pixcode");
  const archive = join(directory, `pixcode-${version}.tar.gz`);
  await exec("tar", ["-czf", archive, "-C", packageParent, "pixcode"]);
  const sha256 = createHash("sha256")
    .update(await readFile(archive))
    .digest("hex");
  return { archive, sha256, tarball: `pixcode-${version}.tar.gz` };
}

async function serveFeed(
  t: { after: (fn: () => Promise<void>) => void },
  latest: Record<string, unknown> | null,
  archive: Buffer | null,
) {
  let archiveRequests = 0;
  const server: Server = createServer((request, response) => {
    if (request.url === "/latest.json" && latest) {
      const body = JSON.stringify(latest);
      response.writeHead(200, {
        "content-length": Buffer.byteLength(body),
        "content-type": "application/json",
      });
      response.end(body);
      return;
    }
    if (
      request.url ===
        `/releases/${String(latest?.version ?? "")}/${String(latest?.tarball ?? "")}` &&
      archive
    ) {
      archiveRequests += 1;
      response.writeHead(200, { "content-length": archive.length });
      response.end(archive);
      return;
    }
    response.writeHead(404).end("not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server has no port");
  return {
    archiveRequests: () => archiveRequests,
    baseUrl: `http://127.0.0.1:${address.port}`,
  };
}

test("detects the managed release and current symlink", { skip: posixOnly }, async (t) => {
  const baseUrl = "http://127.0.0.1:1";
  const installed = await createInstalledCli(t, baseUrl);
  const resolution = await resolveCliDistribution({
    entryPath: installed.entryPath,
    platform: "darwin",
  });
  assert.equal(resolution.kind, "managed");
  if (resolution.kind !== "managed") return;
  assert.equal(resolution.distribution.currentVersion, "1.0.1");
  assert.equal(resolution.distribution.baseUrl, baseUrl);
  assert.equal(
    await realpath(join(installed.installRoot, "current")),
    await realpath(installed.release),
  );
});

test(
  "check-only reports an update without writing release files",
  { skip: posixOnly },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-check-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
    const feed = await serveFeed(
      t,
      {
        version: "1.0.2",
        tarball: archive.tarball,
        sha256: archive.sha256,
      },
      await readFile(archive.archive),
    );
    const installed = await createInstalledCli(t, feed.baseUrl);
    const io = capture();
    const exitCode = await runCliUpdateCommand(
      {
        checkOnly: true,
        entryPath: installed.entryPath,
        json: true,
        platform: "darwin",
        version: "1.0.1",
      },
      io,
    );
    assert.equal(exitCode, 0);
    assert.deepEqual(JSON.parse(io.output()), {
      ok: true,
      status: "update-available",
      currentVersion: "1.0.1",
      latestVersion: "1.0.2",
      installRoot: await realpath(installed.installRoot),
    });
    assert.equal(
      await realpath(join(installed.installRoot, "current")),
      await realpath(installed.release),
    );
    await assert.rejects(readFile(join(installed.installRoot, "releases/1.0.2/package.json")));
  },
);

test(
  "install verifies and switches current while retaining the previous release",
  { skip: posixOnly },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-install-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
    const feed = await serveFeed(
      t,
      {
        version: "1.0.2",
        tarball: archive.tarball,
        sha256: archive.sha256,
      },
      await readFile(archive.archive),
    );
    const installed = await createInstalledCli(t, feed.baseUrl);
    const io = capture();
    const exitCode = await runCliUpdateCommand(
      {
        checkOnly: false,
        entryPath: installed.entryPath,
        json: true,
        platform: "darwin",
        version: "1.0.1",
      },
      io,
    );
    assert.equal(exitCode, 0);
    const result = JSON.parse(io.output());
    assert.equal(result.status, "updated");
    assert.equal(result.previousVersion, "1.0.1");
    assert.equal(result.currentVersion, "1.0.2");
    assert.equal(
      await realpath(join(installed.installRoot, "current")),
      await realpath(join(installed.installRoot, "releases/1.0.2")),
    );
    const packageJson = JSON.parse(
      await readFile(join(installed.installRoot, "releases/1.0.2/package.json"), "utf8"),
    );
    assert.equal(packageJson.version, "1.0.2");
    assert.equal(
      JSON.parse(await readFile(join(installed.installRoot, "releases/1.0.1/package.json"), "utf8"))
        .version,
      "1.0.1",
    );
  },
);

test("rejects an archive whose members escape the release root", { skip: posixOnly }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-archive-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const packageParent = join(directory, "unsafe");
  await mkdir(packageParent, { recursive: true });
  await writeRuntimeRelease(packageParent, "1.0.2", "http://127.0.0.1:1", "pixcode");
  await writeFile(join(packageParent, "escape.txt"), "escape\n");
  const archivePath = join(directory, "pixcode-1.0.2-unsafe.tar.gz");
  await exec("tar", ["-czf", archivePath, "-C", packageParent, "pixcode", "escape.txt"]);
  const archive = {
    archive: archivePath,
    sha256: createHash("sha256")
      .update(await readFile(archivePath))
      .digest("hex"),
    tarball: "pixcode-1.0.2-unsafe.tar.gz",
  };
  const feed = await serveFeed(
    t,
    {
      version: "1.0.2",
      tarball: archive.tarball,
      sha256: archive.sha256,
    },
    await readFile(archive.archive),
  );
  const installed = await createInstalledCli(t, feed.baseUrl);
  const io = capture();
  const exitCode = await runCliUpdateCommand(
    {
      checkOnly: false,
      entryPath: installed.entryPath,
      json: false,
      platform: "darwin",
      version: "1.0.1",
    },
    io,
  );
  assert.equal(exitCode, 1);
  assert.match(io.output(), /unsafe path/u);
  assert.equal(
    await realpath(join(installed.installRoot, "current")),
    await realpath(installed.release),
  );
  await assert.rejects(readFile(join(installed.installRoot, "releases/1.0.2/package.json")));
  await assert.rejects(readFile(join(installed.installRoot, "releases/escape.txt")));
});

test("an existing target release fails before any download", { skip: posixOnly }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-target-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
  const feed = await serveFeed(
    t,
    {
      version: "1.0.2",
      tarball: archive.tarball,
      sha256: archive.sha256,
    },
    await readFile(archive.archive),
  );
  const installed = await createInstalledCli(t, feed.baseUrl);
  const target = join(installed.installRoot, "releases/1.0.2");
  await mkdir(target, { recursive: true });
  await writeFile(
    join(target, "package.json"),
    JSON.stringify({ name: "pixcode-runtime", version: "1.0.2" }),
  );
  const io = capture();
  const exitCode = await runCliUpdateCommand(
    {
      checkOnly: false,
      entryPath: installed.entryPath,
      json: false,
      platform: "darwin",
      version: "1.0.1",
    },
    io,
  );
  assert.equal(exitCode, 1);
  assert.match(io.output(), /already present/u);
  assert.equal(feed.archiveRequests(), 0);
  assert.equal(
    await realpath(join(installed.installRoot, "current")),
    await realpath(installed.release),
  );
});

test(
  "never downgrades when the feed is older than the running release",
  { skip: posixOnly },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-downgrade-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const archive = await createReleaseArchive(directory, "1.0.1", "http://127.0.0.1:1");
    const feed = await serveFeed(
      t,
      {
        version: "1.0.1",
        tarball: archive.tarball,
        sha256: archive.sha256,
      },
      await readFile(archive.archive),
    );
    const installed = await createInstalledCli(t, feed.baseUrl, "1.0.2");
    const io = capture();
    const exitCode = await runCliUpdateCommand(
      {
        checkOnly: false,
        entryPath: installed.entryPath,
        json: true,
        platform: "darwin",
        version: "1.0.2",
      },
      io,
    );
    assert.equal(exitCode, 0);
    assert.equal(JSON.parse(io.output()).status, "up-to-date");
    assert.equal(feed.archiveRequests(), 0);
    assert.equal(
      await realpath(join(installed.installRoot, "current")),
      await realpath(installed.release),
    );
  },
);

test("a live update lock blocks a second updater", { skip: posixOnly }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-live-lock-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
  const feed = await serveFeed(
    t,
    {
      version: "1.0.2",
      tarball: archive.tarball,
      sha256: archive.sha256,
    },
    await readFile(archive.archive),
  );
  const installed = await createInstalledCli(t, feed.baseUrl);
  const lockPath = join(installed.installRoot, "update.lock");
  const lockContent = `${JSON.stringify({ pid: process.pid, startedAt: Date.now() })}\n`;
  await writeFile(lockPath, lockContent);
  const io = capture();
  const exitCode = await runCliUpdateCommand(
    {
      checkOnly: false,
      entryPath: installed.entryPath,
      json: false,
      platform: "darwin",
      version: "1.0.1",
    },
    io,
  );
  assert.equal(exitCode, 1);
  assert.match(io.output(), /already running/u);
  assert.equal(feed.archiveRequests(), 0);
  assert.equal(await readFile(lockPath, "utf8"), lockContent);
});

test("a lock left by a dead process is reclaimed", { skip: posixOnly }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-stale-lock-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
  const feed = await serveFeed(
    t,
    {
      version: "1.0.2",
      tarball: archive.tarball,
      sha256: archive.sha256,
    },
    await readFile(archive.archive),
  );
  const installed = await createInstalledCli(t, feed.baseUrl);
  const lockPath = join(installed.installRoot, "update.lock");
  await writeFile(
    lockPath,
    `${JSON.stringify({ pid: 999_999, startedAt: Date.now() - 60_000 })}\n`,
  );
  const io = capture();
  const exitCode = await runCliUpdateCommand(
    {
      checkOnly: false,
      entryPath: installed.entryPath,
      json: true,
      platform: "darwin",
      version: "1.0.1",
    },
    io,
  );
  assert.equal(exitCode, 0);
  assert.equal(JSON.parse(io.output()).status, "updated");
  assert.equal(
    await realpath(join(installed.installRoot, "current")),
    await realpath(join(installed.installRoot, "releases/1.0.2")),
  );
  await assert.rejects(readFile(lockPath));
});

test(
  "a lock older than the maximum age is reclaimed even with a live PID",
  { skip: posixOnly },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-aged-lock-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
    const feed = await serveFeed(
      t,
      {
        version: "1.0.2",
        tarball: archive.tarball,
        sha256: archive.sha256,
      },
      await readFile(archive.archive),
    );
    const installed = await createInstalledCli(t, feed.baseUrl);
    const lockPath = join(installed.installRoot, "update.lock");
    await writeFile(
      lockPath,
      `${JSON.stringify({ pid: process.pid, startedAt: Date.now() - 20 * 60 * 1000 })}\n`,
    );
    const io = capture();
    const exitCode = await runCliUpdateCommand(
      {
        checkOnly: false,
        entryPath: installed.entryPath,
        json: true,
        platform: "darwin",
        version: "1.0.1",
      },
      io,
    );
    assert.equal(exitCode, 0);
    assert.equal(JSON.parse(io.output()).status, "updated");
    await assert.rejects(readFile(lockPath));
  },
);

test("a legacy numeric lock from a dead process is reclaimed", { skip: posixOnly }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-legacy-lock-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
  const feed = await serveFeed(
    t,
    {
      version: "1.0.2",
      tarball: archive.tarball,
      sha256: archive.sha256,
    },
    await readFile(archive.archive),
  );
  const installed = await createInstalledCli(t, feed.baseUrl);
  const lockPath = join(installed.installRoot, "update.lock");
  await writeFile(lockPath, "999999\n");
  const io = capture();
  const exitCode = await runCliUpdateCommand(
    {
      checkOnly: false,
      entryPath: installed.entryPath,
      json: true,
      platform: "darwin",
      version: "1.0.1",
    },
    io,
  );
  assert.equal(exitCode, 0);
  assert.equal(JSON.parse(io.output()).status, "updated");
});

test("a checksum mismatch leaves current untouched", { skip: posixOnly }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-sha-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
  const feed = await serveFeed(
    t,
    {
      version: "1.0.2",
      tarball: archive.tarball,
      sha256: "0".repeat(64),
    },
    await readFile(archive.archive),
  );
  const installed = await createInstalledCli(t, feed.baseUrl);
  const io = capture();
  const exitCode = await runCliUpdateCommand(
    {
      checkOnly: false,
      entryPath: installed.entryPath,
      json: false,
      platform: "darwin",
      version: "1.0.1",
    },
    io,
  );
  assert.equal(exitCode, 1);
  assert.match(io.output(), /SHA-256 does not match/u);
  assert.equal(
    await realpath(join(installed.installRoot, "current")),
    await realpath(installed.release),
  );
  await assert.rejects(readFile(join(installed.installRoot, "releases/1.0.2/package.json")));
});

test(
  "rejects path traversal in the manifest before downloading",
  { skip: posixOnly },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-manifest-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const feed = await serveFeed(
      t,
      {
        version: "1.0.2",
        tarball: "../pixcode-1.0.2.tar.gz",
        sha256: "0".repeat(64),
      },
      null,
    );
    const installed = await createInstalledCli(t, feed.baseUrl);
    const io = capture();
    const exitCode = await runCliUpdateCommand(
      {
        checkOnly: false,
        entryPath: installed.entryPath,
        json: false,
        platform: "darwin",
        version: "1.0.1",
      },
      io,
    );
    assert.equal(exitCode, 1);
    assert.match(io.output(), /invalid tarball name/u);
  },
);

test(
  "slash update check reports availability through the same distribution",
  { skip: posixOnly },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-slash-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const archive = await createReleaseArchive(directory, "1.0.2", "http://127.0.0.1:1");
    const feed = await serveFeed(
      t,
      {
        version: "1.0.2",
        tarball: archive.tarball,
        sha256: archive.sha256,
      },
      await readFile(archive.archive),
    );
    const installed = await createInstalledCli(t, feed.baseUrl);
    const response = await runCliUpdateSlash("check", {
      entryPath: installed.entryPath,
      platform: "darwin",
      version: "1.0.1",
    });
    assert.match(response, /1\.0\.1 can be updated to 1\.0\.2/u);
    assert.match(response, /\/update install/u);
  },
);

test("windows builds receive an explanatory unsupported response", async () => {
  const resolution = await resolveCliDistribution({
    entryPath: "/pixcode/agent/pixcode.cjs",
    platform: "win32",
  });
  assert.equal(resolution.kind, "unsupported");
  if (resolution.kind === "unsupported") {
    assert.match(resolution.detail, /not available on Windows/u);
  }
});

test(
  "a managed release without a feed URL reports the configuration error",
  { skip: posixOnly },
  async (t) => {
    const installed = await createInstalledCli(t, "");
    const io = capture();
    const exitCode = await runCliUpdateCommand(
      {
        checkOnly: true,
        entryPath: installed.entryPath,
        json: false,
        platform: "darwin",
        version: "1.0.1",
      },
      io,
    );
    assert.equal(exitCode, 1);
    assert.match(io.output(), /update source is not configured/u);
  },
);

test("unpacked source builds receive an explanatory response", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-cli-update-source-"));
  try {
    const entryPath = join(directory, "pixcode.cjs");
    await writeFile(entryPath, "// source entry\n");
    const resolution = await resolveCliDistribution({ entryPath, platform: "darwin" });
    assert.equal(resolution.kind, "unsupported");
    const response = await runCliUpdateSlash("check", {
      entryPath,
      platform: "darwin",
      version: "1.0.1",
    });
    assert.match(response, /not an installed release/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("slash surface exposes the update command and its usage", () => {
  assert.deepEqual(parseSlashCommand("/update check"), {
    args: "check",
    name: "update",
    rawName: "update",
    type: "known",
  });
  assert.match(formatSlashCommandHelp("update"), /\/update \[check\|install\|help\]/u);
  assert.ok(listSlashCommandSuggestions().some((entry) => entry.name === "update"));
  assert.match(formatCliHelp("1.0.0", "en-US"), /\/update \[check\|install\]/u);
  assert.match(formatCliHelp("1.0.0", "en-US"), /^  update\s+Check for or install/mu);
});

test("the process command rejects contradictory or extra arguments", async () => {
  const { run } = await import("../src/run.js");
  const capture = () => {
    let output = "";
    return {
      output: () => output,
      stream: { write: (value: string) => (output += value) },
    };
  };
  const stdout = capture();
  const stderr = capture();
  const ctx = {
    argv: [] as string[],
    stdin: { isTTY: false } as NodeJS.ReadStream,
    stdout: stdout.stream as unknown as NodeJS.WriteStream,
    stderr: stderr.stream as unknown as NodeJS.WriteStream,
  };
  for (const argv of [
    ["update", "install", "--check"],
    ["update", "check", "install"],
    ["update", "--force"],
    ["update", "bogus"],
  ]) {
    ctx.argv = argv;
    assert.equal(await run(ctx, {}), 1, argv.join(" "));
    assert.match(stderr.output(), /Usage: pixcode update/u, argv.join(" "));
  }
});
