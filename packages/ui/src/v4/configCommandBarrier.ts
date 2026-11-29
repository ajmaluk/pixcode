export interface ConfigCommandBarrier {
  enqueue<T>(command: () => Promise<T>): Promise<T>;
  wait(): Promise<void>;
}

export const CONFIG_COMMAND_SUPERSEDED = Symbol("config-command-superseded");

export interface LatestConfigCommandScheduler<T> {
  /**
   * Merge configuration commands of the same type that have not yet been started; calls superseded by new intents are superseded to converge.
   */
  schedule(command: () => Promise<T>): Promise<T | typeof CONFIG_COMMAND_SUPERSEDED>;
  /**
   * Seal the current waiting slot. Called before sending the command into the queue to ensure that the sealed configuration must be queued before sending.
   * Subsequent configuration creates new slots and is queued after sending.
   */
  seal(): void;
}

/**
 * Sequence barrier between configure commands and send commands.
 *
 * Schema/model selection optimistically updates the UI before submitting CAS asynchronously; when the user sends next,
 * sendText may complete before the CAS retry, causing the interface to display the new configuration but the runtime to still use the old configuration.
 */
export function createConfigCommandBarrier(): ConfigCommandBarrier {
  let pending: Promise<void> = Promise.resolve();

  return {
    enqueue<T>(command: () => Promise<T>): Promise<T> {
      const result = pending.then(command, command);
      pending = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
    wait(): Promise<void> {
      return pending;
    },
  };
}

/**
 * Merge "not yet started" configuration commands of the same type on the same sequence barrier.
 *
 * Bug reason: model/thinking depth fast connection will queue every intermediate value into the stdio CAS queue; even if the UI
 * This is the last choice, and the runtime still has to deal with outdated intentions one by one. Only unstarted slots are replaced here, not canceled.
 * Commands that have been issued; before sending and after sealing, the user operation sequence of configuration → send is still strictly retained.
 */
export function createLatestConfigCommandScheduler<T>(
  barrier: ConfigCommandBarrier,
): LatestConfigCommandScheduler<T> {
  interface Waiter {
    reject: (reason?: unknown) => void;
    resolve: (value: T | typeof CONFIG_COMMAND_SUPERSEDED) => void;
  }
  interface Slot {
    command: () => Promise<T>;
    waiter: Waiter;
  }

  let replaceableSlot: Slot | null = null;

  return {
    schedule(command) {
      return new Promise<T | typeof CONFIG_COMMAND_SUPERSEDED>((resolve, reject) => {
        if (replaceableSlot) {
          replaceableSlot.waiter.resolve(CONFIG_COMMAND_SUPERSEDED);
          replaceableSlot.command = command;
          replaceableSlot.waiter = { reject, resolve };
          return;
        }

        const slot: Slot = {
          command,
          waiter: { reject, resolve },
        };
        replaceableSlot = slot;
        void barrier.enqueue(async () => {
          if (replaceableSlot === slot) {
            replaceableSlot = null;
          }
          const scheduledCommand = slot.command;
          const scheduledWaiter = slot.waiter;
          try {
            scheduledWaiter.resolve(await scheduledCommand());
          } catch (error) {
            scheduledWaiter.reject(error);
          }
        });
      });
    },
    seal() {
      replaceableSlot = null;
    },
  };
}
