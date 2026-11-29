import type { Locale } from "@pixcode/shared";
import type { McpAppsResourcePermission } from "@pixcode/shared/mcp-apps";
import { PLUGIN_SANDBOX_SCHEME } from "./contract.js";

/**
 * Pure rules for web browser permissions: Electron permission name → standardize four keys, release ruling, confirmation box copy. Zero IO, Electron wired in
 * permissionGate/session. camera / microphone / geolocation requires user confirmation; clipboardWrite is released according to the statement.
 */
export type PluginSandboxPromptedPermission = Exclude<McpAppsResourcePermission, "clipboardWrite">;
export type PluginSandboxPermissionDecision = "allow" | "deny" | "prompt";

const PROMPTED: ReadonlySet<McpAppsResourcePermission> = new Set([
  "camera",
  "microphone",
  "geolocation",
]);
const PLUGIN_HOST_PREFIX = "plugin-";

/**
 * The Electron permission name of the request handler → the required standard permission; returning null means it does not belong to the four keys (will always be rejected).
 * `media` requires both audio and video at the same time; mediaTypes defaults to both (Chromium is conservative when no type is given).
 */
export function resolvePluginSandboxRequestedPermissions(
  permission: string,
  details: { mediaTypes?: readonly string[] } | undefined,
): McpAppsResourcePermission[] | null {
  if (permission === "geolocation") return ["geolocation"];
  if (permission === "clipboard-sanitized-write" || permission === "clipboard-write") {
    return ["clipboardWrite"];
  }
  if (permission !== "media") return null;
  const types = details?.mediaTypes?.length ? details.mediaTypes : ["video", "audio"];
  const result: McpAppsResourcePermission[] = [];
  if (types.includes("video")) result.push("camera");
  if (types.includes("audio")) result.push("microphone");
  return result.length > 0 ? result : null;
}

/** Permission name of check handler (synchronous query, such as permissions.query) + mediaType → standardize permissions. */
export function resolvePluginSandboxCheckedPermission(
  permission: string,
  details: { mediaType?: string } | undefined,
): McpAppsResourcePermission | null {
  if (permission === "media") {
    if (details?.mediaType === "video") return "camera";
    if (details?.mediaType === "audio") return "microphone";
    return null;
  }
  return resolvePluginSandboxRequestedPermissions(permission, undefined)?.[0] ?? null;
}

export function decidePluginSandboxPermission(input: {
  requested: readonly McpAppsResourcePermission[];
  declared: readonly McpAppsResourcePermission[];
  consented: ReadonlySet<McpAppsResourcePermission>;
}): { decision: PluginSandboxPermissionDecision; pending: PluginSandboxPromptedPermission[] } {
  if (input.requested.length === 0) return { decision: "deny", pending: [] };
  if (input.requested.some((permission) => !input.declared.includes(permission))) {
    return { decision: "deny", pending: [] };
  }
  const pending = input.requested.filter(
    (permission): permission is PluginSandboxPromptedPermission =>
      PROMPTED.has(permission) && !input.consented.has(permission),
  );
  return pending.length > 0 ? { decision: "prompt", pending } : { decision: "allow", pending: [] };
}

/** Synchronous query only reports those that can be directly released: press the statement when writing to the clipboard, and the rest must be agreed. */
export function isPluginSandboxPermissionGranted(input: {
  permission: McpAppsResourcePermission;
  declared: readonly McpAppsResourcePermission[];
  consented: ReadonlySet<McpAppsResourcePermission>;
}): boolean {
  if (!input.declared.includes(input.permission)) return false;
  return !PROMPTED.has(input.permission) || input.consented.has(input.permission);
}

/** The frame URL making the request must be `pixcode-sandbox://plugin-<sandboxId>`; shell or other sources return null (reject). */
export function readPluginSandboxIdFromPluginUrl(url: string | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${PLUGIN_SANDBOX_SCHEME}:`) return null;
  if (!parsed.hostname.startsWith(PLUGIN_HOST_PREFIX)) return null;
  const sandboxId = parsed.pathname.startsWith("/instance/")
    ? (parsed.pathname.split("/")[2] ?? "")
    : "";
  return sandboxId.length > 0 ? sandboxId : null;
}

export interface PluginSandboxPermissionDialogText {
  title: string;
  message: string;
  detail: string;
  allowButton: string;
  denyButton: string;
}

const PERMISSION_LABELS: Record<"zh" | "en", Record<PluginSandboxPromptedPermission, string>> = {
  zh: { camera: "Camera", microphone: "Microphone", geolocation: "Location" },
  en: { camera: "camera", microphone: "microphone", geolocation: "location" },
};

export function formatPluginSandboxPermissionDialogText(
  input: { serverName: string; permissions: readonly PluginSandboxPromptedPermission[] },
  locale: Locale,
): PluginSandboxPermissionDialogText {
  if (locale === "zh-CN") {
    const list = input.permissions.map((permission) => PERMISSION_LABELS.zh[permission]).join("、");
    return {
      title: "App permission request",
      message: `The app of "${input.serverName}" requests ${list}`,
      detail:
        "This page runs in the PixCode sandbox. If you allow, apps of this MCP server keep these permissions for this run; you will be asked again after restarting the desktop app.",
      allowButton: "Allow",
      denyButton: "Deny",
    };
  }
  const list = input.permissions.map((permission) => PERMISSION_LABELS.en[permission]).join(", ");
  return {
    title: "App permission request",
    message: `The "${input.serverName}" app wants to use your ${list}`,
    detail:
      "This page runs in the PixCode sandbox. If you allow it, apps from this MCP server can keep using these permissions until PixCode restarts.",
    allowButton: "Allow",
    denyButton: "Deny",
  };
}
