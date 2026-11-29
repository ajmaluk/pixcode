import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { IFileService } from "@pixcode/services";
import { browserPreviewSourceUrl } from "@pixcode/shared";
import {
  buildCssVariableTweakControls,
  DESIGN_PAGE_LIMITS,
  formatTweakValue,
  type DesignInteractionMode,
  type DesignPageInfo,
  type DesignPageSignals,
  type DesignRuntimeCommand,
  type DesignRuntimeEvent,
  type DesignSelectedElement,
  type PageElementRect,
} from "@pixcode/design-runtime";
import {
  DESIGN_STYLE_CSS_NAMES,
  toDesignPageKey,
  type DesignStyleProperty,
} from "@/browser-use/browserDesignProperties.js";
import {
  useBrowserDesignRuntime,
  type DesignRuntimeWebview,
} from "@/browser-use/useBrowserDesignRuntime.js";
import { useBrowserDesignSourceWriter } from "@/browser-use/useBrowserDesignSourceWriter.js";
import { toast } from "@/components/ui/toast.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  createWebElementContextId,
  dispatchWebElementContextAddToChat,
  dispatchWebElementContextRemoveFromChat,
  subscribeWebElementContextsRemoved,
} from "@/lib/webElementContext.js";
import { logger } from "@/logger.js";
import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { useWorkspaceServicesResolution } from "@/hooks/useWorkspaceServices.js";
import { requestPluginStoreOpen } from "@/lib/pluginStoreNavigation.js";
import { useScopedPluginManagementStore } from "@/store/pluginManagementStore.js";

const DESIGN_PLUGIN_ID = "design@pixcode-plugins-official";

// Design tool state owner (docs/browser-use/2026-11-03-browser-design-mode-spec.md): One copy per browser tab.
// The selected set is subject to what is reported when the page is running (the host only mirrors); the selected elements are referenced into the input box as web page elements;
// The value changed in the property panel is directly written back to the source file through useBrowserDesignSourceWriter, and the undo is also there.

/** The input box of which workspace the element reference is thrown into (the same exit as the Agent tab "Select Element") */
export interface DesignChipTarget {
  workspacePath: string;
  workspaceIdentity?: string;
}

