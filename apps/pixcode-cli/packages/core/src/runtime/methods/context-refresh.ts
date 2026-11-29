import { formatLocalIsoDate, type TraceContext } from "@pixcode/contracts";
import { buildCurrentDateSection } from "../../context/sections/current-date.js";
import {
  instructionFileRecord,
  parseLegacyInstructionFiles,
  renderInstructionDelta,
} from "../../context/sections/instruction-files.js";
import type {
  ContextBuildResult,
  ContextMetaUserAttachment,
  InstructionAnnouncement,
  InstructionRefreshReason,
} from "../../context/types.js";
import {
  buildEnvironmentAnnouncement,
  buildGitSystemContextSection,
  buildModelSection,
  environmentSnapshot,
  isEnvInfoGitRepository,
  type EnvironmentSnapshot,
} from "../../context/sections/env-info.js";
import {
  systemReminderAttachmentEntry,
  type RuntimeAttachmentEntry,
} from "../../agent/message-history.js";
import {
  buildDateChangeReminderBody,
  buildLanguageReminderBody,
  buildOutputStyleInstructionsBody,
  LANGUAGE_CLEARED_REMINDER,
  languageOfReminderBody,
  OUTPUT_STYLE_RESET_REMINDER,
} from "../helpers/runtime-reminders.js";
import { querySourceForTask } from "./turn-model-step-usage.js";
import { commitTurnRequestEntries } from "./turn-output-token-continuation.js";
import type { TurnRequestState } from "./turn-loop-state.js";
import { countContextPrefixMessages, traceContextToLogContext } from "../deps.js";
import type { Model, OutputStylePromptConfig } from "../deps.js";
import type { RuntimeMessageEntry } from "../../agent/message-history.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { buildContextHistoryEntries } from "./context-history-entries.js";
import { throwIfTurnAborted } from "../helpers/turn-errors.js";
import { buildProjectionAnchor } from "./projection-anchor.js";
import { persistRuntimeReminderMessage } from "./runtime-reminder-persistence.js";
import { supersedeContextComposition } from "../context-composition/state.js";
import { promptSnapshotFor } from "../helpers/prompt-snapshot.js";
import { resolveGenUiOutputDirectory } from "../helpers/gen-ui-output.js";
import { collectSkillsListingAttachment } from "../../skills/listing.js";
import { currentSkillCatalog } from "./context.js";

export function rebuildContextPrefix(
  runtime: AgentRuntimeInternal,
  options: { model?: Model; turnRequestEntries?: readonly RuntimeMessageEntry[] } = {},
): readonly RuntimeMessageEntry[] {
  // The notification is sent after the microtask (bootstrap tracker merge), by which time the underlying sync rebuild has completed.
  supersedeContextComposition(runtime, "context_prefix");
  if (!runtime.contextBuilder || !runtime.contextInitialized) {
    // Before the first round of context initialization, model/outputStyle changes can only refresh the synchronized preview.
    // Cannot write config-only fallback envInfo to config.envInfo. Otherwise true context source
    // It will be assumed that envInfo has been explicitly provided externally, skipping platform and git detection.
    if (runtime.contextBuilder) {
      runtime.contextBuilder = runtime.createContextBuilderFromSnapshot(
        runtime.createConfigOnlyContextSnapshot(runtime.workingDirectory),
        runtime.memoryRoot,
        {
          memoryIndexContent: runtime.memoryIndexContent,
          model: options.model,
          persistEnvInfo: false,
        },
      );
    }
    return options.turnRequestEntries ?? runtime.messageHistory.borrowReadOnlyRuntimeEntries();
  }

  const contextSnapshot =
    runtime.contextSourceSnapshot ??
    runtime.createConfigOnlyContextSnapshot(runtime.workingDirectory);
  runtime.contextBuilder = runtime.createContextBuilderFromSnapshot(
    contextSnapshot,
    runtime.memoryRoot,
    { memoryIndexContent: runtime.memoryIndexContent, model: options.model },
  );
  const effectiveContextResult = runtime.contextBuilder.build();
  // When the prompt snapshot of the main session is applicable to this model, system uses the bytes recorded by the snapshot, not the rendering results of the current code.
  // Reason for repair: The system was originally rebuilt according to the current code every time. After upgrade or cold recovery, the sent prefix bytes changed and the prompt cache became invalid.
  const snapshot = promptSnapshotFor(runtime, options.model);
  const contextEntries: RuntimeMessageEntry[] = snapshot
    ? snapshot.system.map((message) => ({ message: structuredClone(message) }))
    : buildContextHistoryEntries(effectiveContextResult);
  const canonicalEntries = runtime.messageHistory.borrowReadOnlyRuntimeEntries();
  const canonicalConversationEntries = canonicalEntries.slice(
    countContextPrefixMessages(canonicalEntries),
  );

  runtime.latestContextBuildResult = effectiveContextResult;
  runtime.messageHistory.replaceMessages([...contextEntries, ...canonicalConversationEntries]);

  const turnEntries = options.turnRequestEntries;
  if (!turnEntries) return runtime.messageHistory.borrowReadOnlyRuntimeEntries();
  return [...contextEntries, ...turnEntries.slice(countContextPrefixMessages(turnEntries))];
}

