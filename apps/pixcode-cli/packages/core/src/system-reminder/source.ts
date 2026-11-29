export type SystemReminderDeliveryChannel =
  | "current_turn"
  | "tool_result"
  | "history_continuity"
  | "mid_turn_event"
  | "real_user";

export type SystemReminderLifecycle =
  | "per_current_turn"
  | "runtime_local"
  | "tool_result"
  | "resume_history"
  | "mid_turn_event"
  | "real_user";

export type SystemReminderProviderVisibility = "provider_visible" | "provider_hidden";

export const SYSTEM_REMINDER_PERSISTED_SOURCES = [
  "context_prefix",
  "session_context",
  "environment",
  "model",
  "output_style_instructions",
  "language",
  "date",
  "skills_listing",
  "gen_ui_state",
  "tool_search_announcement",
  "agent_listing_delta",
  "todo_reminder",
  "silent_turn_reminder",
  "total_tokens_reminder",
  "read_truncation_notice",
  "tool_hook_context",
  "hook_context",
  "task_status",
  "tool_result_warning",
  "resume_referenced_session_context",
  "compact_file_reference",
  "plan_file_reference",
  "resume_goal_state",
  "goal_state_change",
  "plugin_reference",
  "bot_topic_context",
  "target_continuation",
  "goal_completion_verification",
  "rewind_notice",
  "conversation_fork",
  "selection_side_chat",
  "queued_system_notification",
] as const;

export const SYSTEM_REMINDER_PER_REQUEST_SOURCES = [
  "incoming_message",
  "memory_update",
  "relevant_memory",
  "runtime_mode",
  "plan_mode_exit",
  "output_style",
  "referenced_session_context",
  "model_anomaly",
  "prompt_attachment",
  "diagnostics",
] as const;

export type SystemReminderPersistedSource = (typeof SYSTEM_REMINDER_PERSISTED_SOURCES)[number];
export type SystemReminderPerRequestSource = (typeof SYSTEM_REMINDER_PER_REQUEST_SOURCES)[number];

export type SystemReminderSource = SystemReminderPersistedSource | SystemReminderPerRequestSource;

export interface SystemReminderSourceDescriptor {
  source: SystemReminderSource;
  channel: SystemReminderDeliveryChannel;
  lifecycle: SystemReminderLifecycle;
  isMeta: boolean;
  providerVisibility: SystemReminderProviderVisibility;
  evidenceLabel: string;
}

type DescriptorShape = Omit<SystemReminderSourceDescriptor, "source">;

const SYSTEM_REMINDER_TAG_PATTERN = /<\/?system-reminder\b/i;
const SYSTEM_REMINDER_NESTED_TAG_PATTERN = /<\/?system-reminder\b/gi;
const NON_MID_CONVERSATION_SYSTEM_SOURCES = new Set<SystemReminderSource>([
  // The page status is untrusted data and must be kept in the untrusted package on the user side and cannot be upgraded to system.
  // It is derived after the projection sorting is completed and cannot be merged with MCS; here is a defensive registration, and the order is guaranteed by the derivation step.
  "gen_ui_state",
  "session_context",
  "context_prefix",
  // Fork and auxiliary dialogue boundaries must be placed before the new question; using MCS will be moved after the question, changing the context order.
  "conversation_fork",
  "selection_side_chat",
  "target_continuation",
  "tool_result_warning",
  "goal_completion_verification",
  // The file text (call instructions and results) returned by compaction will remain on the user side under the MCS switch; the reference prompt for excessively large files is
  // compact_file_reference still goes to MCS with the rest of the compaction accessories.
  // Reason for repair: The text was once combined into one file as attachments such as the system and Agent lists. The position and form of the supplement seen by the model were different from the results of reading the file.
  "resume_referenced_session_context",
]);

