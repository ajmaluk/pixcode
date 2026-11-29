import { createHash } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { acquireFileLock } from "./atomicFileLock.js";

const DEFAULT_LOCK_RETRY_DELAYS_MS = [25, 50, 100, 200, 400] as const;
const DEFAULT_LOCK_OWNERLESS_GRACE_MS = 100;
const DEFAULT_LOCK_MAX_WAIT_MS = 8_000;
const DEFAULT_RENAME_RETRY_DELAYS_MS = [50, 100, 200, 400, 800] as const;
const processFileLockTails = new Map<string, Promise<void>>();
const credentialOperationScope = new AsyncLocalStorage<ReadonlyMap<string, string>>();
export type CredentialFileGuard = <T>(operation: () => Promise<T>) => Promise<T>;

/** Cross-request flows like login preserve their initial generation and must not acquire a new generation on late response writes. */
export async function captureCredentialFileGuard(filePath: string): Promise<CredentialFileGuard> {
  const generation =
    credentialOperationScope.getStore()?.get(filePath) ?? (await credentialGeneration(filePath));
  const scope = new Map(credentialOperationScope.getStore());
  scope.set(filePath, generation);
  return (operation) =>
    credentialOperationScope.run(scope, async () => {
      await assertCredentialGeneration(filePath, generation);
      const result = await operation();
      await assertCredentialGeneration(filePath, generation);
      return result;
    });
}

/** Current recovery generation; empty string if file is absent. Advanced by both auto-reset and corruption recovery. */
export async function credentialGeneration(filePath: string): Promise<string> {
  try {
    return await readFile(`${filePath}.recovery-generation`, "utf8");
  } catch (error) {
    if (getErrorCode(error) === "ENOENT") return "";
    throw error;
  }
}

async function assertCredentialGeneration(filePath: string, expected: string): Promise<void> {
  if ((await credentialGeneration(filePath)) !== expected) {
    throw Object.assign(new Error("Credential store changed; retry with the current store"), {
      code: "PIXCODE_CREDENTIAL_STORE_CHANGED",
    });
  }
}

/**
 * Requests that encrypt before writing to disk acquire a recovery generation prior to encryption, and `withCredentialFileMutation` validates it under lock up to disk write.
 * Reuses the outer generation when already inside a generation scope (e.g. `captureCredentialFileGuard` during login).
 *
 * Bug reason: writers previously acquired a generation inside the file mutation flow after encrypting; when encryption (possibly via Main credential bridge) ran before auto-reset
 * and disk write ran after reset, the barrier picked up the new generation, overwriting the new login with old-key ciphertext while returning success.
 * Fix basis: every generation advance writes a new random value; the in-lock generation still matching the acquired value proves no reset occurred in between.
 */
export async function withCredentialGeneration<T>(
  filePath: string,
  operation: () => Promise<T>,
): Promise<T> {
  if (credentialOperationScope.getStore()?.has(filePath)) return operation();
  const scope = new Map(credentialOperationScope.getStore());
  scope.set(filePath, await credentialGeneration(filePath));
  return credentialOperationScope.run(scope, operation);
}

/** Recovery invalidates previously accepted stale reads/writes; generations are stored separately from credentials and cannot rely on in-process counters for cross-process checks. */
export async function withCredentialFileRead<T>(
  filePath: string,
  read: () => Promise<T>,
): Promise<T> {
  // Normal reads must not contend for the write lock: slow writes previously caused normal login reads to wait 8s and time out.
  // Before/after generation checks reject stale results spanning recovery; corrupt originals read before recovery replacement are still strictly parsed and rejected by the reader.
  const expected = credentialOperationScope.getStore()?.get(filePath);
  const current = await credentialGeneration(filePath);
  if (expected !== undefined) await assertCredentialGeneration(filePath, expected);
  const generation = expected ?? current;
  let result: T;
  try {
    result = await read();
  } catch (error) {
    await assertCredentialGeneration(filePath, generation);
    throw error;
  }
  await assertCredentialGeneration(filePath, generation);
  return result;
}

export async function withCredentialFileMutation<T>(
  filePath: string,
  mutate: () => Promise<T>,
): Promise<T> {
  const generation =
    credentialOperationScope.getStore()?.get(filePath) ?? (await credentialGeneration(filePath));
  return withFileLock(filePath, async () => {
    await assertCredentialGeneration(filePath, generation);
    return mutate();
  });
}

export interface SharedFileLockOptions {
  lockRetryDelaysMs?: readonly number[];
  lockOwnerlessGraceMs?: number;
  lockMaxWaitMs?: number;
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function isRetryableRenameError(error: unknown): boolean {
  const code = getErrorCode(error);
  return code === "EPERM" || code === "EBUSY" || code === "EACCES";
}

async function renameWithRetry(
  tempFile: string,
  filePath: string,
  retryDelaysMs: readonly number[],
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(tempFile, filePath);
      return;
    } catch (error) {
      const delayMs = retryDelaysMs[attempt];
      if (delayMs === undefined || !isRetryableRenameError(error)) {
        throw error;
      }
      await sleep(delayMs);
    }
  }
}

export async function withFileLock<T>(
  filePath: string,
  operation: () => Promise<T>,
  options: SharedFileLockOptions = {},
): Promise<T> {
  // Dozens of callers in the same process polling the directory lock simultaneously cause a thundering herd where queued requests can hit the 8s timeout
  // even after very brief actual writes. Serialize in-process via FIFO first so only the head competes for the OS lock per process.
  const previousTail = processFileLockTails.get(filePath) ?? Promise.resolve();
  let releaseProcessQueue!: () => void;
  const currentTail = new Promise<void>((resolve) => {
    releaseProcessQueue = resolve;
  });
  processFileLockTails.set(filePath, currentTail);
  await previousTail;

  let releaseLock: (() => Promise<void>) | undefined;
  try {
    await mkdir(dirname(filePath), { recursive: true });
    releaseLock = await acquireFileLock(
      filePath,
      options.lockRetryDelaysMs ?? DEFAULT_LOCK_RETRY_DELAYS_MS,
      options.lockOwnerlessGraceMs ?? DEFAULT_LOCK_OWNERLESS_GRACE_MS,
      options.lockMaxWaitMs ?? DEFAULT_LOCK_MAX_WAIT_MS,
    );
    return await operation();
  } finally {
    try {
      await releaseLock?.();
    } finally {
      releaseProcessQueue();
      if (processFileLockTails.get(filePath) === currentTail) {
        processFileLockTails.delete(filePath);
      }
    }
  }
}

export async function atomicWritePrivateTextFile(
  filePath: string,
  content: string,
  renameRetryDelaysMs: readonly number[] = DEFAULT_RENAME_RETRY_DELAYS_MS,
): Promise<void> {
  const directory = dirname(filePath);
  const tempPath = join(
    directory,
    `.${basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`,
  );
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(tempPath, content, { encoding: "utf-8", mode: 0o600 });
    await renameWithRetry(tempPath, filePath, renameRetryDelaysMs);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function backupCorruptFile(filePath: string): Promise<string> {
  const content = await readFile(filePath);
  const contentId = createHash("sha256").update(content).digest("hex").slice(0, 24);
  const backupPath = `${filePath}.corrupt-${contentId}.bak`;
  try {
    // The same corrupt credentials are read repeatedly by Desktop, CLI, and retry loops. Use a content-addressed backup name and
    // create exclusively so failure paths converge on a single artifact without `copyFile` inheriting loose historical permissions.
    await writeFile(backupPath, content, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (getErrorCode(error) !== "EEXIST") throw error;
  }
  await chmod(backupPath, 0o600);
  return backupPath;
}
