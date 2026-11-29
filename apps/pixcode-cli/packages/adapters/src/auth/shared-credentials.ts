import { randomUUID } from "node:crypto";
import { OAUTH_SESSION_REVISION_KEY } from "@pixcode/shared";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import {
  backupCorruptFile,
  captureCredentialFileGuard,
  type CredentialFileGuard,
  withCredentialFileRead,
  withCredentialFileMutation,
  withCredentialGeneration,
  withFileLock,
} from "@pixcode/shared/node";
import type { PixCodeCredentialCipher } from "./credential-cipher.js";
import {
  createSystemCredentialCipher,
  migrateCredentialRecord,
  readAssignedCredentialsFile,
  writeCredentialRecordLocked,
} from "@pixcode/shared/credential-security";

const PIXCODE_DATA_BASE_DIR_ENV_KEY = "PIXCODE_DATA_BASE_DIR";
const WRITE_PROBE_VALUE = "pixcode-credential-write-probe";
const credentialChangeListeners = new Map<string, Set<() => void | Promise<void>>>();

export const SHARED_PIXCODE_CREDENTIAL_KEYS = {
  activeProvider: "oauth:active_provider",
  sessionRevision: OAUTH_SESSION_REVISION_KEY,
  supabaseAccessToken: "oauth:supabase:access_token",
  supabaseRefreshToken: "oauth:supabase:refresh_token",
  supabaseUserInfo: "oauth:supabase:user_info",
  pixcodeJwtToken: "pixcodejwttoken",
} as const;

export interface SharedPixCodeCredentialStoreOptions {
  baseDir?: string;
  cipher?: PixCodeCredentialCipher;
  env?: Record<string, string | undefined>;
  filePath?: string;
}

export interface SharedCredentialRecoveryGuard {
  readonly run: CredentialFileGuard;
  /** Only the final submission of other files is protected; the caller obtains other file locks first, and the callback cannot write to the credential database again. */
  readonly commit: CredentialFileGuard;
}

export interface SharedPixCodeCredentialStore {
  readonly filePath: string;
  /** Confirm writability with the same key path first written to; does not write the credentials file, and throws an original secure storage error when unavailable. */
  assertWritable(): Promise<void>;
  /** The cross-request process is captured at startup, and the new generation after recovery cannot be collected after the network returns. */
  captureRecoveryGuard(): Promise<SharedCredentialRecoveryGuard>;
  delete(key: string): Promise<void>;
  deleteIfValue(key: string, expectedValue: string): Promise<boolean>;
  deleteIfValues(
    expectedValues: Readonly<Record<string, string>>,
  ): Promise<Record<string, boolean>>;
  deleteManyIfValue(
    guardKey: string,
    expectedGuardValue: string,
    keysToDelete: readonly string[],
  ): Promise<boolean>;
  updateMany(
    changes: Readonly<Record<string, string | null>>,
    options?: { expected?: Readonly<Record<string, string | null>>; assertCurrent?: () => void },
  ): Promise<boolean>;
  load(key: string): Promise<string | null>;
  loadMany(keys: readonly string[]): Promise<Record<string, string | null>>;
  loadOAuthSessionSnapshot(): Promise<Record<string, string | null>>;
  onDidChange?(listener: () => void | Promise<void>): () => void;
  save(key: string, value: string): Promise<void>;
  saveMany(entries: Readonly<Record<string, string>>): Promise<void>;
  saveReplacing(key: string, value: string, replacedKeys: readonly string[]): Promise<void>;
}

