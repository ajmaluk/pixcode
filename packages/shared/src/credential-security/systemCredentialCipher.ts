import { execFile } from "node:child_process";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { homedir, platform, userInfo } from "node:os";
import { link, lstat, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { CREDENTIAL_DECRYPT_ERROR_CODE, CREDENTIAL_DECRYPT_ERROR_PREFIX } from "@pixcode/shared";
import {
  atomicWritePrivateTextFile,
  credentialGeneration,
  withFileLock,
} from "../node/privateFilePersistence.js";
import { RESET_STAGES, resetBoundCredentialStore } from "./boundStoreReset.js";
import {
  CREDENTIAL_SOURCE_FILE,
  OS_CIPHERTEXT_PREFIX,
  OS_SOURCE_MARKER,
  SYSTEM_PREFIX,
  isOsSourcePinned,
  readOptionalBytes,
  recordValues,
} from "./credentialFileState.js";
import type {
  CredentialCipher,
  CredentialKeyFailureDiagnostic,
  CredentialKeyFailureObserver,
  CredentialKeyFailureStage,
  CredentialKeyStore,
  PrivateFileKeyFallbackOptions,
  SystemCredentialCipherOptions,
  SystemCredentialCipher,
} from "./contract.js";

const LEGACY_PREFIX = "enc:v1:";
const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const SYSTEM_SERVICE = "PixCode Credential Encryption";
// The system key belongs to the in-process credential directory rather than a short-lived cipher.
// Both successes and failures are shared: after authorization is denied, background reads must not re-trigger OS prompts.
interface KeyMaterial {
  key: Buffer;
  source: "os" | "env";
  legacySecret?: string;
  /** Recovery generation at load time; present only on cached default keys (explicitly configured keys are not cached). */
  generation?: string;
}
const systemKeys = new Map<string, Promise<KeyMaterial>>();
const injectedSystemKeys = new WeakMap<CredentialKeyStore, Map<string, Promise<KeyMaterial>>>();
// Disabled by default; enabled only by Desktop Main (all platforms). Server and standalone CLI keep explicit config requirements.
let privateFileKeyFallback: PrivateFileKeyFallbackOptions | undefined;
let keyFailureObserver: CredentialKeyFailureObserver | undefined;

/**
 * Desktop Main only (all platforms): when the system store is unavailable, unbound credential directories
 * switch to a private `credential-secret` in the same directory; bound directories undergo background
 * auto-reset after determinable key loss (see `resetBoundCredentialStore`). Source resolution is shared
 * per process and must run before first credential access; returns `false` with no behavior change if a
 * load result already exists, preventing two source rules in the same process.
 */
export function enablePrivateFileKeyFallback(options: PrivateFileKeyFallbackOptions = {}): boolean {
  if (systemKeys.size > 0) return false;
  privateFileKeyFallback = options;
  return true;
}

/**
 * Fix reason: on 3.18.2 Windows when Credential Manager was full, `CredWrite` returned
 * `ERROR_NOT_ENOUGH_MEMORY`, but all failures collapsed to a single unavailable message, making
 * logs unable to distinguish module load, system store I/O, or file layer without multiple user probes.
 * Provides a process-level observer for default key loads, notified once per failure (at failure-cache
 * time) so log volume does not grow with requests. Returns `false` if already registered.
 */
export function observeCredentialKeyFailures(observer: CredentialKeyFailureObserver): boolean {
  if (keyFailureObserver) return false;
  keyFailureObserver = observer;
  return true;
}

function notifyKeyFailure(diagnostic: CredentialKeyFailureDiagnostic): void {
  try {
    keyFailureObserver?.({ ...diagnostic });
  } catch {
    /* Observer is diagnostic-only; exceptions must not alter credential results. */
  }
}

function keyCacheFor(store?: CredentialKeyStore): Map<string, Promise<KeyMaterial>> {
  if (!store) return systemKeys;
  let cache = injectedSystemKeys.get(store);
  if (!cache) {
    cache = new Map();
    injectedSystemKeys.set(store, cache);
  }
  return cache;
}

function digest(value: string | Buffer): Buffer {
  return createHash("sha256").update(value).digest();
}
function decryptError(): Error {
  return Object.assign(
    new Error(`${CREDENTIAL_DECRYPT_ERROR_PREFIX}Invalid encrypted credential`),
    { code: CREDENTIAL_DECRYPT_ERROR_CODE },
  );
}
const UNAVAILABLE_CODE = "CREDENTIAL_SECURE_STORAGE_UNAVAILABLE";
function unavailable(diagnostic?: CredentialKeyFailureDiagnostic): Error {
  // Locked/missing system store must not masquerade as ciphertext corruption, or OAuth recovery would wipe login.
  return Object.assign(
    new Error(
      "System credential storage is unavailable. Unlock the OS credential store and restart to retry; headless servers require Secret Service, PIXCODE_CREDENTIAL_SECRET, or a readable PIXCODE_CREDENTIAL_SECRET_FILE of 32–4096 bytes. Do not configure both managed secret sources.",
    ),
    { code: UNAVAILABLE_CODE, ...(diagnostic ? { diagnostic } : {}) },
  );
}

// Accept fixed formats only: uppercase Node.js error codes; keyring-core's "Windows error code N" /
// "Windows ERROR_*" for Windows platform errors and std::io::Error's "os error N".
// Native error messages may include paths or system details and are never kept verbatim.
const NODE_ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;
const OS_ERROR_NUMBER_PATTERN = /\b(?:Windows error code|os error) (\d{1,10})\b/;
const WINDOWS_ERROR_NAME_PATTERN = /\bWindows (ERROR_[A-Z_]{1,48})\b/;
// windows-native-keyring-store outputs names for these errors and numbers for the rest.
const WINDOWS_NAMED_ERRORS: Readonly<Record<string, number>> = {
  ERROR_INVALID_PARAMETER: 87,
  ERROR_INVALID_FLAGS: 1004,
  ERROR_NOT_FOUND: 1168,
  ERROR_NO_SUCH_LOGON_SESSION: 1312,
  ERROR_BAD_USERNAME: 2202,
};

function nativeErrorCodes(error: unknown): Omit<CredentialKeyFailureDiagnostic, "stage"> {
  const codes: Omit<CredentialKeyFailureDiagnostic, "stage"> = {};
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === "string" && NODE_ERROR_CODE_PATTERN.test(code)) codes.errorCode = code;
  if (typeof message === "string") {
    const number = OS_ERROR_NUMBER_PATTERN.exec(message)?.[1];
    const name = WINDOWS_ERROR_NAME_PATTERN.exec(message)?.[1];
    const osCode = number !== undefined ? Number(number) : name && WINDOWS_NAMED_ERRORS[name];
    if (typeof osCode === "number" && Number.isSafeInteger(osCode)) codes.osCode = osCode;
  }
  return codes;
}

