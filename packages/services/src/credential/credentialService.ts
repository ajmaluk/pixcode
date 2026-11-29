import {
  createSystemCredentialCipher,
  migrateCredentialRecord,
  writeCredentialRecordLocked,
} from "@pixcode/shared/credential-security";
import { readFile, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import {
  atomicWritePrivateTextFile,
  backupCorruptFile,
  withFileLock,
  withCredentialFileRead,
  withCredentialFileMutation,
  withCredentialGeneration,
  captureCredentialFileGuard,
  type CredentialFileGuard,
} from "@pixcode/shared/node";
import {
  credentialKeySchema,
  credentialRecordSchema,
  credentialValueSchema,
  isCredentialDecryptError,
} from "@pixcode/shared";
import type { ICredentialService } from "./credential.js";
import { type CredentialCipherProvider } from "./providers/credentialCipherProvider.js";
import { createServiceLogger } from "../logger/serviceLogger.js";
import { getCredentialsFilePath } from "../paths.js";

const logger = createServiceLogger("credentialService");

function getCredentialsFile() {
  return getCredentialsFilePath();
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

async function readAll(
  credentialsFile = getCredentialsFile(),
  locked = false,
): Promise<Record<string, string>> {
  if (locked) return readAllUnchecked(credentialsFile);
  return withCredentialFileRead(credentialsFile, () => readAllUnchecked(credentialsFile));
}

function parseRecord(raw: Buffer): Record<string, string> {
  return credentialRecordSchema.parse(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)),
  );
}

function isCorruptRecord(raw: Buffer): boolean {
  try {
    parseRecord(raw);
    return false;
  } catch {
    return true;
  }
}

function fingerprint(raw: Buffer): string {
  return createHash("sha256").update(raw).digest("hex");
}

async function readAllUnchecked(credentialsFile: string): Promise<Record<string, string>> {
  let raw: Buffer;
  try {
    raw = await readFile(credentialsFile);
  } catch (error) {
    if (getErrorCode(error) === "ENOENT") {
      return {};
    }
    throw new Error(`Unable to read PixCode credentials: ${credentialsFile}`, { cause: error });
  }

  try {
    return parseRecord(raw);
  } catch (error) {
    // Treating the damaged JSON/schema as an empty store and continuing to save will clear other OAuth and login credentials.
    // Preserve evidence of corrupted files and propagate errors upward, disabling automatic overwriting.
    const backupPath = await backupCorruptFile(credentialsFile).catch(() => undefined);
    // Service layer logs must be unified through a hierarchical logger to ensure that damaged credentials in the production environment are alerted.
    // Enter the same placement/acquisition strategy without recording the credential content.
    logger.warn(undefined, "read failed; refusing to overwrite corrupt credential store", {
      backupPath,
      credentialsFile,
    });
    throw new Error(`PixCode credentials are corrupt: ${credentialsFile}`, { cause: error });
  }
}

async function writeAll(credentialsFile: string, data: Record<string, string>): Promise<void> {
  // The credential path was previously bound to homedir() when the module was loaded,
  // In the Windows test, even if HOME is switched, the real user directory will continue to be written, causing isolation failure.
  // Sharing the write entry with the CLI: the source of the newly generated os ciphertext is still fixed to os (to prevent the expired key cache from being mixed after automatic reset).
  await writeCredentialRecordLocked(credentialsFile, data);
}

interface CredentialServiceDependencies {
  cipherProvider?: CredentialCipherProvider;
  /** Host private persistence success notification; does not enter the Renderer/RPC credential interface. */
  onDidMutate?: (event: {
    operation: "save" | "delete" | "batch" | "recover";
    keys: readonly string[];
  }) => void;
}

/** Host private cache recovery capability does not enter the Renderer's ICredentialService contract. */
export interface LocalCredentialService extends ICredentialService {
  captureRecoveryGuard(): Promise<CredentialFileGuard>;
  deleteUnreadable(
    keys: readonly string[],
    options?: {
      expected?: Readonly<Record<string, string | null>>;
      removeKeys?: readonly string[];
      replacements?: Readonly<Record<string, string>>;
    },
  ): Promise<boolean>;
  loadMany(keys: readonly string[]): Promise<Record<string, string | null>>;
  updateMany(
    changes: Readonly<Record<string, string | null>>,
    options?: {
      expected?: Readonly<Record<string, string | null>>;
      assertCurrent?: () => void;
    },
  ): Promise<boolean>;
  recoverUnreadable(key: string, assertCurrent: () => void): Promise<string | null>;
  save(key: string, value: string, assertCurrent?: () => void): Promise<void>;
  delete(key: string, assertCurrent?: () => void): Promise<void>;
  /** "Write only if there is no" in the file lock, return the final saved value; when multiple Host processes generate the same credentials concurrently, it will converge to the one that wrote first. */
  saveIfAbsent(key: string, value: string): Promise<string>;
  /** Delete after comparison within the file lock. Only the values ​​that are still equal to expected are deleted, and new values ​​just written by other processes are not deleted by mistake. */
  deleteIfEquals(key: string, expected: string): Promise<void>;
}

