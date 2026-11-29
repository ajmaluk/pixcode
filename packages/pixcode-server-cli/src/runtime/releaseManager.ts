import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createServiceLogger } from "@pixcode/services/node";
import { withFileLock } from "@pixcode/shared/node";
import {
  releaseManifestSchema,
  SERVER_CREDENTIAL_FORMAT,
  type ReleaseManifest,
} from "../contracts.js";
import type { ServerLayout } from "./paths.js";
import { ensureServerInstallOwnership } from "./installationOwnership.js";

const PRUNING_PREFIX = ".pruning-";
const log = createServiceLogger("server-release-manager");

interface UpdateTransaction {
  previous: ReleaseManifest | null;
}

async function renameWithWindowsRetry(temporary: string, path: string): Promise<void> {
  // Concurrent writes each hold a unique temp file, but when rename replaces the same target on Windows,
  // the target file is briefly in a replacing state and a later rename fails with EPERM (POSIX atomic replace has no such contention).
  // Semantically concurrent writes allow "last write wins", so bounded backoff retries on EPERM/EBUSY converge;
  // POSIX hosts never trigger retries, leaving behavior unchanged.
  const maxAttempts = process.platform === "win32" ? 5 : 1;
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(temporary, path);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | null)?.code;
      if (attempt >= maxAttempts || (code !== "EPERM" && code !== "EBUSY")) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 10 * attempt));
    }
  }
}

async function atomicWriteJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  // Two lifecycle operations in the same process may write to the same temp file in the same millisecond;
  // the first to finish rename would make the other fail with ENOENT. A random suffix gives each atomic write a unique temp path.
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    await renameWithWindowsRetry(temporary, path);
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

export class ReleaseManager {
  public constructor(private readonly layout: ServerLayout) {}

  public async ensure(): Promise<void> {
    await Promise.all([
      mkdir(this.layout.serverRoot, { recursive: true, mode: 0o700 }),
      mkdir(this.layout.releasesDir, { recursive: true, mode: 0o700 }),
      mkdir(this.layout.runDir, { recursive: true, mode: 0o700 }),
    ]);
    await ensureServerInstallOwnership(this.layout);
  }

  public async beginUpdate(previous: ReleaseManifest | null): Promise<void> {
    await atomicWriteJson(this.layout.updateTransactionFile, { previous });
  }

  public async completeUpdate(): Promise<void> {
    await rm(this.layout.updateTransactionFile, { force: true });
  }

  public async applyPendingWithTransaction(
    previous: ReleaseManifest | null,
  ): Promise<ReleaseManifest> {
    await this.beginUpdate(previous);
    return await this.applyPending();
  }