const SYSTEM_REMINDER_DESCRIPTORS: Record<SystemReminderSource, DescriptorShape> = {
  gen_ui_state: descriptor("current_turn", "resume_history", true, "sr.gen_ui_state"),
  tool_search_announcement: descriptor(
    "current_turn",
    "resume_history",
    true,
    "sr.tool_search_announcement",
  ),
  session_context: descriptor("current_turn", "resume_history", true, "sr.session_context"),
  environment: descriptor("current_turn", "resume_history", true, "sr.environment"),
  model: descriptor("current_turn", "resume_history", true, "sr.model"),
  // Output style directive: declare once when the content changes, declare a reset when cleared; press the latest restatement after compaction.
  output_style_instructions: descriptor(
    "current_turn",
    "resume_history",
    true,
    "sr.output_style_instructions",
  ),
  // Reply language: Declared once when the host's reply language setting changes; after compaction, press the latest restatement (docs/i18n/agent-reply-language.md).
  language: descriptor("current_turn", "resume_history", true, "sr.language"),
  date: descriptor("current_turn", "resume_history", true, "sr.date"),
  agent_listing_delta: descriptor("current_turn", "resume_history", true, "sr.agent_listing_delta"),
  incoming_message: descriptor("mid_turn_event", "mid_turn_event", true, "sr.incoming_message"),
  bot_topic_context: descriptor(
    "history_continuity",
    "resume_history",
    true,
    "sr.bot_topic_context",
  ),
  context_prefix: descriptor("current_turn", "resume_history", true, "sr.context_prefix"),
  skills_listing: descriptor("current_turn", "resume_history", true, "sr.skills_listing"),
  // Additional context for life cycle Hooks (SessionStart/UserPromptSubmit/Stop): write the library first and then enter the history, and cold restore the original playback.
  // Reason for repair: Only memory was written before, but it was lost after cold recovery. The provider request prefix changed and the cache became invalid.
  hook_context: descriptor("current_turn", "resume_history", true, "sr.hook_context"),
  memory_update: descriptor("current_turn", "per_current_turn", true, "sr.memory_update"),
  relevant_memory: descriptor("current_turn", "per_current_turn", true, "sr.relevant_memory"),
  runtime_mode: descriptor("current_turn", "per_current_turn", true, "sr.runtime_mode"),
  plan_mode_exit: descriptor("current_turn", "runtime_local", true, "sr.plan_mode_exit"),
  output_style: descriptor("current_turn", "per_current_turn", true, "sr.output_style"),
  referenced_session_context: descriptor(
    "current_turn",
    "per_current_turn",
    true,
    "sr.referenced_session_context",
  ),
  // Plugin dialogue reference: Press when the wheel is generated
  // model-only synthetic notice is solidified, and will only be appended and not rewritten in the future; cold recovery is rebuilt according to the original text to maintain the cache prefix.
  plugin_reference: descriptor("current_turn", "per_current_turn", true, "sr.plugin_reference"),
  todo_reminder: descriptor("current_turn", "per_current_turn", true, "sr.todo_reminder"),
  silent_turn_reminder: descriptor(
    "current_turn",
    "resume_history",
    true,
    "sr.silent_turn_reminder",
  ),
  // Token budget countdown: write to the library during collection and then submit, subsequent requests will only be appended; cold recovery will be played back according to the original text.
  total_tokens_reminder: descriptor(
    "current_turn",
    "resume_history",
    true,
    "sr.total_tokens_reminder",
  ),
  // Read partial view tip: Immediately after the tool result of the batch, it is projected like other attachments after the tool batch.
  read_truncation_notice: descriptor(
    "current_turn",
    "resume_history",
    true,
    "sr.read_truncation_notice",
  ),
  // Additional context of the tool Hook: the same batch of channels as the Read partial view prompt, ranked after this batch of tool results and before the prompt.
  tool_hook_context: descriptor("current_turn", "resume_history", true, "sr.tool_hook_context"),
  task_status: descriptor("mid_turn_event", "mid_turn_event", true, "sr.task_status"),
  // It is only used for inline warnings in tool result content such as Read, and is not persisted as synthetic user notices.
  tool_result_warning: descriptor("tool_result", "tool_result", true, "sr.tool_result_warning"),
  // compaction attachments (file recovery, reference prompts for oversized files, plan files) participate in bubbling like runtime_mode/environment/model.
  // The order of generation is maintained between attachments; under MCS, except for the text of file recovery, the same system is synthesized (see NON_MID_CONVERSATION_SYSTEM_SOURCES for the text).
  // Reason for repair: when both are history_continuity, no bubbling occurs, and file recovery remains on the user side;
  // Bubbling runtime_mode/environment/model will override them, and the compaction attachment order will be different from the build order.
  resume_referenced_session_context: descriptor(
    "current_turn",
    "resume_history",
    true,
    "sr.resume_referenced_session_context",
  ),
  compact_file_reference: descriptor(
    "current_turn",
    "resume_history",
    true,
    "sr.compact_file_reference",
  ),
  plan_file_reference: descriptor("current_turn", "resume_history", true, "sr.plan_file_reference"),
  resume_goal_state: descriptor(
    "history_continuity",
    "resume_history",
    true,
    "sr.resume_goal_state",
  ),
  goal_state_change: descriptor("mid_turn_event", "mid_turn_event", true, "sr.goal_state_change"),
  target_continuation: descriptor("real_user", "real_user", false, "sr.target_continuation"),
  goal_completion_verification: descriptor(
    "tool_result",
    "tool_result",
    true,
    "sr.goal_completion_verification",
  ),
  model_anomaly: descriptor("mid_turn_event", "mid_turn_event", true, "sr.model_anomaly"),
  rewind_notice: descriptor("history_continuity", "resume_history", true, "sr.rewind_notice"),
  conversation_fork: descriptor(
    "history_continuity",
    "resume_history",
    true,
    "sr.conversation_fork",
  ),
  selection_side_chat: descriptor(
    "history_continuity",
    "resume_history",
    true,
    "sr.selection_side_chat",
  ),
  prompt_attachment: descriptor("current_turn", "per_current_turn", true, "sr.prompt_attachment"),
  queued_system_notification: descriptor(
    "mid_turn_event",
    "mid_turn_event",
    true,
    "sr.queued_system_notification",
  ),
  diagnostics: descriptor("mid_turn_event", "mid_turn_event", true, "sr.diagnostics"),
  // The fourth batch 4a-0 (2026-09-12): The original plugin_ui_state source has been deleted, and the information provided by the plug-in to the model has been changed to ui/update-model-context.
};

