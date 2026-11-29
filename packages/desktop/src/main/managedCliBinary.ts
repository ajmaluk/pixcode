import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, constants as fsConstants } from "node:fs";
import { access, chmod, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { get as httpsGet } from "node:https";
import { delimiter, dirname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { extract as extractTar } from "tar";
import yauzl from "yauzl";
import { getElectronAppPath } from "./desktopElectronApp.js";

/**
 * PixCode-managed official CLI binaries (`gh` and `glab`).
 *
 * Connect GitHub/GitLab must work on every supported platform without the
 * user installing anything. Resolution order: a system CLI already on PATH
 * wins; otherwise a previously downloaded PixCode-managed copy is reused;
 * otherwise the pinned official release for this platform/arch is downloaded
 * over HTTPS, verified against the publisher's SHA-256 checksums, and stored
 * under the app data directory. An unverified archive is never executed.
 */

const DOWNLOAD_TIMEOUT_MS = 120_000;
const MAX_DOWNLOAD_BYTES = 256 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 512 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const VERSION_TIMEOUT_MS = 15_000;

/**
 * Merge case-variant PATH keys (Windows `Path`/`PATH`) and prepend/append
 * common POSIX CLI locations when running GUI launches on macOS/Linux.
 */
export function buildManagedCliEnv(baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  // Windows environment variables may retain the `Path` key after spread; overwriting `PATH` directly will lose the system directory and leave the double key.
  const env: NodeJS.ProcessEnv = { ...baseEnv };
  const pathEntries: string[] = [];
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === "PATH") {
      if (env[key]) pathEntries.push(env[key]);
      delete env[key];
    }
  }
  if (process.platform !== "win32") {
    pathEntries.push("/opt/homebrew/bin", "/usr/local/bin");
  }
  const merged = pathEntries.filter(Boolean).join(delimiter);
  if (merged) env.PATH = merged;
  return env;
}

const CLI_ENV = buildManagedCliEnv();

interface CliAsset {
  fileName: string;
  archiveUrl: string;
  checksumsUrl: string;
  executableName: string;
  /** Candidate paths of the executable inside the extracted archive. */
  extractedCandidates: string[];
}

interface CliSpec {
  toolName: string;
  version: string;
  assetForPlatform: () => CliAsset | null;
}

function exeName(base: string): string {
  return process.platform === "win32" ? `${base}.exe` : base;
}

const GH_VERSION = "2.103.3";
const ghSpec: CliSpec = {
  toolName: "gh",
  version: GH_VERSION,
  assetForPlatform: () => {
    const targets: Record<string, { os: string; arch: string; ext: string }> = {
      "darwin-arm64": { os: "macOS", arch: "arm64", ext: "zip" },
      "darwin-x64": { os: "macOS", arch: "amd64", ext: "zip" },
      "win32-x64": { os: "windows", arch: "amd64", ext: "zip" },
      "win32-arm64": { os: "windows", arch: "arm64", ext: "zip" },
      "linux-x64": { os: "linux", arch: "amd64", ext: "tar.gz" },
      "linux-arm64": { os: "linux", arch: "arm64", ext: "tar.gz" },
    };
    const target = targets[`${process.platform}-${process.arch}`];
    if (!target) return null;
    const base = `gh_${GH_VERSION}_${target.os}_${target.arch}`;
    return {
      fileName: `${base}.${target.ext}`,
      archiveUrl: `https://github.com/cli/cli/releases/download/v${GH_VERSION}/${base}.${target.ext}`,
      checksumsUrl: `https://github.com/cli/cli/releases/download/v${GH_VERSION}/gh_${GH_VERSION}_checksums.txt`,
      executableName: exeName("gh"),
      extractedCandidates: [join(base, "bin", exeName("gh")), join("bin", exeName("gh"))],
    };
  },
};

