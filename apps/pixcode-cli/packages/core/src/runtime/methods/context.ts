import { join } from "node:path";

import { CONTEXT_SOURCE_INSTRUCTIONS_READ_FAILED } from "@pixcode/contracts";
import {
  isFileSystemPortError,
  traceContextToLogContext,
  createContextBuilder,
  createSubagentContextBuilder,
} from "../deps.js";
import type {
  Model,
  ModelToolCall,
  SkillLoadOutcome,
  TraceContext,
  ContextSourceSnapshot,
  ContextBuilder,
  ContextBuilderConfig,
  ContextBuildResult,
} from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { ensureMemoryDirectoryExists } from "../../memory/directory.js";
import {
  formatProjectMemoryIndexContent,
  MEMORY_INDEX_FILE_NAME,
} from "../../memory/index-content.js";
import {
  ACTIVE_PROJECT_MEMORY_RETRIEVAL_BRANCH,
  type ProjectMemoryRetrievalBranch,
} from "../../memory/project-memory-retrieval-branch.js";
import {
  normalizeReadFileStateMtimeMs,
  setReadFileStateEntry,
} from "../../tool/read-file-state.js";
import type { ReadFileStateEntry } from "../../tool/types.js";
import type { ResolvedUserInstructions } from "../../context/types.js";
import { resolveEnabledProjectMemoryRoot } from "../helpers/project-memory.js";
import { shouldUseMidConversationSystem } from "../helpers/runtime-provider-request-messages.js";
import { buildContextHistoryEntries } from "./context-history-entries.js";
import { resolveRuntimeEmbeddedSearchEnabled } from "./embedded-search-branch.js";
import { getContextSourceShellDisplayName } from "./session-shell-environment.js";
import {
  ensureGenUiOutputDirectory,
  resolveGenUiOutputDirectory,
} from "../helpers/gen-ui-output.js";

export { buildContextHistoryEntries };

export async function ensureContextInitialized(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
  model?: Model,
): Promise<void> {
  if (this.contextInitialized) return;

  const shellDisplayName = getContextSourceShellDisplayName(this);
  // The child's snapshot only consists of the configuration passed down by the parent (envInfo, date, command snapshot), and the port is only left for environment detection after cd.
  // Reason for repair: After the child holds the parent port, complete analysis is performed here, and the project root will be searched again and the Project Context will be detected.
  // The child's context builder does not use these results and reads the disk in vain every time it is started.
  const contextSourcePort = this.config.subagentContext ? undefined : this.contextSourcePort;
  const snapshot = contextSourcePort
    ? await contextSourcePort.resolveContextSources(
        {
          workingDirectory: this.workingDirectory,
          currentDate: this.config.currentDate,
          effectiveShellDisplayName: shellDisplayName,
          envInfo: this.config.envInfo,
          userInstructions: this.config.userInstructions
            ? {
                ...this.config.userInstructions,
                workingDirectory:
                  this.config.userInstructions.workingDirectory ?? this.workingDirectory,
              }
            : undefined,
          projectContext: this.config.projectContext,
          trace: traceContext,
        },
        { signal: undefined },
      )
    : this.createConfigOnlyContextSnapshot(this.workingDirectory);

  this.workingDirectory = snapshot.workingDirectory;
  // The workingDirectory will change after Bash cd, but the workspaceRoot still represents the session initial workspace boundary.
  this.workspaceRoot = snapshot.workingDirectory;
  this.contextSourceSnapshot = snapshot;
  this.sessionStartGitPrefetch = true;
  this.startMcpStartup(traceContext);
  this.skillLoadOutcome = await this.discoverSkillsForContext(traceContext);
  this.memoryRoot = await this.loadProjectMemoryRoot(traceContext);
  const memoryIndex = await loadProjectMemoryIndex(
    this,
    this.memoryRoot,
    ACTIVE_PROJECT_MEMORY_RETRIEVAL_BRANCH,
  );
  this.memoryIndexContent = memoryIndex.index?.content;
  // Files that cannot be read are not removed: this round of comparison does not list them as removed, and the model retains declared copies.
  this.unreadableInstructionPaths = new Set(
    unreadableInstructionPaths(this, snapshot, memoryIndex, traceContext),
  );
  await ensureGenUiOutputDirectory(this);
  this.contextBuilder = this.createContextBuilderFromSnapshot(snapshot, this.memoryRoot, {
    memoryIndexContent: this.memoryIndexContent,
    model,
  });
  // Bug root cause: The model creation failure wheel will accept and persist user input before the Context can be initialized for the first time.
  // init will replace the entire memory history, so retain these authoritative running entries first, and then receive the new Context prefix.
  const preContextEntries = [...this.messageHistory.borrowReadOnlyRuntimeEntries()];
  this.initializeMessageHistoryFromContext(this.contextBuilder, traceContext);
  this.messageHistory.addEntries(preContextEntries);
  this.contextInitialized = true;
}

