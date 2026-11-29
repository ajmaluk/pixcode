import type { AppSessionControl, AppSessionTrustedContext } from "@pixcode/session-control/contracts";
import type { PixCodeProtocolAgentServerContext } from "../pixcode-protocol/server-types.js";

export interface AppSessionControlBindingOptions {
  requestClient: PixCodeProtocolAgentServerContext["requestClient"];
  sessionId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  sourceServerId?: string;
}
export interface AppSessionControlBinding {
  kind: "app";
  control: AppSessionControl;
  /** The model tool is the session class caller: the context always has the root session. */
  context(): AppSessionTrustedContext;
}