export function createSharedPixCodeCredentialStore(
  options: SharedPixCodeCredentialStoreOptions = {},
): SharedPixCodeCredentialStore {
  const env = options.env ?? process.env;
  const filePath = resolveSharedPixCodeCredentialsPath(options);
  const cipher = options.cipher ?? createSystemCredentialCipher({ env, filePath });
  const readCurrent = async () => {
    // Ordinary reading does not acquire the write lock (slow writing once caused locks such as login reading to time out), and the old results are rejected by the recovery generation verification before and after reading.
    // Change lock migration is entered only when the old format value is still contained. Migration writing and recovery share the same generation barrier.
    const current = await readRawCredentialRecord(filePath);
    if (!Object.values(current).some((value) => cipher.needsMigration?.(value))) return current;
    return withCredentialFileMutation(filePath, async () => {
      const locked = await readRawCredentialRecord(filePath, true);
      const migrated = await migrateCredentialRecord(locked, cipher);
      if (migrated) await writeCredentialRecordLocked(filePath, migrated);
      return migrated ?? locked;
    });
  };
  type RawMutation = (raw: Record<string, string>) => void | boolean | Promise<void | boolean>;
  const commit = (mutation: RawMutation) =>
    commitRawCredentialRecord(filePath, async (raw) => {
      const migrated = await migrateCredentialRecord(raw, cipher);
      if (migrated) Object.assign(raw, migrated);
      return mutation(raw);
    });
  const mutate = async (mutation: RawMutation) => {
    if (await commit(mutation)) await notifyCredentialChange(filePath);
  };

  const loadMany = async (keys: readonly string[]): Promise<Record<string, string | null>> => {
    const raw = await readCurrent();
    return Object.fromEntries(
      await Promise.all(
        keys.map(async (key) => {
          const value = raw[validateCredentialKey(key)];
          return [key, value === undefined ? null : await cipher.decrypt(value)];
        }),
      ),
    );
  };
  // Reason for the bug: Encrypt first and then take the file lock claim order; the built-in CLI encrypted by Main through the credential bridge, encryption is performed before automatic reset.
  // When the write disk is reset, the old key ciphertext will overwrite the new login and return success. Repair: The collar is replaced before encryption, and the code is replaced by the lock.
  // The barrier protects the writing disk; if a reset occurs during the period, it will be rejected and the caller will try again.
  // The generation scope only covers encryption and in-lock writing: if the change notification after submission remains in the scope, it will monitor the background tasks started.
  // (such as the account refresh chain) will always carry the generation number received this time. Subsequent recovery or reset will cause the reading and writing to be misjudged as the storage has changed.
  const updateMany: SharedPixCodeCredentialStore["updateMany"] = async (changes, options) => {
    const committed = await withCredentialGeneration(filePath, async () => {
      const entries = await Promise.all(
        Object.entries(changes).map(
          async ([key, value]) =>
            [
              validateCredentialKey(key),
              value === null ? null : await cipher.encrypt(validateCredentialValue(value)),
            ] as const,
        ),
      );
      const expected = Object.entries(options?.expected ?? {}).map(
        ([key, value]) =>
          [
            validateCredentialKey(key),
            value === null ? null : validateCredentialValue(value),
          ] as const,
      );
      return commit(async (raw) => {
        for (const [key, value] of expected) {
          if ((raw[key] === undefined ? null : await cipher.decrypt(raw[key])) !== value)
            return false;
        }
        options?.assertCurrent?.();
        for (const [key, value] of entries) {
          if (value === null) delete raw[key];
          else raw[key] = value;
        }
        // Fix: Rolling session revision numbers only when "writing" OAuth session fields; when clearing the entire batch (all set to null)
        // No more backfilling the new UUID, otherwise clearing the mutation once will write the sessionRevision back again, making it unclear.
        if (
          entries.some(
            ([key, value]) =>
              value !== null && (key === "pixcodejwttoken" || key.startsWith("oauth:")),
          )
        )
          raw[OAUTH_SESSION_REVISION_KEY] = await cipher.encrypt(randomUUID());
        options?.assertCurrent?.();
      });
    });
    if (committed) await notifyCredentialChange(filePath);
    return committed;
  };

  const loadOAuthSessionSnapshot = async (): Promise<Record<string, string | null>> => {
    const raw = await readCurrent();
    const activeRaw = raw[SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider];
    const provider = activeRaw === undefined ? null : await cipher.decrypt(activeRaw);
    const keys = [
      SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider,
      SHARED_PIXCODE_CREDENTIAL_KEYS.pixcodeJwtToken,
      OAUTH_SESSION_REVISION_KEY,
      ...(provider
        ? [
            `oauth:${provider}:access_token`,
            `oauth:${provider}:refresh_token`,
            `oauth:${provider}:user_info`,
          ]
        : []),
    ];
    return Object.fromEntries(
      await Promise.all(
        keys.map(async (key) => [
          key,
          raw[key] === undefined ? null : await cipher.decrypt(raw[key]),
        ]),
      ),
    );
  };

  return {
    filePath,
    async assertWritable() {
      // Bug reason: Empty library reading does not call cipher, and the first access to the system library occurs during writing after login authorization.
      // The encryption probe value follows the same path to get the key as when it was first written (creating a key if necessary), and the result is discarded.
      await cipher.encrypt(WRITE_PROBE_VALUE);
    },
    async captureRecoveryGuard() {
      const run = await captureCredentialFileGuard(filePath);
      return { run, commit: (operation) => withFileLock(filePath, () => run(operation)) };
    },

    updateMany,
    loadOAuthSessionSnapshot,
    async delete(key: string): Promise<void> {
      const validatedKey = validateCredentialKey(key);
      await mutate(async (rawCredentials) => {
        delete rawCredentials[validatedKey];
      });
    },

    async deleteIfValue(key: string, expectedValue: string): Promise<boolean> {
      const validatedKey = validateCredentialKey(key);
      const validatedExpectedValue = validateCredentialValue(expectedValue);
      let deleted = false;
      await mutate(async (rawCredentials) => {
        const encryptedValue = rawCredentials[validatedKey];
        if (
          encryptedValue === undefined ||
          (await cipher.decrypt(encryptedValue)) !== validatedExpectedValue
        ) {
          return;
        }
        delete rawCredentials[validatedKey];
        deleted = true;
      });
      return deleted;
    },

    async deleteIfValues(
      expectedValues: Readonly<Record<string, string>>,
    ): Promise<Record<string, boolean>> {
      const validatedEntries = Object.entries(expectedValues).map(
        ([key, value]) => [validateCredentialKey(key), validateCredentialValue(value)] as const,
      );
      if (validatedEntries.length === 0) return {};
      const deleted: Record<string, boolean> = {};
      await mutate(async (rawCredentials) => {
        for (const [key, expectedValue] of validatedEntries) {
          const encryptedValue = rawCredentials[key];
          const matches =
            encryptedValue !== undefined &&
            (await cipher.decrypt(encryptedValue)) === expectedValue;
          deleted[key] = matches;
          if (matches) delete rawCredentials[key];
        }
      });
      return deleted;
    },

    /**
     * Conditional transaction: `guardKey` will delete all keys in `keysToDelete` only if the current value is equal to the expected value, otherwise none will be deleted.
     *
     * `deleteIfValues` is a key-by-key comparison and key-by-key deletion, which cannot express "canonical generation matching"
     * Only then will the entire image fail" - when the canonical comparison fails, the legacy image may still be deleted, and vice versa. OAuth credentials invalidation required
     * It's a complete pair: the stale transaction cannot delete the winner's canonical, nor can it delete only its half image.
     */
    async deleteManyIfValue(
      guardKey: string,
      expectedGuardValue: string,
      keysToDelete: readonly string[],
    ): Promise<boolean> {
      const validatedGuardKey = validateCredentialKey(guardKey);
      const validatedExpectedValue = validateCredentialValue(expectedGuardValue);
      const validatedKeys = keysToDelete.map(validateCredentialKey);
      let deleted = false;
      await mutate(async (rawCredentials) => {
        const encryptedGuard = rawCredentials[validatedGuardKey];
        if (
          encryptedGuard === undefined ||
          (await cipher.decrypt(encryptedGuard)) !== validatedExpectedValue
        ) {
          return;
        }
        for (const key of validatedKeys) delete rawCredentials[key];
        deleted = true;
      });
      return deleted;
    },

    async load(key: string): Promise<string | null> {
      const rawCredentials = await readCurrent();
      const rawValue = rawCredentials[validateCredentialKey(key)];
      if (rawValue === undefined) {
        return null;
      }
      return cipher.decrypt(rawValue);
    },

    loadMany,

    onDidChange(listener: () => void | Promise<void>): () => void {
      let listeners = credentialChangeListeners.get(filePath);
      if (!listeners) {
        listeners = new Set();
        credentialChangeListeners.set(filePath, listeners);
      }
      listeners.add(listener);
      return () => {
        listeners?.delete(listener);
        if (listeners?.size === 0) credentialChangeListeners.delete(filePath);
      };
    },

    async save(key: string, value: string): Promise<void> {
      await updateMany({ [key]: value });
    },

    async saveMany(entries: Readonly<Record<string, string>>): Promise<void> {
      await updateMany(entries);
    },

    async saveReplacing(
      key: string,
      value: string,
      replacedKeys: readonly string[],
    ): Promise<void> {
      const validatedKey = validateCredentialKey(key);
      const validatedReplacedKeys = replacedKeys.map(validateCredentialKey);
      // Same as updateMany: get the substitution before encryption to prevent the ciphertext generated before reset from being written to disk after reset; notification is out of scope.
      const committed = await withCredentialGeneration(filePath, async () => {
        const encryptedValue = await cipher.encrypt(validateCredentialValue(value));
        return commit(async (rawCredentials) => {
          rawCredentials[validatedKey] = encryptedValue;
          for (const replacedKey of validatedReplacedKeys) {
            if (replacedKey !== validatedKey) delete rawCredentials[replacedKey];
          }
        });
      });
      if (committed) await notifyCredentialChange(filePath);
    },

  };
}

