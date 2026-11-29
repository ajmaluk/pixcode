import { createStore } from "zustand/vanilla";
import type { IMarketingTouchService } from "@pixcode/services";
import type { Locale, MarketingAction, MarketingDelivery } from "@pixcode/shared";
import type { CloudDialogHero } from "@/components/cloud-content-dialog/cloudContentDialogTypes.js";
import type { PreparedMarketingHero } from "@/components/marketing-touch/marketingResources.js";
import { logger } from "@/logger.js";

export interface PreparedMarketingDelivery {
  delivery: MarketingDelivery;
  image?: string;
  darkImage?: string;
  bannerHero?: Extract<CloudDialogHero, { type: "interactive_bundle" | "video" }>;
  hero: CloudDialogHero | null;
  success?: Promise<PreparedMarketingHero>;
  release: () => Promise<void>;
}
type Candidate = PreparedMarketingDelivery & { scope: string };
// Exported so that controller types (via MarketingTouchContext) can be referenced by .d.ts names.
export interface MarketingTouchState {
  banner: Candidate | null;
  dialog: (Candidate & { result: boolean }) | null;
  pending: boolean;
  phase: "idle" | "verifying" | "submitting" | "preparing";
  error: string | null;
  errorAction: MarketingAction["type"] | null;
}
export type MarketingActionResult = {
  status: "success" | "cancelled" | "failure" | "uncertain";
  message?: string;
  terminal?: boolean;
};

// The only visibility judgment for the active slot in the lower left corner: the rendering guards of Banner and ConnectedBanner share this predicate.
// This prevents the arbitration layer (SidebarBottomActivity) and the presentation layer from having two sets of judgments on "whether the Banner is visible" and causing drift.
// During the pending period, the banner is still not empty → it is judged to be visible, and the Highspeed sharing card continues to give way.
// Narrow the delivery to the banner variant using a type predicate, preserving the original narrowing at the call site.
type RenderableBannerCandidate = Candidate & {
  delivery: Extract<MarketingDelivery, { resource_position: "banner" }>;
};
export function isMarketingBannerRenderable(
  banner: Candidate | null,
): banner is RenderableBannerCandidate {
  return Boolean(
    banner && banner.delivery.resource_position === "banner" && (banner.image || banner.bannerHero),
  );
}

