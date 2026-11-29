import type { PixCodeMessageWithParts } from "./pixcode-protocol-legacy-types.js";
import { textFromPixCodeMessageParts } from "./pixcode-protocol-legacy-types.js";
import type { PixCodeStreamEvent } from "./pixcode-task-types-core.js";
import { subagentResultMetaSchema } from "./pixcode-protocol-v4/workflow-row-meta.js";

export interface PixCodeBackgroundTaskNotificationInfo {
  error?: string;
  outputFile?: string;
  result?: string;
  status?: string;
  summary?: string;
  taskId?: string;
}

const TASK_NOTIFICATION_OPEN = "<task-notification>";
const TASK_NOTIFICATION_CLOSE = "</task-notification>";

export interface PixCodeParsedBackgroundTaskNotification {
  notification: PixCodeBackgroundTaskNotificationInfo;
  toolUseId: string;
}

/**
 * A single message may combine multiple notifications; parse `<task-notification>` blocks one by one, reading only tags inside each block.
 * Fix reason: finding the first match across the whole text reads across blocks — when a failed task lacks `<result>`, it reads
 * the next notification's `<result>` as the failure reason, and subsequent tasks never get terminal states.
 * `originMeta` is the notification turn's originMeta (unvalidated). Terminal state and raw failure text for background Agents
 * come from `subagentResult` inside it when there is only one block (notification body carries no `<error>`).
 * Legacy sessions and merged turns without it read `<status>` / `<error>` inside the block. Never parse summary text: product data must not depend on model-visible prose.
 */
export function parsePixCodeBackgroundTaskNotifications(
  text: string | undefined,
  originMeta?: unknown,
): PixCodeParsedBackgroundTaskNotification[] {
  const trimmed = text?.trim();
  if (!trimmed?.startsWith(TASK_NOTIFICATION_OPEN)) {
    return [];
  }
  const blocks = trimmed
    .split(TASK_NOTIFICATION_OPEN)
    .slice(1)
    .map((block) => block.split(TASK_NOTIFICATION_CLOSE)[0]!);
  const subagentResult =
    blocks.length === 1
      ? subagentResultMetaSchema.safeParse(asPlainRecord(originMeta).subagentResult).data
      : undefined;
  return blocks.flatMap((block) => {
    const toolUseId = readTaskNotificationTag(block, "tool-use-id");
    if (!toolUseId) {
      return [];
    }
    const status = subagentResult?.status ?? readTaskNotificationTag(block, "status");
    return [
      {
        toolUseId,
        notification: {
          error: subagentResult ? subagentResult.error : readTaskNotificationTag(block, "error"),
          outputFile: readTaskNotificationTag(block, "output-file"),
          result: isModelOnlyPartialResult(block, status)
            ? undefined
            : readTaskNotificationTag(block, "result"),
          status,
          summary: readTaskNotificationTag(block, "summary"),
          taskId: readTaskNotificationTag(block, "task-id"),
        },
      },
    ];
  });
}

/**
 * Fix reason (2026-11-09): when a background Agent fails, the notification's `<result>` is an incomplete partial report for model continuation.
 * Merged turns lack structured error, so failure reason fell back to `result`, causing card output and failure hover to show truncated body text
 * instead of the failure reason in summary. Only local agent notifications carry `<note>`; workflow failure notifications do not, and their `<result>` is the run result and is read normally.
 */
function isModelOnlyPartialResult(block: string, status: string | undefined): boolean {
  return status === "failed" && readTaskNotificationTag(block, "note") !== undefined;
}

export function collectPixCodeBackgroundTaskNotificationsByToolUseId(
  messages: readonly PixCodeMessageWithParts[],
): Map<string, PixCodeBackgroundTaskNotificationInfo> {
  const notifications = new Map<string, PixCodeBackgroundTaskNotificationInfo>();
  for (const message of messages) {
    if (message.info.role !== "user") {
      continue;
    }
    for (const parsed of parsePixCodeBackgroundTaskNotifications(
      textFromPixCodeMessageParts(message.parts),
      message.info.metadata?.originMeta,
    )) {
      notifications.set(parsed.toolUseId, parsed.notification);
    }
  }
  return notifications;
}

/**
 * Failure reason displayed in App for failed notifications: prefer structured result or raw `<error>`; when merged turns have neither,
 * use this notification's own `result` / `summary` full text (matching V4 projection) without slicing a reason out of `summary`.
 */
export function pixcodeBackgroundTaskNotificationFailureText(
  notification: PixCodeBackgroundTaskNotificationInfo,
): string | undefined {
  return notification.error ?? notification.result ?? notification.summary;
}

export function pixcodeBackgroundTaskNotificationToolUpdateStatus(
  status: string | undefined,
): Extract<
  Extract<PixCodeStreamEvent, { type: "tool_call_update" }>["status"],
  "completed" | "failed" | "stopped"
> {
  if (status === "failed" || status === "lost") {
    return "failed";
  }
  // Both killed and stopped in task-notification mean stopped; never collapse into completed.
  if (status === "stopped" || status === "killed") {
    return "stopped";
  }
  return "completed";
}

export function attachPixCodeBackgroundTaskNotificationToRaw(
  raw: unknown,
  notification: PixCodeBackgroundTaskNotificationInfo | undefined,
): unknown {
  if (!notification) {
    return raw;
  }
  const record = asPlainRecord(raw);
  const meta = asPlainRecord(record._meta);
  const pixcode = asPlainRecord(meta.pixcode);
  return {
    ...record,
    _meta: {
      ...meta,
      pixcode: {
        ...pixcode,
        taskNotification: notification,
      },
    },
  };
}

function readTaskNotificationTag(text: string, tag: string): string | undefined {
  const match = text.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "u"));
  const value = match?.[1]?.trim();
  return value ? decodeTaskNotificationXmlText(value) : undefined;
}

function decodeTaskNotificationXmlText(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function asPlainRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