const GLAB_VERSION = "1.133.0";
const glabSpec: CliSpec = {
  toolName: "glab",
  version: GLAB_VERSION,
  assetForPlatform: () => {
    const targets: Record<string, { os: string; arch: string; ext: string }> = {
      "darwin-arm64": { os: "darwin", arch: "arm64", ext: "tar.gz" },
      "darwin-x64": { os: "darwin", arch: "amd64", ext: "tar.gz" },
      "win32-x64": { os: "windows", arch: "amd64", ext: "zip" },
      // GitLab CLI v1.133.0 publishes a native windows_arm64.zip archive.
      "win32-arm64": { os: "windows", arch: "arm64", ext: "zip" },
      "linux-x64": { os: "linux", arch: "amd64", ext: "tar.gz" },
      "linux-arm64": { os: "linux", arch: "arm64", ext: "tar.gz" },
    };
    const target = targets[`${process.platform}-${process.arch}`];
    if (!target) return null;
    const fileName = `glab_${GLAB_VERSION}_${target.os}_${target.arch}.${target.ext}`;
    return {
      fileName,
      archiveUrl: `https://gitlab.com/gitlab-org/cli/-/releases/v${GLAB_VERSION}/downloads/${fileName}`,
      checksumsUrl: `https://gitlab.com/api/v4/projects/gitlab-org%2Fcli/packages/generic/glab/${GLAB_VERSION}/checksums.txt`,
      executableName: exeName("glab"),
      extractedCandidates: [join("bin", exeName("glab")), exeName("glab")],
    };
  },
};

function managedDir(spec: CliSpec): string {
  return join(getElectronAppPath("userData"), "tools", spec.toolName, spec.version);
}

function runVersion(binary: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      binary,
      ["--version"],
      { timeout: VERSION_TIMEOUT_MS, windowsHide: true, env: CLI_ENV },
      (error) => resolve(!error),
    );
  });
}

/** System CLI first, then the PixCode-managed copy; null when neither works. */
async function resolveBinary(spec: CliSpec): Promise<string | null> {
  if (await runVersion(spec.toolName)) return spec.toolName;
  const asset = spec.assetForPlatform();
  if (!asset) return null;
  const managed = join(managedDir(spec), asset.executableName);
  try {
    await access(managed, fsConstants.X_OK);
  } catch {
    return null;
  }
  return (await runVersion(managed)) ? managed : null;
}

function download(
  url: string,
  redirectsLeft: number,
  deadlineMs = Date.now() + DOWNLOAD_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Download cancelled."));
      return;
    }
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) {
      reject(new Error("Download timed out."));
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      reject(new Error("Invalid download address."));
      return;
    }
    if (parsed.protocol !== "https:") {
      reject(new Error("Refused a non-HTTPS download."));
      return;
    }
    let activeRequest: ReturnType<typeof httpsGet> | null = null;
    let settled = false;
    const finish = (err?: Error, value?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadlineTimer);
      signal?.removeEventListener("abort", onAbort);
      if (err) reject(err);
      else resolve(value!);
    };
    const onAbort = () => {
      const cancelError = new Error("Download cancelled.");
      activeRequest?.destroy(cancelError);
      finish(cancelError);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    // Both redirection and slow streaming require a total time limit and cannot rely solely on socket idle timeout.
    const deadlineTimer = setTimeout(() => {
      const timeoutError = new Error("Download timed out.");
      activeRequest?.destroy(timeoutError);
      finish(timeoutError);
    }, remainingMs);

    activeRequest = httpsGet(parsed, { timeout: remainingMs }, (response) => {
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        if (redirectsLeft <= 0) {
          finish(new Error("Too many redirects while downloading."));
          return;
        }
        clearTimeout(deadlineTimer);
        signal?.removeEventListener("abort", onAbort);
        download(
          new URL(response.headers.location, parsed).toString(),
          redirectsLeft - 1,
          deadlineMs,
          signal,
        ).then(
          (buf) => {
            if (!settled) {
              settled = true;
              resolve(buf);
            }
          },
          (err: unknown) => {
            if (!settled) {
              settled = true;
              reject(err);
            }
          },
        );
        return;
      }
      if (status !== 200) {
        response.resume();
        finish(new Error(`Download failed (HTTP ${status}).`));
        return;
      }
      const chunks: Buffer[] = [];
      let receivedBytes = 0;
      response.on("data", (chunk: Buffer) => {
        receivedBytes += chunk.length;
        if (receivedBytes > MAX_DOWNLOAD_BYTES) {
          activeRequest?.destroy(new Error("Download was unexpectedly large."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => finish(undefined, Buffer.concat(chunks)));
      response.on("error", (err) => finish(err instanceof Error ? err : new Error(String(err))));
    });
    activeRequest.on("timeout", () => activeRequest?.destroy(new Error("Download timed out.")));
    activeRequest.on("error", (err) => finish(err instanceof Error ? err : new Error(String(err))));
  });
}

function expectedChecksum(checksumsText: string, fileName: string): string | null {
  for (const line of checksumsText.split(/\r?\n/)) {
    const match = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    const hash = match?.[1];
    const name = match?.[2];
    if (hash && name && name.trim() === fileName) return hash.toLowerCase();
  }
  return null;
}

function safeExtractPath(destDir: string, entryName: string): string {
  const root = resolve(destDir);
  const target = resolve(root, entryName);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    throw new Error("Download archive contained an unsafe file path.");
  }
  return target;
}

