import { randomUUID } from "node:crypto";
import { lstat, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { atomicWritePrivateTextFile, withFileLock } from "../node/privateFilePersistence.js";
import type {
  CredentialKeyFailureDiagnostic,
  CredentialKeyFailureStage,
  CredentialStoreResetEvent,
} from "./contract.js";
import {
  CREDENTIAL_SOURCE_FILE,
  ENV_CIPHERTEXT_PREFIX,
  OS_CIPHERTEXT_PREFIX,
  isOsSourcePinned,
  readOptionalBytes,
  recordValues,
} from "./credentialFileState.js";

/**
 * Failure stages that trigger auto-reset: when the key is definitely unobtainable (OS store read
 * failed, entry missing/invalid, or private file missing/invalid). `load` does not trigger reset
 * because a packaging regression would hit all upgraded users on the same build and reinstalling
 * recovers; `lock` is transient; `config` is user-fixed; `file`/`source` are file I/O errors
 * where clearing could not write anyway.
 */
export const RESET_STAGES: ReadonlySet<CredentialKeyFailureStage> = new Set([
  "read",
  "missing",
  "invalid",
  "managed",
]);

export interface BoundStoreResetOptions<T> {
  /** Normalized credential file path. */
  filePath: string;
  /** In-process key cache; deleted on successful reset so the next `getKey` re-resolves the source. */
  cache: Map<string, Promise<T>>;
  /** The failed load promise that triggered this reset. */
  failed: Promise<T>;
  diagnostic: CredentialKeyFailureDiagnostic;
  /** Whether the private `credential-secret` is currently readable and valid (used for `managed` re-check). */
  isManagedSecretValid(): Promise<boolean>;
}

/**
 * Desktop auto-reset for bound credential directories (spec: "Bound directories: auto-reset").
 *
 * Bug reason: in an `os`-bound directory where the system store denies access, loses the entry,
 * or has an invalid format, old ciphertexts can only be decrypted with the original key; same
 * for an `env`-bound directory when the private file is missing or corrupt. Failures are cached
 * until process exit, so re-login cannot save and users are stuck until manual deletion.
 * Fix: back up, clear the store, and unbind the source so the next `getKey` re-resolves the
 * source (rebuilding the system key if available, or falling back to a private file).
 *
 * Lock order matches other writers (`credential file lock -> keyring lock`). Handles only the
 * failure that triggered this reset; aborts if lock-internal re-check no longer holds, so
 * concurrent processes/requests clear at most once. No retries: keep failure cache on error
 * and retry next launch. Never throws: outcome is returned as an event.
 */
export async function resetBoundCredentialStore<T>(
  options: BoundStoreResetOptions<T>,
): Promise<CredentialStoreResetEvent> {
  const { filePath, cache, failed, diagnostic } = options;
  const skipped = { status: "skipped", diagnostic } as const;
  try {
    return await withFileLock(filePath, () =>
      withFileLock(`${filePath}.keyring`, async (): Promise<CredentialStoreResetEvent> => {
        if (cache.get(filePath) !== failed) return skipped;
        const dir = dirname(filePath);
        const secretPath = join(dir, "credential-secret");
        const raw = await readOptionalBytes(filePath);
        const text = raw?.toString("utf8") ?? "";
        let clear: boolean;
        let moveSecret = false;
        if (diagnostic.stage === "managed") {
          // Do not touch the private file if it has already been repaired (readable and valid again).
          if (await options.isManagedSecretValid()) return skipped;
          // Move the broken file aside so the next `getKey` does not discover it again and loop "clear -> fail -> clear".
          moveSecret = (await lstat(secretPath).catch(() => null)) !== null;
          // When only a broken private file exists with no `env` ciphertexts depending on it, just move the file without clearing the store.
          clear = text.includes(ENV_CIPHERTEXT_PREFIX);
          if (!clear && !moveSecret) return skipped;
        } else {
          if (!(await isOsSourcePinned(filePath)) && !text.includes(OS_CIPHERTEXT_PREFIX))
            return skipped;
          // Also clear on corrupt files: leaving `os` ciphertexts in place causes the next `getKey` to select the system store again.
          clear = raw !== null;
        }
        let backupPath: string | undefined;
        let clearedEntries = 0;
        if (clear && raw) {
          // Keep backup permanently: it is still encrypted with the old key and can be recovered if the keychain returns.
          backupPath = `${filePath}.key-unavailable-${randomUUID()}.bak`;
          await writeFile(backupPath, raw, { flag: "wx", mode: 0o600 });
          if (!(await readFile(backupPath)).equals(raw))
            throw new Error("Credential backup verification failed");
        }
        // Advance the recovery generation first to invalidate cross-process stale readers/writers and key caches before writing an empty store and unbinding.
        // Bug reason: previously only advanced when clearing. When the credential file was absent and only unbinding happened, the generation stayed unchanged,
        // so other processes' cached old system keys would still be treated as current after re-pinning `os`.
        await atomicWritePrivateTextFile(`${filePath}.recovery-generation`, randomUUID());
        if (clear && raw) {
          await atomicWritePrivateTextFile(filePath, "{}\n");
          clearedEntries = recordValues(raw).length;
        }
        await rm(join(dir, CREDENTIAL_SOURCE_FILE), { force: true });
        let movedSecretPath: string | undefined;
        if (moveSecret) {
          movedSecretPath = `${secretPath}.invalid-${randomUUID()}.bak`;
          await rename(secretPath, movedSecretPath);
        }
        cache.delete(filePath);
        return { status: "reset", diagnostic, clearedEntries, backupPath, movedSecretPath };
      }),
    );
  } catch (error) {
    const errorCode = (error as { code?: unknown } | undefined)?.code;
    return {
      status: "failed",
      diagnostic,
      ...(typeof errorCode === "string" && /^[A-Z][A-Z0-9_]*$/.test(errorCode)
        ? { errorCode }
        : {}),
    };
  }
}
