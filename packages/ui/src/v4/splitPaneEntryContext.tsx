// Availability switch for dragging sidebar session items (drag onto items to move tasks). On mobile phones with /remote web-remote is not enabled.
// Starting from 2026-10-16, the "Open in Split Screen/Drag to Conversation Split Screen" entrance has been offline, and only the drag gate remains here;
// Use context instead of layer-by-layer props: the session item drag source is shared by multiple sidebar Sections, and the determination source converges at WorkspaceShellLayout.
import { createContext, useContext, useMemo, type ReactNode } from "react";

interface V4SplitPaneEntryContextValue {
  readonly enabled: boolean;
}

const V4SplitPaneEntryContext = createContext<V4SplitPaneEntryContextValue>({ enabled: false });

export function V4SplitPaneEntryProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const value = useMemo<V4SplitPaneEntryContextValue>(() => ({ enabled }), [enabled]);
  return (
    <V4SplitPaneEntryContext.Provider value={value}>{children}</V4SplitPaneEntryContext.Provider>
  );
}

export function useV4SplitPaneEntry(): V4SplitPaneEntryContextValue {
  return useContext(V4SplitPaneEntryContext);
}
