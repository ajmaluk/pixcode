import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { compareCompatibilityVersions } from "@pixcode/shared";

const execFileAsync = promisify(execFile);
const MANIFEST_PATH = "latest.json";
const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_RELEASE_BYTES = 512 * 1024 * 1024;
const MANIFEST_TIMEOUT_MS = 15_000;
const DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1000;
const EXTRACT_TIMEOUT_MS = 2 * 60 * 1000;
// A lock older than this is stale even when its PID is alive: the worst-case install
// (download timeout + extract timeout) stays below this bound, so a live owner cannot
// legitimately hold a lock this long. PID reuse after a crash is also covered.
const UPDATE_LOCK_MAX_AGE_MS = 15 * 60 * 1000;
const UPDATE_LOCK_EMPTY_GRACE_MS = 5_000;
const UPDATE_LOCK_READ_RETRIES = 5;
const UPDATE_LOCK_ACQUIRE_ATTEMPTS = 3;
const SAFE_VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,127}$/;
const SAFE_TARBALL_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,255}$/;
const SHA256_PATTERN = /^[0-9a-fA-F]{64}$/;

type CliUpdateCheckStatus = "up-to-date" | "update-available";

interface CliDistribution {
  baseUrl: string | null;
  currentVersion: string;
  installRoot: string;
  releaseDir: string;
}

type CliDistributionResolution =
  | { distribution: CliDistribution; kind: "managed" }
  | { detail: string; kind: "unsupported" };

interface CliUpdateManifest {
  sha256: string;
  tarball: string;
  version: string;
}

interface CliUpdateCheck {
  currentVersion: string;
  latestVersion: string;
  status: CliUpdateCheckStatus;
}

interface CliUpdateCommandOptions {
  checkOnly: boolean;
  entryPath?: string | undefined;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  json: boolean;
  platform?: NodeJS.Platform;
  version: string;
}

interface CliUpdateSlashOptions {
  entryPath?: string | undefined;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  platform?: NodeJS.Platform;
  version: string;
}

interface CliUpdateIo {
  stderr?: { write(value: string): void };
  stdout?: { write(value: string): void };
}

export const CLI_UPDATE_COMMAND_USAGE = `Usage: pixcode update [check|install] [--check] [--json]

  check    Report the installed and latest CLI versions without changing files
  install  Download, verify, and switch to the latest CLI release (default)`;

const CLI_UPDATE_SLASH_USAGE = `Usage: /update [check|install]

  check    Show the installed and latest CLI versions without changing files
  install  Download, verify, and switch to the latest CLI release (default)
  help     Show this help`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeBaseUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const trimmed = value.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("The CLI update source is not a valid URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("The CLI update source must use http or https.");
  }
  return trimmed.replace(/\/+$/u, "");
}

function parseManifest(value: unknown): CliUpdateManifest {
  if (!isRecord(value)) throw new Error("latest.json is not a JSON object.");
  const version = value.version;
  const tarball = value.tarball;
  const sha256 = value.sha256;
  if (typeof version !== "string" || !SAFE_VERSION_PATTERN.test(version)) {
    throw new Error("latest.json contains an invalid version.");
  }
  if (
    typeof tarball !== "string" ||
    !SAFE_TARBALL_PATTERN.test(tarball) ||
    (!tarball.endsWith(".tar.gz") && !tarball.endsWith(".tgz"))
  ) {
    throw new Error("latest.json contains an invalid tarball name.");
  }
  if (typeof sha256 !== "string" || !SHA256_PATTERN.test(sha256)) {
    throw new Error("latest.json is missing a valid SHA-256.");
  }
  return { sha256: sha256.toLowerCase(), tarball, version };
}

function compareVersions(currentVersion: string, latestVersion: string): number {
  try {
    return compareCompatibilityVersions(latestVersion, currentVersion);
  } catch {
    throw new Error(
      `Cannot compare CLI versions ${JSON.stringify(currentVersion)} and ${JSON.stringify(latestVersion)}.`,
    );
  }
}

