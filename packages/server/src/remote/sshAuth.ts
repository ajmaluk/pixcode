import type { ConnectConfig } from "ssh2";
import type { PublicPixCodeErrorCode } from "@pixcode/shared";

export const SSH_READY_TIMEOUT_MS = 60_000;
export const SSH_KEEPALIVE_INTERVAL_MS = 15_000;
export const SSH_KEEPALIVE_COUNT_MAX = 3;
// ssh2 sends one heartbeat per interval and errors on COUNT_MAX + 1 with no response, totaling 4 intervals.
const SSH_KEEPALIVE_TIMEOUT_MS = SSH_KEEPALIVE_INTERVAL_MS * (SSH_KEEPALIVE_COUNT_MAX + 1);

interface SSHConnectConfigInput {
  host: string;
  port?: number;
  username: string;
  privateKey?: string | Buffer;
  passphrase?: string;
  password?: string;
  agent?: string;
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
}

export function normalizeSSHConnectError(
  error: unknown,
  options: NormalizeSSHConnectErrorOptions = {},
): Error {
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
