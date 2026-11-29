import type {
  AppSessionControl,
  AppSessionTrustedContext,
  CliSessionControl,
  CliTrustedContext,
} from "@pixcode/session-control/contracts";
import type { SessionTaskType } from "@pixcode/contracts";

export function sessionControlForRuntime(
  binding: SessionControlBinding | undefined,
  taskType: SessionTaskType | undefined,
  sessionId: string,
): SessionControlBinding | undefined {
  // Not all sub-session types of taskType use runtimeScope=subagent, and must be registered and executed from the same entrance.
  if (
    taskType !== undefined &&
    taskType !== "interactive" &&
    taskType !== "fork" &&
    taskType !== "workflow_parent"
  )
    return undefined;
  if (binding?.context().rootSession.sessionId !== sessionId) return undefined;
  return binding;
}

/** Start assembly binding sources and permissions; tools JSON cannot select surfaces or rebuild callers. */
export type SessionControlBinding =
  | { kind: "cli"; control: CliSessionControl; context(): CliTrustedContext }
  // The model tool only constructs session class callers (rooted sessions); client class callers are only constructed by the App Host.
  | { kind: "app"; control: AppSessionControl; context(): AppSessionTrustedContext };
