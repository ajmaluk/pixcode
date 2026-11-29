/**
 * User response result for the permission prompt dialog (docs/monitoring/business-monitoring.md "Permission Prompt Result").
 * Records only desktop user choices in the dialog; responses from hooks, rules, timeouts, and mobile remote control do not pass through here.
 * Emits only enums, counts, and tool identifiers, without feedback text, commands, or paths.
 */
import { redactTelemetryText } from "../telemetryRedaction.js";

export const PERMISSION_PROMPT_RESULT_EVENT = "permission_prompt_result";

/** Stable optionId projected by V4 -> telemetry enum; unknown optionIds are categorized by kind. */
const OPTION_BY_ID: Readonly<Record<string, string>> = {
  allowOnce: "allow_once",
  allowAlways: "allow_project",
  allowSession: "allow_session",
  fullAccess: "allow_full_access",
  allowAndSwitchGuarded: "allow_switch_guarded",
  deny: "deny",
  workflowRefine: "workflow_refine",
};
const OPTION_BY_KIND: Readonly<Record<string, string>> = {
  allowOnce: "allow_once",
  allowAlways: "allow_always_other",
  deny: "deny",
};

const MAX_TOOL_IDENTIFIER_LENGTH = 128;
const TOOL_IDENTIFIER_PATTERN = /^[A-Za-z0-9_.:@-]+$/u;
const MODE_SWITCH_VALUES = new Set(["choose", "fullAccessOnly"]);

/** Same identifier as `agent_step.tool_name` / `tool_call_id`; non-compliant values are discarded as a whole without truncation. */
function safeIdentifier(value: string | undefined, fallback: string): string {
  if (
    !value ||
    value.length > MAX_TOOL_IDENTIFIER_LENGTH ||
    !TOOL_IDENTIFIER_PATTERN.test(value) ||
    redactTelemetryText(value) !== value
  ) {
    return fallback;
  }
  return value;
}

/**
 * Response command ACK: `duplicate` means the same command was redelivered and the choice already took effect; `noop` means the command inbox / gateway had nothing to do and is tracked separately without counting as `accepted`.
 * Note: when the other side (mobile, hook, or timeout) has already closed the interaction, the CLI's `resolveInteraction` still returns `accepted` idempotently
 * (`interaction-background.ts`), which the client cannot distinguish, so such late responses are recorded as `accepted`.
 */
export function resolvePermissionPromptAck(status: string): "accepted" | "noop" | "failed" {
  if (status === "accepted" || status === "duplicate") return "accepted";
  return status === "noop" ? "noop" : "failed";
}

/**
 * Records the timestamp when a dialog first appears in this window by `interactionId` and decides whether a response should be reported. Held at module scope by the caller:
 * timing belongs to the interaction and is not reset on session switches or component remounts.
 * - Marked as answered after an `accepted` ACK: the dialog waits for a snapshot update before disappearing, so double-clicks / rapid clicks during that window resend the response with CLI still returning
 *   `accepted`; do not record another choice or restart timing.
 * - `failed` / `noop` do not count as answered (`noop` comes from an inbox or gateway guard and does not prove delivery), so subsequent responses still report and reuse the original start time.
 * Bounded: oldest entries are evicted when exceeding the limit. Dialogs closed by the other side, hooks, or timeouts are not closed here and rely solely on capacity eviction;
 * do not prune by "missing from current session pending list" because the map is shared across sessions and would clear dialogs still open in sessions the user switched away from.
 */
export function createPermissionPromptShownClock(maxEntries = 256) {
  const shownAt = new Map<string, number>();
  const answered = new Set<string>();
  const trim = (store: {
    size: number;
    keys(): Iterator<string>;
    delete(key: string): boolean;
  }) => {
    if (store.size > maxEntries) store.delete(store.keys().next().value!);
  };
  return {
    markShown(interactionId: string, now: number): void {
      if (shownAt.has(interactionId) || answered.has(interactionId)) return;
      shownAt.set(interactionId, now);
      trim(shownAt);
    },
    /**
     * Called after a response returns: returns whether to report and the timing start; closes the interaction on `accepted`.
     * Already-closed interactions return `report=false`.
     */
    claimReport(
      interactionId: string,
      ackStatus: string,
    ): { report: false } | { report: true; shownAt: number | undefined } {
      if (answered.has(interactionId)) return { report: false };
      const startedAt = shownAt.get(interactionId);
      if (resolvePermissionPromptAck(ackStatus) === "accepted") {
        shownAt.delete(interactionId);
        answered.add(interactionId);
        trim(answered);
      }
      return { report: true, shownAt: startedAt };
    },
  };
}

export function resolvePermissionPromptOption(option: { optionId: string; kind?: string }): string {
  return OPTION_BY_ID[option.optionId] ?? OPTION_BY_KIND[option.kind ?? ""] ?? "other";
}

export function buildPermissionPromptResultTelemetryEvent(input: {
  sessionId: string;
  /** `sourceCommandId` of the turn containing the dialog; empty if unavailable, in which case downstream data can join `agent_step` via `tool_call_id`. */
  messageId?: string;
  toolName: string;
  toolCallId: string;
  option: { optionId: string; kind?: string };
  feedback?: string;
  /** Whether the request came from a subagent (answered in the parent session's dialog). */
  fromSubagent: boolean;
  askMode?: string;
  modeSwitch?: string;
  /** Timestamps (ms, renderer clock) when the dialog first appeared in this window and when the user responded. */
  shownAt?: number;
  respondedAt: number;
  /** ACK status of `resolveInteraction`; pass `"failed"` on transport errors. */
  ackStatus: string;
}): {
  elementName: typeof PERMISSION_PROMPT_RESULT_EVENT;
  eventRegion: "chat";
  eventType: "result";
  eventExtraDetail: Record<string, string>;
  talkId: string;
  messageId?: string;
} {
  const option = resolvePermissionPromptOption(input.option);
  const waitMs =
    typeof input.shownAt === "number" && Number.isFinite(input.shownAt)
      ? String(Math.max(0, Math.round(input.respondedAt - input.shownAt)))
      : "";
  return {
    elementName: PERMISSION_PROMPT_RESULT_EVENT,
    eventRegion: "chat",
    eventType: "result",
    talkId: input.sessionId,
    ...(input.messageId ? { messageId: input.messageId } : {}),
    eventExtraDetail: {
      option,
      // Record only whether a reason was provided; whitespace alone does not count. Feedback is passed to the model only on deny / Refine and ignored on approval.
      has_feedback:
        (option === "deny" || option === "workflow_refine") && input.feedback?.trim() ? "1" : "0",
      tool_name: safeIdentifier(input.toolName, "other"),
      tool_call_id: safeIdentifier(input.toolCallId, ""),
      from_subagent: input.fromSubagent ? "1" : "0",
      ask_mode: safeIdentifier(input.askMode, ""),
      mode_switch: MODE_SWITCH_VALUES.has(input.modeSwitch ?? "") ? input.modeSwitch! : "",
      wait_ms: waitMs,
      ack: resolvePermissionPromptAck(input.ackStatus),
    },
  };
}
