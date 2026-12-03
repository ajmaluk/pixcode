import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { ConnectConfig, HostVerifier } from "ssh2";
import type { PublicPixCodeErrorCode } from "@pixcode/shared";
import { atomicWritePrivateTextFile, withFileLock } from "@pixcode/shared/node";

export const SSH_READY_TIMEOUT_MS = 60_000;
export const SSH_KEEPALIVE_INTERVAL_MS = 15_000;
export const SSH_KEEPALIVE_COUNT_MAX = 3;
// ssh2 sends one heartbeat per interval and errors on COUNT_MAX + 1 with no response, totaling 4 intervals.
const SSH_KEEPALIVE_TIMEOUT_MS = SSH_KEEPALIVE_INTERVAL_MS * (SSH_KEEPALIVE_COUNT_MAX + 1);

/** Single app-data file name for SSH host key trust records; the directory comes from getAppConfigDir(). */
export const SSH_KNOWN_HOST_KEYS_FILE_NAME = "remote-ssh-known-host-keys.json";
const SSH_KNOWN_HOST_KEYS_FILE_VERSION = 1;
const SSH_HOST_KEY_FINGERPRINT_PATTERN = /^SHA256:[A-Za-z0-9+/]+$/u;

interface SSHConnectConfigInput {
  host: string;
  port?: number;
  username: string;
  privateKey?: string | Buffer;
  passphrase?: string;
  password?: string;
  agent?: string;
  knownHostKeysFilePath: string;
  onHostKeyVerificationFailure: (error: Error) => void;
}

export interface SSHHostKeyTarget {
  host: string;
  port?: number;
  username: string;
}

export type SSHHostKeyVerificationResult =
  | { status: "trusted"; firstUse: boolean; fingerprint: string }
  | { status: "changed"; fingerprint: string; expectedFingerprint: string };

/** OpenSSH-style SHA-256 fingerprint of the raw host key buffer delivered by ssh2. */
export function computeSSHHostKeyFingerprint(hostKey: Buffer): string {
  const digest = createHash("sha256").update(hostKey).digest("base64").replace(/=+$/u, "");
  return `SHA256:${digest}`;
}

/**
 * Trust record identity is the SSH endpoint plus account, independent of the authentication method.
 * Including password/private-key state would let an auth change create a new TOFU record and silently
 * accept a changed host key, so only the normalized endpoint identity is used.
 */
export function buildSSHHostKeyIdentity(target: SSHHostKeyTarget): string {
  return JSON.stringify([
    "ssh-host-key:v1",
    target.host.trim().toLowerCase(),
    target.port ?? 22,
    target.username.trim(),
  ]);
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function createErrorWithCause(message: string, cause?: unknown): Error {
  return cause === undefined ? new Error(message) : new Error(message, { cause });
}

function createKnownHostStoreUnavailableError(cause?: unknown): Error {
  return createErrorWithCause(
    "SSH host key verification failed: the local known-host-key store could not be read or written, so the connection was refused before authentication.",
    cause,
  );
}

function createKnownHostStoreCorruptError(detail: string, cause?: unknown): Error {
  return createErrorWithCause(
    `SSH host key verification failed: the local known-host-key store is invalid (${detail}), so the connection was refused before authentication.`,
    cause,
  );
}

function createSSHHostKeyChangedError(
  target: SSHHostKeyTarget,
  expectedFingerprint: string,
  fingerprint: string,
): Error {
  return Object.assign(
    createErrorWithCause(
      `SSH host key verification failed for ${target.host.trim()}:${target.port ?? 22}: the server presented a different host key than the saved record (saved ${expectedFingerprint}, received ${fingerprint}). The connection was refused before authentication. Verify the new fingerprint with the server administrator before removing the saved entry.`,
    ),
    { code: "remote-host-key-changed" satisfies PublicPixCodeErrorCode },
  );
}

type KnownHostKeyMap = Map<string, string>;

function parseKnownHostKeys(raw: string): KnownHostKeyMap {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw createKnownHostStoreCorruptError("the file is not valid JSON", error);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw createKnownHostStoreCorruptError("the root value is not an object");
  }
  const record = parsed as Record<string, unknown>;
  if (record["version"] !== SSH_KNOWN_HOST_KEYS_FILE_VERSION) {
    throw createKnownHostStoreCorruptError("the version is unsupported");
  }
  const hosts = record["hosts"];
  if (typeof hosts !== "object" || hosts === null || Array.isArray(hosts)) {
    throw createKnownHostStoreCorruptError("the hosts field is not an object");
  }

  const result: KnownHostKeyMap = new Map();
  for (const [identity, value] of Object.entries(hosts)) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw createKnownHostStoreCorruptError("a host entry is not an object");
    }
    const fingerprint = (value as Record<string, unknown>)["fingerprint"];
    if (typeof fingerprint !== "string" || !SSH_HOST_KEY_FINGERPRINT_PATTERN.test(fingerprint)) {
      throw createKnownHostStoreCorruptError("a host entry has an invalid fingerprint");
    }
    result.set(identity, fingerprint);
  }
  return result;
}