async function readPackageJson(path: string): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function findDistributionPackageRoot(entryPath: string): Promise<string | null> {
  let directory = dirname(await realpath(entryPath).catch(() => entryPath));
  for (let depth = 0; depth < 4; depth += 1) {
    const packageJson = await readPackageJson(join(directory, "package.json"));
    if (packageJson?.name === "pixcode-runtime") return directory;
    const parent = dirname(directory);
    if (parent === directory) return null;
    directory = parent;
  }
  return null;
}

export async function resolveCliDistribution(
  options: {
    entryPath?: string | undefined;
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
  } = {},
): Promise<CliDistributionResolution> {
  const platform = options.platform ?? process.platform;
  if (platform === "win32") {
    return {
      kind: "unsupported",
      detail:
        "Automatic CLI updates are not available on Windows. Reinstall PixCode CLI with the release package.",
    };
  }
  const entryPath = options.entryPath ?? process.argv[1];
  if (!entryPath) {
    return {
      kind: "unsupported",
      detail: "This PixCode CLI was not started from an installed distribution.",
    };
  }
  const releaseDir = await findDistributionPackageRoot(entryPath);
  if (!releaseDir) {
    return {
      kind: "unsupported",
      detail:
        "This PixCode CLI is not an installed release. Update PixCode Desktop to update the bundled Agent, or install the CLI distribution before running /update.",
    };
  }
  const packageJson = await readPackageJson(join(releaseDir, "package.json"));
  const currentVersion = packageJson?.version;
  if (typeof currentVersion !== "string" || !SAFE_VERSION_PATTERN.test(currentVersion)) {
    return {
      kind: "unsupported",
      detail: "The installed PixCode CLI release has no valid version metadata.",
    };
  }
  if (basename(dirname(releaseDir)) !== "releases") {
    return {
      kind: "unsupported",
      detail:
        "This PixCode CLI is an unpacked build, not an installer-managed release. Install the CLI distribution before running /update.",
    };
  }
  const installRoot = dirname(dirname(releaseDir));
  const currentPath = join(installRoot, "current");
  const currentStat = await lstat(currentPath).catch(() => null);
  if (!currentStat?.isSymbolicLink()) {
    return {
      kind: "unsupported",
      detail: "The PixCode CLI installation has no managed current release link.",
    };
  }
  const [currentTarget, actualRelease] = await Promise.all([
    realpath(currentPath).catch(() => null),
    realpath(releaseDir).catch(() => null),
  ]);
  if (!currentTarget || !actualRelease || currentTarget !== actualRelease) {
    return {
      kind: "unsupported",
      detail:
        "This PixCode CLI release is not the current installation. Start the CLI from current before updating.",
    };
  }
  const distributionValue = packageJson?.distribution;
  const packageBaseUrl = isRecord(distributionValue)
    ? normalizeBaseUrl(distributionValue.baseUrl)
    : null;
  const envBaseUrl = normalizeBaseUrl(options.env?.PIXCODE_DIST_BASE_URL);
  return {
    kind: "managed",
    distribution: {
      baseUrl: envBaseUrl ?? packageBaseUrl,
      currentVersion,
      installRoot,
      releaseDir,
    },
  };
}

async function fetchLatestManifest(
  baseUrl: string,
  fetchImpl: typeof fetch,
): Promise<CliUpdateManifest> {
  const response = await fetchImpl(`${baseUrl}/${MANIFEST_PATH}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(MANIFEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Update feed returned HTTP ${response.status}.`);
  }
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_MANIFEST_BYTES) {
    throw new Error("latest.json is too large.");
  }
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_MANIFEST_BYTES) {
    throw new Error("latest.json is too large.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("latest.json is not valid JSON.");
  }
  return parseManifest(parsed);
}

