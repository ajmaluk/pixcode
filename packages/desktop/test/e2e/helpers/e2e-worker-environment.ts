const ASK_USER_QUESTION_AUTO_RESOLUTION_SETTING_SPEC =
  "conversation-session-ask-user-question-auto-resolution-setting.test.ts";

export function resolveAskUserQuestionClockScaleForWorker({
  requestedScale,
  specs,
}: {
  requestedScale?: string;
  specs: readonly string[];
}): string | undefined {
  const normalizedRequestedScale = requestedScale?.trim();
  if (normalizedRequestedScale) return normalizedRequestedScale;
  return specs.some((spec) =>
    spec.replaceAll("\\", "/").endsWith(`/${ASK_USER_QUESTION_AUTO_RESOLUTION_SETTING_SPEC}`),
  )
    ? "20"
    : undefined;
}

/** Synthetic credential testing does not access the developer keychain; native storage projects must use the real system backend. */
export function resolveE2ECredentialSecret(
  specs: readonly string[],
  configured?: string,
): string | undefined {
  if (configured) return configured;
  if (
    specs.some((spec) =>
      /\/system-credential-(storage|data-root|auto-reset|owner|owner-mcp)\.test\.ts$/.test(
        spec.replaceAll("\\", "/"),
      ),
    )
  )
    return undefined;
  return "e2e-credential-storage";
}

/**
 * Special project for accessing the real macOS keychain: Before Main starts, the Keychains of the isolated HOME must be linked to the system directory.
 * owner exclusively uses native API boundary doubles and does not require linking.
 */
export function isNativeKeychainCredentialSpec(spec: string): boolean {
  return /\/system-credential-(storage|data-root|auto-reset)\.test\.ts$/.test(
    spec.replaceAll("\\", "/"),
  );
}
