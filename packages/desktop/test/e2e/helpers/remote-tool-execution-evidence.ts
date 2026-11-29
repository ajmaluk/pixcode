import type { SSHConnectionConfig } from "./ssh-remote-p0.js";

interface ToolExecutionQuery {
  toolCallId?: string;
  sessionId?: string;
  toolName: string;
}

export interface RemoteToolExecutionEvent {
  event: "tool.call.started" | "tool.call.completed";
  toolCallId: string;
  toolName: string;
  sessionId?: string;
}

/** Keep each real event, including repeated executions with the same ID; do not replace the number of executions with the file content or the ID after deduplication. */
export function parseRemoteToolExecutionEvents(
  text: string,
  query: ToolExecutionQuery,
): RemoteToolExecutionEvent[] {
  if (!query.toolCallId && !query.sessionId)
    throw new Error("Tool execution evidence must be scoped to a task or call identity");
  const events: RemoteToolExecutionEvent[] = [];
  for (const line of text.split("\n").filter((line) => line.trim())) {
    const record = JSON.parse(line) as Record<string, unknown>;
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new Error("Remote tool log is not a valid object");
    }
    const context =
      record.context && typeof record.context === "object"
        ? (record.context as Record<string, unknown>)
        : {};
    const toolCallId = record.toolCallId ?? context.toolCallId;
    const sessionId = record.sessionId ?? context.sessionId;
    if (
      (record.event === "tool.call.started" || record.event === "tool.call.completed") &&
      typeof toolCallId === "string" &&
      (!query.toolCallId || toolCallId === query.toolCallId) &&
      (!query.sessionId || sessionId === query.sessionId) &&
      (record.toolName ?? context.toolName) === query.toolName
    ) {
      events.push({
        event: record.event,
        toolCallId,
        toolName: query.toolName,
        ...(typeof sessionId === "string" ? { sessionId } : {}),
      });
    }
  }
  return events;
}

export async function readRemoteToolExecutionEvents(
  config: SSHConnectionConfig,
  query: ToolExecutionQuery,
): Promise<RemoteToolExecutionEvent[]> {
  const { runSSHCommand } = await import("./ssh-remote-p0.js");
  const result = await runSSHCommand(
    config,
    `grep -h -E '"event"[[:space:]]*:[[:space:]]*"tool[.]call[.](started|completed)"' "$HOME/.pixcode/cli/log/"*.jsonl`,
  );
  // grep 1 means there are no execution events; real errors such as unreadable logs cannot be disguised as zero executions.
  if (result.code !== 0 && result.code !== 1) {
    throw new Error(`Could not read the remote tool execution log (exit=${result.code})`);
  }
  return parseRemoteToolExecutionEvents(result.stdout, query);
}