async function readKnownHostKeys(filePath: string): Promise<KnownHostKeyMap> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    if (getErrorCode(error) === "ENOENT") {
      return new Map();
    }
    throw createKnownHostStoreUnavailableError(error);
  }
  return parseKnownHostKeys(raw);
}

function serializeKnownHostKeys(hosts: KnownHostKeyMap): string {
  const entries = [...hosts.entries()].sort(([left], [right]) => left.localeCompare(right));
  return `${JSON.stringify(
    {
      version: SSH_KNOWN_HOST_KEYS_FILE_VERSION,
      hosts: Object.fromEntries(
        entries.map(([identity, fingerprint]) => [identity, { fingerprint }]),
      ),
    },
    null,
    2,
  )}\n`;
}

export interface VerifySSHHostKeyOptions extends SSHHostKeyTarget {
  filePath: string;
  hostKey: Buffer;
}

/**
 * Fail-closed TOFU verification. A first-use key is accepted only after the fingerprint is durably
 * persisted; a changed key is reported to the caller and never overwrites the saved fingerprint.
 */
export async function verifySSHHostKey(
  options: VerifySSHHostKeyOptions,
): Promise<SSHHostKeyVerificationResult> {
  const identity = buildSSHHostKeyIdentity(options);
  const fingerprint = computeSSHHostKeyFingerprint(options.hostKey);
  const savedFingerprint = (await readKnownHostKeys(options.filePath)).get(identity);
  if (savedFingerprint !== undefined) {
    return savedFingerprint === fingerprint
      ? { status: "trusted", firstUse: false, fingerprint }
      : { status: "changed", fingerprint, expectedFingerprint: savedFingerprint };
  }

  // Two first-use attempts may race; lock and re-read so a concurrently written key is compared,
  // not overwritten by this attempt's TOFU record.
  return withFileLock(options.filePath, async (): Promise<SSHHostKeyVerificationResult> => {
    const latest = await readKnownHostKeys(options.filePath);
    const latestFingerprint = latest.get(identity);
    if (latestFingerprint !== undefined) {
      return latestFingerprint === fingerprint
        ? { status: "trusted", firstUse: false, fingerprint }
        : { status: "changed", fingerprint, expectedFingerprint: latestFingerprint };
    }

    latest.set(identity, fingerprint);
    try {
      await atomicWritePrivateTextFile(options.filePath, serializeKnownHostKeys(latest));
    } catch (error) {
      throw createKnownHostStoreUnavailableError(error);
    }
    return { status: "trusted", firstUse: true, fingerprint };
  });
}

export interface CreateSSHHostKeyVerifierOptions extends SSHHostKeyTarget {
  filePath: string;
  onFailure: (error: Error) => void;
}

