import {
  systemReminderAttachmentEntry,
  type RuntimeAttachmentEntry,
} from "../../agent/message-history.js";
import type { RuntimeTaskSnapshot } from "../../runtime-task/registry.js";

// The terminated agent will still be retrieved within this period; after the expiration, it can only be retrieved by the agentId in the summary.
const ENDED_AGENT_RESTATE_WINDOW_MS = 30_000;
const SHELL_DESCRIPTION_MAX_CHARS = 200;
const SHELL_COMMAND_MAX_CHARS = 500;
const STOPPED_STATUSES = new Set<RuntimeTaskSnapshot["status"]>(["killed", "cancelled", "stopped"]);
// Invisible characters: unpaired surrogate code points, format characters, private area characters, unassigned code points, and Default_Ignorable characters.
const INVISIBLE_CHARS = /[\p{Cs}\p{Cf}\p{Co}\p{Cn}\p{Default_Ignorable_Code_Point}]/gu;

/**
 * Background task status added after compaction: summary is passed in after the caller reads the registry of this runtime once returned.
 * First agent and then Bash, each in the order of registration; see docs/design/v2/rewind-compact.md "Background Task Status" for rules and text.
 * Reason for repair: The task status is not restored after compression. Running tasks that are not written in the summary will be forgotten by the model, and the same task may be started repeatedly.
 */
export function buildCompactTaskStatusEntries(input: {
  tasks: readonly RuntimeTaskSnapshot[];
  branchGeneration: number;
  now: Date;
  /** There is SendMessage tool. */
  canContinueAgent: boolean;
  /** There is a Read or Bash tool that can read the output file. */
  canReadOutputFile: boolean;
}): RuntimeAttachmentEntry[] {
  const current = input.tasks.filter(
    (task) => (task.branchGeneration ?? input.branchGeneration) === input.branchGeneration,
  );
  const agents = current.flatMap((task) => {
    const text = agentStatusText(task, input);
    return text === undefined ? [] : [text];
  });
  const shells = current.flatMap((task) => {
    const text = shellStatusText(task, input.canReadOutputFile);
    return text === undefined ? [] : [text];
  });
  return [...agents, ...shells].map((text) => systemReminderAttachmentEntry("task_status", text));
}

function agentStatusText(
  task: RuntimeTaskSnapshot,
  input: { now: Date; canContinueAgent: boolean },
): string | undefined {
  if (task.type !== "local_agent") return undefined;
  const id = escapeText(task.taskId);
  const description = escapeText(task.description ?? "");
  if (task.status === "running") {
    return [
      `Background agent "${description}" (${id}) is still running.`,
      `Do NOT spawn a duplicate. You will be notified when it completes.${
        input.canContinueAgent
          ? " Send it a message with SendMessage if you need a progress report before then."
          : ""
      }`,
    ].join(" ");
  }
  const completedAt = task.completedAt?.getTime();
  if (
    completedAt === undefined ||
    input.now.getTime() - completedAt >= ENDED_AGENT_RESTATE_WINDOW_MS
  ) {
    return undefined;
  }
  if (STOPPED_STATUSES.has(task.status)) return `Task "${description}" (${id}) was stopped.`;
  return [
    `Task ${id}`,
    "(type: local_agent)",
    `(status: ${escapeText(task.status)})`,
    `(description: ${description})`,
    ...(task.error ? [`Delta: ${escapeText(task.error)}`] : []),
    ...(input.canContinueAgent
      ? ["Send it a message with SendMessage to retrieve its result."]
      : []),
  ].join(" ");
}

function shellStatusText(
  task: RuntimeTaskSnapshot,
  canReadOutputFile: boolean,
): string | undefined {
  if (task.type !== "local_bash" || task.status !== "running" || task.isBackgrounded !== true) {
    return undefined;
  }
  const description = truncate(oneLine(task.description ?? ""), SHELL_DESCRIPTION_MAX_CHARS);
  const command =
    task.command === undefined
      ? ""
      : ` (command, shown on one line: \`${truncate(oneLine(task.command), SHELL_COMMAND_MAX_CHARS)}\`)`;
  return [
    `Background shell ${escapeText(task.taskId)} ("${description}") is still running${command}.`,
    "Do not start it again; to restart it, stop it with TaskStop first.",
    ...(canReadOutputFile && task.outputFile
      ? [`You can read its output at ${escapePath(task.outputFile)}.`]
      : []),
  ].join(" ");
}

// Remove invisible characters and control characters (whitespace control characters \t \n \v \f \r are left to the next step), and replace consecutive whitespace with a space.
// Reason for repair: Zero-width characters, bidirectional control characters, etc. are left in the supplementary text. The commands seen by the model are different from the actual commands, and invisible content may also be hidden.
function oneLine(text: string): string {
  const visible = Array.from(text.replace(INVISIBLE_CHARS, ""))
    .filter((char) => !isControlChar(char) || isWhitespaceControl(char))
    .join("");
  return visible.replace(/\s+/g, " ").trim();
}

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  let kept = text.slice(0, maxChars);
  // Do not halve surrogates into half characters.
  const last = kept.charCodeAt(kept.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
  return `${kept}\u2026 [+${text.length - kept.length} chars]`;
}

function escapeText(text: string): string {
  return escapeControlChars(
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"),
  );
}

function escapePath(path: string): string {
  return escapeControlChars(path.replaceAll("<", "&lt;").replaceAll(">", "&gt;"));
}

// Control characters and U+2028, U+2029 are written as HTML entities.
function escapeControlChars(text: string): string {
  return Array.from(text, (char) =>
    isControlChar(char) || char === "\u2028" || char === "\u2029"
      ? `&#${char.charCodeAt(0)};`
      : char,
  ).join("");
}

// C0 and C1 control characters (U+0000–U+001F, U+007F–U+009F).
function isControlChar(char: string): boolean {
  const code = char.charCodeAt(0);
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
}

function isWhitespaceControl(char: string): boolean {
  const code = char.charCodeAt(0);
  return code >= 0x09 && code <= 0x0d;
}