/** All credential reads are asynchronous to avoid the system keystore blocking the UI or CLI event loop. */
export async function loadSharedPixCodeCredential(
  key: string,
  options: SharedPixCodeCredentialStoreOptions = {},
): Promise<string | undefined> {
  const value = await createSharedPixCodeCredentialStore(options).load(key);
  return value?.trim() ? value : undefined;
}

export function resolveSharedPixCodeCredentialsPath(
  options: SharedPixCodeCredentialStoreOptions = {},
): string {
  if (options.filePath) {
    return resolveUserPath(options.filePath);
  }

  const env = options.env ?? process.env;
  if (options.baseDir === undefined) {
    // When Source Server Core uses its own credential library, specify the file via PIXCODE_CREDENTIALS_FILE (ZCT-2120452663971209216),
    // Agents pulled up by it must read and write the same file; explicit call parameters still take precedence.
    const assigned = readAssignedCredentialsFile(env);
    if (assigned) return assigned;
  }
  const baseDir = options.baseDir ?? env[PIXCODE_DATA_BASE_DIR_ENV_KEY] ?? homedir();
  return join(resolveUserPath(baseDir), ".pixcode", "v2", "credentials.json");
}

async function readRawCredentialRecord(
  filePath: string,
  locked = false,
): Promise<Record<string, string>> {
  if (locked) return readRawCredentialRecordUnchecked(filePath);
  return withCredentialFileRead(filePath, () => readRawCredentialRecordUnchecked(filePath));
}

