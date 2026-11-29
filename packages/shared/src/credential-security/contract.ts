export interface CredentialCipher {
  encrypt(value: string): string | Promise<string>;
  decrypt(value: string): string | Promise<string>;
  needsMigration?(value: string): boolean;
}
export interface SystemCredentialCipher extends CredentialCipher {
  /** Standalone Server verifies the security backend before opening services; never returns keys. */
  initialize(): Promise<void>;
  /**
   * After copying a data root, ensures the target credential path's system entry satisfies copied dependencies; never reads keys out.
   * When the target has `os` ciphertexts with a single fingerprint also present in this directory, the entry must be that key;
   * when the target has no `os` ciphertexts but both target and this directory have `credential-source` set to `os`, the entry only needs to exist and be valid;
   * otherwise the system store is not accessed.
   * Succeeds immediately when the target entry is already satisfied without loading this directory's key; when missing, registers this directory's key;
   * rejects with `CREDENTIAL_SECURE_STORAGE_UNAVAILABLE` without overwriting if this directory's key is unavailable or another key is registered at target.
   * `targetKeyStore` is for tests to swap the target entry only.
   */
  shareKeyWithCopiedCredentials(
    targetFilePath: string,
    targetKeyStore?: CredentialKeyStore,
  ): Promise<void>;
}
/** Held only by the backend; system keys must never be exposed via RPC. */
export interface CredentialKeyStore {
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
}
export interface SystemCredentialCipherOptions {
  filePath: string;
  env?: Readonly<Record<string, string | undefined>>;
  keyStore?: CredentialKeyStore;
}
/** Observation hooks for Desktop Main when enabling private file key fallback and auto-reset; callbacks never receive keys or credential values. */
export interface PrivateFileKeyFallbackOptions {
  /** `diagnostic` is the system store failure reason that triggered fallback. */
  onFallback?(diagnostic: CredentialKeyFailureDiagnostic): void;
  /** Called once when background auto-reset of a bound directory completes (including skipped and failed). */
  onReset?(event: CredentialStoreResetEvent): void;
}
/**
 * Auto-reset outcome. `reset`: source binding removed; `clearedEntries`: number of cleared entries (0 means only
 * a broken private file with no dependent data was moved aside). `skipped`: lock-internal re-check no longer met conditions.
 * `failed`: I/O failure during reset; failure cache remains. Paths point only to backup files and contain no keys or credentials.
 */
export type CredentialStoreResetEvent =
  | {
      status: "reset";
      diagnostic: CredentialKeyFailureDiagnostic;
      clearedEntries: number;
      backupPath?: string;
      movedSecretPath?: string;
    }
  | { status: "skipped"; diagnostic: CredentialKeyFailureDiagnostic }
  | { status: "failed"; diagnostic: CredentialKeyFailureDiagnostic; errorCode?: string };
/**
 * Stage of default key load failure: explicit config, source marker, credential file, private key file, native module load,
 * read entry, write entry, read-back verification, bound source with missing entry, entry format, write source marker, publish fallback file,
 * or acquiring keyring lock.
 */
export type CredentialKeyFailureStage =
  | "config"
  | "source"
  | "file"
  | "managed"
  | "load"
  | "read"
  | "create"
  | "verify"
  | "missing"
  | "invalid"
  | "pin"
  | "fallback"
  | "lock";
/** Controlled diagnostic: contains only stage and fixed-format error codes, never keys, credential values, paths, or native error text. */
export interface CredentialKeyFailureDiagnostic {
  stage: CredentialKeyFailureStage;
  /** Node.js error code, e.g. `ENOENT`, `EPERM`, `PIXCODE_FILE_LOCK_TIMEOUT`. */
  errorCode?: string;
  /** OS error number, e.g. Windows `8` = `ERROR_NOT_ENOUGH_MEMORY`. */
  osCode?: number;
}
/** Process-level observer; called once per default key load failure. Exceptions are isolated and never affect credential results. */
export type CredentialKeyFailureObserver = (diagnostic: CredentialKeyFailureDiagnostic) => void;
