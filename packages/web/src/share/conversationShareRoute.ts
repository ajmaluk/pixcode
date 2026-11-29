import { parseConversationShareRoute } from "./conversationSharePreviewClient.js";

export function resolveConversationShareCodeFromPath(pathname: string): string | null {
  return parseConversationShareRoute(pathname);
}

/**
 * Both /cn/share (Chinese site) and /share (English site) are share routes.
 * This only checks whether the path belongs to the share page; malformed shapes are left to code parsing to report invalid_contract.
 */
export function isConversationSharePath(pathname: string): boolean {
  return (
    pathname === "/cn/share" ||
    pathname.startsWith("/cn/share/") ||
    pathname === "/share" ||
    pathname.startsWith("/share/")
  );
}

const CONVERSATION_SHARE_MANAGE_PATH_RE = /^\/(cn\/)?share\/manage\/?$/u;

/** Share management page `/share/manage` (English) and `/cn/share/manage` (Chinese); must be matched before share code parsing. */
export function resolveConversationShareManageLocale(pathname: string): "zh-CN" | "en-US" | null {
  const match = CONVERSATION_SHARE_MANAGE_PATH_RE.exec(pathname);
  if (!match) return null;
  return match[1] ? "zh-CN" : "en-US";
}

export function conversationShareManagePath(locale: "zh-CN" | "en-US"): string {
  return locale === "zh-CN" ? "/cn/share/manage" : "/share/manage";
}
