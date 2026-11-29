import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { SettingsSearchId } from "@/settings-search/settingsSearchIndex.js";

export const SettingsSearchTargetContext = createContext<{ id: SettingsSearchId } | null>(null);

export function useSettingsSearchTarget(id: SettingsSearchId | undefined) {
  const target = useContext(SettingsSearchTargetContext);
  const ref = useRef<HTMLDivElement>(null);
  const [expiredTarget, setExpiredTarget] = useState<typeof target>(null);
  const matched = id !== undefined && target?.id === id;
  const highlighted = matched && expiredTarget !== target;
  useEffect(() => {
    if (!matched) return;
    // Partitions may be mounted asynchronously; row consumption targets are set by real-time to avoid scheduled scrolling before the control appears.
    ref.current?.scrollIntoView({ block: "center", behavior: "instant" });
    ref.current?.focus({ preventScroll: true });
    // The navigation target will be retained, and using it to control the background color directly will make the highlight permanent. Only let this reminder expire,
    // Does not clear navigation or focus; rounds are distinguished by target object, and old callbacks do not clear the highlight on subsequent hits.
    const timer = window.setTimeout(() => setExpiredTarget(target), 2000);
    return () => window.clearTimeout(timer);
  }, [matched, target]);
  return { ref, highlighted };
}