function diagnosticOf(error: unknown): CredentialKeyFailureDiagnostic | undefined {
  return (error as { diagnostic?: CredentialKeyFailureDiagnostic } | undefined)?.diagnostic;
}

/** Annotates failure with stage; errors that already carry diagnostics (e.g. earlier load/config) keep their original stage. */
function keyFailure(stage: CredentialKeyFailureStage, error: unknown): Error {
  if (diagnosticOf(error)) return error as Error;
  // Unavailable errors thrown by this module itself have no native info; record only the stage.
  if ((error as { code?: unknown } | undefined)?.code === UNAVAILABLE_CODE)
    return unavailable({ stage });
  return unavailable({ stage, ...nativeErrorCodes(error) });
}
function seal(value: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), bytes].map((part) => part.toString("base64url")).join(".");
}
function open(payload: string, key: Buffer): string {
  const parts = payload.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]*$/.test(part)))
    throw decryptError();
  const [iv, tag, bytes] = parts.map((part) => Buffer.from(part, "base64url"));
  if (!iv || !tag || !bytes || iv.length !== IV_BYTES || tag.length !== TAG_BYTES)
    throw decryptError();
  try {
    const cipher = createDecipheriv(ALGORITHM, key, iv);
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(bytes), cipher.final()]).toString("utf8");
  } catch {
    throw decryptError();
  }
}

function legacyKeyCandidates(env: Readonly<Record<string, string | undefined>>): Buffer[] {
  let username = "unknown";
  try {
    username = userInfo().username;
  } catch {
    /* Same default derivation rule for legacy compatibility. */
  }
  const fallback = `pixcode-credential-fallback:${platform()}:${homedir()}:${username}`;
  const secret = env.PIXCODE_CREDENTIAL_SECRET;
  // Legacy Desktop used the raw string while legacy CLI trimmed it; the shared decoder must not break upgrades on either side.
  // GCM authentication determines the valid historical key; never return failed-to-decrypt ciphertext as plaintext.
  // When first configuring a random key, old records may still use the default derived key; read old values first before migrating.
  const keys = [...new Set([secret || fallback, secret?.trim() || fallback, fallback])].map(digest);
  return keys;
}

