import { useCallback, useRef, useState } from "react";
import {
  canExportBrowserPage,
  exportBrowserPage,
  type BrowserPageExportKind,
} from "@/browser-use/browserPageExport.js";
import { toast } from "@/components/ui/toast.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";

/**
 * Browser toolbar "Export to PNG / PDF" wiring: available conditions, same tab mutual exclusion and result prompts.
 * The export itself is in browserPageExport.ts; it does not change the guest viewport, preview zoom, or scroll position.
 */
export function useBrowserPageExport({
  currentUrl,
  isReady,
  webview,
}: {
  currentUrl: string;
  isReady: boolean;
  webview: ElectronWebviewTag | null;
}) {
  const platform = usePlatform();
  const { intl } = usePixCodeIntl();
  const [isExporting, setIsExporting] = useState(false);
  const inFlightRef = useRef(false);
  const saveFile = platform.saveFile;
  const captureGuestPage = platform.captureBrowserGuestPage;
  // PNG frame taking and saving as are only implemented by the Desktop host; when either one is missing, both will not appear (there is no <webview> on the Web side).
  const canExport = Boolean(
    webview && isReady && saveFile && captureGuestPage && canExportBrowserPage(currentUrl),
  );

  const runExport = useCallback(
    async (kind: BrowserPageExportKind) => {
      if (
        !webview ||
        !saveFile ||
        !captureGuestPage ||
        inFlightRef.current ||
        !canExportBrowserPage(currentUrl)
      )
        return;
      inFlightRef.current = true;
      setIsExporting(true);
      try {
        const result = await exportBrowserPage({ captureGuestPage, kind, saveFile, webview });
        if (result.status === "saved") {
          toast(intl.formatMessage({ id: "browser.export.success" }, { path: result.path }));
        } else if (result.status === "failed") {
          logger.warn("[browser-use] Failed to export page", { error: result.error, kind });
          toast(intl.formatMessage({ id: "browser.export.failed" }));
        }
      } finally {
        inFlightRef.current = false;
        setIsExporting(false);
      }
    },
    [captureGuestPage, currentUrl, intl, saveFile, webview],
  );

  return {
    canExport,
    exportPdf: useCallback(() => void runExport("pdf"), [runExport]),
    exportPng: useCallback(() => void runExport("png"), [runExport]),
    isExporting,
  };
}
