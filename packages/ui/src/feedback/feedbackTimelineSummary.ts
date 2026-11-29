import type { FeedbackTicketEvent, FeedbackTicketStatus } from "@pixcode/shared";
import { FEEDBACK_STATUS_MESSAGE_IDS, formatFeedbackStatusLabel } from "@/feedback/feedbackMeta.js";

type MessageFormatter = (descriptor: { id: string }, values?: Record<string, string>) => string;

export function getUserFacingEventSummary(
  event: FeedbackTicketEvent,
  formatMessage?: MessageFormatter,
) {
  const normalizedSummary = event.summary.trim();
  // Bugfix: The backend event summary will be persisted in Chinese, and the historical data will still be revealed after switching to English.
  // Only known system summaries are translated here, and user/operator handwritten content is retained to avoid mistakenly modifying real responses.
  const knownSummary = formatKnownSystemEventSummary(normalizedSummary, formatMessage);
  if (knownSummary) {
    return knownSummary;
  }
  // Bugfix: The user only needs to understand the two processing identities of "Product Manager/R&D" and cannot reveal the specific developer name.
  if (event.type === "assignee_changed" && /^已交由 .+ 跟进$/.test(normalizedSummary)) {
    return formatOptionalMessage(
      formatMessage,
      "feedback.timeline.assignedToDev",
      "Has been handed over to R&D for follow-up",
    );
  }
  return event.summary;
}

function formatKnownSystemEventSummary(summary: string, formatMessage?: MessageFormatter) {
  const directMessageId = getKnownSystemSummaryMessageId(summary);
  if (directMessageId) {
    return formatOptionalMessage(formatMessage, directMessageId, summary);
  }

  const statusChanged = summary.match(/^状态更新为「(.+)」$/);
  if (statusChanged) {
    const status = toKnownFeedbackStatus(statusChanged[1]);
    if (!status) return summary;
    return formatOptionalMessage(
      formatMessage,
      "feedback.timeline.event.statusChanged",
      `Status updated to "${status}"`,
      { status: formatStatusLabel(status, formatMessage) },
    );
  }

  const agentSubmitted = summary.match(/^(.+) 通过 Agent 提交反馈$/);
  if (agentSubmitted) {
    const name = agentSubmitted[1] ?? "";
    return formatOptionalMessage(formatMessage, "feedback.timeline.event.agentSubmitted", summary, {
      name,
    });
  }

  const progressWithStatus = summary.match(/^进度更新（状态→(.+)）：(.+)$/);
  if (progressWithStatus) {
    const status = toKnownFeedbackStatus(progressWithStatus[1]);
    const message = progressWithStatus[2] ?? "";
    if (!status) return formatProgressWithMessage(message, formatMessage);
    return formatOptionalMessage(
      formatMessage,
      "feedback.timeline.event.progressUpdatedWithStatus",
      summary,
      { status: formatStatusLabel(status, formatMessage), message },
    );
  }

  const progressWithMessage = summary.match(/^进度更新：(.+)$/);
  if (progressWithMessage) {
    return formatProgressWithMessage(progressWithMessage[1] ?? "", formatMessage);
  }

  const markedStatus = summary.match(/^标记为「(.+)」：(.+)$/);
  if (markedStatus) {
    const status = toKnownFeedbackStatus(markedStatus[1]);
    const message = markedStatus[2] ?? "";
    if (!status) return summary;
    return formatOptionalMessage(formatMessage, "feedback.timeline.event.markedStatus", summary, {
      status: formatStatusLabel(status, formatMessage),
      message,
    });
  }

  return null;
}

function getKnownSystemSummaryMessageId(summary: string) {
  switch (summary) {
    case "Feedback submitted":
      return "feedback.timeline.event.submitted";
    case "You added information":
      return "feedback.timeline.yourSupplement";
    case "Official reply":
      return "feedback.timeline.officialReply";
    case "Processing progress updates":
      return "feedback.timeline.event.progressUpdated";
    case "processing conclusion":
      return "feedback.timeline.event.conclusion";
    case "The complete log has been uploaded and the feedback is pending evaluation.":
    case "The complete log has been uploaded and the feedback has been submitted.":
      return "feedback.timeline.event.fullLogUploaded";
    default:
      return null;
  }
}

function formatProgressWithMessage(message: string, formatMessage?: MessageFormatter) {
  return formatOptionalMessage(
    formatMessage,
    "feedback.timeline.event.progressUpdatedWithMessage",
    `Progress update: ${message}`,
    { message },
  );
}

function toKnownFeedbackStatus(value: string | undefined): FeedbackTicketStatus | null {
  if (!value) return null;
  return value in FEEDBACK_STATUS_MESSAGE_IDS ? (value as FeedbackTicketStatus) : null;
}

function formatStatusLabel(status: FeedbackTicketStatus, formatMessage?: MessageFormatter) {
  if (!formatMessage) return status;
  return formatFeedbackStatusLabel(status, formatMessage);
}

function formatOptionalMessage(
  formatMessage: MessageFormatter | undefined,
  id: string,
  fallback: string,
  values?: Record<string, string>,
) {
  return formatMessage ? formatMessage({ id }, values) : fallback;
}
