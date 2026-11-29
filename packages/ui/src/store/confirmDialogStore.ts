import { create } from "zustand";
import { logger } from "@/logger.js";

export interface ConfirmDialogRequest {
  title: string;
  testId?: string;
  description?: string;
  /** The read-only code that has been desensitized by the caller is displayed in the description section. */
  codeBlock?: { code: string; language: string };
  /**
   * Descriptions can be very long (such as a list of running tasks before stopping a remote service): the description area is subject to high scrolling, long paths are wrapped, and the title and button remain visible.
   * Only takes effect on the default confirmation box, undeclared callers are not affected.
   */
  scrollableDescription?: boolean;
  /** Stable business semantics used by E2E/Accessibility without relying on localized title text. */
  intent?: string;
  /** Stable visual specifications for specific business pop-ups; the default confirmation box is not affected. */
  presentation?:
    | "automation-confirmation"
    | "source-server-boundary"
    | "yolo-confirmation"
    | "update-confirmation";
  confirmLabel?: string;
  confirmDisabled?: boolean;
  /** After the pop-up window is mounted, read-only inspection begins; the update only belongs to this request and will be canceled when closed. */
  prepare?: (context: {
    signal: AbortSignal;
    update: (
      patch: Partial<
        Pick<ConfirmDialogRequest, "title" | "description" | "confirmLabel" | "confirmDisabled">
      >,
    ) => void;
  }) => Promise<void>;
  cancelLabel?: string;
  confirmVariant?: "default" | "destructive";
  showCloseButton?: boolean;
  /** Notification popup that requires explicit user confirmation: Hide Cancel, and ignore mask/Escape close. */
  requiredAcknowledgement?: boolean;
  showKeyboardHints?: boolean;
  compact?: boolean;
  checkbox?: { label: string; onCheckedChange: (checked: boolean) => void };
}

export type ConfirmDialogChoice = "confirm" | "cancel" | "dismiss";

interface PendingConfirmDialogRequest extends ConfirmDialogRequest {
  resolve: (choice: ConfirmDialogChoice) => void;
  preparation: AbortController;
}

interface ConfirmDialogState {
  pendingRequest?: PendingConfirmDialogRequest;
  requestConfirmation: (payload: ConfirmDialogRequest, signal?: AbortSignal) => Promise<boolean>;
  requestChoice: (
    payload: ConfirmDialogRequest,
    signal?: AbortSignal,
  ) => Promise<ConfirmDialogChoice>;
  settleConfirmation: (confirmed: boolean) => void;
  settleChoice: (choice: ConfirmDialogChoice) => void;
  startPreparation: (identity: PendingConfirmDialogRequest["resolve"]) => void;
}

export const useConfirmDialogStore = create<ConfirmDialogState>((set, get) => ({
  pendingRequest: undefined,
  requestConfirmation: async (payload, signal) =>
    (await get().requestChoice(payload, signal)) === "confirm",
  requestChoice: (payload, signal) => {
    if (signal?.aborted) return Promise.resolve("dismiss");
    if (get().pendingRequest) {
      logger.warn("[ConfirmDialogStore] confirmation already in progress");
      return Promise.resolve("dismiss");
    }

    return new Promise<ConfirmDialogChoice>((resolve) => {
      const preparation = new AbortController();
      const pendingRequest: PendingConfirmDialogRequest = {
        ...payload,
        confirmDisabled: payload.prepare ? true : payload.confirmDisabled,
        preparation,
        resolve: (choice) => {
          preparation.abort();
          signal?.removeEventListener("abort", abort);
          resolve(choice);
        },
      };
      // If the target fails, it can only close its own request, but cannot clear other confirmation boxes that are opened later.
      const abort = () => {
        if (get().pendingRequest?.resolve === pendingRequest.resolve) get().settleChoice("dismiss");
      };
      signal?.addEventListener("abort", abort, { once: true });
      set({ pendingRequest });
    });
  },
  startPreparation: (identity) => {
    const request = get().pendingRequest;
    if (!request?.prepare || request.resolve !== identity) return;
    // StrictMode or progress refresh cannot initiate a second check; late results only update the original request.
    set({ pendingRequest: { ...request, prepare: undefined } });
    const isCurrent = () =>
      !request.preparation.signal.aborted && get().pendingRequest?.resolve === request.resolve;
    void request
      .prepare({
        signal: request.preparation.signal,
        update: (patch) => {
          if (isCurrent()) set({ pendingRequest: { ...get().pendingRequest!, ...patch } });
        },
      })
      .catch((error) => {
        if (!isCurrent()) return;
        logger.warn("[ConfirmDialogStore] confirmation preparation failed", { error });
        get().settleChoice("dismiss");
      });
  },
  settleConfirmation: (confirmed) => get().settleChoice(confirmed ? "confirm" : "cancel"),
  settleChoice: (choice) => {
    const pendingRequest = get().pendingRequest;
    if (!pendingRequest || (choice === "confirm" && pendingRequest.confirmDisabled)) {
      return;
    }

    set({ pendingRequest: undefined });
    pendingRequest.resolve(choice);
  },
}));
