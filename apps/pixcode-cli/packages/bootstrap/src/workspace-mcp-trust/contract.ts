import type { McpPort, McpServerConfig } from "@pixcode/contracts";

import type { WorkspaceMcpTrustReview } from "@pixcode/shared";
export type { WorkspaceMcpTrustReview } from "@pixcode/shared";

export interface WorkspaceMcpTrustContract {
  /** Read only current claims and persistent grants; do not connect to MCP. */
  inspect(): Promise<Record<string, WorkspaceMcpTrustReview>>;
  /** Reread the current statement; reject if the exact summary does not match. Returns after successful persistent writing without enabling or connecting. */
  decide(serverName: string, declarationDigest: string, trusted: boolean): Promise<void>;
  /** Recheck the connection upon admission; reject new connections after the configuration is removed, changed, damaged or revoked. */
  allows(serverName: string, config: McpServerConfig): Promise<boolean>;
  /** The same target reuses this gate; signal failure only prevents subsequent operations and does not close the shared raw port. */
  guard(port: McpPort, signal?: AbortSignal): McpPort;
}
