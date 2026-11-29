import { HookEventName, traceContextToLogContext } from "../deps.js";
import type { HookRunResult, Model, TraceContext, TurnState } from "../deps.js";
import type { HookEventName as HookEventNameType } from "@pixcode/contracts";
import type { AgentRuntimeInternal } from "../internal.js";
import {
  isRuntimeAttachmentEntry,
  systemReminderAttachmentEntry,
  type RuntimeAttachmentEntry,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import { buildProjectionAnchor } from "./projection-anchor.js";
import { persistRuntimeReminderMessage } from "./runtime-reminder-persistence.js";

const MAX_STOP_HOOK_CONTINUATIONS = 3;

const EMPTY_HOOK_RESULT: HookRunResult = {
  additionalContexts: [],
};
const HOOK_CONTEXT_MAX_CHARS = 24_000;
const HOOK_PREVIEW_MAX_CHARS = 4_000;

type SessionStartSource = "startup" | "resume" | "fork" | "clear" | "compact";

/**
 * The pending writing slot of the SessionStart result: the session row has not been created when startup is running; resume just opens the session,
 * Writing a library will add one more line each time it is opened. Submit after writing the library in the next round of sessions. Discarded when runtime is released.
 */
const pendingSessionStartContexts = new WeakMap<AgentRuntimeInternal, RuntimeAttachmentEntry>();

export async function runSessionStartHooks(
  this: AgentRuntimeInternal,
  source: SessionStartSource,
  traceContext: TraceContext,
  signal?: AbortSignal,
  model?: Pick<Model, "providerId" | "modelId">,
): Promise<HookRunResult> {
  // compact runs after every compaction; other sources run only once per runtime.
  const oncePerRuntime = source !== "compact";
  if (oncePerRuntime && this.sessionStartHookRan) return EMPTY_HOOK_RESULT;
  await this.workspaceHookAdmission?.activate(source, signal);
  if (oncePerRuntime) this.sessionStartHookRan = true;
  if (!this.hookRunner) return EMPTY_HOOK_RESULT;

  const selectedModel = model ?? this.getSessionModelSelection();
  return this.hookRunner.run(
    {
      agentName: this.config.agentName,
      cwd: this.workingDirectory,
      hookEventName: HookEventName.SessionStart,
      mode: this.getMode(),
      model: selectedModel ? `${selectedModel.providerId}/${selectedModel.modelId}` : undefined,
      sessionId: this.sessionId,
      source,
      timestamp: new Date().toISOString(),
      traceId: traceContext.traceId,
      turnId: traceContext.turnId,
    },
    { matchValue: source, signal },
  );
}

export async function runUserPromptSubmitHooks(
  this: AgentRuntimeInternal,
  prompt: string,
  attachments: TurnState["attachments"] | undefined,
  traceContext: TraceContext,
  signal?: AbortSignal,
): Promise<HookRunResult> {
  if (!this.hookRunner) return EMPTY_HOOK_RESULT;

  return this.hookRunner.run(
    {
      agentName: this.config.agentName,
      attachmentsSummary: summarizeTurnAttachments(attachments),
      cwd: this.workingDirectory,
      hookEventName: HookEventName.UserPromptSubmit,
      mode: this.getMode(),
      prompt,
      sessionId: this.sessionId,
      timestamp: new Date().toISOString(),
      traceId: traceContext.traceId,
      turnId: traceContext.turnId,
    },
    { signal },
  );
}

export async function runStopHooks(
  this: AgentRuntimeInternal,
  response: string,
  toolCallCount: number,
  traceContext: TraceContext,
  signal?: AbortSignal,
  stopHookActive = false,
): Promise<HookRunResult> {
  if (!this.hookRunner) return EMPTY_HOOK_RESULT;
  const responsePreview = truncateForHook(response, HOOK_PREVIEW_MAX_CHARS);

  return this.hookRunner.run(
    {
      agentName: this.config.agentName,
      cwd: this.workingDirectory,
      hookEventName: HookEventName.Stop,
      mode: this.getMode(),
      responsePreview,
      responseText: response,
      sessionId: this.sessionId,
      stopHookActive,
      timestamp: new Date().toISOString(),
      toolCallCount,
      traceId: traceContext.traceId,
      turnId: traceContext.turnId,
    },
    { signal },
  );
}

/** Multiple contexts of life cycle Hook are combined into one `hook_context`; if there is no context, undefined is returned. */
export function buildLifecycleHookContextEntry(
  eventName: HookEventNameType,
  additionalContexts: readonly string[],
): RuntimeAttachmentEntry | undefined {
  if (additionalContexts.length === 0) return undefined;
  return systemReminderAttachmentEntry(
    "hook_context",
    formatLifecycleHookAdditionalContextBody(eventName, additionalContexts),
  );
}

/** The result of SessionStart (startup/resume/fork) is put into the waiting slot; only the latest non-empty result is retained. */
export function stageSessionStartContext(
  runtime: AgentRuntimeInternal,
  additionalContexts: readonly string[],
): void {
  const entry = buildLifecycleHookContextEntry(HookEventName.SessionStart, additionalContexts);
  if (entry) pendingSessionStartContexts.set(runtime, entry);
}

/**
 * Called after the session writes the database and before this round of input: the slot to be written writes the database first and then enters the history.
 * If the text is the same as the latest SessionStart context in the history, it will be discarded. It will not be written to the library and will not be entered into the history.
 * Reason for deduplication: After the resident pool is idle and released, resume will be run every time it is reopened. If the hook with unchanged output is written every time, the context will continue to accumulate.
 * The comparison is performed at the time of submission rather than at the time of temporary storage: the rewind after restarting may cut off the most recent copy, and the history at the time of submission is the history sent to the model in this round.
 */
export async function commitPendingSessionStartContext(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<void> {
  const entry = pendingSessionStartContexts.get(runtime);
  if (!entry) return;
  const duplicate =
    entry.content ===
    latestSessionStartContext(runtime.messageHistory.borrowReadOnlyRuntimeEntries());
  if (!duplicate) {
    const persisted = await persistRuntimeReminderMessage.call(runtime, entry, traceContext, {
      anchor: buildProjectionAnchor(traceContext, "synthetic"),
    });
    runtime.messageHistory.addEntries([persisted]);
  }
  pendingSessionStartContexts.delete(runtime);
  logSessionStartContext(
    runtime,
    traceContext,
    "pending",
    duplicate ? "skipped_duplicate" : "written",
  );
}

/**
 * Use of compaction: Rerun SessionStart with compact after summary generation and before submission (not subject to the restriction of running each runtime only once).
 * The returned entry is the last item of the compaction attachment, submitted at the same time as the boundary and summary, and is included in the post-compression token.
 * It cannot be written separately after submission: an error in that step will treat the submitted compaction as a failure, and the compacted token will not count as it.
 * Only the retained part of the compressed history may contain the SessionStart context, and the text will not be written if it is the same as the latest one.
 * hasContext means that the hook has results (including not writing due to duplication removal), and the caller accordingly discards the slot to be written after the submission is successful.
 */
export async function runCompactSessionStartHooks(
  runtime: AgentRuntimeInternal,
  preservedEntries: readonly RuntimeMessageEntry[],
  traceContext: TraceContext,
  signal?: AbortSignal,
  model?: Pick<Model, "providerId" | "modelId">,
): Promise<{ entry?: RuntimeAttachmentEntry; hasContext: boolean }> {
  const result = await runtime.runSessionStartHooks("compact", traceContext, signal, model);
  const entry = buildLifecycleHookContextEntry(
    HookEventName.SessionStart,
    result.additionalContexts,
  );
  if (!entry) return { hasContext: false };
  const duplicate = entry.content === latestSessionStartContext(preservedEntries);
  // It has not been submitted yet, and included only means that the compaction attachment is included.
  logSessionStartContext(
    runtime,
    traceContext,
    "compact",
    duplicate ? "skipped_duplicate" : "included",
  );
  return duplicate ? { hasContext: true } : { entry, hasContext: true };
}

/** Called when compaction is submitted successfully and compact has results: the unsubmitted startup / resume results are replaced by this result. */
export function discardPendingSessionStartContext(runtime: AgentRuntimeInternal): void {
  pendingSessionStartContexts.delete(runtime);
}

function latestSessionStartContext(entries: readonly RuntimeMessageEntry[]): string | undefined {
  const prefix = lifecycleHookContextPrefix(HookEventName.SessionStart);
  return entries.findLast(
    (entry): entry is RuntimeAttachmentEntry =>
      isRuntimeAttachmentEntry(entry) &&
      entry.metadata.source === "hook_context" &&
      entry.content.startsWith(prefix),
  )?.content;
}

function logSessionStartContext(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
  phase: "pending" | "compact",
  result: "written" | "included" | "skipped_duplicate",
): void {
  // Each session is opened and each compaction can contain at most one entry; when troubleshooting cache invalidation after cold recovery, you need to see whether to write or deduplicate and skip, so use info.
  runtime.logger?.info("SessionStart hook context resolved", {
    ...traceContextToLogContext(traceContext),
    event: "hook.session_start_context.resolved",
    module: "core.runtime",
    phase,
    result,
    status: "completed",
  });
}

export function shouldContinueAfterStopHooks(
  result: HookRunResult,
  continuationCount: number,
): boolean {
  return (
    result.stopShouldContinue === true &&
    result.additionalContexts.length > 0 &&
    continuationCount < MAX_STOP_HOOK_CONTINUATIONS
  );
}

function lifecycleHookContextPrefix(eventName: HookEventNameType): string {
  return `${eventName} hook additional context: `;
}

function formatLifecycleHookAdditionalContextBody(
  eventName: HookEventNameType,
  additionalContexts: readonly string[],
): string {
  const body = additionalContexts.map((context, index) => `#${index + 1}\n${context}`).join("\n\n");
  return truncateForHook(
    [lifecycleHookContextPrefix(eventName), body].join("\n"),
    HOOK_CONTEXT_MAX_CHARS,
  );
}

function summarizeTurnAttachments(
  attachments: TurnState["attachments"] | undefined,
): string | undefined {
  if (!attachments || attachments.length === 0) return undefined;

  return attachments
    .map((attachment, index) => {
      if (attachment.path) return `${index + 1}:${attachment.type}:${attachment.path}`;
      if (attachment.content)
        return `${index + 1}:${attachment.type}:inline:${attachment.content.length} chars`;
      return `${index + 1}:${attachment.type}`;
    })
    .join("\n");
}

function truncateForHook(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}...`;
}
