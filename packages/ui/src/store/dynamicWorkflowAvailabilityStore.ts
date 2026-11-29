import { create } from "zustand";
import type { DynamicWorkflowClientConfig } from "@pixcode/shared";
import type { ICodingPlanSubscriptionService } from "@pixcode/services";
import { logger } from "@/logger.js";

// ============================================================
// The only copy of the dynamic workflow grayscale snapshot in the renderer
// ============================================================
//
// Host is the only decision-maker, and only the copy of `{ mode, enabled, source }` given by it is cached here:
//   - Only fetched once per app session. The request is made by the loader (the only owner) in Root.
//     The automation page and run panel are read-only and will not be sent again respectively;
//   - Without forceRefresh. The Host uses the same 1h snapshot to deduce the tool policy sent to the CLI.
//     A single force of the renderer will make it possible to have differences such as "the interface has an entrance / the model has no tools";
//     To force refresh() to be retrieved;
//   - Server client/configs request failure is provided by the Host itself via onDemand
//     (DYNAMIC_WORKFLOW_MODE_ON_FETCH_FAILURE), a catch that will not go here;
//   - The failure here is the RPC failure to the Host, which is handled as disabled, but the failure is not remembered: change a service
//     The instance will retry. The mobile phone `/remote` gets an unsupported agent before bridging the workspace, so an error will inevitably be thrown.
//     After the bridge is completed, the accessor will be replaced, and it must be corrected that time.

export type DynamicWorkflowAvailabilityStatus = "loading" | "ready";

export interface DynamicWorkflowAvailabilitySnapshot {
  readonly status: DynamicWorkflowAvailabilityStatus;
  /** The loading period is always false: if it is unknown, it will not be provided. The entrance would rather appear half a beat later than flash and then close it. */
  readonly enabled: boolean;
  /**
   * It is null when it is not ready or fails to retrieve the data; `source` is only used for observation to distinguish between "server port" and "local coverage".
   * `offeredMode` is the default mode provided by the server (which option is marked "default"), and `mode` is the effective mode.
   */
  readonly config: DynamicWorkflowClientConfig | null;
}

interface DynamicWorkflowAvailabilityState extends DynamicWorkflowAvailabilitySnapshot {
  /** The first time to get the number; after the same service has produced the result, it is no-op, and concurrent calls share the same request. */
  ensureLoaded(service: ICodingPlanSubscriptionService): Promise<void>;
  /** Bypass 1h snapshot cache refetch (forceRefresh) of latch and Host. */
  refresh(service: ICodingPlanSubscriptionService): Promise<void>;
  /**
   * Bypass latch but not forceRefresh: reread the effective value after the user changes the dynamic workflow selection and Host resend policy
   * (launch.md "The user's choice"). The "provider" on the server side has not changed, and there is no need to re-pull client/configs.
   */
  reload(service: ICodingPlanSubscriptionService): Promise<void>;
}

const INITIAL_SNAPSHOT: DynamicWorkflowAvailabilitySnapshot = {
  status: "loading",
  enabled: false,
  config: null,
};

let inFlight: Promise<void> | null = null;
/** Service instances that have already produced results (success or failure); the same instance will not be requested again. */
let settledService: ICodingPlanSubscriptionService | null = null;

type PublishSnapshot = (snapshot: DynamicWorkflowAvailabilitySnapshot) => void;

async function loadDynamicWorkflowConfig(
  service: ICodingPlanSubscriptionService,
  options: { forceRefresh?: boolean },
  publish: PublishSnapshot,
): Promise<void> {
  try {
    const config = await service.getDynamicWorkflowClientConfig(options);
    publish({ status: "ready", enabled: config.enabled === true, config });
  } catch (error) {
    logger.warn(
      "[dynamic-workflow] Grayscale snapshot reading fails and is treated as a miss",
      error instanceof Error ? error.message : String(error),
    );
    publish({ status: "ready", enabled: false, config: null });
  } finally {
    settledService = service;
  }
}

export const useDynamicWorkflowAvailabilityStore = create<DynamicWorkflowAvailabilityState>(
  (set, get) => ({
    ...INITIAL_SNAPSHOT,

    ensureLoaded(service): Promise<void> {
      if (settledService === service) return Promise.resolve();
      if (inFlight) {
        // The one on the way may be another service (the accessor will change during the bridging process of mobile phone `/remote`): it will be judged again after it is queued.
        // If this is the one in transit, settledService is already equal to it, and the recursion will immediately hit the no-op above.
        return inFlight.then(() => get().ensureLoaded(service));
      }
      const run = loadDynamicWorkflowConfig(service, {}, set).finally(() => {
        if (inFlight === run) inFlight = null;
      });
      inFlight = run;
      return run;
    },

    refresh(service): Promise<void> {
      return loadDynamicWorkflowConfig(service, { forceRefresh: true }, set);
    },

    reload(service): Promise<void> {
      return loadDynamicWorkflowConfig(service, {}, set);
    },
  }),
);

/** For testing: clear the snapshot and "Results Out" latch. */
export function resetDynamicWorkflowAvailabilityStoreForTests(): void {
  inFlight = null;
  settledService = null;
  useDynamicWorkflowAvailabilityStore.setState({ ...INITIAL_SNAPSHOT });
}
