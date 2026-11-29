/**
 * React bridging of the shortcut key kernel: the only hook outlet for the effective table and display label.
 *
 * The data source is the shared snapshot (setting.json) of useSettings, so the settings page is written → update → refresh
 * Afterwards, all consumers will automatically recalculate; no independent store/broadcast channel will be introduced.
 */
import { useMemo } from "react";
import { type ShortcutCommandId } from "@pixcode/shared";
import { useSettings } from "@/hooks/useSettingService.js";
import { resolveEffectiveShortcutBindings, type EffectiveShortcutBindings } from "./bindings.js";
import { formatShortcutBindingLabel } from "./label.js";

/** Currently effective shortcut key table (default + user override merged read-only view). */
export function useEffectiveShortcutBindings(): EffectiveShortcutBindings {
  const { settings } = useSettings();
  const overrides = settings?.shortcutBindings;
  return useMemo(() => resolveEffectiveShortcutBindings(overrides), [overrides]);
}

/**
 * Command display label: the first binding format of the effective table.
 * Unallocated (covered as an explicit empty array) returns an empty string and does not fall back to the default display - the key position prompted by the tooltip must be the same as the actual one
 * The effect is the same, otherwise the cleared command will still prompt the default key and the key will not respond (an extension of the display side of the empty array semantics).
 * The effective table is constructed based on the complete set of command tables. Only illegal commandId will be missing keys and will also be processed as no key.
 */
export function useShortcutCommandLabel(commandId: ShortcutCommandId): string {
  const effective = useEffectiveShortcutBindings();
  const first = effective[commandId]?.[0] ?? "";
  return first === "" ? "" : formatShortcutBindingLabel(first);
}
