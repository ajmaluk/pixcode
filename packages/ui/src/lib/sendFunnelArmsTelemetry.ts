import type { ArmsCustomEventPayload, IPlatformService } from "@pixcode/shared";
import { logger } from "@/logger.js";

// Composer sends the ARMS outlet of the funnel buried point.
// This group of events only goes to ARMS, not /event/report; the reporter is installed by Root.tsx according to isDesktop.
// Web/Mobile remote control cannot get the reporter, and the entire group is silent.

export const SEND_FUNNEL_ARMS_GROUP = "send_funnel";

export const SEND_FUNNEL_EVENT_INPUT_FOCUS = "send_input_focus";
export const SEND_FUNNEL_EVENT_SEND_CLICK = "send_click";
export const SEND_FUNNEL_EVENT_SEND_RESULT = "send_result";

type ArmsReporter = Pick<IPlatformService, "reportArmsCustomEvent">;

/** Send settled reason code. */
export type SendFunnelReasonCode =
  | "attachment_not_ready"
  | "blocked"
  | "rejected"
  | "stale"
  | "failed"
  | "render_timeout"
  | "transport_error"
  | "provider_not_ready"
  | "composer_error";

let armsReporter: ArmsReporter | null = null;

export function setSendFunnelArmsReporter(reporter: ArmsReporter | null): void {
  armsReporter = reporter;
}

export function clearSendFunnelArmsReporterForTest(): void {
  armsReporter = null;
}

// Reason: ARMS is an observation link, and the main sending link must not be interrupted due to point burying failure.
function emit(payload: ArmsCustomEventPayload): void {
  if (!armsReporter) {
    return;
  }
  try {
    void Promise.resolve(armsReporter.reportArmsCustomEvent(payload)).catch((error) => {
      logger.warn("[send-funnel] ARMS reporting failure", { name: payload.name, error });
    });
  } catch (error) {
    logger.warn("[send-funnel] ARMS reports exception", { name: payload.name, error });
  }
}

/** Session state/draft state, used to distinguish between two types of funnels: "post in existing session" and "first launch of new task". */
export function composerScopeOf(sessionId: string | null | undefined): "session" | "draft" {
  return sessionId ? "session" : "draft";
}

/** Empty sessionId/commandId will not deliver the corresponding property to avoid empty string dimensions on the ARMS side. */
function optionalId(value: string | null | undefined): string | undefined {
  return value ? value : undefined;
}

/** Click the input box (only the user actually focuses, programmatic autofocus is intercepted by the composer side). */
export function reportSendFunnelInputFocus(params: {
  sessionId: string | null;
  focusTime: number;
}): void {
  emit({
    name: SEND_FUNNEL_EVENT_INPUT_FOCUS,
    group: SEND_FUNNEL_ARMS_GROUP,
    value: 1,
    properties: {
      focus_time: params.focusTime,
      composer_scope: composerScopeOf(params.sessionId),
      talk_id: optionalId(params.sessionId),
    },
  });
}

/** Click Send / Enter to submit and pass the gate control. */
export function reportSendFunnelSendClick(params: {
  sessionId: string | null;
  sendClickId: string;
  sendTime: number;
  trigger: "button" | "shortcut";
  extraDetail: Record<string, string>;
}): void {
  emit({
    name: SEND_FUNNEL_EVENT_SEND_CLICK,
    group: SEND_FUNNEL_ARMS_GROUP,
    value: 1,
    properties: {
      ...params.extraDetail,
      send_click_id: params.sendClickId,
      input_send_time: params.sendTime,
      send_trigger: params.trigger,
      composer_scope: composerScopeOf(params.sessionId),
      talk_id: optionalId(params.sessionId),
    },
  });
}

/**
 * Send settled (shared with success and failure). value takes send_cost_ms,
 * Allow ARMS to directly do avg/p50/p95/p99 on the event and split it according to status / reason_code.
 *
 * costMs is **end-to-end** time-consuming: click to send → user messages are displayed in the conversation history.
 * ackCostMs sets aside the "click to send → receive ACK" section separately. The subtraction between the two is the "reflow + rendering" time consumption.
 */
export function reportSendFunnelSendResult(params: {
  sessionId: string | null;
  commandId?: string;
  sendClickId: string;
  status: "success" | "fail";
  ackStatus?: string;
  reasonCode?: SendFunnelReasonCode;
  costMs: number;
  ackCostMs?: number;
  queueConfirmed: boolean;
  extraDetail: Record<string, string>;
}): void {
  const costMs = Math.max(0, Math.round(params.costMs));
  const ackCostMs =
    params.ackCostMs === undefined ? undefined : Math.max(0, Math.round(params.ackCostMs));
  emit({
    name: SEND_FUNNEL_EVENT_SEND_RESULT,
    group: SEND_FUNNEL_ARMS_GROUP,
    value: costMs,
    properties: {
      ...params.extraDetail,
      send_click_id: params.sendClickId,
      status: params.status,
      reason_code: params.reasonCode,
      ack_status: params.ackStatus,
      send_cost_ms: costMs,
      ack_cost_ms: ackCostMs,
      send_queue_confirmed: params.queueConfirmed,
      talk_id: optionalId(params.sessionId),
      message_id: optionalId(params.commandId),
    },
  });
}