export function createCredentialService(
  dependencies: CredentialServiceDependencies = {},
): LocalCredentialService {
  const ciphers = new Map<string, CredentialCipherProvider>();
  function cipherForFile(file: string): CredentialCipherProvider {
    if (dependencies.cipherProvider) return dependencies.cipherProvider;
    let cipher = ciphers.get(file);
    if (!cipher) {
      cipher = createSystemCredentialCipher({ filePath: file });
      ciphers.set(file, cipher);
    }
    return cipher;
  }
  /** The caller must already be inside withCredentialFileMutation; migration writes and restores share the same generation barrier. */
  async function readCurrentLocked(file: string) {
    const current = await readAll(file, true);
    const migrated = await migrateCredentialRecord(current, cipherForFile(file));
    if (migrated) await writeAll(file, migrated);
    return migrated ?? current;
  }
  async function readCurrent(file: string) {
    // Ordinary reading does not acquire the write lock (slow writing once caused locks such as login reading to time out), and the old results are rejected by the recovery generation verification before and after reading.
    // A change lock migration is entered only if the old format value is still present.
    const current = await readAll(file);
    const cipher = cipherForFile(file);
    if (!Object.values(current).some((value) => cipher.needsMigration?.(value))) return current;
    return withCredentialFileMutation(file, () => readCurrentLocked(file));
  }

  return {
    captureRecoveryGuard: () => captureCredentialFileGuard(getCredentialsFile()),
    async inspectStore() {
      const file = getCredentialsFile();
      return withCredentialFileRead(file, async () => {
        let raw: Buffer;
        try {
          raw = await readFile(file);
        } catch (error) {
          if (getErrorCode(error) === "ENOENT") return { status: "healthy" as const };
          throw error;
        }
        return isCorruptRecord(raw)
          ? { status: "corrupt" as const, fingerprint: fingerprint(raw) }
          : { status: "healthy" as const };
      });
    },
    async recoverStore(expected) {
      if (!/^[a-f0-9]{64}$/.test(expected))
        throw new Error("Invalid credential recovery fingerprint");
      const file = getCredentialsFile();
      const result = await withFileLock(file, async () => {
        let raw: Buffer;
        try {
          raw = await readFile(file);
        } catch (error) {
          if (getErrorCode(error) === "ENOENT") return { status: "changed" as const };
          throw error;
        }
        // The old confirmation cannot clear the library repaired by another window, nor can it restore another damaged content that has been replaced.
        if (fingerprint(raw) !== expected || !isCorruptRecord(raw))
          return { status: "changed" as const };
        let backupPath = await backupCorruptFile(file);
        if (!(await readFile(backupPath)).equals(raw)) {
          // Old backups may be incomplete due to interruptions, cannot overwrite evidence, and cannot permanently block an explicitly confirmed recovery.
          backupPath = `${file}.corrupt-${fingerprint(raw).slice(0, 24)}.${randomUUID()}.bak`;
          await writeFile(backupPath, raw, { flag: "wx", mode: 0o600 });
          if (!(await readFile(backupPath)).equals(raw))
            throw new Error("Credential backup verification failed");
        }
        // Persist the generation first to invalidate old cross-process reading and writing. If subsequent replacement fails, the original is still there and the user can reconfirm.
        await atomicWritePrivateTextFile(`${file}.recovery-generation`, randomUUID());
        await atomicWritePrivateTextFile(file, "{}\n");
        logger.info(undefined, "corrupt credential store recovered after confirmation", {
          backupPath,
        });
        return { status: "recovered" as const, backupPath };
      });
      if (result.status === "recovered") {
        try {
          dependencies.onDidMutate?.({ operation: "recover", keys: [] });
        } catch (error) {
          logger.warn(undefined, "credential recovery notification failed", { error });
        }
      }
      return result;
    },
    async deleteUnreadable(keys, options) {
      const credentialsFile = getCredentialsFile();
      // Reason for the bug: Host is encrypted by Main through the credential bridge before entering the file change process to receive the replacement. Encryption before automatic reset,
      // After the write disk is reset, the barrier received is already a new generation, the old key ciphertext overwrites the new login and returns successfully, and the cold start cannot be decrypted.
      // Repair: The generation is obtained before encryption, and the writing disk is protected by the generation barrier in the lock; if a reset occurs during the period, it will be rejected and the caller will try again.
      // The generation scope only covers encryption and in-lock writing, change notifications are outside the scope, and tasks started by monitoring do not inherit this generation.
      const mutatedKeys = await withCredentialGeneration(credentialsFile, async () => {
        const cipherProvider = cipherForFile(credentialsFile);
        const validatedKeys = keys.map((key) => credentialKeySchema.parse(key));
        const removeKeys = (options?.removeKeys ?? keys).map((key) =>
          credentialKeySchema.parse(key),
        );
        const replacementEntries = await Promise.all(
          Object.entries(options?.replacements ?? {}).map(
            async ([key, value]) =>
              [
                credentialKeySchema.parse(key),
                await cipherProvider.encrypt(credentialValueSchema.parse(value)),
              ] as const,
          ),
        );
        const deleted = await withCredentialFileMutation(credentialsFile, async () => {
          const creds = await readCurrentLocked(credentialsFile);
          for (const [key, expected] of Object.entries(options?.expected ?? {})) {
            const value = creds[credentialKeySchema.parse(key)];
            try {
              if ((value === undefined ? null : await cipherProvider.decrypt(value)) !== expected)
                return false;
            } catch (error) {
              if (!isCredentialDecryptError(error)) throw error;
              return false;
            }
          }
          const unreadable = (
            await Promise.all(
              validatedKeys.map(async (key) => {
                if (creds[key] === undefined) return false;
                try {
                  await cipherProvider.decrypt(creds[key]);
                  return false;
                } catch (error) {
                  if (!isCredentialDecryptError(error)) throw error;
                  return true;
                }
              }),
            )
          ).some(Boolean);
          // Other processes may have repaired the old read after it failed; the lock is still damaged only to allow the entire group to be cleaned up.
          if (!unreadable) return false;
          for (const key of removeKeys) delete creds[key];
          for (const [key, value] of replacementEntries) creds[key] = value;
          await writeAll(credentialsFile, creds);
          return true;
        });
        return deleted ? [...removeKeys, ...replacementEntries.map(([key]) => key)] : null;
      });
      if (mutatedKeys) dependencies.onDidMutate?.({ operation: "batch", keys: mutatedKeys });
      return mutatedKeys !== null;
    },
    async loadMany(keys) {
      const credentialsFile = getCredentialsFile();
      const cipherProvider = cipherForFile(credentialsFile);
      const validatedKeys = keys.map((key) => credentialKeySchema.parse(key));
      const creds = await readCurrent(credentialsFile);
      return Object.fromEntries(
        await Promise.all(
          validatedKeys.map(async (key) => [
            key,
            creds[key] === undefined ? null : await cipherProvider.decrypt(creds[key]),
          ]),
        ),
      );
    },

    async updateMany(changes, options) {
      const credentialsFile = getCredentialsFile();
      // Before encrypting, the notification is outside the scope. See deleteUnreadable for the reason.
      const mutatedKeys = await withCredentialGeneration(credentialsFile, async () => {
        const cipherProvider = cipherForFile(credentialsFile);
        const entries = await Promise.all(
          Object.entries(changes).map(
            async ([key, value]) =>
              [
                credentialKeySchema.parse(key),
                value === null
                  ? null
                  : await cipherProvider.encrypt(credentialValueSchema.parse(value)),
              ] as const,
          ),
        );
        const expected = Object.entries(options?.expected ?? {}).map(
          ([key, value]) =>
            [
              credentialKeySchema.parse(key),
              value === null ? null : credentialValueSchema.parse(value),
            ] as const,
        );
        const committed = await withCredentialFileMutation(credentialsFile, async () => {
          const creds = await readCurrentLocked(credentialsFile);
          // Comparisons share cross-process locks with full set replacements; old network results cannot overwrite new logins completed by another process.
          for (const [key, value] of expected) {
            const current =
              creds[key] === undefined ? null : await cipherProvider.decrypt(creds[key]);
            if (current !== value) return false;
          }
          options?.assertCurrent?.();
          for (const [key, value] of entries) {
            if (value === null) delete creds[key];
            else creds[key] = value;
          }
          await writeAll(credentialsFile, creds);
          return true;
        });
        return committed ? entries.map(([key]) => key) : null;
      });
      if (mutatedKeys && mutatedKeys.length > 0)
        dependencies.onDidMutate?.({ operation: "batch", keys: mutatedKeys });
      return mutatedKeys !== null;
    },

    async recoverUnreadable(key, assertCurrent) {
      const credentialsFile = getCredentialsFile();
      const cipherProvider = cipherForFile(credentialsFile);
      const validatedKey = credentialKeySchema.parse(key);
      let deleted = false;
      const value = await withCredentialFileMutation(credentialsFile, async () => {
        assertCurrent();
        const creds = await readCurrentLocked(credentialsFile);
        assertCurrent();
        const rawValue = creds[validatedKey];
        if (rawValue === undefined) return null;
        try {
          return await cipherProvider.decrypt(rawValue);
        } catch (error) {
          if (!isCredentialDecryptError(error)) throw error;
        }
        // Cache review and deletion must share cross-process locks; load/delete respectively will accidentally delete the repaired records of another window.
        // Only derived caches marked explicitly by the caller are processed here, valid OAuth logins cannot be cleaned due to cache corruption.
        assertCurrent();
        delete creds[validatedKey];
        await writeAll(credentialsFile, creds);
        deleted = true;
        return null;
      });
      if (deleted) dependencies.onDidMutate?.({ operation: "delete", keys: [validatedKey] });
      return value;
    },

    async load(key: string): Promise<string | null> {
      const credentialsFile = getCredentialsFile();
      const cipherProvider = cipherForFile(credentialsFile);
      const validatedKey = credentialKeySchema.parse(key);
      const creds = await readCurrent(credentialsFile);
      const rawValue = creds[validatedKey];
      if (rawValue === undefined) {
        return null;
      }

      return await cipherProvider.decrypt(rawValue);
    },

    async save(key: string, value: string, assertCurrent?: () => void): Promise<void> {
      const credentialsFile = getCredentialsFile();
      const validatedKey = credentialKeySchema.parse(key);
      // Before encrypting, the notification is outside the scope. See deleteUnreadable for the reason.
      await withCredentialGeneration(credentialsFile, async () => {
        const cipherProvider = cipherForFile(credentialsFile);
        const validatedValue = credentialValueSchema.parse(value);
        const encryptedValue = await cipherProvider.encrypt(validatedValue);
        // The desktop host and CLI adapter are independent processes, and in-process queuing cannot prevent whole-file
        // read-modify-write loses updates; the shared directory lock must cover the entire process of reading, changing, and atomic replacement.
        await withCredentialFileMutation(credentialsFile, async () => {
          const creds = await readCurrentLocked(credentialsFile);
          // The request may expire while waiting for the file lock, and you cannot rely solely on the caller's generation check before entering IO.
          assertCurrent?.();
          creds[validatedKey] = encryptedValue;
          await writeAll(credentialsFile, creds);
        });
      });
      dependencies.onDidMutate?.({ operation: "save", keys: [validatedKey] });
    },

    async delete(key: string, assertCurrent?: () => void): Promise<void> {
      const credentialsFile = getCredentialsFile();
      const validatedKey = credentialKeySchema.parse(key);
      await withCredentialFileMutation(credentialsFile, async () => {
        const creds = await readCurrentLocked(credentialsFile);
        assertCurrent?.();
        delete creds[validatedKey];
        await writeAll(credentialsFile, creds);
      });
      dependencies.onDidMutate?.({ operation: "delete", keys: [validatedKey] });
    },

    async saveIfAbsent(key: string, value: string): Promise<string> {
      const validatedKey = credentialKeySchema.parse(key);
      const validatedValue = credentialValueSchema.parse(value);
      const credentialsFile = getCredentialsFile();
      const cipherProvider = cipherForFile(credentialsFile);
      // Upstream conditional writing must also go through the current asynchronous cipher and migration path; the old synchronous call will write Promise as ciphertext.
      // Conditional operations also need to be fixed in generation before queuing, otherwise the empty database after recovery will be refilled by old requests.
      let saved = false;
      const current = await withCredentialFileMutation(credentialsFile, async () => {
        const creds = await readCurrentLocked(credentialsFile);
        const existing = creds[validatedKey];
        if (existing !== undefined) {
          return await cipherProvider.decrypt(existing);
        }
        creds[validatedKey] = await cipherProvider.encrypt(validatedValue);
        await writeAll(credentialsFile, creds);
        saved = true;
        return validatedValue;
      });
      if (saved) dependencies.onDidMutate?.({ operation: "save", keys: [validatedKey] });
      return current;
    },

    async deleteIfEquals(key: string, expected: string): Promise<void> {
      const validatedKey = credentialKeySchema.parse(key);
      const credentialsFile = getCredentialsFile();
      const cipherProvider = cipherForFile(credentialsFile);
      // Sharing a recovery barrier with conditional saves, old deletions cannot be re-performed in a new generation library.
      const deleted = await withCredentialFileMutation(credentialsFile, async () => {
        const creds = await readCurrentLocked(credentialsFile);
        const existing = creds[validatedKey];
        if (existing === undefined || (await cipherProvider.decrypt(existing)) !== expected) {
          return false;
        }
        delete creds[validatedKey];
        await writeAll(credentialsFile, creds);
        return true;
      });
      if (deleted) dependencies.onDidMutate?.({ operation: "delete", keys: [validatedKey] });
    },
  };
}