function isLocalPage(url: string): boolean {
  try {
    // The native HTML in webview is pixcode-html:// preview address. First restore it to the source file:// and then judge.
    const { hostname, protocol } = new URL(browserPreviewSourceUrl(url));
    return (
      protocol === "file:" ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

/**
 * Conditions for the design tool to automatically appear: the page has `data-pixcode-design`; or it is a local page (file:///localhost) and has
 * :root CSS variable, data-variant scheme, or section.slide. Many ordinary websites also declare :root variables, so only look at these items for local pages.
 */
export function shouldAutoShowDesignTools(signals: DesignPageSignals, pageUrl: string): boolean {
  if (signals.isDesignDocument) return true;
  return (
    isLocalPage(pageUrl) &&
    (signals.cssVariableNames.length > 0 || signals.variants.length > 0 || signals.slideCount > 0)
  );
}

const selectorOf = (selection: DesignSelectedElement) => selection.element.selector ?? "";

/**
 * Element reference reconciliation is serial: it gets stuck at one step, and all subsequent clicks cannot enter the input box (reproduced in real machine on 11-05).
 * webview's executeJavaScript may never return during page navigation, so set an upper limit for page commands and screenshots.
 * If the timeout occurs, it will be treated as a failure (if the document token cannot be read, the reference will not be added this time; if the screenshot times out, only the text will be included). Main has a 15-second timeout for frame fetching, which is slightly longer here.
 */
const PAGE_COMMAND_DEADLINE_MS = 3_000;
const CAPTURE_DEADLINE_MS = 20_000;

function withDeadline<T, F>(promise: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

export function useBrowserDesignMode({
  captureElement,
  chipTarget,
  currentUrl,
  fileService,
  onSelectModeStart,
  isVisible,
  probeEnabled,
  remoteSessionId,
  workspaceIdentity,
  webview,
  webviewGeneration,
}: {
  /** According to the viewport rect, take the frame and crop it from main; if the host does not support it, it will be undefined, and the reference will only contain text. */
  captureElement?: (rect: PageElementRect) => Promise<ArrayBuffer | null>;
  /** It is null when there is no workspace (Agent tab, etc.), and the input box will not be entered when clicked. */
  chipTarget: DesignChipTarget | null;
  currentUrl: string;
  /** File service used to write back local source files (file:// will always go to the local machine) */
  fileService: IFileService | undefined;
  /** Callback before entering the click, the host cancels the ongoing element chip selection accordingly (both intercept page clicks) */
  onSelectModeStart?: () => void;
  isVisible: boolean;
  probeEnabled: boolean;
  remoteSessionId?: string | null;
  workspaceIdentity?: string;
  webview: DesignRuntimeWebview | null;
  webviewGeneration: number;
}) {
  const { intl } = usePixCodeIntl();
  const pageKey = toDesignPageKey(currentUrl);
  // The workspaceKey referenced by the element also has a value locally and cannot be used as a remote identity, otherwise local queries will go through the disconnected proxy.
  const {
    services: { pluginManagementService },
    rpcReady,
  } = useWorkspaceServicesResolution(chipTarget?.workspacePath, remoteSessionId, workspaceIdentity);
  const pluginStore = useScopedPluginManagementStore(pluginManagementService);
  const pluginEnabled = pluginStore(
    (state) =>
      state.workspacePath === chipTarget?.workspacePath &&
      state.workspaceIdentity === (workspaceIdentity?.trim() || null) &&
      state.plugins.some((plugin) => plugin.id === DESIGN_PLUGIN_ID && plugin.enabled),
  );
  const initializePlugin = useCallback(async () => {
    if (!probeEnabled || !chipTarget || !rpcReady) return;
    await pluginStore.getState().initialize({
      workspacePath: chipTarget.workspacePath,
      workspaceIdentity,
      pluginService: pluginManagementService,
    });
  }, [chipTarget, pluginManagementService, pluginStore, probeEnabled, rpcReady, workspaceIdentity]);
  useEffect(() => {
    void initializePlugin();
  }, [initializePlugin]);
  const confirm = useConfirmDialog();
  const pendingSelection = useRef<AbortController | null>(null);
  useLayoutEffect(
    () => () => {
      // Plug-in query and installation prompts belong to the initiated tab/page; after switching, you cannot use the old results to navigate or enter clicks.
      pendingSelection.current?.abort();
      pendingSelection.current = null;
    },
    [chipTarget, isVisible, pageKey, pluginManagementService, workspaceIdentity],
  );
  const [signals, setSignals] = useState<{ pageKey: string; signals: DesignPageSignals } | null>(
    null,
  );
  const [mode, setModeState] = useState<DesignInteractionMode>("off");
  const [panelOpen, setPanelOpen] = useState(false);
  const [pageInfo, setPageInfo] = useState<DesignPageInfo | null>(null);
  const [selections, setSelections] = useState<readonly DesignSelectedElement[]>([]);
  /** The selected elements can all be found in the source code (can be written back directly); null means it is still being checked. */
  const [writable, setWritable] = useState<boolean | null>(null);
  /** Can the text of the main selected element be changed in the panel (the source code only contains text) */
  const [textWritable, setTextWritable] = useState(false);
  /** The source file cannot be read (not UTF-8, too large, reading error): The panel explains the reason and should not be regarded as "the elements do not match" */
  const [sourceUnreadable, setSourceUnreadable] = useState(false);
  const [variablePreview, setVariablePreviewState] = useState<Record<string, string>>({});
  const [variant, setVariantState] = useState<string | null>(null);
  const [slide, setSlide] = useState({ index: 0, count: 0 });

  const autoToolsVisible =
    signals?.pageKey === pageKey && shouldAutoShowDesignTools(signals.signals, currentUrl);
  // The design draft page (design product) only has the design toolbar, dark canvas, scheme and page turning
  const toolsVisible = probeEnabled && pluginEnabled && autoToolsVisible;
  // The "select element" of the human tab is this set of clicks on any page (unified in 11-06, replacing the original element selector):
  // Ordinary web pages are also installed when they are opened and clicked. The adjustment panel determines whether the page can be written back and whether it can be changed or read-only.
  const runtimeActive = pluginEnabled && (toolsVisible || (probeEnabled && mode !== "off"));

  // Asynchronous callbacks (injection completed, screenshot returned, writeback completed) read the latest value and do not rely on the old state in the closure
  const latest = useRef({ mode, selections, variablePreview, variant, pageKey, toolsVisible });
  latest.current = { mode, selections, variablePreview, variant, pageKey, toolsVisible };
  const runRef = useRef<((command: DesignRuntimeCommand) => Promise<unknown>) | null>(null);
  const runLatest = useCallback(
    (command: DesignRuntimeCommand) => runRef.current?.(command) ?? Promise.resolve(null),
    [],
  );

  const pushVariables = useCallback(
    (values: Record<string, string>) => {
      latest.current.variablePreview = values;
      setVariablePreviewState(values);
      void runLatest({ type: "set-css-variables", values });
    },
    [runLatest],
  );
  const setVariablePreview = useCallback(
    (name: string, value: string | null) => {
      const next = { ...latest.current.variablePreview };
      if (value === null) delete next[name];
      else next[name] = value;
      pushVariables(next);
    },
    [pushVariables],
  );

  const writer = useBrowserDesignSourceWriter({
    fileService,
    pageKey,
    pageUrl: currentUrl,
    run: runLatest,
    setVariablePreview,
  });
  const { checkWritable } = writer;

  // ---- Select → element reference in the input box ----
  // Reconcile the account once if the selected set changes: cancel the selection and add the newly selected screenshot. Serial execution, the same element will not be added twice;
  // If the selection is deselected or the document is changed during the screenshot, it will not be added (the next reconciliation will be based on the selection at that time).
  const chipsRef = useRef(new Map<string, string>());
  // Only prompt once when there is no acceptable input box: writing back/undoing in the same round of selection will re-read the selection repeatedly and will not be repeated (reset when detachChips)
  const noTargetNotifiedRef = useRef(false);
  const chipQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  // Bugfix (11-05 "The clicked element does not enter the input box"): The reconciliation is a serial queue, and the executeJavaScript of webview during page navigation/automatic refresh
  // You may never return. The stuck step prevents all subsequent selections from entering the input box. Each new document (prepared at runtime) changes the generation and the queue starts from scratch.
  // The old task will exit after each await when it finds that the generation has changed.
  const chipGenerationRef = useRef(0);
  const enqueueChips = useCallback((task: (alive: () => boolean) => Promise<void>) => {
    const generation = chipGenerationRef.current;
    chipQueueRef.current = chipQueueRef.current
      .then(() => task(() => chipGenerationRef.current === generation))
      .catch((error: unknown) => {
        logger.warn("[BrowserDesign] Element reference reconciliation failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
  }, []);
  const resetChipQueue = useCallback(() => {
    chipGenerationRef.current += 1;
    chipQueueRef.current = Promise.resolve();
  }, []);
  const captureSelection = useCallback(
    async (selector: string): Promise<ArrayBuffer | null> => {
      if (!captureElement || !selector) return null;
      try {
        const rect = (await runLatest({
          type: "locate-for-capture",
          selector,
        })) as PageElementRect | null;
        if (!rect || rect.width <= 0 || rect.height <= 0) return null;
        return await captureElement(rect);
      } catch (error) {
        // Screenshots are just additional information: on failure, quotes are text-only as usual
        logger.warn("[BrowserDesign] Element screenshot failed, only text is appended", {
          error: error instanceof Error ? error.message : String(error),
        });
        return null;
      } finally {
        await runLatest({ type: "end-capture" });
      }
    },
    [captureElement, runLatest],
  );
  // Reconcile the selected items on the spot (synchronized): unselected items are withdrawn, and newly selected items are immediately added to the input box as text references;
  // Taking screenshots is slow (it may take more than ten seconds for main to fetch the frame). Put it into the serial queue. When you come back, add it to the reference with the same ID. The screenshots will be taken if the references are not equal (Feedback 11-05).
  const reconcileChips = useCallback(() => {
    // There is no acceptable input box (no workspace, or the input box does not accept references): only prompt once per round of clicks (!3548 fourth and fifth rounds)
    const notifyNoTarget = () => {
      if (noTargetNotifiedRef.current) return;
      noTargetNotifiedRef.current = true;
      toast(intl.formatMessage({ id: "browser.design.contextUnavailable" }), {
        variant: "warning",
        position: "bottom-center",
        dedupeKey: "browser-design-context-unavailable",
      });
    };
    if (!chipTarget) {
      if (latest.current.selections.length > 0) notifyNoTarget();
      return;
    }
    const wanted = new Set(latest.current.selections.map(selectorOf));
    for (const [selector, id] of chipsRef.current) {
      if (wanted.has(selector)) continue;
      dispatchWebElementContextRemoveFromChat({ id, ...chipTarget });
      chipsRef.current.delete(selector);
    }
    let accepted = false;
    let rejected = false;
    for (const selection of latest.current.selections) {
      const selector = selectorOf(selection);
      if (!selector || chipsRef.current.has(selector)) continue;
      const id = createWebElementContextId();
      // inline: Appears as element token in the text of the input box (like Skill, it can intersperse text)
      const payload = { ...selection.element, id, ...chipTarget, inline: true };
      if (!dispatchWebElementContextAddToChat(payload)) {
        rejected = true;
        notifyNoTarget();
        continue;
      }
      accepted = true;
      chipsRef.current.set(selector, id);
      enqueueChips(async (alive) => {
        const readToken = () =>
          withDeadline(runLatest({ type: "read-document-token" }), PAGE_COMMAND_DEADLINE_MS, null);
        const token = await readToken();
        if (!alive() || chipsRef.current.get(selector) !== id) return;
        const screenshot = await withDeadline(
          captureSelection(selector),
          CAPTURE_DEADLINE_MS,
          null,
        );
        if (!alive() || !screenshot || chipsRef.current.get(selector) !== id) return;
        // The page changed the document during the screenshot: the screenshot may be another page, so I won’t make up for it.
        if (typeof token !== "string" || (await readToken()) !== token) return;
        if (!alive() || chipsRef.current.get(selector) !== id) return;
        dispatchWebElementContextAddToChat(
          { ...payload, screenshot: { data: screenshot, mimeType: "image/png" } },
          { updateOnly: true },
        );
      });
    }
    // Reset after you have accepted everything in this round: if you cannot accept it later, you will be prompted again; do not reset when you have success or failure, so as not to re-read next time.
    // (Only one new element will be added each time you click on the interface to reconcile, and "success or failure" is a guarantee. If multi-selection is restored, the input box will only reject the illegal one)
    if (accepted && !rejected) noTargetNotifiedRef.current = false;
  }, [captureSelection, chipTarget, enqueueChips, intl, runLatest]);
  /** Exit the click and change the page: the reference that has been entered into the input box will remain, but it will no longer change with the selection. */
  const detachChips = useCallback(() => {
    chipsRef.current.clear();
    noTargetNotifiedRef.current = false;
  }, []);

  // The reference in the input box is deleted/issued: the page is synchronized (the input box is consistent with the selection)
  useEffect(() => {
    if (!chipTarget) return;
    return subscribeWebElementContextsRemoved(chipTarget, (ids, reason) => {
      const removed = new Set<string>();
      for (const [selector, id] of chipsRef.current) {
        if (ids.includes(id)) removed.add(selector);
      }
      if (removed.size === 0) return;
      for (const selector of removed) chipsRef.current.delete(selector);
      // Sent with the message: just forget the reference and keep it selected (clicking the same element again will re-reference it); deleted by the user: uncheck it all on the page
      if (reason !== "user") return;
      const selectors = latest.current.selections
        .map(selectorOf)
        .filter((selector) => !removed.has(selector));
      void runLatest({ type: "set-selection", selectors });
    });
  }, [chipTarget, runLatest]);

  // ---- Can the selection be written back? Every time the selection changes, check the current source code. If the result does not match the current selection, discard it ----
  const checkGenerationRef = useRef(0);
  const checkedKeyRef = useRef("");
  const refreshWritable = useCallback(
    (items: readonly DesignSelectedElement[]) => {
      const generation = ++checkGenerationRef.current;
      if (items.length === 0) {
        checkedKeyRef.current = "";
        setWritable(null);
        setTextWritable(false);
        return;
      }
      // When the same group of elements is re-read (after writing back or undoing), the last result is retained, and the panel does not flash "Corresponding to source code"
      const key = items.map(selectorOf).join("\n");
      if (key !== checkedKeyRef.current) setWritable(null);
      checkedKeyRef.current = key;
      void checkWritable(items).then(({ elements, readable }) => {
        if (generation !== checkGenerationRef.current) return;
        const all = readable && elements.every((element) => element.located);
        setWritable(all);
        setSourceUnreadable(!readable);
        // Changing text in the panel is only enabled when there is a radio selection and the element in the source code only contains text (!3450 SG-01)
        setTextWritable(all && elements.length === 1 && elements[0]?.textWritable === true);
      });
    },
    [checkWritable],
  );

  const applySelections = useCallback(
    (items: readonly DesignSelectedElement[]) => {
      latest.current.selections = items;
      setSelections(items);
      // Click on an element on the design draft page to open the properties panel to display it (the same goes for closing the panel, 11-05 feedback);
      // The purpose of clicking on a normal web page is to add elements to the chat. The pop-up panel does not automatically block the page. If you want to change it, click "Adjust Panel" (11-11 user feedback)
      if (items.length > 0 && latest.current.toolsVisible) setPanelOpen(true);
      refreshWritable(items);
      reconcileChips();
    },
    [reconcileChips, refreshWritable],
  );

  // After writing back/undoing, press the selector to read the selected element again: the panel displays the actual value on the page (the only source), not the host side.
  const rereadSelections = useCallback(() => {
    const selectors = latest.current.selections.map(selectorOf);
    if (selectors.length > 0) void runLatest({ type: "set-selection", selectors });
  }, [runLatest]);
  const {
    commitElements: writeElements,
    commitVariable,
    isOwnWrite,
    undo: undoWrite,
    redo: redoWrite,
  } = writer;
  // When writeback fails, the page is rolled back by the writer according to the source code read this time (!3450 SG-02, Q-design-rollback-baseline);
  // Nothing happens to the expired task (stale) when the page is changed, not even the reread is sent.
  const commitElements = useCallback(
    async (edits: Parameters<typeof writeElements>[0]) => {
      const result = await writeElements(edits);
      if (result !== "stale") rereadSelections();
      return result;
    },
    [rereadSelections, writeElements],
  );
  const undo = useCallback(async () => {
    if ((await undoWrite()) === "written") rereadSelections();
  }, [rereadSelections, undoWrite]);
  const redo = useCallback(async () => {
    if ((await redoWrite()) === "written") rereadSelections();
  }, [redoWrite, rereadSelections]);

  const handleEvent = useCallback(
    (event: DesignRuntimeEvent) => {
      switch (event.type) {
        case "selection-changed":
          applySelections(event.selections);
          return;
        case "slide-changed":
          setSlide({ index: event.index, count: event.count });
          return;
        case "mode-changed":
          // Press Esc to exit the page and click
          if (event.mode === "off") {
            setModeState("off");
            setPanelOpen(false);
            void runLatest({ type: "set-selection", selectors: [] });
            detachChips();
          }
          return;
        case "stage-changed":
          // The stage judgment has changed after resize: the host's outer frame and webview background color follow the page (!3450 CR-02)
          setPageInfo((info) => (info ? { ...info, stageBackdrop: event.stageBackdrop } : info));
          return;
      }
    },
    [applySelections, detachChips, runLatest],
  );

  const lastInstalledKeyRef = useRef<string | null>(null);
  const handleInstalled = useCallback(
    (info: DesignPageInfo) => {
      setPageInfo(info);
      setSlide({ index: info.currentSlide, count: info.slideCount });
      const run = runRef.current;
      const state = latest.current;
      const infoKey = toDesignPageKey(info.pageUrl);
      const switchedPage =
        lastInstalledKeyRef.current !== null && lastInstalledKeyRef.current !== infoKey;
      const samePage = lastInstalledKeyRef.current === infoKey;
      // New document: All previously queued reconciliations (which may be stuck on the command of the old document) will be invalidated.
      resetChipQueue();
      lastInstalledKeyRef.current = infoKey;
      // After refreshing, the source code is the truth: the previous variable preview values ​​have either been written into the source code, or have been changed by others, and are no longer covered on the page.
      latest.current.variablePreview = {};
      setVariablePreviewState({});
      // Change to another page: Exit click, close the panel, reset the plan, and start from the beginning as when entering a new page (!3548 CR-01)
      if (switchedPage) {
        latest.current.mode = "off";
        latest.current.variant = null;
        setModeState("off");
        setPanelOpen(false);
        setVariantState(null);
      }
      // Changed the page: Clear the selection on the host side at the same time, so as not to push the selector of the old page back when refreshing the new page later (!3548 Second Round CR-01)
      // Bottom line: When changing pages, unbind the reference and reset the one-time prompt regardless of whether it is still selected. The normal path cannot reach here - exit the selected paths
      // (setMode, mode-changed, uninstall at runtime, pageKey page change) have all been adjusted in detachChips first; this is only to prevent future changes from being missed (!3548 seventh round)
      if (!samePage) detachChips();
      if (!samePage && state.selections.length > 0) {
        latest.current.selections = [];
        setSelections([]);
        setWritable(null);
        setTextWritable(false);
        setSourceUnreadable(false);
      }
      if (!run) return;
      void run({ type: "set-mode", mode: state.mode });
      if (state.variant !== null) void run({ type: "set-variant", variant: state.variant });
      // After the same page is refreshed (for example, the Agent has changed the file), press the selector to restore the selection; if the page is changed, it will be cleared.
      // (When the same version is reused at runtime, there may still be selections in the page that the host no longer recognizes. For example, after the browser view is re-hanged, these will be cleared together)
      if (samePage && state.selections.length > 0) {
        void run({ type: "set-selection", selectors: state.selections.map(selectorOf) });
      } else {
        void run({ type: "set-selection", selectors: [] });
      }
    },
    [detachChips, resetChipQueue],
  );

  const handleSignals = useCallback((next: DesignPageSignals, url: string) => {
    setSignals({ pageKey: toDesignPageKey(url), signals: next });
  }, []);

  const { run } = useBrowserDesignRuntime({
    active: runtimeActive,
    onEvent: handleEvent,
    onInstalled: handleInstalled,
    onSignals: handleSignals,
    probeEnabled: probeEnabled && pluginEnabled,
    webview,
    webviewGeneration,
  });
  runRef.current = run;

  // When uninstalled at runtime (leaving the design draft and not clicking), the page has been restored by dispose, and the temporary state on the host side is cleared together.
  useEffect(() => {
    if (runtimeActive) return;
    setModeState("off");
    setPanelOpen(false);
    setSelections([]);
    latest.current.selections = [];
    setVariablePreviewState({});
    setVariantState(null);
    setPageInfo(null);
    lastInstalledKeyRef.current = null;
    detachChips();
  }, [detachChips, runtimeActive]);

  const setMode = useCallback(
    (next: DesignInteractionMode) => {
      const target = latest.current.mode === next ? "off" : next;
      // The panel does not open when clicking and selecting, and it appears only after the element is selected (11-05 user feedback: the panel is empty and blocks the artboard when it is not selected)
      if (target !== "off") onSelectModeStart?.();
      setModeState(target);
      void run({ type: "set-mode", mode: target });
      if (target === "off") {
        // Exit click = exit design mode: the panels are closed together (Feedback 11-05)
        setPanelOpen(false);
        void run({ type: "set-selection", selectors: [] });
        detachChips();
      }
    },
    [detachChips, onSelectModeStart, run],
  );

  const requestSelectMode = useCallback(async () => {
    if (!isVisible || !probeEnabled || pendingSelection.current) return;
    if (latest.current.mode !== "off") {
      setMode("select");
      return;
    }
    const controller = new AbortController();
    pendingSelection.current = controller;
    try {
      await initializePlugin();
      if (controller.signal.aborted) return;
      const state = pluginStore.getState();
      if (!chipTarget || !rpcReady || state.error) {
        logger.warn("[browser-design] Unable to read Design plugin status", {
          rpcReady,
          error: state.error,
        });
        toast(intl.formatMessage({ id: "browser.design.pluginCheckFailed" }), {
          variant: "warning",
        });
        return;
      }
      if (state.plugins.some((plugin) => plugin.id === DESIGN_PLUGIN_ID && plugin.enabled)) {
        setMode("select");
        return;
      }
      const confirmed = await confirm(
        {
          title: intl.formatMessage({ id: "browser.design.pluginRequired.title" }),
          description: intl.formatMessage({ id: "browser.design.pluginRequired.description" }),
          confirmLabel: intl.formatMessage({ id: "browser.design.pluginRequired.action" }),
          testId: "browser-design-plugin-required",
          showKeyboardHints: false,
        },
        controller.signal,
      );
      if (confirmed && !controller.signal.aborted) requestPluginStoreOpen(DESIGN_PLUGIN_ID);
    } finally {
      if (pendingSelection.current === controller) pendingSelection.current = null;
    }
  }, [
    chipTarget,
    confirm,
    initializePlugin,
    intl,
    isVisible,
    pluginStore,
    probeEnabled,
    rpcReady,
    setMode,
  ]);

  const stopSelecting = useCallback(() => {
    if (latest.current.mode !== "off") setMode("select");
  }, [setMode]);

  // Single-page application routing changes (pushState, forward and backward) will not be re-injected into the runtime: once the address is changed, it will also be processed as a page change, and the exit click (!3548 third round)
  const lastPageKeyRef = useRef(pageKey);
  useEffect(() => {
    // When fetching the address fails, it will briefly return to about:blank (during navigation, guest reattaching): it is not regarded as a page change to avoid accidentally exiting when the same page is reattached.
    if (lastPageKeyRef.current === pageKey || pageKey.startsWith("about:")) return;
    lastPageKeyRef.current = pageKey;
    stopSelecting();
  }, [pageKey, stopSelecting]);

  const selectParent = useCallback(() => {
    void run({ type: "select-parent" });
  }, [run]);

  // ---- Panel value change: preview applies to all selected elements; submit and write back to the source file ----
  const previewStyle = useCallback(
    (property: DesignStyleProperty, value: string) => {
      for (const selection of latest.current.selections) {
        void run({
          type: "set-element-properties",
          selector: selectorOf(selection),
          styles: { [DESIGN_STYLE_CSS_NAMES[property]]: value },
        });
      }
    },
    [run],
  );
  /**
   * Change the text in the panel (single selection, only text in the source code). The text read back from the page will be cut into DESIGN_PAGE_LIMITS.longText.
   * Those that have reached the upper limit will not be allowed to be modified: the writeback will replace the entire segment with the truncated value and discard the tail (!3450 CR-03).
   */
  const commitText = useCallback(
    async (text: string) => {
      const primary = latest.current.selections.at(-1);
      if (!primary || latest.current.selections.length !== 1) return;
      if ((primary.editable.text ?? "").length >= DESIGN_PAGE_LIMITS.longText) return;
      if (text === primary.editable.text) return;
      void runLatest({ type: "set-element-text", selector: selectorOf(primary), text });
      await commitElements([{ selection: primary, text }]);
    },
    [commitElements, runLatest],
  );
  const commitStyle = useCallback(
    async (property: DesignStyleProperty, value: string) => {
      const items = latest.current.selections;
      if (items.length === 0) return;
      previewStyle(property, value);
      await commitElements(
        items.map((selection) => ({
          selection,
          styles: { [DESIGN_STYLE_CSS_NAMES[property]]: value },
        })),
      );
    },
    [commitElements, previewStyle],
  );

  const tweakControls = useMemo(
    () => buildCssVariableTweakControls(pageInfo?.cssVariables ?? []),
    [pageInfo],
  );
  const previewVariable = useCallback(
    (name: string, value: string | number) => {
      const control = tweakControls.find((item) => item.id === name);
      if (control) setVariablePreview(name, formatTweakValue(control, value));
    },
    [setVariablePreview, tweakControls],
  );
  const commitVariableValue = useCallback(
    async (name: string, value: string | number) => {
      const control = tweakControls.find((item) => item.id === name);
      if (!control) return;
      const formatted = formatTweakValue(control, value);
      setVariablePreview(name, formatted);
      // When the writeback fails, the writer will recall the preview based on the source code read this time.
      await commitVariable(name, formatted);
    },
    [commitVariable, setVariablePreview, tweakControls],
  );

  const setVariant = useCallback(
    (next: string | null) => {
      setVariantState(next);
      void run({ type: "set-variant", variant: next });
    },
    [run],
  );

  const goToSlide = useCallback(
    (index: number) => {
      if (index < 0 || index >= slide.count) return;
      setSlide((current) => ({ ...current, index }));
      void run({ type: "go-to-slide", index });
    },
    [run, slide.count],
  );

  return {
    toolsVisible,
    mode,
    requestSelectMode,
    stopSelecting,
    pageInfo,
    panelOpen,
    setPanelOpen,
    selections,
    /** Selected elements can be written back to the source code; null means not selected or still checking */
    writable,
    sourceUnreadable,
    /** Text can be changed in the panel: single selection, source code only contains text, not truncated */
    textWritable:
      textWritable && (selections.at(-1)?.editable.text ?? "").length < DESIGN_PAGE_LIMITS.longText,
    commitText,
    canWriteSource: writer.canWrite,
    /** Automatic refresh asks: Is this main HTML change written by this tab itself (only the writing of this tab is recognized) */
    isOwnSourceWrite: isOwnWrite,
    sourceFileName: writer.fileName,
    selectParent,
    previewStyle,
    commitStyle,
    tweakControls,
    variablePreview,
    previewVariable,
    commitVariable: commitVariableValue,
    undo,
    redo,
    variant,
    setVariant,
    slide,
    goToSlide,
  };
}

export type BrowserDesignModeController = ReturnType<typeof useBrowserDesignMode>;