export function createMarketingTouchController(options: {
  query: () => ReturnType<IMarketingTouchService["query"]>;
  report: IMarketingTouchService["report"];
  prepare: (delivery: MarketingDelivery) => Promise<PreparedMarketingDelivery>;
  execute: (
    action: MarketingAction,
    signal: AbortSignal,
    phase: (phase: MarketingTouchState["phase"]) => void,
  ) => Promise<MarketingActionResult>;
  locale: Locale;
  canOpen: () => boolean;
  refresh: () => void;
}) {
  const store = createStore<MarketingTouchState>(() => ({
    banner: null,
    dialog: null,
    pending: false,
    phase: "idle",
    error: null,
    errorAction: null,
  }));
  let disposed = false;
  let generation = 0;
  let snapshotScope = "";
  let lastSuccess = 0;
  let failureLogged = false;
  let deferredBanner: Candidate | null | undefined;
  let waitingPopup: Candidate | null = null;
  let waitingResult: Candidate | null = null;
  const lifetime = new AbortController();
  const key = (delivery: MarketingDelivery) =>
    `${delivery.resource_position}:${delivery.campaign_id}`;
  const release = (value: PreparedMarketingDelivery | null | undefined) => {
    if (value)
      void value.release().catch(() => logger.warn("[marketing-touch] resource release failed"));
  };
  function report(value: Candidate, actionType: "confirm" | "cancel") {
    if (disposed) return;
    void options
      .report({
        scope: value.scope,
        campaignId: value.delivery.campaign_id,
        actionType,
        locale: options.locale,
      })
      .catch(() =>
        logger.warn("[marketing-touch] action report failed", {
          campaignId: value.delivery.campaign_id,
          actionType,
        }),
      );
  }
  function invalidatePendingSnapshot() {
    // Originally, pressing Campaign to record history would prevent the server from re-delivering; here only the late snapshot before the operation is discarded.
    generation++;
    release(deferredBanner);
    deferredBanner = undefined;
  }
  async function refresh() {
    const current = ++generation;
    try {
      const snapshot = await options.query();
      if (disposed || current !== generation) return;
      if (snapshotScope && snapshotScope !== snapshot.scope) {
        // Updates to the same account credentials also invalidate the old event context, and opened business operations are not handed over to the new credentials.
        release(waitingPopup);
        waitingPopup = null;
      }
      snapshotScope = snapshot.scope;
      failureLogged = false;
      lastSuccess = Date.now();
      const state = store.getState();
      const bannerWire = snapshot.deliveries.find((d) => d.resource_position === "banner");
      const popupWire = snapshot.deliveries.find(
        (d) =>
          d.resource_position === "popup" &&
          // It only prevents the currently opened pop-up window from being queued repeatedly and does not record the historical display status.
          (!state.dialog || state.dialog.result || key(state.dialog.delivery) !== key(d)),
      );
      if (!popupWire || JSON.stringify(waitingPopup?.delivery) !== JSON.stringify(popupWire)) {
        release(waitingPopup);
        waitingPopup = null;
      }
      if (!bannerWire) {
        if (state.pending) {
          release(deferredBanner);
          deferredBanner = null;
        } else {
          release(state.banner);
          store.setState({ banner: null });
        }
      }
      if (
        bannerWire &&
        state.banner &&
        !state.pending &&
        JSON.stringify(state.banner.delivery) !== JSON.stringify(bannerWire)
      ) {
        release(state.banner);
        store.setState({ banner: null });
      }
      await Promise.all(
        snapshot.deliveries.map(async (delivery) => {
          if (delivery !== bannerWire && delivery !== popupWire) return;
          if (
            delivery === bannerWire &&
            JSON.stringify(state.banner?.delivery) === JSON.stringify(delivery)
          ) {
            if (!state.pending && state.banner)
              store.setState({ banner: { ...state.banner, scope: snapshot.scope } });
            return;
          }
          if (delivery === popupWire && waitingPopup) return;
          if (disposed || current !== generation) return;
          let prepared: PreparedMarketingDelivery;
          try {
            prepared = await options.prepare(delivery);
          } catch {
            logger.warn("[marketing-touch] banner resource rejected", {
              campaignId: delivery.campaign_id,
            });
            return;
          }
          if (disposed || current !== generation) {
            release(prepared);
            return;
          }
          const candidate = { ...prepared, scope: snapshot.scope };
          if (delivery.resource_position === "banner") {
            if (store.getState().pending) {
              release(deferredBanner);
              deferredBanner = candidate;
            } else {
              release(store.getState().banner);
              store.setState({ banner: candidate });
            }
          } else {
            release(waitingPopup);
            waitingPopup = candidate;
          }
        }),
      );
    } catch (error) {
      if (!disposed && current === generation) {
        if (!failureLogged) logger.warn("[marketing-touch] query failed; keeping recent content");
        failureLogged = true;
        if (Date.now() - lastSuccess > 600_000 && !store.getState().pending) {
          release(store.getState().banner);
          store.setState({ banner: null });
        }
      }
      throw error;
    }
  }
  async function showPending() {
    const state = store.getState();
    // The error state is mounted before the React popup; just checking the DOM will cause the pending delivery to be dequeued first and stacked.
    if (
      disposed ||
      state.pending ||
      state.dialog ||
      (state.errorAction === "claim_pixcode_plan" && state.error) ||
      !options.canOpen()
    )
      return;
    if (waitingResult) {
      const result = waitingResult;
      waitingResult = null;
      store.setState({ dialog: { ...result, result: true } });
      return;
    }
    if (!waitingPopup) return;
    const candidate = waitingPopup;
    waitingPopup = null;
    store.setState({ dialog: { ...candidate, result: false } });
  }
  async function run(candidate: Candidate, action: MarketingAction) {
    if (disposed || store.getState().pending) return;
    store.setState({ pending: true, phase: "verifying", error: null, errorAction: null });
    let completed = false;
    let succeeded = false;
    try {
      const result = await options.execute(action, lifetime.signal, (phase) => {
        if (!disposed) store.setState({ phase });
      });
      if (disposed) return;
      if (result.status !== "success") {
        if (
          (action.type === "claim_pixcode_plan" || action.type === "open_url") &&
          (result.terminal || result.status === "uncertain")
        ) {
          completed = true;
          invalidatePendingSnapshot();
        }
        store.setState({ error: result.message ?? null, errorAction: action.type });
        return result;
      }
      completed = action.type !== "copy_text";
      succeeded = true;
      invalidatePendingSnapshot();
      report(candidate, "confirm");
      // Copying is a repeatable operation; you cannot use the completed cleanup you received, otherwise the content will be removed for the first time.
      if (action.type === "copy_text") return result;
      if (
        action.type !== "navigate" &&
        candidate.delivery.resource_position === "banner" &&
        candidate.delivery.banner.success_popup
      ) {
        store.setState({ phase: "preparing" });
        const prepared = await candidate.success;
        if (disposed) return;
        // Other modals may also be opened while the business is waiting; the results are queued to the safe display point and cannot be directly superimposed.
        waitingResult = { ...candidate, hero: prepared?.hero ?? candidate.hero };
      } else {
        if (store.getState().dialog === candidate) {
          store.setState({ dialog: null });
          release(candidate);
        }
      }
      return result;
    } finally {
      if (!disposed) {
        const state = store.getState();
        const next =
          deferredBanner === undefined
            ? completed && state.banner?.release === candidate.release
              ? null
              : state.banner
            : deferredBanner;
        deferredBanner = undefined;
        if (
          state.banner &&
          state.banner.release !== next?.release &&
          state.banner.release !== state.dialog?.release &&
          state.banner.release !== waitingResult?.release
        )
          release(state.banner);
        store.setState({ pending: false, phase: "idle", banner: next });
        await showPending();
        // Only receiving will change the qualification; immediate querying of external links and other actions will compete with asynchronous confirm, causing the old closed pop-up window to reopen.
        if (succeeded && action.type === "claim_pixcode_plan" && !disposed) options.refresh();
      }
    }
  }
  return {
    store,
    refresh,
    showPending,
    async clickBanner() {
      const candidate = store.getState().banner;
      if (
        !candidate ||
        candidate.delivery.resource_position !== "banner" ||
        store.getState().dialog
      )
        return;
      const action = candidate.delivery.banner.buttons.find(
        (b) => b.action.type !== "close",
      )?.action;
      if (action) await run(candidate, action);
    },
    async closeBanner() {
      const candidate = store.getState().banner;
      if (!candidate || store.getState().pending) return;
      invalidatePendingSnapshot();
      store.setState({ banner: null });
      report(candidate, "cancel");
      release(candidate);
    },
    async closeDialog() {
      const dialog = store.getState().dialog;
      if (!dialog || store.getState().pending) return;
      invalidatePendingSnapshot();
      store.setState({ dialog: null });
      if (!dialog.result) report(dialog, "cancel");
      release(dialog);
    },
    async dialogAction(action: MarketingAction) {
      const dialog = store.getState().dialog;
      if (dialog) return run(dialog, action);
    },
    clearError() {
      store.setState({ error: null, errorAction: null });
    },
    dispose() {
      disposed = true;
      generation++;
      lifetime.abort();
      release(store.getState().banner);
      release(store.getState().dialog);
      release(waitingPopup);
      release(waitingResult);
      release(deferredBanner);
      store.setState({ banner: null, dialog: null, pending: false });
    },
  };
}
export type MarketingTouchController = ReturnType<typeof createMarketingTouchController>;
