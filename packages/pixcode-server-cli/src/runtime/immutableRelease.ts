import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { serverRuntimeManifestSchema, type ServerTarget } from "./manifest.js";

export interface ReleaseIdentity {
  archiveSha256: string;
  target: ServerTarget;
  version: string;
}

interface ReleaseIntegrity extends ReleaseIdentity {
  contentSha256: string;
}

export const RELEASE_INTEGRITY_FILE = ".release-integrity.json";

async function hashReleaseTree(root: string, relativeRoot = ""): Promise<string> {
  const hash = createHash("sha256");
  const visit = async (relativeDirectory: string): Promise<void> => {
    const entries = await readdir(join(root, relativeDirectory), { withFileTypes: true });
    entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    for (const entry of entries) {
      const relativePath = join(relativeDirectory, entry.name);
      if (relativePath === RELEASE_INTEGRITY_FILE) continue;
      const normalizedPath = relativePath.replaceAll("\\", "/");
      if (entry.isDirectory()) {
        hash.update(`directory\0${normalizedPath}\0`);
        await visit(relativePath);
        continue;
      }
      if (!entry.isFile()) throw new Error(`Unsupported release entry: ${normalizedPath}`);
      const fileStat = await stat(join(root, relativePath));
      hash.update(`file\0${normalizedPath}\0${fileStat.mode & 0o777}\0`);
      for await (const chunk of createReadStream(join(root, relativePath))) hash.update(chunk);
    }
  };
  await visit(relativeRoot);
  return hash.digest("hex");
}

function immutableReleaseConflict(releaseDir: string, error: unknown): Error {
  return new Error(
    `Existing immutable release conflict at ${releaseDir}: ${error instanceof Error ? error.message : String(error)}`,
  );
}

/**
 * An existing release with the same id has only two valid conclusions: matches this archive and is reusable, or is a damaged copy of this archive.
 * Bug reason (A2): old implementation also treated "integrity record matches this archive, but disk contents diverged from record" as a conflict,
 * so force-reinstalling the same archive always failed and forced users to manually delete releases/<id>. Missing records or records pointing to
 * another identity cannot prove it is a copy of this release, so they still fail as conflicts.
 */
async function inspectExistingRelease(
  releaseDir: string,
  expected: ReleaseIntegrity,
): Promise<"match" | "damaged"> {
  let integrity: Partial<ReleaseIntegrity>;
  try {
    integrity = JSON.parse(
      await readFile(join(releaseDir, RELEASE_INTEGRITY_FILE), "utf8"),
    ) as Partial<ReleaseIntegrity>;
  } catch (error) {
    throw immutableReleaseConflict(releaseDir, error);
  }
  if (
    integrity.archiveSha256 !== expected.archiveSha256 ||
    integrity.contentSha256 !== expected.contentSha256 ||
    integrity.target !== expected.target ||
    integrity.version !== expected.version
  ) {
    throw immutableReleaseConflict(releaseDir, "identity mismatch");
  }
  try {
    const runtimeManifest = serverRuntimeManifestSchema.parse(
      JSON.parse(await readFile(join(releaseDir, "manifest.json"), "utf8")),
    );
    if (
      runtimeManifest.target !== expected.target ||
      runtimeManifest.appVersion !== expected.version
    ) {
      return "damaged";
    }
    return (await hashReleaseTree(releaseDir)) === expected.contentSha256 ? "match" : "damaged";
  } catch {
    return "damaged";
  }
}

async function assertExistingReleaseMatches(
  releaseDir: string,
  expected: ReleaseIntegrity,
): Promise<void> {
  if ((await inspectExistingRelease(releaseDir, expected)) !== "match") {
    throw immutableReleaseConflict(releaseDir, "content does not match its integrity record");
  }
}

async function replaceDamagedRelease(incomingDir: string, targetDir: string): Promise<void> {
  // Caller holds update.lock; first move the damaged copy to a hidden name in the same directory, then rename the verified incoming dir,
  // both renames on the same filesystem. If the second step fails, move it back to preserve the pre-repair disk state.
  const damagedDir = join(
    dirname(targetDir),
    `.damaged-${basename(targetDir)}-${process.pid}-${randomUUID()}`,
  );
  await rename(targetDir, damagedDir);
  try {
    await rename(incomingDir, targetDir);
  } catch (error) {
    try {
      await rename(damagedDir, targetDir);
    } catch (rollbackError) {
      // Bug reason (CR-01): restoring the damaged dir used to swallow errors and report only the second error; releases/<id> was missing
      // while current.json still pointed to it, hiding both the missing dir and damaged copy location. There is no atomic swap between the two steps,
      // so we cannot guarantee the old dir returns to place and must report truthfully; reinstalling when target is missing recovers via normal promote.
      throw new AggregateError(
        [error, rollbackError],
        `Failed to replace damaged release ${targetDir}: ${error instanceof Error ? error.message : String(error)}; ` +
          `restoring it also failed: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}. ` +
          `The damaged copy is kept at ${damagedDir}; reinstall to recover.`,
      );
    }
    throw error;
  }
  await rm(damagedDir, { recursive: true, force: true }).catch(() => undefined);
}

async function existingPathKind(path: string): Promise<"directory" | "other" | null> {
  try {
    return (await stat(path)).isDirectory() ? "directory" : "other";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function promoteImmutableReleaseDirectory(options: {
  incomingDir: string;
  targetDir: string;
  identity: ReleaseIdentity;
}): Promise<void> {
  if (!/^[a-f0-9]{64}$/iu.test(options.identity.archiveSha256)) {
    throw new Error(`Invalid release archive SHA-256: ${options.identity.archiveSha256}`);
  }
  const integrity: ReleaseIntegrity = {
    ...options.identity,
    archiveSha256: options.identity.archiveSha256.toLowerCase(),
    contentSha256: await hashReleaseTree(options.incomingDir),
  };
  await writeFile(
    join(options.incomingDir, RELEASE_INTEGRITY_FILE),
    `${JSON.stringify(integrity, null, 2)}\n`,
    { encoding: "utf8", mode: 0o600 },
  );
  let promoted = false;
  try {
    const existingKind = await existingPathKind(options.targetDir);
    if (existingKind !== null) {
      if (existingKind !== "directory") {
        throw new Error(
          `Existing immutable release conflict at ${options.targetDir}: target is not a directory`,
        );
      }
      if ((await inspectExistingRelease(options.targetDir, integrity)) === "match") return;
      await replaceDamagedRelease(options.incomingDir, options.targetDir);
      promoted = true;
      return;
    }
    try {
      await rename(options.incomingDir, options.targetDir);
      promoted = true;
    } catch (error) {
      // Concurrent publishers may both see the target missing initially. After rename fails, only verify and reuse
      // if the target was actually created by another publisher; ordinary EPERM on Windows must not masquerade as a hit.
      const racedKind = await existingPathKind(options.targetDir);
      if (racedKind !== "directory") throw error;
      await assertExistingReleaseMatches(options.targetDir, integrity);
    }
  } finally {
    // Neither reuse nor failure consumes incoming; always clean up so retries do not leave full releases behind.
    if (!promoted) await rm(options.incomingDir, { recursive: true, force: true });
  }
}
