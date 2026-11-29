import { useMemo } from "react";
import type { PixCodeConfigOption } from "@pixcode/shared";
import {
  selectWorkspacePixCodeState,
  usePixCodeSessionStore,
} from "@/store/pixcodeSessionStore.js";

/**
 * Where does the subagent model's provider name come from: the session's model list
 * (The item category === "model" in workspace configOptions) has been brought
 * `modelProviderId` / `modelProviderName`, there is no need to open a second provider directory for one line of text.
 *
 * Only give **name**, not id: `modelProviderName` will return providerId itself when there is no providerLabel
 * (see pixcodeSessionSettingsToConfigOptions), that "name" is treated as if it doesn't exist here - it never appears on the screen
 * providerId (for team packages this is a UUID).
 */
function workflowSubagentProviderNameLookup(
  configOptions: readonly PixCodeConfigOption[] | null | undefined,
): ((providerId: string) => string | undefined) | undefined {
  const entries = configOptions?.find((option) => option.category === "model")?.options;
  if (entries === undefined) {
    return undefined;
  }
  const names = new Map<string, string>();
  for (const entry of entries) {
    const providerId = entry.modelProviderId?.trim();
    const providerName = entry.modelProviderName?.trim();
    if (!providerId || !providerName || providerName === providerId) {
      continue;
    }
    if (!names.has(providerId)) {
      names.set(providerId, providerName);
    }
  }
  return names.size === 0 ? undefined : (providerId: string) => names.get(providerId);
}

/**
 * The hook form of the table above. workspacePath is absent (the host cannot provide a scope), that is, there is no search function——
 * At this time, the naming rule returns the bare modelId. This is a deliberate cover-up, not a defect.
 */
export function useWorkflowSubagentModelProviderName(
  workspacePath: string | undefined,
  workspaceIdentity?: string,
): ((providerId: string) => string | undefined) | undefined {
  const configOptions = usePixCodeSessionStore((state) =>
    workspacePath === undefined
      ? undefined
      : selectWorkspacePixCodeState(state, workspacePath, workspaceIdentity).configOptions,
  );
  return useMemo(() => workflowSubagentProviderNameLookup(configOptions), [configOptions]);
}