/** Compatible only with legacy containers and explicit fixtures; default runtime must use `createSystemCredentialCipher`. */
export function createLegacyCredentialCipher(
  env: Readonly<Record<string, string | undefined>> = process.env,
): { encrypt(value: string): string; decrypt(value: string): string } {
  return createLegacyCipher(legacyKeyCandidates(env));
}

function createLegacyCipher(keys: Buffer[], writeKey = keys[0]!) {
  return {
    encrypt: (value: string) => LEGACY_PREFIX + seal(value, writeKey),
    decrypt(value: string) {
      if (value.startsWith(LEGACY_PREFIX)) {
        for (const key of keys) {
          try {
            return open(value.slice(LEGACY_PREFIX.length), key);
          } catch {
            /* Continue trying historical rules from the other side. */
          }
        }
        throw decryptError();
      }
      if (value.startsWith("enc:")) throw decryptError();
      return value;
    },
  };
}

async function resolveManagedSecret(
  options: Pick<SystemCredentialCipherOptions, "filePath" | "env">,
  discoverDefault = false,
): Promise<string | undefined> {
  const env = options.env ?? process.env;
  if (env.PIXCODE_CREDENTIAL_SECRET && env.PIXCODE_CREDENTIAL_SECRET_FILE)
    throw unavailable({ stage: "config" });
  if (env.PIXCODE_CREDENTIAL_SECRET) return env.PIXCODE_CREDENTIAL_SECRET;
  const explicit = env.PIXCODE_CREDENTIAL_SECRET_FILE;
  if (!explicit && !discoverDefault) return undefined;
  const stage = explicit ? "config" : "managed";
  const path = explicit || join(dirname(resolve(options.filePath)), "credential-secret");
  const metadata = await stat(path).catch((error) => {
    if (!explicit && (error as { code?: string }).code === "ENOENT") return null;
    throw keyFailure(stage, error);
  });
  if (!metadata) return undefined;
  if (
    !metadata.isFile() ||
    (!explicit && process.platform !== "win32" && (metadata.mode & 0o077) !== 0)
  )
    throw unavailable({ stage });
  const value = await readFile(path, "utf8").catch((error) => {
    throw keyFailure(stage, error);
  });
  const bytes = Buffer.byteLength(value, "utf8");
  if (bytes < 32 || bytes > 4096) throw unavailable({ stage });
  return value;
}

// Bug reason: on macOS, if the current HOME lacks a default keychain or it is inaccessible, calling
// @napi-rs/keyring's `AsyncEntry` directly causes Security.framework to block on a system-level
// "Keychain Not Found - A keychain cannot be found" modal, preventing silent fallback to a private file key.
// Fix: outside Vitest on macOS, probe the default keychain non-interactively via `security default-keychain`
// first, and immediately reject with `read` unavailable so Desktop fallback takes over without a modal.
function assertDarwinDefaultKeychainReady(): Promise<void> {
  if (process.platform !== "darwin" || process.env.VITEST) {
    return Promise.resolve();
  }
  return new Promise((resolveReady, rejectReady) => {
    execFile("security", ["default-keychain"], { timeout: 2_000 }, (error, stdout) => {
      if (error) {
        rejectReady(unavailable({ stage: "read" }));
        return;
      }
      const rawPath = typeof stdout === "string" ? stdout.trim().replace(/^"|"$/g, "") : "";
      if (!rawPath) {
        rejectReady(unavailable({ stage: "read" }));
        return;
      }
      execFile("security", ["show-keychain-info", rawPath], { timeout: 2_000 }, (infoError) => {
        if (infoError) {
          rejectReady(unavailable({ stage: "read" }));
          return;
        }
        resolveReady();
      });
    });
  });
}

