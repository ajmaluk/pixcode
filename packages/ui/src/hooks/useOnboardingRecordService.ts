import { useOptionalServices } from "./useServices.js";

/**
 * Onboarding completes the recording service (local persistence, subsequent upload to the server).
 * Old test double / Unsupported host returns null when the service is not registered, and the caller needs to downgrade it.
 * Use the optional accessor so the hook order stays identical when the provider appears after the first render;
 * calling useServices() inside try/catch makes the hook conditional.
 */
export function useOnboardingRecordService() {
  return useOptionalServices()?.onboardingRecordService ?? null;
}
