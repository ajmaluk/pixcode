import { useCallback, useEffect, useState } from "react";
import { recordShortcutBinding } from "@/shortcuts/bindings.js";

export interface ShortcutKeySearch {
  /** Armed state: Wait for the user to press the key combination. */
  armed: boolean;
  /** Captured combination (null = no key filtering enabled). Keyboard exclusive suppression is managed by the armed aggregate in the settings page. */
  binding: string | null;
  /** Switch to armed state. The caller needs to cancel inline recording before activating it (mutually exclusive, see ShortcutSettingsSection). */
  toggle: () => void;
  /** Exit armed state (retains filtering of captured combinations). */
  disarm: () => void;
  /** Clear captured combinations (filter back to plain text). */
  clear: () => void;
}

/**
 * "Search by key combination" state machine on the settings page (same as VSCode keyboard shortcuts):
 * Escape exits the armed state; Backspace clears the captured combination; the remaining events are captured by the kernel recorder
 * (Including platform normalization), if successful, the armed state will be exited, and the filter will be retained until manually cleared.
 * Keys that are impossible to appear in the command table such as bare letters (recorder invalid) are silently ignored and wait for the next valid combination.
 * The comparison caliber for filtering hits is conflicts.isSamePhysicalBinding (physical equivalent, win's
 * Ctrl+m ≡ CmdOrCtrl+m), the same table is seen by conflict detection.
 */
export function useShortcutKeySearch(): ShortcutKeySearch {
  const [armed, setArmed] = useState(false);
  const [binding, setBinding] = useState<string | null>(null);

  useEffect(() => {
    if (!armed) {
      return;
    }
    function handleKeySearchKeydown(event: KeyboardEvent) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setArmed(false);
        return;
      }
      if (event.key === "Backspace") {
        setBinding(null);
        return;
      }
      const result = recordShortcutBinding(event);
      if (result.kind !== "binding") {
        return;
      }
      setBinding(result.binding);
      setArmed(false);
    }

    window.addEventListener("keydown", handleKeySearchKeydown, true);
    return () => {
      window.removeEventListener("keydown", handleKeySearchKeydown, true);
    };
  }, [armed]);

  const toggle = useCallback(() => setArmed((current) => !current), []);
  const disarm = useCallback(() => setArmed(false), []);
  const clear = useCallback(() => setBinding(null), []);

  return { armed, binding, toggle, disarm, clear };
}