function systemKeyStore(filePath: string): CredentialKeyStore {
  let entry: Promise<import("@napi-rs/keyring").AsyncEntry> | undefined;
  const getEntry = async () => {
    await assertDarwinDefaultKeychainReady();
    // Bug reason: module load failure and entry object creation failure previously shared one catch and were both tagged `load`.
    // On Linux without D-Bus or Secret Service, the module loads but `new AsyncEntry()` throws; `load` does not trigger auto-reset,
    // leaving `os`-bound directories unable to log in. Fix: tag only `import` failure as `load` (packaging regression, no reset);
    // keep constructor failures as native errors so `getKey` tags them with `read` and triggers reset like read failures.
    entry ??= import("@napi-rs/keyring")
      .catch((error) => {
        throw keyFailure("load", error);
      })
      .then(
        ({ AsyncEntry }) =>
          new AsyncEntry(SYSTEM_SERVICE, digest(resolve(filePath)).toString("hex"), {
            linux: { store: "secret-service" },
          }),
      )
      .catch((error) => {
        entry = undefined;
        throw error;
      });
    return entry;
  };
  // Pass native read/write errors straight to the caller: `getKey` extracts controlled error codes by stage,
  // and data-root switching also converts to `unavailable`. Native error messages never leave this module.
  return {
    async get() {
      return await (await getEntry()).getPassword();
    },
    async set(value) {
      await (await getEntry()).setPassword(value);
    },
  };
}

const KEY_FINGERPRINT_PATTERN = /^[a-f0-9]{24}$/;
const ENCODED_KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function keyFingerprint(key: Buffer): string {
  return digest(key).toString("hex").slice(0, 24);
}

/** Fingerprint of an encoded key in the system entry; returns `null` if invalid format. */
function encodedKeyFingerprint(encoded: string): string | null {
  return ENCODED_KEY_PATTERN.test(encoded)
    ? keyFingerprint(Buffer.from(encoded, "base64url"))
    : null;
}

/** Reads key fingerprints of `os`-source ciphertexts in the credential container; missing or unparseable files count as none (corruption is handled by existing recovery). */
async function readOsKeyFingerprints(filePath: string): Promise<Set<string>> {
  const raw = await readFile(filePath, "utf8").catch((error) => {
    if ((error as { code?: string }).code === "ENOENT") return "";
    throw error;
  });
  const fingerprints = new Set<string>();
  let record: unknown;
  try {
    record = JSON.parse(raw || "{}");
  } catch {
    return fingerprints;
  }
  if (!record || typeof record !== "object") return fingerprints;
  for (const value of Object.values(record)) {
    if (typeof value !== "string" || !value.startsWith(OS_CIPHERTEXT_PREFIX)) continue;
    const fingerprint = value.slice(OS_CIPHERTEXT_PREFIX.length).split(":")[0];
    if (fingerprint && KEY_FINGERPRINT_PATTERN.test(fingerprint)) fingerprints.add(fingerprint);
  }
  return fingerprints;
}

