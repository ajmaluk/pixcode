import type {
  ProviderProvisioningErrorCode,
  ProviderProvisioningLaneStatus,
  ProviderProvisioningSourceTrigger,
  ProviderProvisioningTrigger,
} from "@pixcode/shared";

type ExecuteSync = (trigger: ProviderProvisioningTrigger) => Promise<void>;

type LaneResult = NonNullable<
  Extract<ProviderProvisioningLaneStatus, { lane: "present" }>["lastResult"]
>;

interface Registration {
  readonly id: string;
  readonly execute: ExecuteSync;
  /** The Source device to which this registration belongs; the data synchronization page presses it to find the lane. Old format connections have no sourceServerId. */
  readonly sourceServerId?: string;
}

interface EnvironmentLane {
  readonly registrations: Map<string, Registration>;
  generation: number;
  completedGeneration: number;
  trigger: ProviderProvisioningTrigger;
  drain: Promise<void> | null;
  /** The latest execution result that is actually completed (not taken over by other registrations); only in memory and not persisted. */
  lastResult?: LaneResult;
}

/** Failure of the execution side with fixed phase code; the coordinator only records the phase code, not the remote free text. */
export class ProviderProvisioningExecutionError extends Error {
  constructor(
    message: string,
    readonly errorCode: ProviderProvisioningErrorCode,
  ) {
    super(message);
    this.name = "ProviderProvisioningExecutionError";
  }
}

/**
 * The Main process only coordinates the Environment identity and execution generation; configuration and credentials are always read and passed by the selected Host.
 *
 * The recent results and retries of the data synchronization page (docs/remote/data-sync.md "Model Provider (read-only)") all use lane as the only data source:
 *
 * ```text
 * register / requestAll / retry ──▶ lane.generation += 1 ──▶ #startDrain (single-flight)
 *                                                            └─ #drain loop to completedGeneration == generation
 *                                                                 Each execution ends ──▶ lane.lastResult = {at, outcome, errorCode?}
 * getLaneStatus(sourceServerId) ──▶ Find the lane in which the device is registered ──▶ { running: any drain != null, the latest lastResult }
 * ```
 *
 * Retrying just pushes the generation of the same lane again: retrying during execution will be merged into the trailing synchronization of the current drain.
 * No second synchronization link is added, and there is no automatic retry or timeout release. When the merged first online fails, drain ends early.
 * Retry yourself to start another round of execution for this generation (see retry).
 */
export class ProviderProvisioningEnvironmentCoordinator {
  readonly #lanes = new Map<string, EnvironmentLane>();
  readonly #now: () => number;

  constructor(options: { now?: () => number } = {}) {
    this.#now = options.now ?? Date.now;
  }

  register(
    environmentKey: string,
    registrationId: string,
    execute: ExecuteSync,
    sourceServerId?: string,
  ): {
    initialSync: Promise<void>;
    dispose(): void;
  } {
    const lane = this.#lanes.get(environmentKey) ?? createLane();
    const wasOffline = lane.registrations.size === 0;
    lane.registrations.set(registrationId, {
      id: registrationId,
      execute,
      ...(sourceServerId ? { sourceServerId } : {}),
    });
    this.#lanes.set(environmentKey, lane);
    if (wasOffline) {
      lane.generation += 1;
      lane.trigger = "environment-online";
    }
    const initialSync = this.#startDrain(lane);
    return {
      initialSync,
      dispose: () => {
        lane.registrations.delete(registrationId);
      },
    };
  }