async function downloadRelease(options: {
  destination: string;
  expectedSha256: string;
  fetchImpl: typeof fetch;
  url: string;
}): Promise<void> {
  const response = await options.fetchImpl(options.url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Release download returned HTTP ${response.status}.`);
  }
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_RELEASE_BYTES) {
    throw new Error("The release archive is too large.");
  }
  if (!response.body) throw new Error("The release download returned no body.");
  const hash = createHash("sha256");
  let receivedBytes = 0;
  const limiter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_RELEASE_BYTES) {
        callback(new Error("The release archive is too large."));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
    limiter,
    createWriteStream(options.destination, { mode: 0o600 }),
  );
  const actualSha256 = hash.digest("hex");
  if (actualSha256 !== options.expectedSha256) {
    throw new Error("The release archive SHA-256 does not match latest.json.");
  }
}

async function assertReleaseLayout(releaseDir: string, expectedVersion: string): Promise<void> {
  const packageJson = await readPackageJson(join(releaseDir, "package.json"));
  if (packageJson?.name !== "pixcode-runtime" || packageJson.version !== expectedVersion) {
    throw new Error("The release archive metadata does not match latest.json.");
  }
  // The TUI resolves its built-in provider catalog next to the agent entry. A release without it
  // starts successfully enough to pass a shallow check and then fails on first launch.
  for (const relativePath of [
    "agent/pixcode.cjs",
    "agent/provider/pixcode-builtin.json",
    "bin/pixcode.mjs",
    "server/entry-http.js",
    "web/index.html",
  ]) {
    const fileStat = await stat(join(releaseDir, relativePath)).catch(() => null);
    if (!fileStat?.isFile()) {
      throw new Error(`The release archive is missing ${relativePath}.`);
    }
  }
}

function isTarMissingError(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT";
}

/**
 * Reject archives whose members are not confined to the `pixcode/` top-level directory before
 * extracting anything. tar refuses `..` members on the platforms we support, but the updater must
 * fail with its own explicit error and must not depend on the system tar's hardening.
 */
async function assertArchiveMembers(archivePath: string): Promise<void> {
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync("tar", ["-tzf", archivePath], {
      maxBuffer: 10 * 1024 * 1024,
      timeout: EXTRACT_TIMEOUT_MS,
    }));
  } catch (error) {
    if (isTarMissingError(error)) {
      throw new Error("The 'tar' command is required to unpack the CLI release.");
    }
    throw new Error(
      `Could not inspect the release archive: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const members = stdout.split(/\r?\n/u).filter((line) => line.length > 0);
  if (members.length === 0) throw new Error("The release archive is empty.");
  for (const rawMember of members) {
    const member = rawMember.startsWith("./") ? rawMember.slice(2) : rawMember;
    const segments = member.split("/");
    if (
      member === "" ||
      member.startsWith("/") ||
      segments.some((segment) => segment === "..") ||
      segments[0] !== "pixcode"
    ) {
      throw new Error("The release archive contains an unsafe path.");
    }
  }
}

async function extractArchive(archivePath: string, destination: string): Promise<void> {
  try {
    await execFileAsync("tar", ["-xzf", archivePath, "-C", destination], {
      maxBuffer: 10 * 1024 * 1024,
      timeout: EXTRACT_TIMEOUT_MS,
    });
  } catch (error) {
    if (isTarMissingError(error)) {
      throw new Error("The 'tar' command is required to unpack the CLI release.");
    }
    throw new Error(
      `Could not extract the release archive: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM";
  }
}

interface UpdateLockRecord {
  pid: number;
  startedAt: number;
}

function parseLockRecord(text: string): UpdateLockRecord | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    parsed = undefined;
  }
  if (
    isRecord(parsed) &&
    typeof parsed.pid === "number" &&
    Number.isInteger(parsed.pid) &&
    parsed.pid > 0
  ) {
    return {
      pid: parsed.pid,
      startedAt: typeof parsed.startedAt === "number" ? parsed.startedAt : 0,
    };
  }
  // Older lock files only carried the PID on one line; a bare number also parses as JSON.
  const pid = Number(trimmed);
  return Number.isInteger(pid) && pid > 0 ? { pid, startedAt: 0 } : null;
}

function isStaleLock(record: UpdateLockRecord): boolean {
  if (!isProcessAlive(record.pid)) return true;
  // startedAt 0 means "unknown" (legacy numeric lock): trust the live PID.
  return record.startedAt > 0 && Date.now() - record.startedAt > UPDATE_LOCK_MAX_AGE_MS;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function acquireUpdateLock(installRoot: string): Promise<() => Promise<void>> {
  const lockPath = join(installRoot, "update.lock");
  const record = JSON.stringify({ pid: process.pid, startedAt: Date.now() });
  for (let attempt = 0; attempt < UPDATE_LOCK_ACQUIRE_ATTEMPTS; attempt += 1) {
    try {
      // One call writes the owner record, so another process can only observe a complete record
      // instead of the empty window an open-then-write sequence creates.
      await writeFile(lockPath, `${record}\n`, { flag: "wx", mode: 0o600 });
      return async () => {
        const current = parseLockRecord(await readFile(lockPath, "utf8").catch(() => ""));
        // Never delete a lock that another process took over after a stale-lock break.
        if (current && current.pid !== process.pid) return;
        await rm(lockPath, { force: true }).catch(() => undefined);
      };
    } catch (error) {
      const code = isRecord(error) && typeof error.code === "string" ? error.code : undefined;
      if (code !== "EEXIST") throw error;
      let observed: UpdateLockRecord | null = null;
      for (let retry = 0; retry < UPDATE_LOCK_READ_RETRIES && !observed; retry += 1) {
        observed = parseLockRecord(await readFile(lockPath, "utf8").catch(() => ""));
        if (!observed) await delay(20);
      }
      if (observed && !isStaleLock(observed)) {
        throw new Error("Another PixCode CLI update is already running.");
      }
      if (!observed) {
        // No parseable owner record: only a lock that has stayed unreadable past the grace
        // period can be treated as abandoned. A concurrently starting updater is still writing.
        const info = await stat(lockPath).catch(() => null);
        // The lock disappeared while it was being read; try to create a fresh one.
        if (!info) continue;
        if (Date.now() - info.mtimeMs < UPDATE_LOCK_EMPTY_GRACE_MS) {
          throw new Error("Another PixCode CLI update is already running.");
        }
      }
      // Break the stale lock only if the file still is the one that was observed: another
      // updater may have replaced it with a live lock between the read and this removal.
      const before = await stat(lockPath).catch(() => null);
      if (!before) continue;
      const after = await stat(lockPath).catch(() => null);
      if (!after || after.ino !== before.ino || after.mtimeMs !== before.mtimeMs) continue;
      await rm(lockPath, { force: true });
    }
  }
  throw new Error("Could not acquire the PixCode CLI update lock. Try again.");
}

async function switchCurrentRelease(installRoot: string, targetReleaseDir: string): Promise<void> {
  const linkPath = join(installRoot, `.current-${process.pid}-${randomBytes(4).toString("hex")}`);
  await symlink(targetReleaseDir, linkPath, "dir");
  try {
    await rename(linkPath, join(installRoot, "current"));
  } catch (error) {
    await rm(linkPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

async function checkManagedUpdate(
  distribution: CliDistribution,
  fetchImpl: typeof fetch,
): Promise<{ check: CliUpdateCheck; manifest: CliUpdateManifest }> {
  if (!distribution.baseUrl) {
    throw new Error(
      "The CLI update source is not configured. Reinstall with install.sh or set PIXCODE_DIST_BASE_URL.",
    );
  }
  const manifest = await fetchLatestManifest(distribution.baseUrl, fetchImpl);
  const comparison = compareVersions(distribution.currentVersion, manifest.version);
  return {
    manifest,
    check: {
      currentVersion: distribution.currentVersion,
      latestVersion: manifest.version,
      status: comparison > 0 ? "update-available" : "up-to-date",
    },
  };
}

interface CliInstallOutcome {
  currentVersion: string;
  status: "updated" | "already-current";
}

async function readCurrentReleaseVersion(installRoot: string): Promise<string | null> {
  const target = await realpath(join(installRoot, "current")).catch(() => null);
  if (!target) return null;
  const packageJson = await readPackageJson(join(target, "package.json"));
  const version = packageJson?.version;
  return typeof version === "string" && SAFE_VERSION_PATTERN.test(version) ? version : null;
}

/** Remove leftovers from an interrupted update; safe because the caller holds the update lock. */
async function removeStaleUpdateArtifacts(installRoot: string): Promise<void> {
  const releasesRoot = join(installRoot, "releases");
  const entries = await readdir(releasesRoot, { withFileTypes: true }).catch(() => []);
  await Promise.all([
    ...entries
      .filter((entry) => entry.isDirectory() && entry.name.startsWith(".incoming-"))
      .map((entry) =>
        rm(join(releasesRoot, entry.name), { force: true, recursive: true }).catch(() => undefined),
      ),
    ...(await readdir(installRoot, { withFileTypes: true }).catch(() => []))
      .filter((entry) => entry.name.startsWith(".current-"))
      .map((entry) => rm(join(installRoot, entry.name), { force: true }).catch(() => undefined)),
  ]);
}

async function installManagedUpdate(
  distribution: CliDistribution,
  manifest: CliUpdateManifest,
  fetchImpl: typeof fetch,
): Promise<CliInstallOutcome> {
  const releaseLock = await acquireUpdateLock(distribution.installRoot);
  let archiveDir: string | undefined;
  const incomingDir = join(
    distribution.installRoot,
    "releases",
    `.incoming-${process.pid}-${randomBytes(4).toString("hex")}`,
  );
  try {
    // Another updater may have finished between the check and this lock. Re-read the release the
    // `current` link now points at so this process can never switch it back to an older version.
    // compareVersions(installed, manifest) <= 0 means the manifest is not newer than what is installed.
    const installedVersion = await readCurrentReleaseVersion(distribution.installRoot);
    if (installedVersion && compareVersions(installedVersion, manifest.version) <= 0) {
      return { currentVersion: installedVersion, status: "already-current" };
    }
    const targetReleaseDir = join(distribution.installRoot, "releases", manifest.version);
    if (await lstat(targetReleaseDir).catch(() => null)) {
      throw new Error(
        `PixCode CLI ${manifest.version} is already present in the installation. Use the installer to repair it.`,
      );
    }
    await removeStaleUpdateArtifacts(distribution.installRoot);

    archiveDir = await mkdtemp(join(tmpdir(), "pixcode-update-"));
    const archivePath = join(archiveDir, manifest.tarball);
    const releaseUrl = `${distribution.baseUrl?.replace(/\/+$/u, "")}/releases/${manifest.version}/${manifest.tarball}`;
    await downloadRelease({
      destination: archivePath,
      expectedSha256: manifest.sha256,
      fetchImpl,
      url: releaseUrl,
    });

    await assertArchiveMembers(archivePath);
    await mkdir(incomingDir, { recursive: true });
    await extractArchive(archivePath, incomingDir);
    const extractedReleaseDir = join(incomingDir, "pixcode");
    await assertReleaseLayout(extractedReleaseDir, manifest.version);
    await rename(extractedReleaseDir, targetReleaseDir);
    try {
      await switchCurrentRelease(distribution.installRoot, targetReleaseDir);
    } catch (error) {
      await rm(targetReleaseDir, { force: true, recursive: true }).catch(() => undefined);
      throw error;
    }
    return { currentVersion: manifest.version, status: "updated" };
  } finally {
    await rm(incomingDir, { force: true, recursive: true }).catch(() => undefined);
    if (archiveDir) await rm(archiveDir, { force: true, recursive: true }).catch(() => undefined);
    await releaseLock();
  }
}

function formatCheckMessage(check: CliUpdateCheck): string {
  if (check.status === "up-to-date") {
    return `PixCode CLI ${check.currentVersion} is up to date.`;
  }
  return `PixCode CLI ${check.currentVersion} can be updated to ${check.latestVersion}. Run \`pixcode update\` to install it.`;
}

export async function runCliUpdateCommand(
  options: CliUpdateCommandOptions,
  io: CliUpdateIo = {},
): Promise<number> {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const writeResult = (payload: Record<string, unknown>, text: string) => {
    stdout.write(options.json ? `${JSON.stringify(payload)}\n` : `${text}\n`);
  };
  try {
    const resolution = await resolveCliDistribution({
      entryPath: options.entryPath,
      env: options.env,
      platform: options.platform,
    });
    if (resolution.kind === "unsupported") {
      const message = resolution.detail;
      if (options.json) {
        stdout.write(
          `${JSON.stringify({ ok: false, status: "unsupported", currentVersion: options.version, message })}\n`,
        );
      } else {
        stderr.write(`${message}\n`);
      }
      return 1;
    }
    const fetchImpl = options.fetchImpl ?? fetch;
    const { check, manifest } = await checkManagedUpdate(resolution.distribution, fetchImpl);
    if (check.status === "up-to-date" || options.checkOnly) {
      writeResult(
        {
          ok: true,
          status: check.status,
          currentVersion: check.currentVersion,
          latestVersion: check.latestVersion,
          installRoot: resolution.distribution.installRoot,
        },
        formatCheckMessage(check),
      );
      return 0;
    }
    const outcome = await installManagedUpdate(resolution.distribution, manifest, fetchImpl);
    if (outcome.status === "already-current") {
      writeResult(
        {
          ok: true,
          status: "up-to-date",
          currentVersion: outcome.currentVersion,
          latestVersion: check.latestVersion,
          installRoot: resolution.distribution.installRoot,
        },
        `PixCode CLI ${outcome.currentVersion} is already installed. Restart PixCode to use it.`,
      );
      return 0;
    }
    const message = `PixCode CLI updated from ${check.currentVersion} to ${check.latestVersion}. Restart PixCode to use the new version.`;
    writeResult(
      {
        ok: true,
        status: "updated",
        currentVersion: check.latestVersion,
        previousVersion: check.currentVersion,
        latestVersion: check.latestVersion,
        installRoot: resolution.distribution.installRoot,
      },
      message,
    );
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (options.json) {
      stdout.write(
        `${JSON.stringify({ ok: false, status: "error", currentVersion: options.version, message })}\n`,
      );
    } else {
      stderr.write(`Update failed: ${message}\n`);
    }
    return 1;
  }
}

interface CliUpdateSlashResult {
  message: string;
  ok: boolean;
}

/** Resolve the requested action and report whether it completed, so headless callers can choose an exit code. */
export async function runCliUpdateSlashResult(
  args: string,
  options: CliUpdateSlashOptions,
): Promise<CliUpdateSlashResult> {
  const action = args.trim().toLowerCase();
  if (action === "help" || action === "-h" || action === "--help") {
    return { message: CLI_UPDATE_SLASH_USAGE, ok: true };
  }
  const checkOnly = action === "check" || action === "--check";
  const install = action === "install" || action === "--install";
  if (action !== "" && !checkOnly && !install) {
    return { message: CLI_UPDATE_SLASH_USAGE, ok: false };
  }
  try {
    const resolution = await resolveCliDistribution({
      entryPath: options.entryPath,
      env: options.env,
      platform: options.platform,
    });
    if (resolution.kind === "unsupported") return { message: resolution.detail, ok: false };
    const fetchImpl = options.fetchImpl ?? fetch;
    const { check, manifest } = await checkManagedUpdate(resolution.distribution, fetchImpl);
    if (check.status === "up-to-date") {
      return { message: `PixCode CLI ${check.currentVersion} is up to date.`, ok: true };
    }
    if (checkOnly) {
      return {
        message: `PixCode CLI ${check.currentVersion} can be updated to ${check.latestVersion}. Run /update install to update.`,
        ok: true,
      };
    }
    const outcome = await installManagedUpdate(resolution.distribution, manifest, fetchImpl);
    if (outcome.status === "already-current") {
      return {
        message: `PixCode CLI ${outcome.currentVersion} is already installed. Restart PixCode to use it.`,
        ok: true,
      };
    }
    return {
      message: `PixCode CLI updated from ${check.currentVersion} to ${check.latestVersion}. Restart PixCode to use the new version.`,
      ok: true,
    };
  } catch (error) {
    return {
      message: `Update failed: ${error instanceof Error ? error.message : String(error)}`,
      ok: false,
    };
  }
}

export async function runCliUpdateSlash(
  args: string,
  options: CliUpdateSlashOptions,
): Promise<string> {
  return (await runCliUpdateSlashResult(args, options)).message;
}