export function createSystemCredentialCipher(
  options: SystemCredentialCipherOptions,
): SystemCredentialCipher {
  const env = options.env ?? process.env;
  let managedSecret: Promise<string | undefined> | undefined;
  // Only explicit configuration is resolved here; the default file must be discovered inside the shared keyring lock below to avoid source races.
  // Results are remembered per instance, and failures notify only once.
  const getManagedSecret = () =>
    (managedSecret ??= resolveManagedSecret(options).catch((error) => {
      if (!options.keyStore) notifyKeyFailure(diagnosticOf(error) ?? { stage: "config" });
      throw error;
    }));
  const filePath = resolve(options.filePath);
  const store = options.keyStore ?? systemKeyStore(filePath);
  const cache = keyCacheFor(options.keyStore);
  const getKey = async (create: boolean): Promise<KeyMaterial> => {
    const secret = await getManagedSecret();
    if (secret) return { key: digest(secret), source: "env", legacySecret: secret };
    const existing = cache.get(filePath);
    if (existing) {
      const material = await existing;
      // Bug reason: cached keys previously remained valid forever in-process. After another process auto-reset (`missing`)
      // and re-logged in, creating a new system key and re-pinning `os`, this process would still encrypt with the old key—
      // succeeding on write but failing to decrypt on cold start.
      // Fix: cached keys belong to their load-time recovery generation; if generation changed, drop cache and reload under the keyring lock.
      if (material.generation === (await credentialGeneration(filePath))) return material;
      if (cache.get(filePath) === existing) cache.delete(filePath);
      return getKey(create);
    }
    // Separate creation from reading: never generate a replacement key when decrypting legacy files with missing keys, which would misclassify corruption and wipe identity.
    let lockAcquired = false;
    const pendingKey = withFileLock(`${filePath}.keyring`, async () => {
      lockAcquired = true;
      // Current stage; any failure is tagged with this stage in the single catch below so diagnostics match the actual failure point.
      let stage: CredentialKeyFailureStage = "source";
      try {
        const sourcePath = join(dirname(filePath), CREDENTIAL_SOURCE_FILE);
        const pinnedSource = await readFile(sourcePath, "utf8").catch((error) => {
          if ((error as { code?: string }).code === "ENOENT") return null;
          throw error;
        });
        if (pinnedSource !== null && pinnedSource !== OS_SOURCE_MARKER) throw unavailable();
        stage = "file";
        const raw = await readFile(filePath, "utf8").catch((error) => {
          if ((error as { code?: string }).code === "ENOENT") return "";
          throw error;
        });
        // Reset advances generation under both the credential file lock and keyring lock, so the generation read here matches the loaded key.
        const generation = await credentialGeneration(filePath);
        // Source must also be pinned between OS initialization and first write so concurrent remote prepare cannot switch to a file key.
        const useOs = pinnedSource !== null || raw.includes("enc:v2:os:");
        if (!useOs) {
          stage = "managed";
          const value = await resolveManagedSecret({ filePath, env: {} }, true);
          if (value)
            return { key: digest(value), source: "env", legacySecret: value, generation } as const;
          if (raw.includes("enc:v2:env:")) throw unavailable();
        }
        // Directory is not yet bound to any source (no source marker, no v2 ciphertext, no private file), so no data depends on a system key.
        const unbound = create && !useOs && !raw.includes(SYSTEM_PREFIX);
        let encoded: string | null;
        try {
          stage = "read";
          encoded = await store.get();
          if (encoded === null && unbound) {
            stage = "create";
            encoded = randomBytes(KEY_BYTES).toString("base64url");
            await store.set(encoded);
            stage = "verify";
            if ((await store.get()) !== encoded) throw unavailable();
          }
          stage = encoded ? "invalid" : "missing";
          if (!encoded || !ENCODED_KEY_PATTERN.test(encoded)) throw unavailable();
        } catch (error) {
          // Bug reason: when the system store is unavailable (no Secret Service on Linux, Windows Credential Manager full,
          // macOS authorization denied, etc.), Desktop cached the failure until exit, making login unsaveable even after deleting credentials.json.
          // Fix: for unbound directories only, exclusively publish a 0600 private file in the same directory and use it; all processes subsequently
          // discover that file first per the rule above without touching the system store. Bound directories do not switch here (existing ciphertexts
          // require the original key) and are handled by background auto-reset.
          if (!privateFileKeyFallback || !unbound) throw error;
          const reason = diagnosticOf(keyFailure(stage, error))!;
          stage = "fallback";
          await publishPrivateSecretFile(join(dirname(filePath), "credential-secret"));
          const value = await resolveManagedSecret({ filePath, env: {} }, true);
          if (!value) throw unavailable();
          privateFileKeyFallback.onFallback?.(reason);
          return { key: digest(value), source: "env", legacySecret: value, generation } as const;
        }
        stage = "invalid";
        const key = Buffer.from(encoded, "base64url");
        if (key.length !== KEY_BYTES) throw unavailable();
        stage = "pin";
        if (!pinnedSource) await atomicWritePrivateTextFile(sourcePath, OS_SOURCE_MARKER);
        return { key, source: "os", generation } as const;
      } catch (error) {
        throw keyFailure(stage, error);
      }
    });
    cache.set(filePath, pendingKey);
    // Bug reason: when another process held the lock waiting for OS authorization past the lock timeout, the lock timeout was cached as a system-store failure
    // so this process stayed permanently broken after the lock released. Without acquiring the lock, the system store was never accessed, so do not cache; auth denial still prompts only once.
    pendingKey.catch((error) => {
      if (!lockAcquired && cache.get(filePath) === pendingKey) cache.delete(filePath);
      // In-lock failures already carry diagnostics; unacquired lock failures keep the original error (callers check lock timeout codes) and only notify.
      if (!options.keyStore)
        notifyKeyFailure(diagnosticOf(error) ?? { stage: "lock", ...nativeErrorCodes(error) });
      // Handle only in-lock, cached failures: unacquired lock failures are not cached and will reload on the next request.
      // Must not reset inside this request: the request may come from a Host holding the credential file lock, and taking the file lock here would deadlock.
      const diagnostic = diagnosticOf(error);
      const fallback = privateFileKeyFallback;
      if (fallback && lockAcquired && diagnostic && RESET_STAGES.has(diagnostic.stage)) {
        void resetBoundCredentialStore({
          filePath,
          cache,
          failed: pendingKey,
          diagnostic,
          isManagedSecretValid: () =>
            resolveManagedSecret({ filePath, env: {} }, true).then(
              (value) => value !== undefined,
              () => false,
            ),
        }).then((event) => {
          try {
            fallback.onReset?.(event);
          } catch {
            /* Observer is for logging only; exceptions must not alter credential results. */
          }
        });
      }
    });
    return pendingKey;
  };
  return {
    async initialize() {
      await getKey(true);
    },
    needsMigration: (value) => !value.startsWith(SYSTEM_PREFIX),
    async shareKeyWithCopiedCredentials(targetFilePath, targetKeyStore) {
      // Fix reason (ZCT-2120723935487688704): system entries are keyed by credential file path; switching data storage path
      // only copies `credentials.json` and `credential-source`. The new root lacks an entry while pinned to `os`, so after
      // restart it can neither decrypt old credentials nor generate a new key, logging the user out permanently.
      // Here the key owner registers the same key at the target path so ciphertexts and fingerprints need no rewriting.
      const target = resolve(targetFilePath);
      if (target === filePath) return;
      const [sourcePrints, targetPrints, sourcePinned, targetPinned] = await Promise.all([
        readOsKeyFingerprints(filePath),
        readOsKeyFingerprints(target),
        isOsSourcePinned(filePath),
        isOsSourcePinned(target),
      ]);
      // Key required at target: when target has `os` ciphertexts from this directory, it must be the key that produced them; `null` means any valid entry.
      let requiredFingerprint: string | null;
      if (targetPrints.size === 1) {
        const [fingerprint] = targetPrints;
        // Ciphertext did not come from this directory (target's own credentials were not overwritten): no data depends on this directory's key.
        if (!fingerprint || !sourcePrints.has(fingerprint)) return;
        requiredFingerprint = fingerprint;
      } else if (targetPrints.size === 0 && targetPinned && sourcePinned) {
        // Fix reason (review): source was pinned `os` without `os` ciphertexts (only API key used then deleted, aborted after CLI probe, or restored store),
        // so copying carried `credential-source` to the new root; without an entry, `getKey` rejects as "missing key" and re-login fails.
        // The marker requires "an entry exists at target path", not a specific key. When source is not pinned, target's marker did not come from this copy, so ignore per rule below.
        requiredFingerprint = null;
      } else {
        // Never created a key, managed key, etc.: do not access the system store or load this directory's key—a failed load on an empty directory would cache until exit and block first login.
        return;
      }
      const targetStore = targetKeyStore ?? systemKeyStore(target);
      // Fix reason (review): when an affected root (missing its own entry after 3.18.0 switch) switches back to the original path per spec recovery,
      // Main's bound directory has no key; loading this directory's key first would fail and abort the switch, trapping the user.
      // Switching only needs the target entry to decrypt target ciphertexts: if target fingerprint already matches, succeed immediately without loading this directory's key.
      const registered = await targetStore.get().catch(() => {
        throw unavailable();
      });
      const registeredFingerprint = registered === null ? null : encodedKeyFingerprint(registered);
      if (
        registeredFingerprint !== null &&
        (requiredFingerprint === null || registeredFingerprint === requiredFingerprint)
      )
        return;
      const { key, source } = await getKey(false);
      if (
        source !== "os" ||
        (requiredFingerprint !== null && keyFingerprint(key) !== requiredFingerprint)
      )
        return;
      const encoded = key.toString("base64url");
      // Use the same target keyring lock as `getKey` to avoid racing with initial creation on the target path.
      await withFileLock(`${target}.keyring`, async () => {
        try {
          const existing = await targetStore.get();
          if (existing === encoded) return;
          // Another key already registered at target may still have dependent data; never overwrite—fail explicitly so caller aborts the switch.
          if (existing !== null) throw unavailable();
          await targetStore.set(encoded);
          if ((await targetStore.get()) !== encoded) throw unavailable();
        } catch {
          throw unavailable();
        }
      });
    },
    async encrypt(value) {
      const { key, source } = await getKey(true);
      const fingerprint = keyFingerprint(key);
      return `${SYSTEM_PREFIX}${source}:${fingerprint}:${seal(value, key)}`;
    },
    async decrypt(value) {
      if (!value.startsWith(SYSTEM_PREFIX)) {
        if (value.startsWith("enc:") && !value.startsWith(LEGACY_PREFIX)) throw decryptError();
        const { legacySecret } = await getKey(true);
        return createLegacyCredentialCipher({
          ...env,
          PIXCODE_CREDENTIAL_SECRET: legacySecret,
        }).decrypt(value);
      }
      const parts = value.slice(SYSTEM_PREFIX.length).split(":");
      if (
        parts.length !== 3 ||
        !parts[0] ||
        !parts[1] ||
        !parts[2] ||
        !["os", "env"].includes(parts[0]) ||
        !/^[a-f0-9]{24}$/.test(parts[1])
      )
        throw decryptError();
      const { key, source } = await getKey(false);
      if (parts[0] !== source) throw unavailable();
      if (keyFingerprint(key) !== parts[1]) throw unavailable();
      return open(parts[2], key);
    },
  };
}

