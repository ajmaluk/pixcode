import { normalizeRemoteConnectionError } from "@pixcode/shared";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { dirname, join } from "node:path";
import {
  SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME,
  PIXCODE_VERSION,
  normalizeRemoteAssetInstallMode,
  sourceServerReleaseDescriptorSchema,
  type RemoteTarget,
  type SourceServerReleaseArchive,
  type SourceServerReleaseDescriptor,
} from "@pixcode/shared";
import {
  buildReleaseAssetUrlCandidates,
  buildReleaseBaseCandidates,
} from "@pixcode/server/remote/remoteAssetCdn.js";
import {
  resolveRemoteAssetFetch,
  type RemoteAssetNetworkPort,
} from "@pixcode/server/remote/remoteAssetNetwork.js";
import { createUnsupportedRemotePlatformError } from "@pixcode/server/remote/remotePlatformSupport.js";
import type {
  ServerReleaseAsset,
  SourceServerProbeResult,
  TransportContext,
} from "@pixcode/server/source-server";
import type { WindowRemoteAssetDirs } from "./windowRemoteConnectionRegistry.js";

/** The caller context of release parsing: the native request response is canceled, and the native download progresses according to the `download` stage (R3 §6.3). */
export interface SourceServerReleaseResolveOptions extends Pick<
  TransportContext,
  "signal" | "onLog"
> {
  metadataOnly?: boolean;
}

interface ResolvedDescriptor {
  descriptor: SourceServerReleaseDescriptor;
  releaseBases: string[];
}

