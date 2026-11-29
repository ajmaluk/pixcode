/**
 * PixCode session UI state store
 *
 * One tab corresponds to one workspace, so chat-related status must also be saved in buckets by workspace.
 * In this way, when switching tabs, the current task, draft state and initialization state in the input will not interfere with each other.
 */
import { create } from "zustand";
import { shouldExposeE2EStoreBridge } from "@/lib/e2eStoreBridge.js";
import { type PixCodeSessionStoreState } from "./pixcodeSessionStoreTypes.js";
import { getWorkspaceState } from "./pixcodeSessionStoreSelectors.js";
import { createNavigationSlice } from "./pixcodeSessionStoreNavigation.js";
import { createTaskSlice } from "./pixcodeSessionStoreTaskSlice.js";
import { createWorkspaceSlice } from "./pixcodeSessionStoreWorkspaceSlice.js";
import { uiMemoryDiagnosticsRegistry } from "@/lib/memoryDiagnostics.js";

export const usePixCodeSessionStore = create<PixCodeSessionStoreState>()((set, get) => ({
  workspaces: {},
  ...createNavigationSlice(set, get),
  ...createWorkspaceSlice(set),
  ...createTaskSlice(set),
  getWorkspaceState: (workspacePath: string, workspaceIdentity?: string) =>
    getWorkspaceState(get(), workspacePath, workspaceIdentity),
}));

type PixCodeSessionStoreE2EBridge = typeof usePixCodeSessionStore;

declare global {
  interface Window {
    __pixcodeSessionStoreE2E?: PixCodeSessionStoreE2EBridge;
  }
}

if (shouldExposeE2EStoreBridge()) {
  // The E2E diagnostic entry must be opened explicitly by WDIO, and PIXCODE_ENV=test cannot be reused to prevent the product test environment from exposing the variable global store.
  window.__pixcodeSessionStoreE2E = usePixCodeSessionStore;
}

// ────────────────────────────────────────────
// Re-exports: Keep external `from '@/store/pixcodeSessionStore'` import paths continuing to work
// ────────────────────────────────────────────
export * from "./pixcodeSessionStoreTypes.js";
export * from "./pixcodeSessionStoreSelectors.js";
// Re-export navigation types used externally:
export type {
  TaskNavigationHistory,
  TaskNavEntry,
  WorkspaceNavEntry,
} from "@/lib/taskNavigationHistory.js";

// Memory diagnostic counter: All workspace buckets have no deletion path, so logs are dropped first.
uiMemoryDiagnosticsRegistry.register("sessionStore", () => ({
  workspaces: Object.keys(usePixCodeSessionStore.getState().workspaces).length,
}));