/** Desktop explicitly requests remote preparation; random keys are generated only on the target machine and never returned in connection results. */
export async function prepareServerCredentialStorage(
  options: Pick<SystemCredentialCipherOptions, "filePath" | "env">,
): Promise<void> {
  const env = options.env ?? process.env;
  if (env.PIXCODE_CREDENTIAL_SECRET || env.PIXCODE_CREDENTIAL_SECRET_FILE) return;
  const filePath = resolve(options.filePath);
  // Keep the same lock order as migration so migration holding the credential lock while waiting on the keyring lock does not deadlock.
  await withFileLock(filePath, () =>
    withFileLock(`${filePath}.keyring`, () => prepareCredentialSecretLocked(filePath)),
  );
}

/** Caller must already hold `credential file lock -> keyring lock`, with no explicit secret configured. */
export async function prepareCredentialSecretLocked(filePath: string): Promise<void> {
  const secretPath = join(dirname(filePath), "credential-secret");
  const existing = await lstat(secretPath).catch((error) => {
    if ((error as { code?: string }).code === "ENOENT") return null;
    throw error;
  });
  if (existing) return;
  const pinnedSource = await readFile(
    join(dirname(filePath), CREDENTIAL_SOURCE_FILE),
    "utf8",
  ).catch((error) => {
    if ((error as { code?: string }).code === "ENOENT") return null;
    throw error;
  });
  if (pinnedSource !== null) {
    if (pinnedSource !== OS_SOURCE_MARKER) throw unavailable();
    return;
  }
  const raw = await readFile(filePath, "utf8").catch((error) => {
    if ((error as { code?: string }).code === "ENOENT") return "";
    throw error;
  });
  // Existing v2 data implies an independent key source already exists; never generate a replacement or switch sources on key loss.
  if (raw.includes(SYSTEM_PREFIX)) return;
  await publishPrivateSecretFile(secretPath);
}