/**
 * ssh2 treats a returned Promise as an accepted verification result, so this verifier must return
 * undefined and call the callback asynchronously after the store read/write completes.
 */
export function createSSHHostKeyVerifier(options: CreateSSHHostKeyVerifierOptions): HostVerifier {
  return (hostKey, verify) => {
    void verifySSHHostKey({
      filePath: options.filePath,
      host: options.host,
      port: options.port,
      username: options.username,
      hostKey,
    }).then(
      (result) => {
        if (result.status === "trusted") {
          verify(true);
          return;
        }
        options.onFailure(
          createSSHHostKeyChangedError(options, result.expectedFingerprint, result.fingerprint),
        );
        verify(false);
      },
      (error: unknown) => {
        options.onFailure(
          error instanceof Error ? error : createKnownHostStoreUnavailableError(error),
        );
        verify(false);
      },
    );
  };
}

function isMissingPrivateKeyPassphraseMessage(message: string): boolean {
  return /encrypted .*private .*key detected, but no passphrase given/i.test(message);
}

function isInvalidPrivateKeyPassphraseMessage(message: string): boolean {
  return /(bad passphrase|key integrity check failed|unable to authenticate data)/i.test(message);
}

export function buildSSHConnectConfig(input: SSHConnectConfigInput): ConnectConfig {
  const hasPassword = typeof input.password === "string" && input.password.length > 0;

  // In password auth, unconditionally passing SSH_AUTH_SOCK makes ssh2 try agent public keys first.
  // Hosts with low MaxAuthTries can exhaust attempts before reaching password auth.
  // Enable agent only when explicitly provided; otherwise disable implicit agent in password mode.
  const resolvedAgent = input.agent ?? (hasPassword ? undefined : process.env["SSH_AUTH_SOCK"]);
  // ssh2 verifies this before user authentication, so a changed key aborts the handshake before
  // credentials or agent signatures are sent.
  const hostVerifier = createSSHHostKeyVerifier({
    filePath: input.knownHostKeysFilePath,
    host: input.host,
    port: input.port ?? 22,
    username: input.username,
    onFailure: input.onHostKeyVerificationFailure,
  });

  return {
    host: input.host,
    port: input.port ?? 22,
    username: input.username,
    privateKey: input.privateKey,
    passphrase: input.passphrase,
    password: hasPassword ? input.password : undefined,
    agent: resolvedAgent,
    // ssh2's default readyTimeout is 20s, which can false-timeout on slow networks or server jitter.
    // Relax the handshake timeout so slow connections succeed and error normalization matches actual config.
    readyTimeout: SSH_READY_TIMEOUT_MS,
    // If an idle SSH session is silently dropped by NAT, firewall, or server, the stdio channel may not close immediately.
    // Enable SSH-level keepalive so ssh2 triggers error/close after consecutive misses instead of leaving the UI stuck loading.
    keepaliveInterval: SSH_KEEPALIVE_INTERVAL_MS,
    keepaliveCountMax: SSH_KEEPALIVE_COUNT_MAX,
    // Some SSH servers enable keyboard-interactive (challenge-response) while disabling plain password.
    // Enabling tryKeyboard + interactive callback lets the same password work on those hosts.
    tryKeyboard: hasPassword,
    hostVerifier,
  };
}

// Prompt text when the server explicitly requests an OTP or second factor.
// Multiple password prompts in the same round are still just password requests, not 2FA evidence.
// The Chinese alternatives match localized prompts returned by zh-CN SSH servers.
const ADDITIONAL_VERIFICATION_PROMPT_PATTERN =
  /verification code|one[- ]?time|\bOTP\b|pass ?code|(?:second|two|2nd)[- ]?factor|\b(?:2FA|MFA)\b|authenticator|动态口令|动态密码/iu;

