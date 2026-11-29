import { useServices } from "./useServices.js";

/**
 * Onboarding completes the recording service (local persistence, subsequent upload to the server).
 * Old test double / Unsupported host returns null when the service is not registered, and the caller needs to downgrade it.
 * Pure rendering tests without a ServiceProvider (the service has nothing to do with the behavior under test) also return null instead of throwing an error -
 * useContext is called within try and will be executed every time it is rendered, and the hook calling order remains stable.
 */
export function useOnboardingRecordService() {
  try {
    const services = useServices();
    return services.onboardingRecordService ?? null;
  } catch {
    return null;
  }
}