  requestAll(trigger: ProviderProvisioningSourceTrigger): Promise<void> {
    const drains: Promise<void>[] = [];
    for (const lane of this.#lanes.values()) {
      lane.generation += 1;
      lane.trigger = trigger;
      if (lane.registrations.size > 0) drains.push(this.#startDrain(lane));
    }
    return Promise.all(drains).then(() => undefined);
  }

  /**
   * Query lane status by device. `waitForIdle` waits for the current drain (including trailing synchronization) to end before returning.
   * Let the page that is being executed when it is opened get the results of this execution without polling or timeout.
   */
  async getLaneStatus(
    sourceServerId: string,
    options: { waitForIdle?: boolean } = {},
  ): Promise<ProviderProvisioningLaneStatus> {
    if (options.waitForIdle) {
      await Promise.all(
        this.#findLanes(sourceServerId).map((lane) => lane.drain?.catch(() => undefined)),
      );
    }
    return this.#readStatus(sourceServerId);
  }

  /**
   * User retry: Only advance the generation of the device lane when the device has a lane (trigger is `user-retry`),
   * Return to the latest status after the generation of this advancement is completed. No synchronization is performed when there is no lane.
   */
  async retry(sourceServerId: string): Promise<ProviderProvisioningLaneStatus> {
    const lanes = this.#findLanes(sourceServerId);
    if (lanes.length === 0) return { lane: "none" };
    await Promise.all(
      lanes.map(async (lane) => {
        lane.generation += 1;
        lane.trigger = "user-retry";
        const target = lane.generation;
        // Fix: When retrying is merged into the executing first online drain, the first failure will be thrown directly from the drain and ended.
        // (The first company publishes the barrier and cannot wait for the trailing generation). The generation promoted by the retry was not executed, but the first failure result was returned.
        // Modification: After the drain ends, if the current generation is not completed, another round will start; each round will advance completedGeneration.
        // Or it ends due to clearing of registration and will not be idle.
        while (lane.completedGeneration < target && lane.registrations.size > 0) {
          // The failure of the first online launch has been recorded on the lane, and we are just waiting for the execution to end.
          await this.#startDrain(lane).catch(() => undefined);
        }
      }),
    );
    return this.#readStatus(sourceServerId);
  }

  /**
   * The same Source connected through different lines will form different lanes (Environment key is derived from transport, see R3 §8.3.2),
   * Therefore, a device may correspond to multiple lanes; only the lanes for which the device is currently registered are recognized.
   */
  #findLanes(sourceServerId: string): EnvironmentLane[] {
    return [...this.#lanes.values()].filter((lane) =>
      [...lane.registrations.values()].some(
        (registration) => registration.sourceServerId === sourceServerId,
      ),
    );
  }

  /** When there are multiple lanes: any one is running; the latest result is the one with the latest time. */
  #readStatus(sourceServerId: string): ProviderProvisioningLaneStatus {
    const lanes = this.#findLanes(sourceServerId);
    if (lanes.length === 0) return { lane: "none" };
    let lastResult: LaneResult | undefined;
    for (const lane of lanes) {
      if (lane.lastResult && (!lastResult || lane.lastResult.at >= lastResult.at)) {
        lastResult = lane.lastResult;
      }
    }
    return {
      lane: "present",
      running: lanes.some((lane) => lane.drain !== null),
      ...(lastResult ? { lastResult: { ...lastResult } } : {}),
    };
  }

  #startDrain(lane: EnvironmentLane): Promise<void> {
    if (lane.drain) return lane.drain;
    const operation = this.#drain(lane).finally(() => {
      if (lane.drain === operation) lane.drain = null;
    });
    lane.drain = operation;
    return operation;
  }

  async #drain(lane: EnvironmentLane): Promise<void> {
    while (lane.completedGeneration < lane.generation && lane.registrations.size > 0) {
      const targetGeneration = lane.generation;
      const trigger = lane.trigger;
      const registration = lane.registrations.values().next().value as Registration | undefined;
      if (!registration) return;
      try {
        await registration.execute(trigger);
        lane.completedGeneration = targetGeneration;
        lane.lastResult = { at: this.#now(), outcome: "success" };
      } catch (error) {
        // When executing Host to exit, its registration will be removed first; there are still other Hosts in the same Environment
        // Take over the current generation immediately. Ordinary remote failures do not automatically retry, waiting for the next official trigger or user retry.
        if (!lane.registrations.has(registration.id) && lane.registrations.size > 0) continue;
        lane.completedGeneration = targetGeneration;
        lane.lastResult = {
          at: this.#now(),
          outcome: "failed",
          errorCode:
            error instanceof ProviderProvisioningExecutionError
              ? error.errorCode
              : "host-execution-failed",
        };
        // The first synchronization is the Remote Workspace release barrier, and failure cannot be swallowed as ready;
        // Synchronization failures after being connected are only recorded on the lane and will not be thrown from here.
        if (trigger === "environment-online") throw error;
      }
    }
  }
}

function createLane(): EnvironmentLane {
  return {
    registrations: new Map(),
    generation: 0,
    completedGeneration: 0,
    trigger: "environment-online",
    drain: null,
  };
}
