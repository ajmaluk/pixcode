import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import type { SourceServerReleaseArchive, SourceServerReleaseDescriptor } from "@pixcode/shared";
import { normalizeRemoteArch, normalizeRemotePlatform } from "@pixcode/server/remote/detectEnv.js";

export function selectSourceServerReleaseArchive(
  descriptor: SourceServerReleaseDescriptor,
  environment: { platform: string; arch: string },
): SourceServerReleaseArchive {
  // Root cause: The old use case fixedly destroyed the x64 package, the ARM64 target was still installed normally, and was subsequently misjudged as an error.
  // Uses each remote's own schema and descriptor filename, which cannot be inferred from the Desktop schema or another target.
  const target = `${normalizeRemotePlatform(environment.platform)}-${normalizeRemoteArch(environment.arch)}`;
  const matches = descriptor.archives.filter((archive) => archive.target === target);
  if (matches.length !== 1) {
    throw new Error(
      `Expected exactly one Source Server archive for ${target}, received ${matches.length}`,
    );
  }
  return matches[0]!;
}

export async function withSourceServerReleaseFileFault<T>(
  path: string,
  replacement: string | Uint8Array | null,
  run: () => Promise<T>,
): Promise<T> {
  const backup = `${path}.${randomUUID()}.fault-backup`;
  // Root cause: File recovery was skipped due to assertion error; overwriting staged hard links directly would also pollute the source package.
  // Keep the original inode, create a new fault file, and restore the original file on all exit paths.
  await rename(path, backup);
  try {
    if (replacement !== null) await writeFile(path, replacement);
    return await run();
  } finally {
    await rm(path, { force: true });
    await rename(backup, path);
  }
}
