/** Byte limit for user custom instructions (~/.pixcode/AGENTS.md, Settings "Personalization").
 * Kept in sync with CLI-side read truncation: DEFAULT_MAX_BYTES in
 * apps/pixcode-cli/packages/adapters/src/context/index.ts (100KB, excess is silently ignored by the Agent).
 * Changes on both sides must be synchronized; the service layer performs final validation using this constant
 * to prevent other RPC callers from bypassing the UI to write oversized content. */
export const USER_INSTRUCTIONS_MAX_BYTES = 100 * 1024;

/** Error code thrown when saveUserInstructions rejects oversized content. */
export const USER_INSTRUCTIONS_TOO_LARGE_ERROR_CODE = "user_instructions_too_large";
