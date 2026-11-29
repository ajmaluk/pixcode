import type { AppSettings } from "@pixcode/shared";
import type { InputRouting, SessionConfigState } from "@pixcode/shared/pixcode-protocol-v4";

export function resolveAppFollowupMode(
  settings: AppSettings | null | undefined,
): SessionConfigState["followupMode"] | null {
  if (!settings) return null;
  return settings.pixcodeInteractionBehavior === "guide" ? "guide" : "queue";
}

export function resolveOppositeFollowupDelivery(
  mode: SessionConfigState["followupMode"],
): "startNow" | "queue" {
  // The modifier key sending in queue mode was once interpreted as a guide; "send immediately" is actually the existing preemption semantics of the queue.
  return mode === "guide" ? "queue" : "startNow";
}

export function shouldEnableModifiedEnterSubmit({
  inputRoutingMode,
  isMobileTextInputViewport,
  isWebRemoteControl,
}: {
  inputRoutingMode: InputRouting["mode"];
  isMobileTextInputViewport: boolean;
  isWebRemoteControl: boolean;
}): boolean {
  // Bug reason: The old access control treats draft and general mobile media queries as "mobile terminals", resulting in new tasks on the desktop and
  // Windows narrow window/touch screen devices do not register Ctrl+Enter, and the event eventually falls back to Lexical's default line wrapping.
  // The product boundary is mobile web remote control; desktop continuous links should not be semantically changed by viewport or pointer capabilities.
  return inputRoutingMode !== "reject" && !(isWebRemoteControl && isMobileTextInputViewport);
}

export function shouldReverseFollowupDeliveryForPointer({
  enabled,
  metaKey = false,
  ctrlKey = false,
  isApplePlatform,
}: {
  enabled: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  isApplePlatform?: boolean;
}): boolean {
  return (
    enabled &&
    (isApplePlatform === undefined
      ? metaKey || ctrlKey
      : isPrimaryFollowupModifierPressed({ isApplePlatform, metaKey, ctrlKey }))
  );
}

export function isPrimaryFollowupModifierPressed({
  isApplePlatform,
  metaKey = false,
  ctrlKey = false,
}: {
  isApplePlatform: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
}): boolean {
  return isApplePlatform ? metaKey : ctrlKey;
}

export interface FollowupModifierTooltip {
  delivery: "startNow" | "queue";
  shortcut: string;
  titleId: "chat.followup.sendNow" | "chat.followup.addToQueue";
}

export function resolveFollowupModifierTooltip({
  enabled,
  canSend,
  modifierPressed,
  followupMode,
  isApplePlatform,
}: {
  enabled: boolean;
  canSend: boolean;
  modifierPressed: boolean;
  followupMode: SessionConfigState["followupMode"] | undefined;
  isApplePlatform: boolean;
}): FollowupModifierTooltip | null {
  if (!enabled || !canSend || !modifierPressed || !followupMode) return null;
  const delivery = resolveOppositeFollowupDelivery(followupMode);
  return {
    delivery,
    shortcut: isApplePlatform ? "⌘ + Enter" : "Ctrl + Enter",
    titleId: delivery === "startNow" ? "chat.followup.sendNow" : "chat.followup.addToQueue",
  };
}
