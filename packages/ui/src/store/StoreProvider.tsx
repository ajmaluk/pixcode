/**
 * StoreProvider - initializes Zustand store and provides it through React Context
 *
 * Mount it at the root of the application and connect to broadcastService to achieve cross-window status synchronization.
 */
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useStore } from "zustand";
import type { IBroadcastService } from "@pixcode/services";
import { createPixCodeStore, type PixCodeStore, type PixCodeState } from "./index.js";

// Export the Context for testing to directly inject the constructed store instance (such as cross-window broadcast suppression use cases).
export const StoreContext = createContext<PixCodeStore | null>(null);

export function StoreProvider({
  broadcastService,
  initialIsRestoringOAuthSession = false,
  children,
}: {
  broadcastService: IBroadcastService;
  initialIsRestoringOAuthSession?: boolean;
  children: ReactNode;
}) {
  // Only create the store on the first render to avoid repeated HMR subscriptions
  const storeRef = useRef<PixCodeStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = createPixCodeStore(broadcastService, {
      initialIsRestoringOAuthSession,
    });
  }

  return <StoreContext.Provider value={storeRef.current}>{children}</StoreContext.Provider>;
}

/**
 * Consume Zustand store hook
 *
 * usage:
 *   const theme = usePixCodeStore(s => s.theme);
 *   const setTheme = usePixCodeStore(s => s.setTheme);
 */
export function usePixCodeStore<T>(selector: (state: PixCodeState) => T): T {
  const store = useContext(StoreContext);
  if (!store) {
    throw new Error("usePixCodeStore must be used within a StoreProvider");
  }
  return useStore(store, selector);
}

/**
 * Fault-tolerant version of usePixCodeStore with default values ​​(store coupling stripping package).
 *
 * Usage scenario: The host component (PermissionDialog / various markdown pop-ups, etc.) is responsible for fetching from the store
 * theme/codePreviewSettings, and then inject pure display components through props. These hosts are often used in single tests
 * Directly renderToStaticMarkup without Provider will return defaultValue instead of throwing an error.
 * It is consistent with the constraint that "the display component does not touch the store"; the real application Root must be linked to the StoreProvider and take the real value.
 *
 * Note: Both the selector return value and defaultValue must have stable references, otherwise infinite re-rendering will occur.
 */
export function usePixCodeStoreWithDefault<T>(
  selector: (state: PixCodeState) => T,
  defaultValue: T,
): T {
  const store = useContext(StoreContext);
  const subscribe = useCallback(
    (onStoreChange: () => void) => (store ? store.subscribe(onStoreChange) : () => {}),
    [store],
  );
  const getSnapshot = () => (store ? selector(store.getState()) : defaultValue);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