async function pathExists(path: string): Promise<boolean> {
  return await access(path).then(
    () => true,
    () => false,
  );
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function verifyArchive(path: string, archive: SourceServerReleaseArchive): Promise<boolean> {
  const fileStat = await stat(path).catch(() => null);
  if (!fileStat?.isFile() || fileStat.size !== archive.sizeBytes) return false;
  return (await sha256File(path)) === archive.sha256;
}

function readDescriptor(text: string): SourceServerReleaseDescriptor {
  const descriptor = sourceServerReleaseDescriptorSchema.parse(JSON.parse(text));
  if (descriptor.version !== PIXCODE_VERSION) {
    throw new Error(
      `Source Server descriptor version mismatch: expected ${PIXCODE_VERSION}, received ${descriptor.version}`,
    );
  }
  return descriptor;
}

function findArchive(
  descriptor: SourceServerReleaseDescriptor,
  target: string,
): SourceServerReleaseArchive {
  const archive = descriptor.archives.find((candidate) => candidate.target === target);
  if (!archive) throw new Error(`Source Server descriptor is missing target: ${target}`);
  return archive;
}

function resolveArchiveUrls(releaseBases: string[], archive: SourceServerReleaseArchive): string[] {
  const absolute = archive.urls.filter((url) => /^https?:\/\//u.test(url));
  const relative = archive.urls.filter((url) => !/^https?:\/\//u.test(url));
  return Array.from(
    new Set([...absolute, ...buildReleaseAssetUrlCandidates(releaseBases, relative)]),
  );
}

async function writeTextAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, text, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

async function resolveLocalDescriptor(
  releaseDir: string,
  target: string,
): Promise<{ archive: SourceServerReleaseArchive; archivePath: string } | null> {
  const descriptorPath = join(releaseDir, SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME);
  if (!(await pathExists(descriptorPath))) return null;
  const descriptor = readDescriptor(await readFile(descriptorPath, "utf8"));
  const archive = findArchive(descriptor, target);
  const archivePath = join(releaseDir, archive.fileName);
  if (!(await verifyArchive(archivePath, archive))) {
    throw new Error(`Source Server local archive failed descriptor verification: ${archivePath}`);
  }
  return { archive, archivePath };
}

async function resolveRemoteDescriptor(
  remoteAssets: WindowRemoteAssetDirs,
  cacheRoot: string | null,
  remoteAssetNetwork?: RemoteAssetNetworkPort,
  signal?: AbortSignal,
): Promise<ResolvedDescriptor> {
  const releaseBases = buildReleaseBaseCandidates(
    remoteAssets.remoteCdnBaseUrls ??
      (remoteAssets.remoteCdnBaseUrl ? [remoteAssets.remoteCdnBaseUrl] : []),
    PIXCODE_VERSION,
  );
  const descriptorUrls = buildReleaseAssetUrlCandidates(releaseBases, [
    SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME,
  ]);
  const cachedDescriptorPath = cacheRoot
    ? join(cacheRoot, SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME)
    : null;
  let lastError: unknown;
  const fetchImpl = resolveRemoteAssetFetch(remoteAssetNetwork);
  for (const url of descriptorUrls) {
    try {
      const response = await fetchImpl(url, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      const descriptor = readDescriptor(text);
      if (cachedDescriptorPath) await writeTextAtomic(cachedDescriptorPath, text);
      return { descriptor, releaseBases };
    } catch (error) {
      // Cancellation is not a candidate address failure: no more attempts are made to the next address, and no fallback to the cached descriptor is made.
      signal?.throwIfAborted();
      lastError = error;
    }
  }
  if (cachedDescriptorPath && (await pathExists(cachedDescriptorPath))) {
    return {
      descriptor: readDescriptor(await readFile(cachedDescriptorPath, "utf8")),
      releaseBases,
    };
  }
  throw new Error("Unable to resolve Source Server release descriptor", { cause: lastError });
}

/** Native download progress: The message format is consistent with the upload progress. It is written once every 500 milliseconds at most, and 100% is added when the download is completed. */
function createDownloadProgress(totalBytes: number, onLog: TransportContext["onLog"]) {
  const startedAt = Date.now();
  let receivedBytes = 0;
  // The first progress also waits for 500 milliseconds: the speed calculated based only on the first data block is too high, which will distort the estimated remaining time.
  let reportedAt = startedAt;
  const report = () => {
    reportedAt = Date.now();
    const progress = totalBytes > 0 ? Math.min(1, receivedBytes / totalBytes) : 0;
    const seconds = Math.max(0.001, (reportedAt - startedAt) / 1000);
    onLog?.({
      phase: "download",
      message: `download progress: ${(progress * 100).toFixed(1)}% (${(receivedBytes / 1048576).toFixed(1)}/${(totalBytes / 1048576).toFixed(1)} MB, ${(receivedBytes / 1048576 / seconds).toFixed(2)} MB/s)`,
      progress,
    });
  };
  return {
    add(bytes: number) {
      receivedBytes += bytes;
      if (Date.now() - reportedAt >= 500) report();
    },
    finish: report,
  };
}

async function downloadArchive(
  archive: SourceServerReleaseArchive,
  urls: string[],
  cacheRoot: string,
  remoteAssetNetwork?: RemoteAssetNetworkPort,
  { signal, onLog }: Pick<TransportContext, "signal" | "onLog"> = {},
): Promise<string> {
  await mkdir(cacheRoot, { recursive: true });
  const cached = join(cacheRoot, archive.fileName);
  if (await verifyArchive(cached, archive)) return cached;
  await rm(cached, { force: true });
  // Bug reason (ZCT-2117527614209818624): When downloading about 90MB archive here, no logs are written and no cancellation signal is received.
  // Under a slow network, the update stops at "Checking the remote device" for several minutes. The wizard cannot be canceled and can only wait until the download is completed or the network times out.
  onLog?.({ phase: "download", message: `Downloading Source Server ${archive.version}` });
  let lastError: unknown;
  const fetchImpl = resolveRemoteAssetFetch(remoteAssetNetwork);
  for (const url of urls) {
    const temporary = `${cached}.${process.pid}.${randomUUID()}.tmp`;
    try {
      const response = await fetchImpl(url, { signal });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      const progress = createDownloadProgress(archive.sizeBytes, onLog);
      await pipeline(
        Readable.fromWeb(response.body as never),
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            progress.add(chunk.length);
            yield chunk;
          }
        },
        createWriteStream(temporary, { mode: 0o600 }),
        { signal },
      );
      progress.finish();
      if (!(await verifyArchive(temporary, archive))) {
        throw new Error(`Source Server archive checksum mismatch: ${archive.fileName}`);
      }
      await rename(temporary, cached);
      return cached;
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      // Canceling a failure that is not a candidate address: it ends directly after deleting the temporary file and does not try the next address again.
      signal?.throwIfAborted();
      lastError = error;
    }
  }
  throw new Error(`Unable to download Source Server release ${archive.fileName}`, {
    cause: lastError,
  });
}

export async function resolveSourceServerReleaseAsset(
  ...args: Parameters<typeof resolveReleaseAsset>
): Promise<ServerReleaseAsset> {
  try {
    return await resolveReleaseAsset(...args);
  } catch (error) {
    // Reason for the bug: After the first installation passes the window's connection signal to the resolver, "Cancel Connection" aborts the download with an unreasonable abort().
    // What is thrown is a read-only DOMException; writing code to it here will throw a TypeError, and the cancellation will be recorded as a download failure (unknown, error level).
    // Cancellation is not a download failure, the cancellation reason is thrown as is, and the caller presses cancel to close.
    args[4]?.signal?.throwIfAborted();
    const failure = normalizeRemoteConnectionError(error, "download");
    throw Object.assign(error instanceof Error ? error : new Error(failure.message), failure);
  }
}

async function resolveReleaseAsset(
  probe: SourceServerProbeResult,
  remoteAssets: WindowRemoteAssetDirs,
  remoteTarget: Exclude<RemoteTarget, { kind: "server" }>,
  remoteAssetNetwork?: RemoteAssetNetworkPort,
  options: SourceServerReleaseResolveOptions = {},
): Promise<ServerReleaseAsset> {
  if (
    (probe.platform !== "linux" && probe.platform !== "darwin") ||
    (probe.arch !== "x64" && probe.arch !== "arm64")
  ) {
    // Bug reason: The English rejection message does not have a public code, and it is hidden as remote-download-failed in the download stage.
    // Devices such as riscv64 see "Download failed" and are advised to try again; the platform does not support the special code and the Chinese reason should be used.
    // Bug reason: The reason was once written as "Linux/macOS". The connection error desensitization treated the bare `/` after the space as a path and covered it to the end of the line.
    // Users only see "Linux [redacted-path] only". Desensitization cannot distinguish between paths and separators, so enumerate using commas instead.
    throw createUnsupportedRemotePlatformError(
      `Unsupported device ${probe.platform}-${probe.arch}: the remote service only ships Linux and macOS builds for x64 and arm64`,
    );
  }
  const target = `${probe.platform}-${probe.arch}`;
  const installMode =
    remoteTarget.kind === "ssh"
      ? normalizeRemoteAssetInstallMode(remoteTarget.assetInstallMode)
      : "local-download-upload";
  const cacheRoot = remoteAssets.remoteCacheDir
    ? join(remoteAssets.remoteCacheDir, "source-server", PIXCODE_VERSION)
    : null;

  if (
    remoteTarget.kind === "ssh" &&
    remoteAssets.sourceServerArtifactPolicy === "development-content-addressed"
  ) {
    if (!remoteAssets.mockCdnDir) {
      throw new Error(
        "Development Source Server release is unavailable; run pnpm bootstrap:with-remote",
      );
    }
    const releaseDir = join(remoteAssets.mockCdnDir, "releases", PIXCODE_VERSION);
    const local = await resolveLocalDescriptor(releaseDir, target);
    if (!local) {
      // Reason for the bug: The development state rollback CDN will disguise the bootstrap failure as a successful connection and continue to run the same version of the old code.
      // The content-addressed development strategy can only consume the current round of local descriptor/archive, and must explicitly fail when missing.
      throw new Error(
        "Development Source Server release descriptor is unavailable; run pnpm bootstrap:with-remote",
      );
    }
    return {
      localArchivePath: local.archivePath,
      target,
      version: PIXCODE_VERSION,
      sha256: local.archive.sha256,
      sizeBytes: local.archive.sizeBytes,
      urls: local.archive.urls,
    };
  }

  if (installMode === "local-download-upload") {
    // Reason for the bug: The development state once directly trusted dist-release of gitignore; the old package will still be deployed after the source code of the same version changes.
    // Now only local products written to mock-cdn in this round of staging and passed descriptor SHA/size verification are accepted.
    const localReleaseDirs = remoteAssets.mockCdnDir
      ? [join(remoteAssets.mockCdnDir, "releases", PIXCODE_VERSION)]
      : [];
    for (const releaseDir of localReleaseDirs) {
      const local = await resolveLocalDescriptor(releaseDir, target);
      if (!local) continue;
      return {
        localArchivePath: local.archivePath,
        target,
        version: PIXCODE_VERSION,
        sha256: local.archive.sha256,
        sizeBytes: local.archive.sizeBytes,
        urls: local.archive.urls,
      };
    }
  }

  const resolvedDescriptor = await resolveRemoteDescriptor(
    remoteAssets,
    cacheRoot,
    remoteAssetNetwork,
    options.signal,
  );
  const archive = findArchive(resolvedDescriptor.descriptor, target);
  const urls = resolveArchiveUrls(resolvedDescriptor.releaseBases, archive);
  if (installMode === "remote-download" || options.metadataOnly) {
    return {
      target,
      version: PIXCODE_VERSION,
      sha256: archive.sha256,
      sizeBytes: archive.sizeBytes,
      urls,
    };
  }
  if (!cacheRoot)
    throw new Error(`Source Server release cache is unavailable: ${archive.fileName}`);
  return {
    localArchivePath: await downloadArchive(archive, urls, cacheRoot, remoteAssetNetwork, options),
    target,
    version: PIXCODE_VERSION,
    sha256: archive.sha256,
    sizeBytes: archive.sizeBytes,
    urls,
  };
}
