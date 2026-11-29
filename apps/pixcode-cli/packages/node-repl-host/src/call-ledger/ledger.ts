// ============================================================
// node_repl calls the ledger (apps/pixcode-cli/docs/design/v2/tool/20-node-repl-call-ledger.md)
// ============================================================
// Reason for repair (MR !3207 review CR-01): The credible fact was originally recorded into the running status by the bridge in the Worker, and then along with the Worker's
// The resulting message is sent to the main thread; the cell can impersonate this message via worker_threads.parentPort, so the fact can be faked. The ledger is placed in
// The main thread is only written by the broker that actually receives the call request. No message sent by the Worker can change it.

import { randomBytes } from "node:crypto";
import type { NodeReplCuaAppIdentity, NodeReplImage, NodeReplRequestMeta } from "@pixcode/core/repl";

/** A trusted fact recorded by the broker in a js call. */
export interface NodeReplCallFacts {
  /** The target application identities read by the CUA broker from the runtime results, in order of appearance. */
  readonly cuaApps: NodeReplCuaAppIdentity[];
  /** Successful screenshots forwarded by the browser proxy broker, in order of appearance. */
  readonly browserScreenshots: NodeReplImage[];
  /**
   * The browser proxy broker has received the list / execute request for this call, regardless of success or failure. Provides session capabilities tag `browser_use`
   * Derived (docs/design/v2/model/session-features-header.md "Supplementary rules for BUA/CUA tags").
   */
  browserUse: boolean;
  /** The CUA broker has received requests for this call, including those rejected by the broker, regardless of success or failure. Derived from the session capability tag `computer_use`. */
  computerUse: boolean;
}

export interface NodeReplCallLedgerEntry {
  /** The token that only belongs to this call is handed to the Worker via workerData. */
  readonly token: string;
  /** The request-context in the MCP request issued by core; the broker only uses it to construct session information. */
  readonly requestMeta: Readonly<NodeReplRequestMeta>;
  readonly facts: NodeReplCallFacts;
}

export interface NodeReplOpenCall extends NodeReplCallLedgerEntry {
  /** Called when tools/call ends; subsequent requests with this token will be rejected. */
  close(): void;
}

export interface NodeReplCallLedger {
  open(requestMeta: NodeReplRequestMeta): NodeReplOpenCall;
  /** Find a call that has not been closed by token; if not found (forged, expired, non-string) returns undefined. */
  resolve(token: unknown): NodeReplCallLedgerEntry | undefined;
}

export function createNodeReplCallLedger(): NodeReplCallLedger {
  const open = new Map<string, NodeReplCallLedgerEntry>();
  return {
    open(requestMeta) {
      const token = randomBytes(32).toString("hex");
      const entry: NodeReplCallLedgerEntry = {
        token,
        requestMeta: { ...requestMeta },
        facts: { cuaApps: [], browserScreenshots: [], browserUse: false, computerUse: false },
      };
      open.set(token, entry);
      return { ...entry, close: () => void open.delete(token) };
    },
    resolve(token) {
      return typeof token === "string" ? open.get(token) : undefined;
    },
  };
}
