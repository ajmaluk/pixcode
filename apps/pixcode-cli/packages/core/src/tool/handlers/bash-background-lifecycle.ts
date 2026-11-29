import type {
  BackgroundExecutionSnapshot,
  BackgroundExecutionStartResult,
  ExecutionPort,
  ExecutionRequest,
  ExecutionResult,
  ExecutionRunOptions,
} from "@pixcode/contracts";

export type BashBackgroundLifecycleMode = "explicit" | "auto_on_timeout";

export type BashBackgroundLifecycleResult =
  | {
      kind: "foreground";
      result: ExecutionResult;
    }
  | {
      kind: "backgrounded";
      task: BackgroundExecutionStartResult;
    };

export interface BashBackgroundLifecycleExecutionPort extends ExecutionPort {
  runBashWithBackgroundLifecycle(
    request: ExecutionRequest,
    lifecycle: { mode: BashBackgroundLifecycleMode },
    options?: ExecutionRunOptions,
  ): Promise<BashBackgroundLifecycleResult>;
}

export function supportsBashBackgroundLifecycle(
  executionPort: ExecutionPort,
): executionPort is BashBackgroundLifecycleExecutionPort {
  return (
    typeof (executionPort as Partial<BashBackgroundLifecycleExecutionPort>)
      .runBashWithBackgroundLifecycle === "function"
  );
}

/**
 * Background task final state waiting: same as the background life cycle above, outside the ExecutionPort interface,
 * Duck-type probing by the executor's background trace. In the absence of this capability, tracking can only fall back to 1 second polling.
 */
export interface BackgroundTaskWaiterExecutionPort extends ExecutionPort {
  waitForBackgroundTask(
    taskId: string,
    options?: { signal?: AbortSignal },
  ): Promise<BackgroundExecutionSnapshot | undefined>;
}

export function supportsBackgroundTaskWaiter(
  executionPort: ExecutionPort,
): executionPort is BackgroundTaskWaiterExecutionPort {
  return (
    typeof (executionPort as Partial<BackgroundTaskWaiterExecutionPort>).waitForBackgroundTask ===
    "function"
  );
}
