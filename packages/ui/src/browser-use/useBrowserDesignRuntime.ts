import { useCallback, useEffect, useRef } from "react";
import { EMBEDDED_BROWSER_DESIGN_BRIDGE, EmbeddedBrowserWebviewChannels } from "@pixcode/shared";
import {
  buildDesignPageSignalsScript,
  buildDesignRuntimeCommandScript,
  buildDesignRuntimeInstallScript,
  parseDesignPageInfo,
  parseDesignPageSignals,
  parseDesignRuntimeEvents,
  parseDesignRuntimeReply,
  type DesignPageInfo,
  type DesignPageSignals,
  type DesignRuntimeCommand,
  type DesignRuntimeEvent,
} from "@pixcode/design-runtime";
import { logger } from "@/logger.js";

// Design tool hosting ↔ page communication (docs/browser-use/2026-11-03-browser-design-mode-spec.md section 2).
//
//   Each time dom-ready / did-stop-loading ──signals script──▶ onSignals (determines whether the design tool appears automatically)
//   active and dom-ready / just became active ──install script──▶ onInstalled(info) (the host re-pushes the nail rating to the page)
//   Page postMessage──Fixed guest preload──sendToHost──▶ ipc-message(DesignEvents) ──▶ onEvent
//   Host → Page: run(command) go executeJavaScript
//
// The injection code is incremented each time dom-ready is reached, and late injection results for old pages are discarded.

export type DesignRuntimeWebview = Pick<
  ElectronWebviewTag,
  "executeJavaScript" | "addEventListener" | "removeEventListener" | "getURL"
>;

/**
 * The executeJavaScript of `<webview>` before dom-ready (or the guest has been removed) will throw an error synchronously instead of returning rejected Promise;
 * If you don't catch it, the React rendering tree will be reached and the entire browser panel will enter the error boundary.
 */
function evaluate(webview: DesignRuntimeWebview, code: string): Promise<unknown> {
  try {
    return webview.executeJavaScript(code);
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

function readUrl(webview: DesignRuntimeWebview): string | null {
  try {
    return webview.getURL();
  } catch {
    return null;
  }
}

export function useBrowserDesignRuntime({
  active,
  onEvent,
  onInstalled,
  onSignals,
  probeEnabled,
  webview,
  webviewGeneration,
}: {
  /** Whether to install it in the page when running (the design tool is displayed, or the current page has a pin number to draw) */
  active: boolean;
  onEvent: (event: DesignRuntimeEvent) => void;
  /** Called after each (re)injection is successful; the host re-pushes the nail review, slider value, and plan to the page here */
  onInstalled: (info: DesignPageInfo) => void;
  onSignals: (signals: DesignPageSignals, pageUrl: string) => void;
  /** Only human user browser tabs read draft signals */
  probeEnabled: boolean;
  webview: DesignRuntimeWebview | null;
  webviewGeneration: number;
}) {
  const webviewRef = useRef(webview);
  webviewRef.current = webview;
  const callbacks = useRef({ onEvent, onInstalled, onSignals });
  callbacks.current = { onEvent, onInstalled, onSignals };

  const run = useCallback(async (command: DesignRuntimeCommand): Promise<unknown> => {
    const target = webviewRef.current;
    if (!target) return null;
    try {
      const reply = parseDesignRuntimeReply(
        await evaluate(target, buildDesignRuntimeCommandScript(command)),
      );
      return reply.ok ? reply.result : null;
    } catch (error) {
      logger.debug("[BrowserDesign] Design runtime command failed", {
        command: command.type,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }, []);

  // Design draft signal: No runtime installed, read-only data-pixcode-design / :root CSS variable / data-variant / section.slide.
  useEffect(() => {
    if (!probeEnabled || !webview) return;
    let disposed = false;
    const probe = () => {
      void evaluate(webview, buildDesignPageSignalsScript())
        .then((value) => {
          const signals = parseDesignPageSignals(value);
          const url = readUrl(webview);
          if (!disposed && signals && url !== null) callbacks.current.onSignals(signals, url);
        })
        // The guest cannot execute scripts before dom-ready; wait for the next event.
        .catch(() => undefined);
    };
    webview.addEventListener("dom-ready", probe);
    webview.addEventListener("did-stop-loading", probe);
    probe();
    return () => {
      disposed = true;
      webview.removeEventListener("dom-ready", probe);
      webview.removeEventListener("did-stop-loading", probe);
    };
  }, [probeEnabled, webview, webviewGeneration]);

  useEffect(() => {
    if (!active || !webview) return;
    let disposed = false;
    let generation = 0;
    const install = () => {
      generation += 1;
      const current = generation;
      void evaluate(
        webview,
        buildDesignRuntimeInstallScript(EMBEDDED_BROWSER_DESIGN_BRIDGE.messageKey),
      )
        .then((value) => {
          const reply = parseDesignRuntimeReply(value);
          const info = reply.ok ? parseDesignPageInfo(reply.result) : null;
          if (!disposed && current === generation && info) callbacks.current.onInstalled(info);
        })
        .catch((error: unknown) => {
          // Before dom-ready, the guest cannot execute scripts; wait for the next dom-ready to install again.
          logger.debug("[BrowserDesign] Design runtime injection failed", {
            error: error instanceof Error ? error.message : String(error),
          });
        });
    };
    const handleIpcMessage = (event: ElectronWebviewIpcMessageEvent) => {
      if (event.channel !== EmbeddedBrowserWebviewChannels.DesignEvents) return;
      for (const designEvent of parseDesignRuntimeEvents(event.args[0])) {
        callbacks.current.onEvent(designEvent);
      }
    };
    webview.addEventListener("dom-ready", install);
    webview.addEventListener("ipc-message", handleIpcMessage);
    install();
    return () => {
      disposed = true;
      webview.removeEventListener("dom-ready", install);
      webview.removeEventListener("ipc-message", handleIpcMessage);
      // Restore the page (overlay, preview style, CSS variables, scheme); ignore it when the webview has been destroyed.
      void evaluate(webview, buildDesignRuntimeCommandScript({ type: "dispose" })).catch(
        () => undefined,
      );
    };
  }, [active, webview, webviewGeneration]);

  return { run };
}
