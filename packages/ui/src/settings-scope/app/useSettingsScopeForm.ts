import { useCallback, useState } from "react";
import type { SettingsScopeState } from "@/settings-scope/contract.js";
import { parseRemoteUserScopeKey } from "@/settings-scope/domain/scope.js";

/** Set page form status: only submit forms belonging to the current device to rendering. */
export interface SettingsScopeForm<T> {
  /** The value of the form currently open on the device; null if there is no form. */
  form: T | null;
  /** Open the form with the current device as owner. */
  openForm(value: T): void;
  closeForm(): void;
}

/**
 * The form belongs to the device that opened it (docs/remote/data-sync.md "Scope menu is grouped by device" implementation convention), and is shared by sub-agents and hook pages.
 *
 * The root cause of the bug: showForm/editingAgent of the sub-agent page and viewMode/editingHook of the hook page were originally two states without device ownership.
 * When the device is offline or connected, the form is only hidden (rpcReady=false) and the status is still there; after the user switches the scope to another device on the list page, the old form reappears.
 * Save service that hands the path and contents of the old device to the new device. Hooks are more dangerous: the user hook IDs of each device are numbered from hook-pixcode-user-0.
 * Saving by the old hook ID will overwrite another hook on the new device.
 * Fix: Synthesize a form state with device owner; when rendering, if the owner is not the current device, it will not be rendered and cleared (render-time update, no effect,
 * The old form will not appear on the first submit frame). Owner takes the device level: switch the "user"/unclear project form within the same device, and the same device will still be written back to the original device after it is restored offline.
 */
export function useSettingsScopeForm<T>(
  scope: Pick<SettingsScopeState, "resolution" | "device">,
): SettingsScopeForm<T> {
  const [form, setForm] = useState<{ deviceKey: string; value: T } | null>(null);
  // When the selected item is closed, useSettingsScope first gives a missing frame (device is temporarily remembered as the local machine), and then falls back to fallbackKey;
  // This frame is judged according to the device where the fallback target is located, to avoid mistakenly clearing the form of the same device.
  const deviceKey =
    scope.resolution.status === "missing"
      ? (parseRemoteUserScopeKey(scope.resolution.fallbackKey) ?? "local")
      : scope.device.kind === "local"
        ? "local"
        : scope.device.id;
  if (form && form.deviceKey !== deviceKey) setForm(null);
  const openForm = useCallback((value: T) => setForm({ deviceKey, value }), [deviceKey]);
  const closeForm = useCallback(() => setForm(null), []);
  return { form: form?.deviceKey === deviceKey ? form.value : null, openForm, closeForm };
}