export const SYSTEM_REMINDER_SOURCES = Object.freeze([
  ...SYSTEM_REMINDER_PERSISTED_SOURCES,
  ...SYSTEM_REMINDER_PER_REQUEST_SOURCES,
]);

const MID_CONVERSATION_SYSTEM_SOURCES = new Set<SystemReminderSource>(
  SYSTEM_REMINDER_SOURCES.filter((source) => !NON_MID_CONVERSATION_SYSTEM_SOURCES.has(source)),
);

export function getSystemReminderDescriptor(
  source: SystemReminderSource,
): SystemReminderSourceDescriptor {
  const descriptor = SYSTEM_REMINDER_DESCRIPTORS[source];
  return {
    source,
    ...descriptor,
  };
}

export function isSystemReminderMetaSource(source: SystemReminderSource): boolean {
  return getSystemReminderDescriptor(source).isMeta;
}

export function isMidConversationSystemSource(source: SystemReminderSource): boolean {
  return MID_CONVERSATION_SYSTEM_SOURCES.has(source);
}

export function wrapSystemReminderForSource(
  source: SystemReminderSource,
  body: string | readonly string[],
): string {
  const sourceDescriptor = getSystemReminderDescriptor(source);
  if (sourceDescriptor.providerVisibility !== "provider_visible") {
    throw new Error(`System reminder source ${source} is not provider-visible`);
  }
  return wrapSystemReminder(sanitizeSystemReminderBody(body));
}

export function wrapSystemReminder(body: string | readonly string[]): string {
  const content = typeof body === "string" ? body : body.join("\n");
  if (content.length === 0) {
    throw new Error("System reminder body cannot be empty");
  }
  if (SYSTEM_REMINDER_TAG_PATTERN.test(content)) {
    throw new Error("System reminder body must not include nested system-reminder tags");
  }
  return ["<system-reminder>", content, "</system-reminder>"].join("\n");
}

export function sanitizeSystemReminderBody(body: string | readonly string[]): string {
  return escapeNestedSystemReminderTags(body);
}

function descriptor(
  channel: SystemReminderDeliveryChannel,
  lifecycle: SystemReminderLifecycle,
  isMeta: boolean,
  evidenceLabel: string,
): DescriptorShape {
  return {
    channel,
    lifecycle,
    isMeta,
    providerVisibility: "provider_visible",
    evidenceLabel,
  };
}

function escapeNestedSystemReminderTags(body: string | readonly string[]): string {
  const content = typeof body === "string" ? body : body.join("\n");
  // Consistent with the wrapper's rejection rules, closing tags with whitespace/case variations only neutralize the opening <.
  return content.replace(SYSTEM_REMINDER_NESTED_TAG_PATTERN, (tag) => `&lt;${tag.slice(1)}`);
}