async function readRawCredentialRecordUnchecked(filePath: string): Promise<Record<string, string>> {
  let raw: Buffer;
  try {
    raw = await readFile(filePath);
  } catch (error) {
    if (getErrorCode(error) === "ENOENT") {
      return {};
    }
    throw new Error(`Unable to read shared PixCode credentials: ${filePath}`, { cause: error });
  }

  try {
    // Relaxed UTF-8 decoding will replace bad bytes and continue to use or write them back, violating the corruption boundary shared with Desktop.
    return parseCredentialRecord(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)));
  } catch (error) {
    // If the damaged credentials file is continued to be saved as an empty object, all credentials of other processes will be erased at once.
    // To preserve the scene before failure, the caller must handle recovery explicitly and cannot silently overwrite.
    const backupPath = await backupCorruptFile(filePath).catch(() => undefined);
    const evidence = backupPath ? ` Backup: ${backupPath}` : "";
    throw new Error(`Shared PixCode credentials are corrupt: ${filePath}.${evidence}`, {
      cause: error,
    });
  }
}

async function commitRawCredentialRecord(
  filePath: string,
  mutation: (value: Record<string, string>) => void | boolean | Promise<void | boolean>,
): Promise<boolean> {
  // The CLI, settings page, and session may reside in different Node processes; the lock must cover the entire
  // read-modify-write, a single atomic rename can only prevent half-write, but cannot prevent old snapshots from overwriting new keys.
  return withCredentialFileMutation(filePath, async () => {
    const value = await readRawCredentialRecord(filePath, true);
    if ((await mutation(value)) === false) return false;
    await writeCredentialRecordLocked(filePath, value);
    return true;
  });
}

async function notifyCredentialChange(filePath: string): Promise<void> {
  const listeners = [...(credentialChangeListeners.get(filePath) ?? [])];
  // The Registry Source of the same process needs to observe the new credentials before the login returns; a single listener failure should not
  // Disguise the atomically placed Credential as a write failure.
  await Promise.allSettled(listeners.map((listener) => listener()));
}

function parseCredentialRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    throw new Error("Credential record must be an object");
  }

  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "string") {
      throw new Error(`Credential record value must be a string: ${key}`);
    }
    result[key] = entry;
  }
  return result;
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function validateCredentialKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length === 0) {
    throw new Error("Credential key must not be empty");
  }
  return trimmed;
}

function validateCredentialValue(value: string): string {
  if (value.length === 0) {
    throw new Error("Credential value must not be empty");
  }
  return value;
}

function resolveUserPath(value: string): string {
  if (value === "~") {
    return homedir();
  }
  if (value.startsWith("~/")) {
    return join(homedir(), value.slice(2));
  }
  return resolve(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
