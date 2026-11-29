import { createContext, useContext } from "react";
import type { OpenExtensionLogs, OpenExtensionView } from "@/extension-slots/contract.js";

// Open the entrance to the extended view tag: provided by the ExtensionViewsProvider of the App layer (it holds the owner callback of the sidebar tag).
export const OpenExtensionViewContext = createContext<OpenExtensionView | null>(null);

export function useOpenExtensionView(): OpenExtensionView | null {
  return useContext(OpenExtensionViewContext);
}

// Open the entrance to the extended log tag (§16.8): provided by the same Provider; null if there is no extended facade.
export const OpenExtensionLogsContext = createContext<OpenExtensionLogs | null>(null);

export function useOpenExtensionLogs(): OpenExtensionLogs | null {
  return useContext(OpenExtensionLogsContext);
}
