import type { ReactNode } from "react";
import type { ConversationSharePreflightResult } from "@pixcode/services";
export type {
  ConversationSharePreflightResult,
  ConversationShareTurnPreflightResult,
  ConversationShareFailureIssue,
} from "@pixcode/services";

/** UI state is only for display, the only owner of preflight results and cache is SessionPane. */
export type ConversationSharePreflightState =
  | { status: "idle" | "checking" }
  | ({ status: "ready" | "stale" } & ConversationSharePreflightResult);

export interface ConversationSharePreflightStatusProps {
  /**
   * Deselect the entire round. Only accept productTurnId: turnOrdinal is service press all turnHeader
   * The display sequence number of the number. Use it to check the per-query list of the UI and it will be canceled to other rounds.
   */
  onDeselectTurn?: (productTurnId: string) => void;
  /** Transmission blocking (network/RPC jitter) has no operable objects and can only be pre-checked as a whole. */
  onRetryPreflight?: () => void;
  preflight?: ConversationSharePreflightState;
}

/** User closing/cancellation is performed by the external owner; the floating window does not accept closing during publishing. */
export interface ConversationSharePopoverProps {
  sessionId: string;
  open: boolean;
  publishing: boolean;
  selecting: boolean;
  onClose: () => void;
  onCancelSelection: () => void;
  children: ReactNode;
}

/** Request generation once. After cancellation, no callbacks must commit state, including emitted asynchronous results. */
export interface ConversationSharePreflightRequest<T> {
  request: () => Promise<T>;
  onResolved: (result: T) => void;
  onRejected: (error: unknown) => void;
  onError: (error: unknown) => void;
}
