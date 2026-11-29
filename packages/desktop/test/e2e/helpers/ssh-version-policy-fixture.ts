import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { Client } from "ssh2";
import { sourceServerReleaseDescriptorSchema } from "@pixcode/shared";
import type { SSHConnectionConfig } from "#e2e/helpers/ssh-remote-p0";

const run = promisify(execFile);

/** Complete version metadata variant of the real runtime; only tests compatibility strategies and does not pretend to be an old version of business implementation. */
export async function prepareVersionPolicyArchive(options: {
  installedSha: string;
  version: string;
  minimum: string;
}) {
  const runId = process.env.PIXCODE_E2E_RUN_ID;
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  if (!runId || !artifactDir)
    throw new Error("Version fixture is missing the isolated run identity");
  const desktopRoot = resolve(import.meta.dirname, "../../..");
  const { version } = JSON.parse(
    await readFile(resolve(desktopRoot, "../../package.json"), "utf8"),
  );
  const releaseRoot = join(desktopRoot, ".e2e-cache", runId, "mock-cdn/releases", version);
  const descriptor = sourceServerReleaseDescriptorSchema.parse(
    JSON.parse(await readFile(join(releaseRoot, "source-server-release.json"), "utf8")),
  );
  const entry = descriptor.archives.find((entry) => entry.sha256 === options.installedSha);
  if (!entry) throw new Error("The actually installed archive does not belong to this build");
  await mkdir(artifactDir, { recursive: true });
  const work = await mkdtemp(join(artifactDir, "version-policy-"));
  const original = join(releaseRoot, entry.fileName);
  const list = await run("tar", ["-tzf", original], { maxBuffer: 1 << 24 });
  const top = list.stdout.split("\n")[0]?.split("/")[0];
  if (!top || top === "." || top === "..")
    throw new Error("Version archive top-level path is invalid");
  await run("tar", ["-xzf", original, "-C", work], { timeout: 300_000 });
  const manifestPath = join(work, top, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.appVersion = options.version;
  // Metadata variants must be re-installed through the complete package, and the original server-runtime component summary cannot be reused.
  delete manifest.components;
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  for (const file of ["server-core.js", "server-cli.js"]) {
    const path = join(work, top, "runtime", file);
    let source = await readFile(path, "utf8");
    let versionCount = 0;
    // The compilation entry may declare variables first and then assign values ​​in the module initializer; it cannot only match inline var declarations.
    source = source.replace(/(PIXCODE_VERSION\d* = true \? )"[^"]+"/gu, (_match, prefix) => {
      versionCount += 1;
      return prefix + JSON.stringify(options.version);
    });
    if (!versionCount)
      throw new Error(`Version fixture did not find the compiled version constant for ${file}`);
    source = source.replace(
      /(PIXCODE_MIN_COMPATIBLE_VERSION\d* = true \? )"[^"]+"/gu,
      (_match, prefix) => prefix + JSON.stringify(options.minimum),
    );
    await writeFile(path, source);
  }
  const archive = join(work, `version-${options.version}.tar.gz`);
  await run("tar", ["-czf", archive, "-C", work, top], { timeout: 300_000 });
  return archive;
}

export async function uploadSSHFixtureFile(
  config: SSHConnectionConfig,
  localPath: string,
  remotePath: string,
) {
  const client = new Client();
  try {
    await new Promise<void>((resolve, reject) => {
      client.once("error", reject);
      client.once("ready", resolve);
      client.connect({
        host: config.host,
        port: config.port,
        username: config.username,
        password: config.password,
        readyTimeout: 30_000,
      });
    });
    const sftp = await new Promise<import("ssh2").SFTPWrapper>((resolve, reject) =>
      client.sftp((error, sftp) => (error ? reject(error) : resolve(sftp))),
    );
    await pipeline(createReadStream(localPath), sftp.createWriteStream(remotePath));
  } finally {
    client.end();
  }
}

/** The old main chain does not have a Server runtime; the SQLite fault fixture uses the Node in the verified build and is independent of the business process. */
export async function prepareSSHHistoryFixtureNode(
  config: SSHConnectionConfig,
  remoteRoot: string,
): Promise<string> {
  const desktopRoot = resolve(import.meta.dirname, "../../..");
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  if (!artifactDir)
    throw new Error("Historical Node fixture is missing an isolated artifact directory");
  const { version } = JSON.parse(
    await readFile(resolve(desktopRoot, "../../package.json"), "utf8"),
  );
  const releases = join(desktopRoot, "mock-cdn/releases", version);
  const descriptor = sourceServerReleaseDescriptorSchema.parse(
    JSON.parse(await readFile(join(releases, "source-server-release.json"), "utf8")),
  );
  const { runSSHCommand } = await import("#e2e/helpers/ssh-remote-p0");
  const architecture = await runSSHCommand(config, "uname -m");
  const target =
    architecture.stdout.trim() === "x86_64"
      ? "linux-x64"
      : architecture.stdout.trim() === "aarch64"
        ? "linux-arm64"
        : null;
  const entry = descriptor.archives.find((item) => item.target === target);
  if (architecture.code !== 0 || !entry)
    throw new Error("Historical Node fixture does not support this SSH architecture");
  const work = await mkdtemp(join(artifactDir, "history-node-"));
  const archive = join(releases, entry.fileName);
  const listing = await run("tar", ["-tzf", archive], { maxBuffer: 1 << 24 });
  const nodeEntry = listing.stdout.split("\n").find((item) => /^[^/]+\/runtime\/node$/u.test(item));
  if (!nodeEntry) throw new Error("Historical Node fixture build is missing Node");
  await run("tar", ["-xzf", archive, "-C", work, nodeEntry], { timeout: 120_000 });
  const remoteNode = `${remoteRoot}/fixture-node`;
  await uploadSSHFixtureFile(config, join(work, nodeEntry), remoteNode);
  if ((await runSSHCommand(config, `chmod 700 '${remoteNode}'`)).code !== 0)
    throw new Error("Could not set execute permission on the historical Node fixture");
  return remoteNode;
}
