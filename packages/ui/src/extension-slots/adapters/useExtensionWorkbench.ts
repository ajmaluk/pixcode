import { useEffect } from "react";
import { useExtensionsService } from "@/extension-slots/adapters/useExtensionSlots.js";
import { getWorkbenchReporter } from "@/extension-slots/app/workbenchReporter.js";
import type { WorkbenchPaneReport } from "@/extension-slots/contract.js";

/**
 * Dialog panes register their own screen sessions (docs/plugins/extension-host.md §3.4, §9): session, draft, focus, or draft selected model
 * Update when changed, log out when uninstalled. Pass null to indicate that this pane does not report (read-only observation views, remote workspaces, etc.).
 * Do nothing when there is no extended facade (Web, mobile phone remote control).
 */
export function useExtensionWorkbenchPane(entry: WorkbenchPaneReport | null): void {
  const service = useExtensionsService();
  // Use serialized values ​​as dependencies: new objects with the same content do not trigger re-registration.
  const serialized = entry ? JSON.stringify(entry) : null;
  useEffect(() => {
    if (!service || !serialized) return;
    const parsed = JSON.parse(serialized) as WorkbenchPaneReport;
    const key = JSON.stringify([
      parsed.workspaceIdentity?.trim() || parsed.workspacePath,
      parsed.paneId,
    ]);
    return getWorkbenchReporter(service).set(key, parsed);
  }, [service, serialized]);
}