/**
 * The only fact that the skill is available in this session: when the port has a real-time directory, read its current snapshot (only read memory, no IO),
 * Otherwise, use the discovery results when initializing the context (workflow child, test injected port).
 * The result of context initialization also only determines the skill guide in the system prompt, which remains unchanged after the session starts.
 */
export function currentSkillCatalog(runtime: AgentRuntimeInternal): SkillLoadOutcome | undefined {
  return runtime.skillPort?.currentCatalog?.() ?? runtime.skillLoadOutcome;
}

export async function getSkillCatalog(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<SkillLoadOutcome> {
  // Composer had independently scanned the disk, which was inconsistent with the Skills actually available in the Session. Go through runtime first
  // The context initializes the gate and then returns a defensive copy of the same directory as the list announcement and Skill tool.
  await this.ensureContextInitialized(traceContext);
  const outcome = currentSkillCatalog(this) ?? {
    skills: [],
    diagnostics: [],
    totalDiscovered: 0,
  };
  return {
    skills: outcome.skills.map((skill) => ({ ...skill })),
    diagnostics: outcome.diagnostics.map((diagnostic) => ({ ...diagnostic })),
    totalDiscovered: outcome.totalDiscovered,
  };
}

export function createContextBuilderFromSnapshot(
  this: AgentRuntimeInternal,
  snapshot: ContextSourceSnapshot,
  memoryRoot?: string,
  options: { memoryIndexContent?: string; model?: Model; persistEnvInfo?: boolean } = {},
): ContextBuilder {
  const envInfo = snapshot.envInfo;
  // Synchronous preview / config-only fallback will construct unknown envInfo.
  // Such temporary values ​​cannot be written back to config, otherwise the first real context source will treat it as an explicit envInfo.
  // Thereby skipping Node env/git probing.
  if (options.persistEnvInfo !== false) {
    // The execution model belongs to the model step and does not write back to the reusable Context Source.
    this.config.envInfo = envInfo;
  }
  const totalTokensReminder = this.config.totalTokensReminder?.enabled === true;
  if (this.config.subagentContext) {
    return createSubagentContextBuilder({
      agentPrompt: this.config.subagentContext.agentPrompt,
      currentDate: snapshot.currentDate,
      envInfo,
      model: options.model,
      userInstructions: this.config.subagentContext.userInstructions,
      totalTokensReminder,
    });
  }

  const contextConfig: ContextBuilderConfig = {
    workingDirectory: snapshot.workingDirectory,
    additionalDirectories: this.config.additionalDirectories,
    envInfo,
    model: options.model,
    ...(options.model
      ? { midConversationSystem: shouldUseMidConversationSystem(this.config, options.model) }
      : {}),
    presentationSurface: this.config.presentationSurface,
    genUiOutputDirectory: resolveGenUiOutputDirectory(this),
    currentDate: snapshot.currentDate,
    userInstructions: snapshot.userInstructions,
    projectContext: snapshot.projectContext,
    memoryIndexContent: options.memoryIndexContent,
    memoryRoot,
    skills: this.skillLoadOutcome,
    agentProfiles: this.config.subagents?.profiles,
    embeddedSearchEnabled: resolveRuntimeEmbeddedSearchEnabled(this),
    customSystemPrompt: this.config.systemPrompt,
    workflowActor: this.config.workflowActor,
    outputStyle: this.config.outputStyle,
    compact: this.config.compact,
    guidanceToolNames: this.getTools(options.model).map((tool) => tool.name),
    totalTokensReminder,
  };

  return createContextBuilder(contextConfig).setToolRegistry(this.registry);
}

export async function loadProjectMemoryRoot(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<string | undefined> {
  const memoryRoot = resolveEnabledProjectMemoryRoot(this.config, this.workspaceRoot);
  if (!memoryRoot) {
    this.logMemorySkipped(traceContext, "disabled_or_excluded", {
      taskType: this.config.taskType,
    });
    return undefined;
  }
  if (!this.fileSystemPort) {
    this.logMemorySkipped(traceContext, "missing_file_system_port", {
      memoryRoot,
    });
    return undefined;
  }
  await ensureMemoryDirectoryExists(this.fileSystemPort, memoryRoot, traceContext, this.logger);
  return memoryRoot;
}

/** Read the Memory index and write the read status; the path that cannot be read is given to the caller. */
export async function loadProjectMemoryIndex(
  runtime: AgentRuntimeInternal,
  memoryRoot: string | undefined,
  retrievalBranch: ProjectMemoryRetrievalBranch,
): Promise<ProjectMemoryIndexRead> {
  const read = await readProjectMemoryIndex(runtime, memoryRoot, retrievalBranch);
  if (read.index) setReadFileStateEntry(runtime.readFileState, read.index.readFileStateEntry);
  return read;
}

export interface ProjectMemoryIndexRead {
  index?: { content: string; readFileStateEntry: ReadFileStateEntry };
  /** The path of the index file when it exists but cannot be read; not when it does not exist or is empty. */
  unreadablePath?: string;
}

// Memory index "does not exist" error code; other errors cannot be read and are not counted as deleted.
const MISSING_MEMORY_INDEX_ERROR_CODES = new Set(["not_found", "is_directory", "not_file"]);

/** Read the Memory index; the read status record is written by the caller at the appropriate time. */
async function readProjectMemoryIndex(
  runtime: AgentRuntimeInternal,
  memoryRoot: string | undefined,
  retrievalBranch: ProjectMemoryRetrievalBranch,
): Promise<ProjectMemoryIndexRead> {
  if (retrievalBranch !== "default-index") return {};
  const fileSystemPort = runtime.fileSystemPort;
  if (!fileSystemPort || !memoryRoot) return {};
  const indexPath = join(memoryRoot, MEMORY_INDEX_FILE_NAME);
  try {
    const read = await fileSystemPort.readTextFile({ path: indexPath });
    const formattedContent = formatProjectMemoryIndexContent(read.content);
    if (!formattedContent) return {};
    return {
      index: {
        content: read.content,
        readFileStateEntry: {
          content: read.content,
          isPartialView: formattedContent !== read.content,
          limit: undefined,
          mtimeMs: normalizeReadFileStateMtimeMs(read.revision?.mtimeMs),
          offset: undefined,
          path: indexPath,
          readAt: runtime.now(),
          revisionId: read.revision?.id,
          seededFromContext: true,
          sizeBytes: read.sizeBytes,
        },
      },
    };
  } catch (error) {
    // Reason for repair: Reading errors were originally regarded as no index, and errors such as permissions and occupation were declared as MEMORY.md deleted.
    // Only if it does not exist does it count as absence; other errors will be reported to the caller and the declared content will be used.
    if (isFileSystemPortError(error) && MISSING_MEMORY_INDEX_ERROR_CODES.has(error.code)) return {};
    return { unreadablePath: indexPath };
  }
}

/** For the instruction files and Memory index paths that cannot be read in this reading, a warn is recorded for each path. */
function unreadableInstructionPaths(
  runtime: AgentRuntimeInternal,
  sources: Pick<ContextSourceSnapshot, "diagnostics">,
  memoryIndex: ProjectMemoryIndexRead,
  traceContext: TraceContext,
): string[] {
  const paths = [
    ...sources.diagnostics.flatMap((diagnostic) =>
      diagnostic.code === CONTEXT_SOURCE_INSTRUCTIONS_READ_FAILED && diagnostic.path
        ? [diagnostic.path]
        : [],
    ),
    ...(memoryIndex.unreadablePath ? [memoryIndex.unreadablePath] : []),
  ];
  for (const path of paths) {
    runtime.logger?.warn("Instruction file read failed", {
      ...traceContextToLogContext(traceContext),
      event: "context.instructions.read_failed",
      path,
    });
  }
  return paths;
}

export interface InstructionSourcesReread {
  userInstructions: ResolvedUserInstructions | undefined;
  memoryIndex: { content: string; readFileStateEntry: ReadFileStateEntry } | undefined;
  /** Paths that cannot be read but are not held by the runtime; these paths are not deleted after rereading. */
  unreadablePaths: string[];
}

/**
 * At the end of compaction, the instruction file and Memory index are re-read, and the runtime is read-only and does not change.
 * Reason for repair: It turns out that compaction uses the content read when the runtime is started; AGENTS.md / MEMORY.md changed during the session
 * After compacting, the old content is still declared, and the model never sees the new content.
 * If there is no context port (sub-agent), the reading will not be repeated; if the reading fails or the file held by the runtime cannot be read, undefined will be returned.
 * Keep the original content; thrown when cancelled.
 */
export async function rereadInstructionSources(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
  signal?: AbortSignal,
): Promise<InstructionSourcesReread | undefined> {
  const port = runtime.config.subagentContext ? undefined : runtime.contextSourcePort;
  const snapshot = runtime.contextSourceSnapshot;
  if (!port || !snapshot) return undefined;
  const userInstructions = runtime.config.userInstructions;
  try {
    // Passing in the envInfo and projectContext in the snapshot, the port no longer detects the environment and Git.
    const [sources, memoryIndex] = await Promise.all([
      port.resolveContextSources(
        {
          workingDirectory: snapshot.workingDirectory,
          currentDate: snapshot.currentDate,
          envInfo: snapshot.envInfo,
          projectContext: snapshot.projectContext,
          userInstructions: userInstructions
            ? {
                ...userInstructions,
                workingDirectory: userInstructions.workingDirectory ?? snapshot.workingDirectory,
              }
            : undefined,
          trace: traceContext,
        },
        { signal },
      ),
      readProjectMemoryIndex(runtime, runtime.memoryRoot, ACTIVE_PROJECT_MEMORY_RETRIEVAL_BRANCH),
    ]);
    const unreadablePaths = unreadableInstructionPaths(runtime, sources, memoryIndex, traceContext);
    // The file held by the runtime cannot be read: the entire re-read is invalid, the original content is used, and the next read is tried again.
    const held = runtime.latestContextBuildResult?.metaUserAttachments.find(
      (item) => item.source === "context_prefix",
    )?.files;
    if (held?.some((file) => unreadablePaths.includes(file.path))) return undefined;
    return {
      userInstructions: sources.userInstructions,
      memoryIndex: memoryIndex.index,
      unreadablePaths,
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    runtime.logger?.warn("Instruction re-read after compaction failed", {
      ...traceContextToLogContext(traceContext),
      error: error instanceof Error ? error.message : String(error),
      event: "context.instructions.reread_failed",
    });
    return undefined;
  }
}

/**
 * Construct an announcement source based on the reread content, and only use it for announcements of instructions before summary; the runtime will not be changed.
 */
export function buildRereadInstructionContext(
  runtime: AgentRuntimeInternal,
  reread: InstructionSourcesReread,
  model: Model | undefined,
): ContextBuildResult | undefined {
  const snapshot = runtime.contextSourceSnapshot;
  if (!snapshot) return undefined;
  return runtime
    .createContextBuilderFromSnapshot(
      { ...snapshot, userInstructions: reread.userInstructions },
      runtime.memoryRoot,
      { memoryIndexContent: reread.memoryIndex?.content, model, persistEnvInfo: false },
    )
    .build();
}

/**
 * After compaction is submitted, the reread content is adopted: update the context snapshot and Memory index, and rebuild the announcement source according to it.
 * The reason for instruction increment is changed to compaction. The system prefix in the history will not be changed, nor will the working directory, environment, and Git prefetch flags be changed.
 * Reason for repair: It turns out that the reread results are handed over to the runtime before compact is dropped; when compact fails or is canceled, the runtime already holds new content.
 * There is still the old announcement in history, and the next request will announce this change with session_start as the reason.
 */
export function applyRereadInstructionSources(
  runtime: AgentRuntimeInternal,
  reread: InstructionSourcesReread,
  model: Model | undefined,
): void {
  const snapshot = runtime.contextSourceSnapshot;
  if (!snapshot) return;
  runtime.contextSourceSnapshot = { ...snapshot, userInstructions: reread.userInstructions };
  runtime.memoryIndexContent = reread.memoryIndex?.content;
  runtime.unreadableInstructionPaths = new Set(reread.unreadablePaths);
  runtime.contextBuilder = runtime.createContextBuilderFromSnapshot(
    runtime.contextSourceSnapshot,
    runtime.memoryRoot,
    { memoryIndexContent: runtime.memoryIndexContent, model },
  );
  runtime.latestContextBuildResult = runtime.contextBuilder.build();
  runtime.instructionRefreshReason = "compaction";
}

export function logMemorySkipped(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
  reason: string,
  context: Record<string, unknown> = {},
): void {
  this.logger?.debug("Memory read skipped", {
    ...traceContextToLogContext(traceContext),
    event: "memory.read.skipped",
    module: "core.runtime",
    reason,
    status: "completed",
    ...context,
  });
}

export async function discoverSkillsForContext(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<SkillLoadOutcome | undefined> {
  if (!this.skillPort) {
    return undefined;
  }

  try {
    const outcome = await this.skillPort.discoverSkills({
      workingDirectory: this.workingDirectory,
      trace: traceContext,
    });
    this.logger?.debug("Skills discovered", {
      ...traceContextToLogContext(traceContext),
      diagnosticCount: outcome.diagnostics.length,
      module: "core.runtime",
      skillCount: outcome.skills.length,
      totalDiscovered: outcome.totalDiscovered,
    });
    return outcome;
  } catch (error) {
    this.logger?.warn("Skill discovery failed", {
      ...traceContextToLogContext(traceContext),
      error: error instanceof Error ? error.message : String(error),
      module: "core.runtime",
    });
    return {
      skills: [],
      diagnostics: [
        {
          code: "skill_scan_failed",
          severity: "warning",
          message: error instanceof Error ? error.message : String(error),
        },
      ],
      totalDiscovered: 0,
    };
  }
}

export function createConfigOnlyContextSnapshot(
  this: AgentRuntimeInternal,
  workingDirectory: string,
): ContextSourceSnapshot {
  return {
    workingDirectory,
    envInfo: this.config.envInfo ?? {
      cwd: workingDirectory,
      platform: "unknown",
      shell: "unknown",
      osVersion: "unknown",
      nodeVersion: "unknown",
    },
    currentDate: this.config.currentDate,
    projectContext: this.config.projectContext,
    diagnostics: [],
  };
}

export function initializeMessageHistoryFromContext(
  this: AgentRuntimeInternal,
  contextBuilder: ContextBuilder,
  traceContext: TraceContext,
): void {
  const contextResult = contextBuilder.build();
  this.latestContextBuildResult = contextResult;
  this.messageHistory.init(buildContextHistoryEntries(contextResult));

  this.logger?.debug("Context built", {
    ...traceContextToLogContext(traceContext),
    event: "context.built",
    module: "core.runtime",
    sectionCount: contextResult.sections.length,
    status: "completed",
    tokenMethod: "estimated",
    tokenizer: "pixcode.estimateTokens.v1",
    totalChars: contextResult.totalChars,
    totalTokens: contextResult.totalTokens,
    sections: contextResult.sections.map((s) => ({
      name: s.name,
      source: s.source,
      chars: s.chars,
      tokens: s.tokens,
      tokenMethod: "estimated",
      confidence: "medium",
      tokenizer: "pixcode.estimateTokens.v1",
      preview: s.preview,
      content: s.content,
    })),
  });
}

export function extractToolCallsFromResult(
  this: AgentRuntimeInternal,
  result: any,
): ModelToolCall[] {
  const toolCalls: ModelToolCall[] = [];

  // Try different result formats
  const responses = result.responses ?? result.finishReasons ?? [];

  for (const response of responses) {
    if (response.toolCalls && Array.isArray(response.toolCalls)) {
      for (const tc of response.toolCalls) {
        toolCalls.push({
          id: tc.id,
          name: tc.name ?? tc.toolName,
          input: tc.input,
          providerExecuted: tc.providerExecuted,
          blockIndex: tc.blockIndex,
        });
      }
    }
  }

  // Also check for flat tool_calls array
  if (result.toolCalls && Array.isArray(result.toolCalls)) {
    for (const tc of result.toolCalls) {
      if (!toolCalls.find((c) => c.id === tc.id)) {
        toolCalls.push({
          id: tc.id,
          name: tc.name ?? tc.toolName,
          input: tc.input,
          providerExecuted: tc.providerExecuted,
          blockIndex: tc.blockIndex,
        });
      }
    }
  }

  return toolCalls;
}

export function shouldStreamModelText(this: AgentRuntimeInternal): boolean {
  return this.config.modelStreaming === "on";
}
