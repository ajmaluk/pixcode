import type { ExecutionShellSelection } from "@pixcode/contracts";
import type { ToolRuntimePermissionCapabilityContext } from "../types.js";

export type { CmdReadonlyHost } from "../handlers/bash-cmd-readonly-policy.js";

/**
 * Whether Bash calls to cmd/legacy-shell can be treated as read-only.
 * It is possible to return true only when the actual executor is cmd.exe; otherwise it will be false and will be returned for approval/Plan rejection.
 */
export type CmdShellReadOnlyCheck = (
  command: string,
  context: ToolRuntimePermissionCapabilityContext | undefined,
) => boolean;

/** Session fixed shell selection whether to actually execute via cmd.exe (`/d /s /c`). */
export type CmdExecutedShellCheck = (selection: ExecutionShellSelection | undefined) => boolean;
