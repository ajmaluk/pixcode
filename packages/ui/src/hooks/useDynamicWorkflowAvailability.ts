import { useEffect, useMemo, useRef } from "react";
import type { ICodingPlanSubscriptionService, IPixCodeAgentService } from "@pixcode/services";
import type { DynamicWorkflowMode } from "@pixcode/shared";
import { logger } from "@/logger.js";
import {
  useDynamicWorkflowAvailabilityStore,
  type DynamicWorkflowAvailabilitySnapshot,
} from "@/store/dynamicWorkflowAvailabilityStore.js";

/**
 * Read grayscale snapshots of dynamic workflows.
 * Read-only, no request is triggered: the loader in the Root is solely responsible for fetching the data. The consumer (automation page, run panel) may be located in
 * In the workspace-level ServiceProvider (the accessor of the remote host), allowing them to fetch data individually will overwrite the app-level one.
 */
export function useDynamicWorkflowAvailability(): DynamicWorkflowAvailabilitySnapshot {
  // Field-by-field subscription: The selector that returns the object literal is a new reference every time, and useSyncExternalStore will determine it as a change.
  const status = useDynamicWorkflowAvailabilityStore((state) => state.status);
  const enabled = useDynamicWorkflowAvailabilityStore((state) => state.enabled);
  const config = useDynamicWorkflowAvailabilityStore((state) => state.config);
  return useMemo(() => ({ status, enabled, config }), [config, enabled, status]);
}

/**
 * App session-level access, hung in Root once. If the service is changed (the mobile phone `/remote` completes the workspace bridging), it will be tried again.
 * See dynamicWorkflowAvailabilityStore for the rules of fetching and failure retry.
 */
export function useDynamicWorkflowAvailabilityLoader(
  service: ICodingPlanSubscriptionService,
): void {
  const ensureLoaded = useDynamicWorkflowAvailabilityStore((state) => state.ensureLoaded);
  useEffect(() => {
    void ensureLoaded(service);
  }, [ensureLoaded, service]);
}

/**
 * Synchronization after user choice changes (docs/dynamic-workflow/launch.md "The user's choice"), hang once in Root.
 * The settings file is the only source of selection; after any window writes, the shared settings broadcast lets each window's Root read the new value.
 * Notify the host of this window (forward to the remote host, queue to resend CLI policy), the host records the selection and returns, and then re-reads the snapshot;
 * The interface will not stay in the old mode without waiting for a response from the CLI, or while the CLI is busy.
 *   - The value read for the first time is just the baseline: the Host itself will read the setting file when starting, no signal is needed;
 *   - Multiple serial changes: The next round of "Signal → Reread" is completed only after the previous round is completed. Slow reread will not cover up the new results;
 *   - Reread even if Host synchronization fails: The snapshot is based on the current result calculated by Host.
 */
export function useDynamicWorkflowUserModeSync(params: {
  settingsLoaded: boolean;
  userMode: DynamicWorkflowMode | undefined;
  pixcodeAgentService: Pick<IPixCodeAgentService, "syncDynamicWorkflowUserMode">;
  codingPlanSubscriptionService: ICodingPlanSubscriptionService;
}): void {
  const { settingsLoaded, userMode, pixcodeAgentService, codingPlanSubscriptionService } = params;
  const reload = useDynamicWorkflowAvailabilityStore((state) => state.reload);
  const observedRef = useRef<{ userMode: DynamicWorkflowMode | undefined } | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (!settingsLoaded) return;
    const observed = observedRef.current;
    observedRef.current = { userMode };
    if (observed === null || observed.userMode === userMode) return;
    chainRef.current = chainRef.current.then(async () => {
      try {
        await pixcodeAgentService.syncDynamicWorkflowUserMode(userMode ? { mode: userMode } : {});
      } catch (error) {
        logger.warn("[dynamic-workflow] User selection failed to synchronize to Host", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      await reload(codingPlanSubscriptionService);
    });
  }, [codingPlanSubscriptionService, reload, settingsLoaded, userMode, pixcodeAgentService]);
}