  public async recoverInterruptedUpdate(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.layout.updateTransactionFile, "utf8");
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
      throw error;
    }
    let transaction: UpdateTransaction;
    try {
      const parsed = JSON.parse(raw) as { previous?: unknown };
      transaction = {
        previous: parsed.previous === null ? null : releaseManifestSchema.parse(parsed.previous),
      };
    } catch (error: unknown) {
      throw new Error(`Update transaction is invalid: ${this.layout.updateTransactionFile}`, {
        cause: error,
      });
    }
    // applyPending switches `current` before deleting `pending`; if the process exits before Core is ready,
    // `current` may point to a release that never started successfully.
    // On startup, prioritize restoring the previous pointer from the transaction; if recovery fails, keep the marker so future startups continue to fail closed.
    await this.restoreCurrent(transaction.previous);
    await this.completeUpdate();
  }

  public async readCurrent(): Promise<ReleaseManifest | null> {
    return await this.readManifest(this.layout.currentFile);
  }

  public async readCurrentForExecution(): Promise<ReleaseManifest | null> {
    const manifest = await this.readCurrent();
    if (!manifest) return null;
    // Write paths for current.json all validate releaseDir, but local leftovers or external tampering could still
    // let the startup side read an out-of-bounds pointer. Re-validate boundaries before launching Core so reading recovery/update metadata is not mistaken for execution authorization.
    await this.assertReleaseDir(manifest);
    return manifest;
  }

  public async readPending(): Promise<ReleaseManifest | null> {
    return await this.readManifest(this.layout.pendingFile);
  }

  public async removePending(): Promise<void> {
    await rm(this.layout.pendingFile, { force: true });
  }

  /**
   * The marker is valid only while `releaseId` equals `current.json`: subsequent upgrades or failed rollbacks
   * to another release naturally invalidate it without relying on extra cleanup timing.
   */
  public async markDowngrade(target: ReleaseManifest, fromVersion: string): Promise<void> {
    await atomicWriteJson(this.layout.downgradeMarkerFile, {
      releaseId: target.releaseId,
      fromVersion,
    });
  }

  public async writePending(manifest: ReleaseManifest): Promise<void> {
    const parsed = releaseManifestSchema.parse({
      ...manifest,
      releaseDir: resolve(manifest.releaseDir),
    });
    await this.assertReleaseDir(parsed);
    await atomicWriteJson(this.layout.pendingFile, parsed);
  }

  public async applyPending(): Promise<ReleaseManifest> {
    const pending = await this.readPending();
    if (!pending) {
      throw new Error("No pending release is prepared");
    }
    await this.assertReleaseDir(pending);
    await this.assertCredentialCompatibility(pending);
    await atomicWriteJson(this.layout.currentFile, pending);
    await rm(this.layout.pendingFile, { force: true });
    return pending;
  }

  public async restoreCurrent(manifest: ReleaseManifest | null): Promise<void> {
    if (manifest) {
      await this.assertReleaseDir(manifest);
      await this.assertCredentialCompatibility(manifest);
      await atomicWriteJson(this.layout.currentFile, manifest);
      return;
    }
    await rm(this.layout.currentFile, { force: true });
  }

  private async assertCredentialCompatibility(manifest: ReleaseManifest): Promise<void> {
    // Legacy releases only read the shared store; rollback protection keeps checking the shared store, unaffected by Server's own store.
    const filePath = this.layout.sharedCredentialsFile;
    await withFileLock(filePath, async () => {
      const raw = await readFile(filePath, "utf8").catch((error) => {
        if ((error as { code?: string }).code === "ENOENT") return "";
        throw error;
      });
      if (!raw.includes("enc:v2:")) return;
      const metadata = await readFile(join(manifest.releaseDir, "runtime", "package.json"), "utf8")
        .then((value) => JSON.parse(value) as { pixcodeCredentialFormat?: unknown })
        .catch(() => null);
      if (metadata?.pixcodeCredentialFormat === SERVER_CREDENTIAL_FORMAT) return;
      // Legacy versions treat unknown ciphertext as a token and wipe the account after 401. Prefer preserving state and refusing downgrade.
      throw Object.assign(
        new Error(
          "Cannot roll back to a release that cannot read current encrypted credentials. Credentials are preserved; use a compatible release to recover.",
        ),
        {
          code: "CREDENTIAL_ROLLBACK_INCOMPATIBLE",
        },
      );
    });
  }

  /**
   * Reclaims old releases after a successful generational update, keeping only directories referenced by `current`, the replaced `previous`, and `pending`.
   * Bug reason: each version update adds a full release (~300MB+ unpacked) and was never pruned, causing remote disk usage to grow linearly with versions.
   * Callers must hold `update.lock`, and both pointer switch and daemon convergence must be complete;
   * this method uses `current.json` on disk to determine whether generation changed, skipping pruning when unchanged (initial install or reinstalling the same release).
   */
  public async pruneReleases(previous: ReleaseManifest | null): Promise<void> {
    const current = await this.readCurrent();
    if (!current || !previous) return;
    const pending = await this.readPending();
    const currentName = await this.releaseDirName(current);
    const previousName = await this.releaseDirName(previous);
    if (currentName === previousName) return;
    const retained = new Set([currentName, previousName]);
    if (pending) retained.add(await this.releaseDirName(pending));
    for (const entry of await readdir(this.layout.releasesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const entryPath = join(this.layout.releasesDir, entry.name);
      try {
        if (entry.name.startsWith(PRUNING_PREFIX)) {
          await rm(entryPath, { recursive: true, force: true });
          continue;
        }
        if (entry.name.startsWith(".") || retained.has(entry.name)) continue;
        // Rename to a hidden name before deleting: if interrupted, only `.pruning-*` remains rather than a partial
        // `releases/<id>` directory missing its integrity record, which would otherwise conflict on reinstall promote.
        const pruningPath = join(
          this.layout.releasesDir,
          `${PRUNING_PREFIX}${entry.name}-${randomUUID()}`,
        );
        await rename(entryPath, pruningPath);
        await rm(pruningPath, { recursive: true, force: true });
        log.info("pruned inactive release", { releaseId: entry.name });
      } catch (error: unknown) {
        // Pruning is only cleanup: per-item failures such as locked Windows directories must not turn a successful update into a failure.
        log.warn("failed to prune inactive release", { releaseId: entry.name, error });
      }
    }
  }

  /** Resolves the direct child directory name under `releases/` pointed to by manifest; throws if boundary cannot be proven so caller aborts pruning. */
  private async releaseDirName(manifest: ReleaseManifest): Promise<string> {
    const releaseDir = resolve(manifest.releaseDir);
    const canonicalReleaseDir = await realpath(releaseDir).catch(() => releaseDir);
    const canonicalReleasesDir = await realpath(this.layout.releasesDir).catch(() =>
      resolve(this.layout.releasesDir),
    );
    const name = relative(canonicalReleasesDir, canonicalReleaseDir);
    if (!name || name.startsWith(".") || name.includes(sep) || isAbsolute(name)) {
      throw new Error(`Release directory is not a direct child of releases: ${releaseDir}`);
    }
    return name;
  }

  private async readManifest(path: string): Promise<ReleaseManifest | null> {
    try {
      const raw = await readFile(path, "utf8");
      return releaseManifestSchema.parse(JSON.parse(raw));
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
      throw error;
    }
  }

  private async assertReleaseDir(manifest: ReleaseManifest): Promise<void> {
    const releaseDir = resolve(manifest.releaseDir);
    // Canonical server root collapses symlinks like /var to physical paths, while old manifests may still store alias paths.
    // Canonicalize when validating boundaries so valid historical releases are not falsely rejected as out-of-bounds.
    const canonicalReleaseDir = await realpath(releaseDir).catch(() => releaseDir);
    const canonicalReleasesDir = await realpath(this.layout.releasesDir).catch(() =>
      resolve(this.layout.releasesDir),
    );
    if (
      !canonicalReleaseDir.startsWith(
        `${canonicalReleasesDir}${process.platform === "win32" ? "\\" : "/"}`,
      )
    ) {
      throw new Error("Release directory must be inside the server releases directory");
    }
    const releaseStat = await stat(releaseDir).catch(() => null);
    if (!releaseStat?.isDirectory()) {
      throw new Error(`Release directory does not exist: ${releaseDir}`);
    }
  }
}
