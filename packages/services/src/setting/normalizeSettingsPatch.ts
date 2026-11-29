import type { AppSettings } from "@pixcode/shared";

export function normalizeSettingsPatch(patch: Partial<AppSettings>): Partial<AppSettings> {
  const normalizedPatch = { ...patch };

  if (
    "locale" in normalizedPatch &&
    !("localePreference" in normalizedPatch) &&
    typeof normalizedPatch.locale === "string"
  ) {
    // locale now only represents the actual parsed language, localePreference represents the user preference.
    // For compatibility with old calls, only the locale path is written, treating it as the user explicitly selecting a fixed language to avoid returning to the system the next time it is started.
    normalizedPatch.localePreference = normalizedPatch.locale;
  }

  if (
    "terminalFontFamily" in normalizedPatch &&
    typeof normalizedPatch.terminalFontFamily === "string"
  ) {
    // Terminal font overlay needs to support automatic detection after clearing and returning to the system profile.
    // RPC transmission will swallow undefined. Here, the empty string is normalized to undefined to prevent the old font from remaining.
    const trimmedTerminalFontFamily = normalizedPatch.terminalFontFamily.trim();
    normalizedPatch.terminalFontFamily =
      trimmedTerminalFontFamily.length > 0 ? trimmedTerminalFontFamily : undefined;
  }

  if ("integratedTerminalShell" in normalizedPatch) {
    const selection = normalizedPatch.integratedTerminalShell;
    if (selection?.mode === "auto") {
      // "Auto-select" on the settings page means to remove the user override and let the Bash execution layer continue to use the automatic detection of the current platform.
      normalizedPatch.integratedTerminalShell = undefined;
    } else if (selection?.mode === "shell") {
      normalizedPatch.integratedTerminalShell = {
        ...selection,
        id: selection.id.trim(),
        label: selection.label.trim(),
        path: selection.path.trim(),
      };
    }
  }

  if ("httpProxy" in normalizedPatch && typeof normalizedPatch.httpProxy === "string") {
    // Clearing the proxy now represents an explicit direct connection and no longer falls back on user shell environment variables.
    // RPC will swallow undefined. Here, the empty string is converted to undefined to prevent the old proxy from remaining in setting.json.
    const trimmedHttpProxy = normalizedPatch.httpProxy.trim();
    normalizedPatch.httpProxy = trimmedHttpProxy.length > 0 ? trimmedHttpProxy : undefined;
  }

  if (
    "httpProxyNoProxy" in normalizedPatch &&
    typeof normalizedPatch.httpProxyNoProxy === "string"
  ) {
    // No Proxy is part of the proxy policy, and the old value must be deleted when clearing.
    // Otherwise, the explicit proxy will still be bypassed next time the agent/renderer is started.
    const trimmedHttpProxyNoProxy = normalizedPatch.httpProxyNoProxy.trim();
    normalizedPatch.httpProxyNoProxy =
      trimmedHttpProxyNoProxy.length > 0 ? trimmedHttpProxyNoProxy : undefined;
  }

  if (
    "httpProxyCaCertPath" in normalizedPatch &&
    typeof normalizedPatch.httpProxyCaCertPath === "string"
  ) {
    // The custom CA must come from an explicit path on the settings page; old values ​​are deleted when clearing the input.
    // Otherwise, the agent will continue to inject NODE_EXTRA_CA_CERTS after restarting.
    const trimmedHttpProxyCaCertPath = normalizedPatch.httpProxyCaCertPath.trim();
    normalizedPatch.httpProxyCaCertPath =
      trimmedHttpProxyCaCertPath.length > 0 ? trimmedHttpProxyCaCertPath : undefined;
  }

  if (
    "pixcodeEndpointOrigin" in normalizedPatch &&
    typeof normalizedPatch.pixcodeEndpointOrigin === "string"
  ) {
    // Non-production endpoint override needs to support Reset clearing; when RPC/JSON is unstable to undefined, you can use an empty string to return to the default production domain.
    const trimmedPixCodeEndpointOrigin = normalizedPatch.pixcodeEndpointOrigin.trim();
    normalizedPatch.pixcodeEndpointOrigin =
      trimmedPixCodeEndpointOrigin.length > 0 ? trimmedPixCodeEndpointOrigin : undefined;
  }

  if (
    "providerFamilyDomain" in normalizedPatch &&
    typeof normalizedPatch.providerFamilyDomain === "string"
  ) {
    // When exiting/unbinding the current provider family, you need to clear the running domain.
    // RPC transmission will swallow undefined. Here, the empty string is normalized to undefined to prevent the old selection from continuing to affect the registry filtering.
    const trimmedProviderFamilyDomain = normalizedPatch.providerFamilyDomain.trim();
    normalizedPatch.providerFamilyDomain =
      trimmedProviderFamilyDomain.length > 0 ? normalizedPatch.providerFamilyDomain : undefined;
  }

  if (
    "dynamicWorkflowMode" in normalizedPatch &&
    (normalizedPatch.dynamicWorkflowMode as string | undefined) === ""
  ) {
    // docs/dynamic-workflow/launch.md "The user's choice": Selecting back the mode provided by the server is equivalent to deleting the selection.
    // The installation can continue to follow the server rollover. RPC will swallow undefined, here the empty string sentinel is normalized and deleted.
    normalizedPatch.dynamicWorkflowMode = undefined;
  }

  return normalizedPatch;
}
