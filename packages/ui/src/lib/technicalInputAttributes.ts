/**
 * IDs, URLs, keys, and JSON in Provider/Model configurations are technical fields, not natural languages.
 * Unifiedly disable spell checking and automatic rewriting to avoid misleading red lines in model IDs or being rewritten by the system.
 */
export const TECHNICAL_INPUT_ATTRIBUTES = {
  autoCapitalize: "none",
  autoComplete: "off",
  autoCorrect: "off",
  spellCheck: false,
} as const;
