function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeErrorCode(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return String(value);
  }

  return undefined;
}

function getErrorCandidate(error: unknown): unknown {
  if (!isRecord(error) || !("error" in error) || !isRecord(error.error)) {
    return error;
  }

  if ("message" in error.error || "code" in error.error) {
    return error.error;
  }

  return error;
}

export interface NormalizedUnknownError {
  message: string;
  code?: string;
}

export const PIXCODE_FILE_LOCK_TIMEOUT_ERROR_CODE = "PIXCODE_FILE_LOCK_TIMEOUT" as const;

export function stringifyUnknownValue(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (value === null) {
    return "null";
  }
  if (value === undefined) {
    return "undefined";
  }
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }

  try {
    const serialized = JSON.stringify(value);
    if (serialized !== undefined) {
      return serialized;
    }
  } catch {
    // Some protocol error objects contain circular references.
    // Swallow JSON serialization errors here to avoid throwing a second error while displaying the original one.
  }

  return String(value);
}

export function normalizeUnknownError(error: unknown): NormalizedUnknownError {
  const candidate = getErrorCandidate(error);
  if (candidate instanceof Error) {
    const errorWithCode = candidate as Error & { code?: unknown };
    return {
      // Some runtimes produce an empty `Error.message`.
      // Fall back in `message -> name -> String` order so the frontend always gets displayable text.
      message: candidate.message || candidate.name || String(candidate),
      code: normalizeErrorCode(errorWithCode.code),
    };
  }

  if (isRecord(candidate)) {
    const code = "code" in candidate ? normalizeErrorCode(candidate.code) : undefined;
    const message =
      "message" in candidate
        ? stringifyUnknownValue(candidate.message)
        : stringifyUnknownValue(candidate);

    return {
      message:
        message !== "undefined" && message.length > 0 ? message : stringifyUnknownValue(candidate),
      code,
    };
  }

  return {
    message: stringifyUnknownValue(candidate),
  };
}

export function isPixCodeFileLockTimeoutError(error: unknown): boolean {
  return normalizeUnknownError(error).code === PIXCODE_FILE_LOCK_TIMEOUT_ERROR_CODE;
}

/**
 * Non-retryable workspace PixCode Agent warmup error patterns.
 *
 * These errors represent deterministic config/install/auth issues where retrying will not help.
 * Also used for MCP-fallback eligibility: matching these skips MCP fallback because the error is unrelated to MCP.
 */
export const NON_RETRYABLE_WORKSPACE_PREPARE_ERROR_PATTERNS = [
  "binary not found",
  "Not installed correctly",
  "binary not found",
  "not installed",
  "The process has exited before initialize",
  "initialize timeout",
  "Process startup failed",
  "optional dependency was not installed",
  "Cannot find package '@openai/codex-",
  "Missing optional dependency @openai/codex-",
  "Missing Codex runtime files",
  "Gemini API key is missing or not configured",
  "Please fix the configuration file(s)",
  "Expected property name or '}' in JSON",
  "Automatic retries paused",
] as const;

/**
 * Additional error patterns ineligible for MCP fallback.
 *
 * `session/new` timeout indicates the agent itself hung during startup/login, unrelated to MCP, so fallback will not help.
 */
export const NON_MCP_FALLBACK_EXTRA_ERROR_PATTERNS = ["session/new timeout"] as const;

const OPENCODE_RUNTIME_CRASH_ERROR_PATTERNS = [
  "opencode runtime crashes",
  "opencode runtime crashed",
  "bun has crashed",
  "segmentation fault",
  "panic(main thread)",
  "code=3221226505",
] as const;

/**
 * Checks whether an error message represents a deterministic failure where workspace PixCode Agent warmup should not auto-retry.
 */
export function isNonRetryableWorkspacePrepareError(errorMessage: string): boolean {
  const normalizedMessage = errorMessage.toLowerCase();
  return NON_RETRYABLE_WORKSPACE_PREPARE_ERROR_PATTERNS.some((pattern) =>
    normalizedMessage.includes(pattern.toLowerCase()),
  );
}

/**
 * Checks whether OpenCode hit a Bun/runtime crash.
 *
 * Unlike missing configuration, recreating the process briefly may recover, but consecutive crashes should stop auto-retrying
 * instead of showing a generic "connection closed" message and trapping the user in pointless 5/5 waits.
 */
export function isOpenCodeRuntimeCrashError(errorMessage: string): boolean {
  const normalizedMessage = errorMessage.toLowerCase();
  return OPENCODE_RUNTIME_CRASH_ERROR_PATTERNS.some((pattern) =>
    normalizedMessage.includes(pattern.toLowerCase()),
  );
}