// Enter the environment, model, output style command and reply language in the attachment
// (environment → model → output_style_instructions → language).
// ToolSearch announcements, agent listings, and skills are appended by the turn-loop.
export async function appendRuntimeContextAnnouncements(
  runtime: AgentRuntimeInternal,
  state: TurnRequestState,
  model: Model,
  outputStyle: OutputStylePromptConfig | undefined,
  traceContext: TraceContext,
  signal?: AbortSignal,
): Promise<void> {
  const contextResult = runtime.latestContextBuildResult;
  // The reply language and environment are independent of each other. The pull is issued first and then the environment is read. The waiting of the two overlaps.
  const replyLanguage = readCurrentReplyLanguage(runtime, traceContext, signal);
  const environment = announcesEnvironment(contextResult)
    ? await resolveCurrentEnvironment(
        runtime,
        latestAnnouncedEnvironment(state.entries),
        traceContext,
        signal,
      )
    : undefined;
  const attachments = buildRuntimeContextAnnouncements(runtime, state.entries, {
    contextResult,
    environment,
    model,
    outputStyle,
    replyLanguage: await replyLanguage,
  });
  throwIfTurnAborted(signal);
  await persistAnnouncements(runtime, state, attachments, traceContext);
}

function announcesEnvironment(contextResult: ContextBuildResult | undefined): boolean {
  return contextResult?.sections.some((section) => section.source === "env_info") === true;
}

/**
 * The reply language is only announced to the main thread, and the current settings are read from the Host for each collection (no push, no caching).
 * null means there is no setting; undefined means no reading or reading failure, only this announcement will be skipped and this round will not be affected.
 * The returned promise will not reject (docs/i18n/agent-reply-language.md).
 */
