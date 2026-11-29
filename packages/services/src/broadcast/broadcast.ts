import type { Event } from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

/**
 * Broadcast message
 *
 * Used for cross-window state synchronization. After being sent from Renderer, it goes through host → main → other hosts → corresponding Renderer.
 */
export interface BroadcastMessage {
  /** Channel name, such as "state:theme", "state:locale" */
  channel: string;
  /** Message payload */
  payload: unknown;
  /** Sending source window ID (populated by BroadcastHub, can be used by the receiving end to skip itself) */
  sourceWindowId?: number;
}

/** Temporary reservation for cross-window opaque claim; token used for safe commit/release. */
export interface BroadcastClaimLease {
  key: string;
  token: string;
}

export type BroadcastClaimAcquireResult =
  | { status: "acquired"; lease: BroadcastClaimLease }
  | { status: "busy"; retryAfterMs: number }
  | { status: "committed" }
  | { status: "unavailable" };

/**
 * Broadcast service interface
 *
 * Path: Renderer → (RPC call) → Host → (parentPort) → Main(BroadcastHub)
 *       → (postMessage) → Other Host → (RPC event onMessage) → Corresponding Renderer
 */
export interface IBroadcastService {
  /** Send broadcast message */
  send(message: BroadcastMessage): Promise<void>;
  /** Apply for a temporary reservation with token; busy can retry after retryAfterMs. */
  acquireClaim(key: string): Promise<BroadcastClaimAcquireResult>;
  /** Submit the reservation as a permanent claim during the application process life cycle. */
  commitClaim(lease: BroadcastClaimLease): Promise<void>;
  /** Release reservations that have not yet been committed by token; late tokens will not affect subsequent winners. */
  releaseClaim(lease: BroadcastClaimLease): Promise<void>;
  /** Atomicly occupy the opaque key within the current application process; the same key only returns true for the first time. */
  tryClaim(key: string): Promise<boolean>;
  /** Receive broadcasts from other windows */
  onMessage: Event<BroadcastMessage>;
}

export const IBroadcastService = createServiceDescriptor<IBroadcastService>(
  ServiceChannels.Broadcast,
);