/**
 * Writes the credential container; caller must hold the credential file lock.
 *
 * Bug reason: after auto-reset deleted `credential-source`, a standalone CLI in the same directory could still have the old
 * system key cached and write `enc:v2:os`; `getKey` seeing an `os` ciphertext prefers the system store, causing Desktop
 * to fail on next launch and clear again.
 * Fix: newly produced `os` ciphertexts (not present in the current on-disk record) require the source to still be pinned
 * to `os`, otherwise reject the write; reset advances the recovery generation so that process re-resolves the source by
 * file rules on its next request. Existing values on disk are not checked (legacy versions before markers may leave
 * unmarked `os` ciphertexts); `env` ciphertexts are not checked (an explicit Server key on the same machine can write to an `os`-pinned shared store).
 *
 * Whether a new `os` ciphertext came from a pre-reset key is not decided here: writers acquire a generation via
 * `withCredentialGeneration` before encrypting, and the in-lock generation barrier rejects writes spanning a reset
 * (encryption may happen in another process, so this function cannot know).
 */
export async function writeCredentialRecordLocked(
  filePath: string,
  record: Readonly<Record<string, string>>,
): Promise<void> {
  const osValues = Object.values(record).filter((value) => value.startsWith(OS_CIPHERTEXT_PREFIX));
  if (osValues.length > 0 && !(await isOsSourcePinned(resolve(filePath)))) {
    const existing = new Set(recordValues(await readOptionalBytes(filePath)));
    if (osValues.some((value) => !existing.has(value))) throw unavailable();
  }
  await atomicWritePrivateTextFile(filePath, `${JSON.stringify(record, null, 2)}\n`);
}