async function readCurrentReplyLanguage(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
  signal?: AbortSignal,
): Promise<string | null | undefined> {
  const read = runtime.readReplyLanguage;
  if (!read || querySourceForTask(runtime.config.taskType) !== "main_turn") return undefined;
  try {
    // await simultaneously catches the synchronous throw and reject of the port.
    return await read({ sessionId: runtime.sessionId, signal, traceContext });
  } catch (error) {
    // Each input attachment is collected and read once, which is of the same order as the message flow: only debug is recorded, and production is not released.
    runtime.logger?.debug("Reply language read skipped", {
      ...traceContextToLogContext(traceContext),
      event: "reply_language.read_skipped",
      module: "core.runtime",
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

/**
 * The pure calculation part of the environment, model, output style command and reply language announcement; the current environment and reply language are read and passed in by the caller first.
 * The input attachment collection (reading the current environment) is shared with the context composition preview (only history or startup snapshot), and both produce the same set of announcements.
 */
export function buildRuntimeContextAnnouncements(
  runtime: AgentRuntimeInternal,
  entries: readonly RuntimeMessageEntry[],
  input: {
    contextResult: ContextBuildResult | undefined;
    environment: EnvironmentSnapshot | undefined;
    model: Model;
    outputStyle: OutputStylePromptConfig | undefined;
    /** Host's reply language setting; null means no setting; not changed by default (no reading, reading failure, context composition preview). */
    replyLanguage?: string | null;
  },
): RuntimeAttachmentEntry[] {
  if (!announcesEnvironment(input.contextResult)) return [];
  const last = lastAnnouncedAttachments(entries);
  const attachments: RuntimeAttachmentEntry[] = [];
  const previous = environmentOf(last.get("environment"))?.snapshot;
  const hasFullBlock = entries.some((entry) => environmentOf(entry)?.full);
  // Environment announcement Gen UI output directory with Desktop segment and session (withDesktopContext, pure calculation, no directory creation):
  // The formal request and the context composition of the preview follow the same rules, and the environment announcement of the preview is consistent with the real first request.
  const environment = input.environment && withDesktopContext(runtime, input.environment);
  const announcement = environment
    ? buildEnvironmentAnnouncement(environment, previous, hasFullBlock)
    : null;
  if (announcement) attachments.push(environmentAttachment(announcement));
  const identity = buildModelSection(input.model)!;
  if (last.get("model")?.content !== identity.content) {
    attachments.push(systemReminderAttachmentEntry("model", identity.content));
  }
  // The output style is only declared to the main thread. Announce again if the content is different from the most recent announcement;
  // When clearing a style, if the last announced style was a certain style, a reset will be announced.
  if (querySourceForTask(runtime.config.taskType) === "main_turn") {
    const previousStyle = last.get("output_style_instructions")?.content;
    const instructions =
      buildOutputStyleInstructionsBody(input.outputStyle) ??
      (previousStyle === undefined ? undefined : OUTPUT_STYLE_RESET_REMINDER);
    if (instructions !== undefined && instructions !== previousStyle) {
      attachments.push(systemReminderAttachmentEntry("output_style_instructions", instructions));
    }
    // The reply language is the same: declare when it is different from the last declaration; when there is no setting (null), if the latest declaration is
    // A certain language is declared to be cleared once. The reading failure is temporary and is not considered to be cleared, otherwise it will be announced again next time the same language is read.
    const previousLanguage = last.get("language")?.content;
    const language = input.replyLanguage
      ? buildLanguageReminderBody(input.replyLanguage)
      : input.replyLanguage === null && previousLanguage !== undefined
        ? LANGUAGE_CLEARED_REMINDER
        : undefined;
    if (language !== undefined && language !== previousLanguage) {
      attachments.push(systemReminderAttachmentEntry("language", language));
    }
  }
  return attachments;
}

/**
 * Current environment without IO: Use the latest announcement in the history (use startup snapshot if not available), and only replace the current cwd and shell.
 * It is used for input attachment collection when the directory has not changed; it is always used for context composition previews (the warehouse properties are not re-detected).
 */
export function baselineCurrentEnvironment(
  runtime: AgentRuntimeInternal,
  previous: EnvironmentSnapshot | undefined,
): EnvironmentSnapshot | undefined {
  const initial = runtime.contextSourceSnapshot?.envInfo ?? runtime.config.envInfo;
  const additionalWorkingDirectories = runtime.config.additionalDirectories ?? [];
  const baseline =
    previous ?? (initial ? environmentSnapshot(initial, additionalWorkingDirectories) : undefined);
  if (!baseline) return undefined;
  return {
    ...baseline,
    cwd: runtime.workingDirectory,
    shell: runtime.config.bashShellSelection?.display.name ?? baseline.shell,
    additionalWorkingDirectories: [...additionalWorkingDirectories],
  };
}

async function resolveCurrentEnvironment(
  runtime: AgentRuntimeInternal,
  previous: EnvironmentSnapshot | undefined,
  trace: TraceContext,
  signal?: AbortSignal,
): Promise<EnvironmentSnapshot | undefined> {
  const initial = runtime.contextSourceSnapshot?.envInfo ?? runtime.config.envInfo;
  const additionalWorkingDirectories = runtime.config.additionalDirectories ?? [];
  const baseline =
    previous ?? (initial ? environmentSnapshot(initial, additionalWorkingDirectories) : undefined);
  if (!baseline) return undefined;
  const cwd = runtime.workingDirectory;
  const shell = runtime.config.bashShellSelection?.display.name;
  const port = runtime.contextSourcePort;
  if (cwd === baseline.cwd || !port) {
    const current = baselineCurrentEnvironment(runtime, previous)!;
    if (!runtime.repositoryRecheckPending || !port) return current;
    // Reason for repair: The history is used when the directory remains unchanged, and the new runtime after cold recovery always reports "whether it is a warehouse" in the storage;
    // After cold recovery after git init in the middle of the session, the environment announcement still writes false. The first announcement of the new runtime is read again, and only whether it is a warehouse is retrieved.
    // The platform, shell, and system version still use history.
    const facts = await port.resolveEnvironment(
      { workingDirectory: cwd, effectiveShellDisplayName: shell, trace },
      { signal },
    );
    throwIfTurnAborted(signal);
    runtime.repositoryRecheckPending = false;
    return { ...current, isGitRepository: isEnvInfoGitRepository(facts) };
  }
  // The warehouse attributes of the new directory must be re-explored, and the frozen envInfo of the starting directory cannot be inherited.
  const facts = await port.resolveEnvironment(
    { workingDirectory: cwd, effectiveShellDisplayName: shell, trace },
    { signal },
  );
  throwIfTurnAborted(signal);
  runtime.repositoryRecheckPending = false;
  // cwd/shell comes from the same read as the fact, and the announcement is self-consistent. Changes during IO are not retried:
  // History is the only baseline, and the next request will be made when comparing the latest announcement with the current state.
  return environmentSnapshot(
    { ...facts, cwd, shell: shell ?? facts.shell },
    additionalWorkingDirectories,
  );
}

/**
 * When the context builder adds the Desktop segment (pixcode_desktop, and not custom system prompt, workflow subagent, subagent),
 * Environment announcements carry the Desktop segment and the session's Gen UI output directory; otherwise, they carry neither.
 * The directory is taken by sessionId (default is the current session); when fork, the child session id is passed, and the environment update (buildChildEnvironmentUpdate) is written to the child session.
 * When forking to another cwd, pass the workspace path of the child session (that is, its cwd), and the directory uses the same key as the child session's own announcement.
 */
function withDesktopContext(
  runtime: AgentRuntimeInternal,
  snapshot: EnvironmentSnapshot,
  sessionId: string = runtime.sessionId,
  workspacePath?: string,
): EnvironmentSnapshot {
  const { visualizationDirectory: _directory, desktopContext: _desktop, ...current } = snapshot;
  if (
    !runtime.latestContextBuildResult?.sections.some(
      (section) => section.source === "desktop_context",
    )
  )
    return current;
  const directory = resolveGenUiOutputDirectory(runtime, sessionId, workspacePath);
  return {
    ...current,
    desktopContext: true,
    ...(directory ? { visualizationDirectory: directory } : {}),
  };
}

/**
 * Fork updates the environment written for the child session: the remaining facts follow previous (the latest announcement in the model view after the child session is restored), and the Desktop segment is the same as
 * The Gen UI directory is retrieved according to the current state of the runtime, and the directory uses the sub-session id; if there is no change, undefined is returned.
 * Reason for repair: It turns out that the entire session is inherited from the parent session, only the directory is changed, and "whether in Desktop" is also copied from the parent session. Fork from Desktop in Terminal
 * When using a session, the update still contains the entire Desktop description, which is inconsistent with the actual running surface of the subsession. Now shares withDesktopContext with normal environment announcements.
 * Reason for repair: The child session changed the cwd when forking to the managed worktree. The original cwd follows the parent session, and the directory is calculated based on the workspace path of the parent session.
 * If the first request of the child session is a new round of notifications, the working directory seen by the model belongs to the parent session, and the files in the parent session directory may be modified using absolute paths.
 * Rather than in the worktree; the generated files are also written to the directory calculated based on the parent session path, not the child session's own directory.
 * Now when childCwd is passed in, cwd takes it and the directory is calculated based on it.
 */
export function buildChildEnvironmentUpdate(
  runtime: AgentRuntimeInternal,
  previous: EnvironmentSnapshot,
  childSessionId: string,
  hasFullBlock: boolean,
  childCwd?: string,
): RuntimeAttachmentEntry | undefined {
  const child = childCwd ? { ...previous, cwd: childCwd } : previous;
  const announcement = buildEnvironmentAnnouncement(
    withDesktopContext(runtime, child, childSessionId, childCwd),
    previous,
    hasFullBlock,
  );
  return announcement ? environmentAttachment(announcement) : undefined;
}

/**
 * Skill list increment: Replays advertised lines for a given history against the current snapshot of the live directory.
 * Input attachment collection is compared with the entire history, and compaction is compared with the reserved segment (otherwise, there will be no skill list in the first request after compaction).
 * The recovered list is not overwritten: lines changed after cold recovery or rewind are appended by the next collection, and the prompt prefix remains byte stable.
 */
export function collectSkillsListing(
  runtime: AgentRuntimeInternal,
  entries: readonly RuntimeMessageEntry[],
  tools: readonly { name: string }[],
): RuntimeAttachmentEntry | undefined {
  return collectSkillsListingAttachment({
    outcome: currentSkillCatalog(runtime),
    entries,
    tools,
    metadataBudget: runtime.config.skillMetadataBudget,
  });
}

export async function appendRuntimeSkillsAnnouncement(
  runtime: AgentRuntimeInternal,
  state: TurnRequestState,
  tools: readonly { name: string }[],
  traceContext: TraceContext,
): Promise<void> {
  const entry = collectSkillsListing(runtime, state.entries, tools);
  await persistAnnouncements(runtime, state, entry ? [entry] : [], traceContext);
}

/**
 * Pre-request announcement: instructions → session_context → date.
 * Runs before each model request and is not affected by skipping rules for input attachments.
 */
export async function appendRequestAnnouncements(
  runtime: AgentRuntimeInternal,
  state: TurnRequestState,
  traceContext: TraceContext,
  signal?: AbortSignal,
): Promise<void> {
  const sessionContext = await resolveSessionContextAnnouncement(
    runtime,
    state.entries,
    "request",
    traceContext,
    signal,
  );
  await persistAnnouncements(
    runtime,
    state,
    buildRequestAnnouncements(runtime, state.entries, sessionContext),
    traceContext,
  );
}

/**
 * Pre-request announcements that need to be announced after deduplication based on a given history.
 * Instruction files (including Memory index) are compared according to announced files, see buildInstructionAnnouncement; reason for increment
 * Get the runtime status (session_start at startup, compaction after compaction submission and reread).
 * compact removes the old announcement and re-advertises it based on the remaining history. The Git session context is read in first by the caller according to the same rules.
 */
export function buildRequestAnnouncements(
  runtime: AgentRuntimeInternal,
  entries: readonly RuntimeMessageEntry[],
  sessionContext?: RuntimeAttachmentEntry,
  contextResult: ContextBuildResult | undefined = runtime.latestContextBuildResult,
): RuntimeAttachmentEntry[] {
  const instructions = buildInstructionAnnouncement(
    currentInstructions(contextResult),
    entries,
    runtime.instructionRefreshReason ?? "session_start",
    runtime.unreadableInstructionPaths,
  );
  return [
    ...(instructions ? [instructions] : []),
    ...buildSessionContextAndDate(runtime, entries, sessionContext),
  ];
}

function buildSessionContextAndDate(
  runtime: AgentRuntimeInternal,
  entries: readonly RuntimeMessageEntry[],
  sessionContext?: RuntimeAttachmentEntry,
): RuntimeAttachmentEntry[] {
  const attachments = sessionContext ? [sessionContext] : [];
  const previousDate = lastAnnouncedAttachments(entries).get("date");
  // The date is always based on the runtime clock: the date of the context snapshot is frozen at the beginning of the session, and after compaction across days
  // When there is no date announcement in the remaining history, it will fall back to announcing the expiration date once.
  const date = formatLocalIsoDate(runtime.now());
  const initialDate = buildCurrentDateSection(date)!.content;
  const changedDate = buildDateChangeReminderBody(date);
  if (previousDate?.content !== initialDate && previousDate?.content !== changedDate) {
    attachments.push(
      systemReminderAttachmentEntry("date", previousDate ? changedDate : initialDate),
    );
  }
  return attachments;
}

/**
 * Compaction is placed before summary in the pre-request announcement: the existing sources of the reserved segment are not repeated, and the date is also judged according to the source.
 * date does not compare content: when the reserved section is an expiration date, if a date change is added before summary,
 * The next request will append an entry based on the old date in the reserved segment, and the same request appears twice.
 * The instruction announcement only recognizes complete blocks: if there is a complete block in the reserved segment, it will not be released, and the content changes will be incremented by the next request; if there is no complete block in the reserved segment
 * (Only increments count as nothing.) Put the complete block, and the content is the instructionSource (the result of compaction rereading, which is not handed over to the runtime before submission).
 * Reason for repair: It turns out that there is an exception in the instruction announcement. When the reserved section has a complete block and the content changes, an increment is placed before summary; the increment falls before the reserved section.
 * The order of the old advertisements in the reserved segment is reversed. The next request uses the old advertisements in the reserved segment as the latest and appends the same increment.
 */
export function buildCompactLeadingAnnouncements(
  runtime: AgentRuntimeInternal,
  keptEntries: readonly RuntimeMessageEntry[],
  sessionContext?: RuntimeAttachmentEntry,
  instructionSource: ContextBuildResult | undefined = runtime.latestContextBuildResult,
): RuntimeAttachmentEntry[] {
  const kept = lastAnnouncedAttachments(keptEntries);
  const current = announcedInstructionFiles(keptEntries)
    ? undefined
    : currentInstructions(instructionSource);
  return [
    ...(current ? [fullInstructionAttachment(current)] : []),
    ...buildSessionContextAndDate(runtime, keptEntries, sessionContext).filter(
      (entry) => !kept.has(entry.metadata.source),
    ),
  ];
}

function currentInstructions(
  result: ContextBuildResult | undefined,
): ContextMetaUserAttachment | undefined {
  return result?.metaUserAttachments.find((item) => item.source === "context_prefix");
}

/**
 * The command announcement (command file and Memory index) is not rewritten after it is issued, and changes are appended with increments at the end.
 * Announced files are only pushed out from history: the last complete announcement, and subsequent increments are applied in order (files cover the same path, removed is deleted).
 * The current file is from the runtime's most recent build (read at startup and after compaction commit). If there is no complete announcement in the history, a complete announcement will be issued;
 * When there are changes or new files, or when the announced files no longer exist, an increment will be added; if they are all the same, they will not be sent.
 * Reason for repair: It turns out that during cold recovery and rewind, the original position of the command announcement in the history is changed to the current content, and the sent prefix byte is changed.
 * If the prompt cache fails, the provider will also fail to verify the thinking signature of the bound prefix.
 */
function buildInstructionAnnouncement(
  current: ContextMetaUserAttachment | undefined,
  entries: readonly RuntimeMessageEntry[],
  reason: InstructionRefreshReason,
  unreadable: ReadonlySet<string> = new Set(),
): RuntimeAttachmentEntry | undefined {
  const announced = announcedInstructionFiles(entries);
  if (!announced) return current ? fullInstructionAttachment(current) : undefined;
  const currentFiles = current?.files ?? [];
  const changed = currentFiles.filter((file) => {
    const previous = announced.get(file.path);
    const record = instructionFileRecord(file);
    return !previous || previous.hash !== record.hash || previous.type !== record.type;
  });
  // Files that cannot be read are not deleted, and the model retains declared copies.
  const removed = [...announced.keys()].filter(
    (path) => !unreadable.has(path) && !currentFiles.some((file) => file.path === path),
  );
  if (changed.length === 0 && removed.length === 0) return undefined;
  return instructionAttachment(renderInstructionDelta(changed, removed, reason), {
    files: changed.map(instructionFileRecord),
    ...(removed.length > 0 ? { removed } : {}),
    reason,
  });
}

function fullInstructionAttachment(current: ContextMetaUserAttachment): RuntimeAttachmentEntry {
  return instructionAttachment(current.content, {
    files: (current.files ?? []).map(instructionFileRecord),
  });
}

function announcedInstructionFiles(
  entries: readonly RuntimeMessageEntry[],
): Map<string, InstructionAnnouncement["files"][number]> | undefined {
  const records = entries.filter(
    (entry): entry is RuntimeAttachmentEntry =>
      entry.kind === "attachment" && entry.metadata.source === "context_prefix",
  );
  const fullIndex = records.findLastIndex((record) => !record.metadata.instructions?.reason);
  if (fullIndex === -1) return undefined;
  const files = new Map<string, InstructionAnnouncement["files"][number]>();
  for (const record of records.slice(fullIndex)) {
    // Old records have no metadata and can only be complete announcements; split the file by title line.
    const announcement = record.metadata.instructions ?? {
      files: parseLegacyInstructionFiles(record.content),
    };
    for (const file of announcement.files) files.set(file.path, file);
    for (const path of announcement.removed ?? []) files.delete(path);
  }
  return files;
}

function instructionAttachment(
  content: string,
  instructions: InstructionAnnouncement,
): RuntimeAttachmentEntry {
  return {
    ...systemReminderAttachmentEntry("context_prefix", content),
    metadata: { source: "context_prefix", instructions },
  };
}

/**
 * compaction restates the environment, model, output style command and response language:
 * If the reserved segment already has a complete environment block or a similar announcement, it will not be repeated; otherwise, the latest announcement before compact will be used.
 * The history is not repeated from time to time, and is filled in by the collection of input attachments for the next request.
 * The last output style announcement is not repeated when reset. compaction does not read the reply language to the Host.
 */
export function restateContextAfterCompact(
  runtime: AgentRuntimeInternal,
  preCompactEntries: readonly RuntimeMessageEntry[],
  keptEntries: readonly RuntimeMessageEntry[],
): RuntimeAttachmentEntry[] {
  return [
    ...(runtime.latestContextBuildResult?.sections.some((section) => section.source === "env_info")
      ? restateEnvironmentAndModel(preCompactEntries, keptEntries)
      : []),
    ...restateLatestAnnouncements(preCompactEntries, keptEntries),
  ];
}

function restateEnvironmentAndModel(
  preCompactEntries: readonly RuntimeMessageEntry[],
  keptEntries: readonly RuntimeMessageEntry[],
): RuntimeAttachmentEntry[] {
  const attachments: RuntimeAttachmentEntry[] = [];
  if (!keptEntries.some((entry) => environmentOf(entry)?.full)) {
    const snapshot = preCompactEntries
      .map(environmentOf)
      .findLast((value) => value !== undefined)?.snapshot;
    const announcement = snapshot ? buildEnvironmentAnnouncement(snapshot, undefined, false) : null;
    if (announcement) attachments.push(environmentAttachment(announcement));
  }
  const latestModel = lastAnnouncedAttachments(preCompactEntries).get("model");
  if (latestModel && !lastAnnouncedAttachments(keptEntries).has("model")) {
    attachments.push(systemReminderAttachmentEntry("model", latestModel.content));
  }
  return attachments;
}

// The restored and cloned entries have been verified with environment metadata during hydrate/clone, and are read directly here.
function environmentOf(entry: RuntimeMessageEntry | undefined) {
  return entry?.kind === "attachment" && entry.metadata.source === "environment"
    ? entry.metadata.environment
    : undefined;
}

/** Snapshot of the most recent environmental announcement in history. */
export function latestAnnouncedEnvironment(entries: readonly RuntimeMessageEntry[]) {
  return environmentOf(lastAnnouncedAttachments(entries).get("environment"))?.snapshot;
}

function environmentAttachment(
  announcement: NonNullable<ReturnType<typeof buildEnvironmentAnnouncement>>,
): RuntimeAttachmentEntry {
  return {
    ...systemReminderAttachmentEntry("environment", announcement.content),
    metadata: { source: "environment", environment: announcement.environment },
  };
}

// Output style command and reply language: When there is no similar announcement in the reserved section, the latest one before compact is repeated in order;
// Not repeated when the most recent was the source's own reset/clear announcement.
const RESTATED_SOURCES = [
  ["output_style_instructions", OUTPUT_STYLE_RESET_REMINDER],
  ["language", LANGUAGE_CLEARED_REMINDER],
] as const;

function restateLatestAnnouncements(
  preCompactEntries: readonly RuntimeMessageEntry[],
  keptEntries: readonly RuntimeMessageEntry[],
): RuntimeAttachmentEntry[] {
  const kept = lastAnnouncedAttachments(keptEntries);
  const previous = lastAnnouncedAttachments(preCompactEntries);
  return RESTATED_SOURCES.flatMap(([source, sentinel]) => {
    const latest = previous.get(source);
    return latest && !kept.has(source) && latest.content !== sentinel
      ? [systemReminderAttachmentEntry(source, latest.content)]
      : [];
  });
}

/** The language of the latest reply language announcement in the history (escaped, used for title generation); undefined when there is no announcement or the last time it was cleared. */
export function latestAnnouncedLanguage(
  entries: readonly RuntimeMessageEntry[],
): string | undefined {
  const latest = lastAnnouncedAttachments(entries).get("language");
  return latest && languageOfReminderBody(latest.content);
}

/**
 * Git session context is determined only once per window (history after session start or compaction), and only history is viewed:
 * If there are existing Git announcements, use them without reading anything (no re-reading when changing directories). There is a date announcement before the request, indicating the first request in this window
 * After the decision was made (the same batch was written to the date after the decision), nothing was read: there was no Git at the time, it was the same after entering the warehouse or continuing after cold recovery.
 * Otherwise, read Git according to the current directory, and it will be announced only if it is a warehouse; it will not be announced if it is not in the warehouse, and the directory will be remembered (whether it is in the warehouse will be searched by the file system.
 * .git determines, always ok). Compaction is a historical decision after compression: if the reserved segment already has a Git announcement, it will be used, otherwise it will be read.
 * Git has just been read when a new session is initialized, and it is only used once for the first judgment (when the directory has not changed); the restored snapshot comes from storage and does not count.
 * The Git read only enters the announcement and does not change the runtime context snapshot.
 * Reason for repair: It turns out that "whether there is a Git segment in the last build result" determines whether to read; the session starts from the non-warehouse directory.
 * Or after compacting the non-warehouse directory once, Git will never be declared again when entering the warehouse. Now after entering the warehouse, start announcing from the next window.
 * Reason for repair (date judgment): There is no Git announcement in the non-warehouse window, and "Decided" was originally only recorded in the runtime memory; after cold recovery
 * The new runtime also reads Git and declares it, which conflicts with "Is a git repository: false" in the environment announcement. Now restore the window with live
 * The same history is used and Git is not read; the new runtime only reports in the environment announcement whether the repository it reads is.
 */
export async function resolveSessionContextAnnouncement(
  runtime: AgentRuntimeInternal,
  entries: readonly RuntimeMessageEntry[],
  occasion: "request" | "compaction",
  trace: TraceContext,
  signal?: AbortSignal,
): Promise<RuntimeAttachmentEntry | undefined> {
  // Subagent with custom system prompt without Git (same as context builder's branch).
  if (runtime.config.subagentContext || runtime.config.systemPrompt?.trim()) return undefined;
  // Prefetching only serves the first judgment, regardless of whether there is Git in the history this time; otherwise the compaction long after will use the old snapshot.
  const prefetched = runtime.sessionStartGitPrefetch === true;
  runtime.sessionStartGitPrefetch = false;
  const last = lastAnnouncedAttachments(entries);
  if (last.has("session_context")) return undefined;
  if (occasion === "request" && last.has("date")) return undefined;
  const directory = runtime.workingDirectory;
  // This runtime has confirmed that it is not a directory in the warehouse and will not be checked in subsequent windows. Reason for repair: Every judgment has to be run when not in the warehouse.
  // git check, on slow file systems it may be possible to wait until the git command times out.
  if (runtime.nonGitDirectories?.has(directory)) return undefined;
  const snapshot = runtime.contextSourceSnapshot;
  const port = runtime.contextSourcePort;
  if (!snapshot || !port) {
    // Without a context port, the session-starting snapshot is the only Git source.
    return startSnapshotSessionContext(runtime);
  }
  if (prefetched && directory === snapshot.workingDirectory) {
    // Reason for repair: It turns out that the initial snapshot cannot distinguish between "definitely not a warehouse" and "not read". When it is empty, it is not remembered, and the second request needs to be checked again.
    // Now it comes from a file system lookup, saying "not a repository" is a sure conclusion, remembering the directory as well.
    if (snapshot.envInfo.isGitRepository === false) rememberNonGitDirectory(runtime, directory);
    return startSnapshotSessionContext(runtime);
  }
  const git = await port.resolveGitContext({ workingDirectory: directory, trace }, { signal });
  throwIfTurnAborted(signal);
  const content = buildGitSystemContextSection({ ...snapshot.envInfo, ...git })?.content;
  if (content) return systemReminderAttachmentEntry("session_context", content);
  if (git.isGitRepository === false) rememberNonGitDirectory(runtime, directory);
  return undefined;
}

/**
 * context constitutes the Git session context for preview: the judgment rules are the same as resolveSessionContextAnnouncement, but no IO,
 * Do not consume sessionStartGitPrefetch, do not remember non-warehouse directories; always take the startup snapshot when you need to read Git.
 */
export function previewSessionContextAnnouncement(
  runtime: AgentRuntimeInternal,
  entries: readonly RuntimeMessageEntry[],
  contextResult: ContextBuildResult | undefined,
): RuntimeAttachmentEntry | undefined {
  if (runtime.config.subagentContext || runtime.config.systemPrompt?.trim()) return undefined;
  const last = lastAnnouncedAttachments(entries);
  if (last.has("session_context") || last.has("date")) return undefined;
  if (runtime.nonGitDirectories?.has(runtime.workingDirectory)) return undefined;
  const content = contextResult?.metaUserAttachments.find(
    (item) => item.source === "session_context",
  )?.content;
  return content ? systemReminderAttachmentEntry("session_context", content) : undefined;
}

function rememberNonGitDirectory(runtime: AgentRuntimeInternal, directory: string): void {
  (runtime.nonGitDirectories ??= new Set()).add(directory);
}

function startSnapshotSessionContext(
  runtime: AgentRuntimeInternal,
): RuntimeAttachmentEntry | undefined {
  const content = runtime.latestContextBuildResult?.metaUserAttachments.find(
    (item) => item.source === "session_context",
  )?.content;
  return content ? systemReminderAttachmentEntry("session_context", content) : undefined;
}

function lastAnnouncedAttachments(
  entries: readonly RuntimeMessageEntry[],
): Map<string, RuntimeAttachmentEntry> {
  const last = new Map<string, RuntimeAttachmentEntry>();
  for (const entry of entries) {
    if (entry.kind === "attachment") last.set(entry.metadata.source, entry);
  }
  return last;
}

export async function persistAnnouncements(
  runtime: AgentRuntimeInternal,
  state: TurnRequestState,
  attachments: readonly RuntimeAttachmentEntry[],
  traceContext: TraceContext,
  model?: Model,
): Promise<void> {
  for (const entry of attachments) {
    // Persistence is declared only if it succeeds; the same history is responsible for recovery, deduplication, and provider projection simultaneously.
    // The same kind of hidden reminder records as ToolSearch announcements and compaction attachments: do not write the top-level source,
    // Older versions of the app verified this field against a closed list, the new value will cause it to reject the entire session.
    // Hiding reminders is not a conversation message and does not move the conversation pointer (compaction covers the boundary, timeline anchor reads it).
    const persisted = await persistRuntimeReminderMessage.call(runtime, entry, traceContext, {
      model,
      anchor: buildProjectionAnchor(traceContext, "synthetic"),
    });
    commitTurnRequestEntries(runtime, state, [persisted]);
  }
}
