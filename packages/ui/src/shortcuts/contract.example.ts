/**
 * Standard usage of shortcuts: The consumer only recognizes the command ID, key matching is handed over to the kernel, and the effective table comes from useEffectiveShortcutBindings.
 */
import type { ShortcutCommandId } from "@pixcode/shared";
import { isShortcutEventNoise, matchesShortcutBinding } from "./bindings.js";
import type { EffectiveShortcutBindings } from "./contract.js";

export function exampleMatchesCommand(
  event: KeyboardEvent,
  effective: EffectiveShortcutBindings,
  commandId: ShortcutCommandId,
): boolean {
  // Does not respond when the active table is empty (cleared by the user, or the default key gives way to an explicit binding by the user).
  if (isShortcutEventNoise(event)) return false;
  return (effective[commandId] ?? []).some((binding) => matchesShortcutBinding(event, binding));
}