async function extractZipArchive(archivePath: string, destDir: string): Promise<void> {
  // Use the built-in yauzl to decompress .zip and avoid relying on differences in zip support by external OS tar (such as being preempted by GNU tar on Windows/Linux).
  const zipfile = await new Promise<yauzl.ZipFile>((resolveOpen, rejectOpen) => {
    yauzl.open(archivePath, { lazyEntries: true }, (err, file) => {
      if (err || !file) rejectOpen(err ?? new Error("Could not unpack the download."));
      else resolveOpen(file);
    });
  });

  let extractedBytes = 0;
  try {
    await new Promise<void>((resolveDone, rejectDone) => {
      let failed = false;
      const fail = (err: unknown) => {
        if (failed) return;
        failed = true;
        rejectDone(err instanceof Error ? err : new Error("Could not unpack the download."));
      };
      zipfile.on("error", fail);
      zipfile.on("end", () => {
        if (!failed) resolveDone();
      });
      zipfile.on("entry", (entry: yauzl.Entry) => {
        if (failed) return;
        const unixMode = (entry.externalFileAttributes >>> 16) & 0o170000;
        if (unixMode === 0o120000) {
          fail(new Error("Unexpected symlink in archive."));
          return;
        }
        let target: string;
        try {
          target = safeExtractPath(destDir, entry.fileName);
        } catch (err) {
          fail(err);
          return;
        }
        if (entry.fileName.endsWith("/")) {
          mkdir(target, { recursive: true }).then(() => zipfile.readEntry(), fail);
          return;
        }
        mkdir(dirname(target), { recursive: true })
          .then(() => {
            zipfile.openReadStream(entry, (streamErr, readStream) => {
              if (streamErr || !readStream) {
                fail(streamErr ?? new Error("Could not unpack the download."));
                return;
              }
              readStream.on("data", (chunk: Buffer) => {
                extractedBytes += chunk.length;
                if (extractedBytes > MAX_EXTRACTED_BYTES) {
                  readStream.destroy(new Error("Download archive unpacked too much data."));
                }
              });
              const mode = (entry.externalFileAttributes >>> 16) & 0o777 || 0o644;
              pipeline(readStream, createWriteStream(target, { mode })).then(
                () => zipfile.readEntry(),
                fail,
              );
            });
          })
          .catch(fail);
      });
      zipfile.readEntry();
    });
  } finally {
    try {
      zipfile.close();
    } catch {
      // Ignore double-close.
    }
  }
}

async function extractArchive(archivePath: string, destDir: string): Promise<void> {
  if (archivePath.endsWith(".zip")) {
    await extractZipArchive(archivePath, destDir);
    return;
  }
  await extractTar({
    file: archivePath,
    cwd: destDir,
    filter: (_path, entry) => {
      const entryType = "type" in entry ? entry.type : undefined;
      return entryType !== "SymbolicLink" && entryType !== "Link";
    },
  });
}