export function createKeyboardInteractiveResponder(
  password?: string,
  onAdditionalVerificationPrompt?: () => void,
) {
  return (
    name: string,
    instructions: string,
    _lang: string,
    prompts: Array<{ prompt: string; echo: boolean }>,
    finish: (responses: string[]) => void,
  ) => {
    if (!password || prompts.length === 0) {
      finish([]);
      return;
    }

    // 2FA hosts ask for an OTP after the password; answering with the same password fails.
    // Match prompt text rather than counting prompts so wrong-password retries are not misclassified as 2FA.
    if (
      [name, instructions, ...prompts.map(({ prompt }) => prompt)].some((text) =>
        ADDITIONAL_VERIFICATION_PROMPT_PATTERN.test(text),
      )
    ) {
      onAdditionalVerificationPrompt?.();
    }
    finish(prompts.map(() => password));
  };
}

export interface NormalizeSSHConnectErrorOptions {
  /** Whether the SSH connection was already ready when the error occurred. */
  established?: boolean;
  /** Whether keyboard-interactive prompts explicitly requested an OTP or second factor in this attempt. */
  additionalVerificationPrompted?: boolean;
  /** Local host-key verification failure remembered by the verifier; ssh2 only emits a generic handshake error. */
  hostKeyVerificationFailure?: Error;
}

export function normalizeSSHConnectError(
  error: unknown,
  options: NormalizeSSHConnectErrorOptions = {},
): Error {
  // ssh2 discards the verifier's reason and reports "Host denied (verification failed)".
  // Return the richer remembered error so the changed-key code reaches the UI intact.
  if (options.hostKeyVerificationFailure) {
    return options.hostKeyVerificationFailure;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "level" in error &&
    (error as { level?: string }).level === "client-authentication"
  ) {
    if (options.additionalVerificationPrompted) {
      return Object.assign(
        new Error(
          "SSH authentication failed: the server requires an extra verification step after the password (for example a one-time code), which is not supported yet. Use a private key or SSH agent instead.",
          { cause: error },
        ),
        { code: "remote-authentication-unsupported" satisfies PublicPixCodeErrorCode },
      );
    }
    return authenticationError(
      "SSH authentication failed. Check the username, password, or private key configuration.",
      error,
    );
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "level" in error &&
    (error as { level?: string }).level === "client-timeout"
  ) {
    if (options.established) {
      // ssh2 uses client-timeout for both keepalive timeout and handshake timeout, differing only in message.
      // Distinguish by connection phase instead of relying on ssh2's English message.
      return new Error(
        `SSH connection timed out: no heartbeat from the server for about ${SSH_KEEPALIVE_TIMEOUT_MS / 1000}s and the connection dropped. Check the network or server status.`,
        { cause: error },
      );
    }
    return new Error(
      `SSH handshake timed out: no SSH session was established within ${SSH_READY_TIMEOUT_MS / 1000}s. Check the network, the server SSH service, or terminal SSH config differences.`,
    );
  }

  if (error instanceof Error) {
    // ssh2 returns different messages for different private key formats (OpenSSH old/new, PPK).
    // Normalize them into product-level prompts so users can fix missing/wrong passphrases directly.
    if (isMissingPrivateKeyPassphraseMessage(error.message)) {
      return authenticationError(
        "SSH private key requires a passphrase: an encrypted key was detected but no passphrase was provided.",
        error,
      );
    }
    if (isInvalidPrivateKeyPassphraseMessage(error.message)) {
      return authenticationError(
        "SSH private key passphrase is wrong: the key could not be decrypted. Check the passphrase.",
        error,
      );
    }
    return error;
  }

  if (typeof error === "string" && error.length > 0) {
    return new Error(error);
  }

  return new Error("SSH connection failed");
}

function authenticationError(message: string, cause: unknown): Error {
  // Auth happens inside the lazy-connection probe; map structured ssh2 reasons here so they are not classified as preflight failures.
  return Object.assign(new Error(message, { cause }), {
    code: "remote-authentication-failed" satisfies PublicPixCodeErrorCode,
  });
}