/** Caller must hold the keyring lock and confirm the directory is unbound; never overwrite an existing file. */
async function publishPrivateSecretFile(secretPath: string): Promise<void> {
  const temporary = `${secretPath}.${process.pid}.${randomBytes(12).toString("hex")}.tmp`;
  try {
    await writeFile(temporary, randomBytes(KEY_BYTES).toString("base64url"), {
      mode: 0o600,
      flag: "wx",
    });
    // Write completely first, then publish exclusively; `rename` would overwrite a concurrent creator, and writing directly exposes a half-written key.
    await link(temporary, secretPath).catch((error) => {
      if ((error as { code?: string }).code !== "EEXIST") throw error;
    });
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Server has no interactive shell; reads a persistent private file whose preparation is handled explicitly by launch commands. */
export async function createLegacyServerCredentialCipher(
  options: Pick<SystemCredentialCipherOptions, "filePath" | "env">,
): Promise<CredentialCipher> {
  return await withFileLock(options.filePath, async () => {
    const raw = await readFile(options.filePath, "utf8").catch((error) => {
      if ((error as { code?: string }).code === "ENOENT") return "";
      throw error;
    });
    // Legacy Supervisor may automatically roll back to an old Core; before handoff, never write new ciphertexts it cannot read.
    if (raw.includes(SYSTEM_PREFIX)) throw unavailable();
    const env = options.env ?? process.env;
    const secret = await resolveManagedSecret(options, true);
    const keys = legacyKeyCandidates({ ...env, PIXCODE_CREDENTIAL_SECRET: secret });
    let values: string[] = [];
    try {
      values = Object.values(JSON.parse(raw || "{}")).filter(
        (value): value is string => typeof value === "string" && value.startsWith(LEGACY_PREFIX),
      );
    } catch {
      /* Corrupt containers are handled by existing Store recovery paths. */
    }
    // A random file may have just been prepared for upgrade; keep using the authenticated historical key so the old Core does not lose read access prematurely.
    const writeKey =
      keys.find((key) =>
        values.some((value) => {
          try {
            open(value.slice(LEGACY_PREFIX.length), key);
            return true;
          } catch {
            return false;
          }
        }),
      ) ??
      (env.PIXCODE_CREDENTIAL_SECRET || env.PIXCODE_CREDENTIAL_SECRET_FILE
        ? keys[0]!
        : legacyKeyCandidates(env)[0]!);
    const cipher = createLegacyCipher(keys, writeKey);
    return {
      ...cipher,
      decrypt(value: string) {
        if (value.startsWith(SYSTEM_PREFIX)) throw unavailable();
        return cipher.decrypt(value);
      },
    };
  });
}

export async function createServerCredentialCipher(
  options: SystemCredentialCipherOptions,
): Promise<SystemCredentialCipher> {
  const env = options.env ?? process.env;
  const defaultFile = join(dirname(resolve(options.filePath)), "credential-secret");
  try {
    const cipher = createSystemCredentialCipher({ ...options, env });
    await cipher.initialize();
    return cipher;
  } catch (error) {
    // Keep actionable guidance in the first sentence so Supervisor bounded error summaries and Desktop connection details still display it.
    throw Object.assign(
      new Error(
        `Remote credential storage unavailable. Restore or create the correct private (0600), 32–4096 byte credential-secret file in the remote PixCode config directory (${dirname(defaultFile)}), then reconnect. Or configure PIXCODE_CREDENTIAL_SECRET_FILE before starting the remote service. Existing encrypted data requires its original key.`,
        { cause: error },
      ),
      { code: "CREDENTIAL_SECURE_STORAGE_UNAVAILABLE" },
    );
  }
}

/** Caller must read, migrate, and write inside an existing file lock; does not mutate input object and never produces partial migrations on failure. */
export async function migrateCredentialRecord(
  record: Readonly<Record<string, string>>,
  cipher: CredentialCipher,
): Promise<Record<string, string> | null> {
  const needsMigration = cipher.needsMigration;
  if (!needsMigration) return null;
  if (!Object.values(record).some((value) => needsMigration(value))) return null;
  // Validate the key source for existing new-format entries in mixed containers; never migrate halfway only to discover the original key is unavailable.
  for (const value of Object.values(record)) {
    if (needsMigration(value)) continue;
    try {
      await cipher.decrypt(value);
    } catch (error) {
      if ((error as { code?: unknown })?.code !== CREDENTIAL_DECRYPT_ERROR_CODE) throw error;
    }
  }
  const next = { ...record };
  let changed = false;
  for (const [key, value] of Object.entries(record)) {
    if (!needsMigration(value)) continue;
    let plain: string;
    try {
      plain = await cipher.decrypt(value);
    } catch (error) {
      if ((error as { code?: unknown })?.code === CREDENTIAL_DECRYPT_ERROR_CODE) continue;
      throw error;
    }
    next[key] = await cipher.encrypt(plain);
    changed = true;
  }
  return changed ? next : null;
}