async function downloadManaged(
  spec: CliSpec,
  asset: CliAsset,
  signal?: AbortSignal,
): Promise<string> {
  const dir = managedDir(spec);
  await mkdir(dir, { recursive: true });
  const staging = await mkdtemp(join(dir, ".staging-"));
  try {
    const deadlineMs = Date.now() + DOWNLOAD_TIMEOUT_MS;
    const [archive, checksums] = await Promise.all([
      download(asset.archiveUrl, MAX_REDIRECTS, deadlineMs, signal),
      download(asset.checksumsUrl, MAX_REDIRECTS, deadlineMs, signal),
    ]);
    const expected = expectedChecksum(checksums.toString("utf8"), asset.fileName);
    if (!expected) {
      throw new Error("The publisher did not provide a checksum for this download.");
    }
    const actual = createHash("sha256").update(archive).digest("hex");
    if (actual !== expected) {
      throw new Error("The download failed its security check.");
    }
    const archivePath = join(staging, asset.fileName);
    await writeFile(archivePath, archive);
    await extractArchive(archivePath, staging);
    let extracted: string | null = null;
    for (const candidate of asset.extractedCandidates) {
      const candidatePath = join(staging, candidate);
      try {
        await access(candidatePath, fsConstants.F_OK);
        extracted = candidatePath;
        break;
      } catch {
        // Try the next candidate layout.
      }
    }
    if (!extracted) throw new Error("The download did not contain the expected program.");
    const target = join(dir, asset.executableName);
    await rename(extracted, target);
    if (process.platform !== "win32") await chmod(target, 0o755);
    if (!(await runVersion(target))) {
      throw new Error("The downloaded program could not start.");
    }
    return target;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

const ensureInFlight = new Map<string, Promise<string>>();

/**
 * Resolve a usable CLI, downloading the pinned official release when needed.
 * Throws an Error with an English, user-safe message on failure.
 */
async function ensureBinary(
  spec: CliSpec,
  displayName: string,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) {
    throw new Error("Download cancelled.");
  }
  const existing = await resolveBinary(spec);
  if (existing) return existing;
  const asset = spec.assetForPlatform();
  if (!asset) {
    throw new Error(`${displayName} connection is not supported on this computer yet.`);
  }
  let inFlight = ensureInFlight.get(spec.toolName);
  if (!inFlight) {
    inFlight = downloadManaged(spec, asset, signal).finally(() => {
      ensureInFlight.delete(spec.toolName);
    });
    ensureInFlight.set(spec.toolName, inFlight);
  }
  try {
    if (!signal) return await inFlight;
    return await new Promise<string>((resolveWait, rejectWait) => {
      const onAbort = () => rejectWait(new Error("Download cancelled."));
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
      inFlight.then(
        (res) => {
          signal.removeEventListener("abort", onAbort);
          resolveWait(res);
        },
        (err) => {
          signal.removeEventListener("abort", onAbort);
          rejectWait(err);
        },
      );
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Download failed.";
    throw new Error(
      `PixCode could not prepare the ${displayName} CLI (${detail}) Check your connection and try connecting again.`,
    );
  }
}

export function resolveGhBinary(): Promise<string | null> {
  return resolveBinary(ghSpec);
}

export function ensureGhBinary(signal?: AbortSignal): Promise<string> {
  return ensureBinary(ghSpec, "GitHub", signal);
}

export function resolveGlabBinary(): Promise<string | null> {
  return resolveBinary(glabSpec);
}

export function ensureGlabBinary(signal?: AbortSignal): Promise<string> {
  return ensureBinary(glabSpec, "GitLab", signal);
}

/** Managed tool directories for PATH injection into agent host processes. */
export function managedCliToolDirs(): string[] {
  return [managedDir(ghSpec), managedDir(glabSpec)];
}
