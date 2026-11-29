import type { SessionId, SessionStorePort, TraceContext } from "@pixcode/contracts";
import type { CliScope, CliSessionControl } from "@pixcode/session-control/contracts";
import type { PixCodeApp } from "../app/types.js";

/** Minimum startup parameters for the new root; does not accept actor mode, permission, parentSessionId or subagent configuration. */
export interface CliRootAppRequest {
  sessionId: SessionId;
  cwd: string;
  model?: string;
  /** Only used for new sessions created by this manager through stable fork. */
  resume: boolean;
  traceContext?: TraceContext;
}

export interface CliSessionControlRuntimeOptions {
  /** Trusted standalone CLI launch scope; current adapter does not own cross-process owner routes. */
  workspace: CliScope;
  sessionStore: SessionStorePort;
  /** Reject new requests after reaching the upper limit, and do not eliminate idempotent receipts before replaying; default is 4096 requests / 128 roots. */
  limits?: { requests?: number; roots?: number };
  /** Create root app using standalone CLI configuration. Must not expand actor options or inherit their yolo/approvals. */
  createRootApp(input: CliRootAppRequest): Promise<PixCodeApp>;
}

export interface CliSessionControlRuntime {
  readonly control: CliSessionControl;
  /** Source comes from trusted boot options; borrowed only determines shutdown responsibility, not target read and write permissions. */
  attachRoot(app: PixCodeApp, provenance: "new-independent-root" | "unverified-history"): void;
  /** Close access first, then interrupt, wait for placement, and close the roots created by this manager; the borrowed root is closed by the caller. */
  close(): Promise<void>;
}
