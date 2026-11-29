// ============================================================
// The owner of the session capabilities tag (docs/design/v2/model/session-features-header.md)
// ============================================================
// The label answers "What capabilities have been used in this session?" It only increases but does not decrease: compact, rewind, and cold recovery are not undone. runtime
// sessionFeatures is the only source of truth; management only goes through recordSessionFeature, and outbound requests are handled by the runtime model handle in
// The snapshot is read every time it is called, and the adapter is written as `x-pixcode-session-features`.
//
// The status is placed in the runtime field instead of config: the workflow child actor will expand the entire config of the parent runtime.
// Putting it in config will bring the parent session's tags to the child session.

import {
  CREATE_WORKFLOW_TOOL_NAME,
  CoreErrorType,
  ModelRequestSessionFeature,
  PermissionCapabilityGroup,
  SESSION_ENTRY_SESSION_FEATURES,
  PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY,
  PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY,
  isModelRequestSessionFeature,
  isToolSearchName,
  type MessageWithParts,
  type SessionEntryInfo,
  type SessionId,
  type ToolSearchExecutionContext,
} from "@pixcode/contracts";
import { traceContextToLogContext, type ToolExecutionResult, type TraceContext } from "../deps.js";
import type { ToolEntry } from "../../tool/types.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { WORKFLOW_COMMAND_TEXT_PATTERN } from "../methods/dynamic-workflow-activation.js";

/** The data of session entry; features are in dictionary order. */
export interface SessionFeaturesEntryData {
  features: ModelRequestSessionFeature[];
}

/** Output status when CreateWorkflow successfully starts the background run (success branch of create-workflow handler). */
const CREATE_WORKFLOW_BACKGROUNDED_STATUS = "backgrounded";
/** Kind of CreateWorkflow tool result display (executor/create-workflow-display.ts). */
const CREATE_WORKFLOW_DISPLAY_KIND = "create_workflow";
/**
 * CreateWorkflow failure not counted in workflow_auto_attempt: permission denied (user, hook, rule interception are of the same type at the result level)
 * The tool is not registered (workflow sub-actor, model is used out of the box when grayscale is turned off).
 */
const CREATE_WORKFLOW_NON_ATTEMPT_ERRORS: ReadonlySet<string> = new Set([
  CoreErrorType.PermissionDenied,
  CoreErrorType.ToolNotFound,
]);
/** js tool for node_repl MCP; only the trusted keys in its results are written by node-repl-host. */
const NODE_REPL_TOOL_NAME = "mcp__node_repl__js";

/**
 * Records an ability used during this session. When the label already exists no-op and return false.
 * The memory is updated synchronously, so the first model request issued by the caller must carry it; when the session has been placed, the queue is merged and the entry is written.
 * If the read or write fails, only warn - entry is just a shortcut for cold recovery. If it is missing, restoreSessionFeaturesOnResume will be restored according to history.
 */
export function recordSessionFeature(
  this: AgentRuntimeInternal,
  input: { feature: ModelRequestSessionFeature; traceContext?: TraceContext },
): boolean {
  if (this.sessionFeatures.has(input.feature)) return false;
  this.sessionFeatures.add(input.feature);
  this.logger?.info("Session feature recorded", {
    ...traceContextToLogContext(input.traceContext ?? this.rootTraceContext),
    event: "session_features.recorded",
    feature: input.feature,
    module: "core.runtime",
    sessionId: this.sessionId,
  });
  if (this.sessionPersisted) void scheduleSessionFeaturesEntryWrite(this, input.traceContext);
  return true;
}

/** When the tool results are settled, labels are derived based on the results (only the results are read, and the settlement process is not changed). */
export function recordSessionFeaturesFromToolResults(
  this: AgentRuntimeInternal,
  results: readonly ToolExecutionResult[],
  traceContext?: TraceContext,
): void {
  for (const result of results) {
    const tool = this.registry.get(result.toolName);
    for (const feature of sessionFeaturesFromToolResult(result, tool ?? {})) {
      recordSessionFeature.call(this, { feature, traceContext });
    }
  }
}

/**
 * After the main loop request is prepared, label according to the actual effective mode of ToolSearch (only called by turn-loop; compact, target verification,
 * Memory request is not ready). It is executed before the model is called, so it is included in this request.
 */
export function recordSessionFeatureFromToolSearchExposure(
  this: AgentRuntimeInternal,
  exposure: Pick<ToolSearchExecutionContext, "enabled" | "mode">,
  traceContext?: TraceContext,
): void {
  const feature = sessionFeatureFromToolSearchExposure(exposure);
  if (feature) recordSessionFeature.call(this, { feature, traceContext });
}

/**
 * What is taken is the effective mode in the request preparation result, not the setting value: when set to auto, it is parsed into native or local according to the Model;
 * When there is no deferred tool or the control tool is missing, enabled is false and mode is off.
 */
export function sessionFeatureFromToolSearchExposure(
  exposure: Pick<ToolSearchExecutionContext, "enabled" | "mode">,
): ModelRequestSessionFeature | undefined {
  if (!exposure.enabled) return undefined;
  if (exposure.mode === "native") return ModelRequestSessionFeature.ToolSearchNative;
  if (exposure.mode === "local") return ModelRequestSessionFeature.ToolSearchLocal;
  return undefined;
}

/** Snapshot of outbound request reading: deduplication, lexicographic order. */
export function readSessionFeatures(
  runtime: Pick<AgentRuntimeInternal, "sessionFeatures">,
): readonly ModelRequestSessionFeature[] {
  return [...runtime.sessionFeatures].sort();
}

/**
 * Cold recovery: tag = entry ∪ Tags pushed out from all persistent messages (including those before rewind). fork does not copy the parent session's
 * entry, where the fork sub-session inherits the existing tags up to the fork point from the copied history. The union is written more often than entry.
 */
export async function restoreSessionFeaturesOnResume(
  this: AgentRuntimeInternal,
  messages: readonly MessageWithParts[],
  traceContext?: TraceContext,
): Promise<void> {
  const saved = await readSessionFeaturesEntry(this, traceContext);
  for (const feature of [...(saved ?? []), ...sessionFeaturesFromPersistedMessages(messages)]) {
    this.sessionFeatures.add(feature);
  }
  // If the entry fails to be read, it will not be rewritten: subsequent entries will be re-read and merged before writing (see scheduleSessionFeaturesEntryWrite).
  if (saved === undefined) return;
  const savedSet = new Set(saved);
  if ([...this.sessionFeatures].some((feature) => !savedSet.has(feature))) {
    // The session being restored must already exist in the store, and does not wait for sessionPersisted (which is set at the end of resume).
    await scheduleSessionFeaturesEntryWrite(this, traceContext);
  }
}

/**
 * Supplementary writing after the first placement (ensureSessionPersisted in events.ts): The tags placed before the session is placed are only in memory.
 * The caller must first set sessionPersisted, and subsequent operations will be queued and written separately.
 */
export function writeSessionFeaturesEntryAfterFirstPersist(
  runtime: AgentRuntimeInternal,
  traceContext?: TraceContext,
): Promise<void> {
  if (runtime.sessionFeatures.size === 0) return Promise.resolve();
  return scheduleSessionFeaturesEntryWrite(runtime, traceContext);
}

/**
 * The label corresponding to a settlement result. tool is the entry in the registry (read-only authentication group) of the tool to which the result belongs;
 * Pass an empty object when the tool is no longer in the registry.
 */
export function sessionFeaturesFromToolResult(
  result: Pick<ToolExecutionResult, "error" | "output" | "success" | "toolName">,
  tool: Pick<ToolEntry, "permissionCapabilityGroup"> = {},
): ModelRequestSessionFeature[] {
  if (result.toolName === CREATE_WORKFLOW_TOOL_NAME) {
    // Try caliber (specification "Supplementary Rules for CreateWorkflow Trial Caliber"): Hit when there is a settlement result, parameter verification, handler throwing error,
    // Infrastructure failures and cancellations during the permission phase are counted; only permission denial and unregistered tools are excluded.
    if (result.error && CREATE_WORKFLOW_NON_ATTEMPT_ERRORS.has(result.error.type)) return [];
    // workflow_auto only starts the background run call seriously: it also returns when compilation fails (ok:false) and the host does not have a run port.
    // success, but there is no backgrounded in the output.
    const backgrounded =
      result.success &&
      isRecord(result.output) &&
      result.output.status === CREATE_WORKFLOW_BACKGROUNDED_STATUS;
    return [
      ...(backgrounded ? [ModelRequestSessionFeature.WorkflowAuto] : []),
      ModelRequestSessionFeature.WorkflowAutoAttempt,
    ];
  }
  // In local mode, the name seen by the model is LocalToolSearch, and the executor is replaced by the canonical name ToolSearch; both are recognized.
  // Even if there is no matching result, the call is successful; when the request does not enable ToolSearch, the handler throws an error and success is false.
  if (isToolSearchName(result.toolName) && result.success) {
    return [ModelRequestSessionFeature.ToolSearchCalled];
  }
  // The caliber of BUA/CUA is "real attempt", regardless of success and isError: only successful sessions are labeled, and all failed sessions will not be labeled.
  // If the statistics side is selected, the failure rate will be lower (Specification "Supplementary Rules for BUA/CUA Tags").
  if (result.toolName === NODE_REPL_TOOL_NAME) {
    const meta =
      isRecord(result.output) && isRecord(result.output._meta) ? result.output._meta : {};
    return [
      ...(meta[PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY] === true
        ? [ModelRequestSessionFeature.BrowserUse]
        : []),
      ...(meta[PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY] === true
        ? [ModelRequestSessionFeature.ComputerUse]
        : []),
    ];
  }
  // The old computer-use MCP tool only recognizes official CUA certification: the certification group is only written when the unforgeable official authority gate is established.
  // (core/src/mcp/index.ts). Reason for fix (MR !3207 review SG-02): Initially judged by the tool name prefix, while the official CUA
  // Starting from 2026-09-18, node_repl will be used, and the plug-in will no longer declare MCP server. Most tools with this prefix come from a third-party server with the same name.
  if (tool.permissionCapabilityGroup === PermissionCapabilityGroup.OfficialCua) {
    return [ModelRequestSessionFeature.ComputerUse];
  }
  return [];
}

/**
 * Tags derived from persistent messages are used when cold recovery lacks entries and forks.
 * - workflow_cmd: The original text of the user message starts with `/workflow`. It will be overreported when grayscale is turned off or there is a custom command with the same name.
 * - workflow_auto: The display of CreateWorkflow result is create_workflow and ok. Persistent output is not retained
 *   backgrounded status, so "Compilation passed, host does not have a run port" will also hit; the production host has a run port.
 * - workflow_auto_attempt: Completed CreateWorkflow tool part, does not look at the display (compilation failed, no port is also completed
 *   completed). The part in the error state has only free text, does not save the error type, and cannot distinguish permission denials. It only relies on entry.
 * - tool_search_called: completed ToolSearch tool part. pending/running writes the original name when the model was called.
 *   (local is LocalToolSearch), completed writes the canonical name, and isToolSearchName covers them all.
 * - tool_search_native/local cannot be launched: the announcement metadata and persistent tool_reference results have nothing to do with the mode, only the entry.
 * - browser_use and computer_use cannot be launched, only the tool part of entry: node_repl is downloaded without saving `_meta`; old version
 *   The part of the computer-use MCP tool does not have official certification. It is only recommended by name and will include third-party servers with the same name.
 */
export function sessionFeaturesFromPersistedMessages(
  messages: readonly MessageWithParts[],
): Set<ModelRequestSessionFeature> {
  const features = new Set<ModelRequestSessionFeature>();
  for (const message of messages) {
    const role = message.info.role;
    for (const part of message.parts) {
      if (
        role === "user" &&
        part.type === "text" &&
        WORKFLOW_COMMAND_TEXT_PATTERN.test(part.text.trim())
      ) {
        features.add(ModelRequestSessionFeature.WorkflowCmd);
      }
      if (
        role === "assistant" &&
        part.type === "tool" &&
        part.tool === CREATE_WORKFLOW_TOOL_NAME &&
        part.state.status === "completed"
      ) {
        features.add(ModelRequestSessionFeature.WorkflowAutoAttempt);
        if (isSuccessfulCreateWorkflowDisplay(part.state.metadata.display)) {
          features.add(ModelRequestSessionFeature.WorkflowAuto);
        }
      }
      if (
        role === "assistant" &&
        part.type === "tool" &&
        isToolSearchName(part.tool) &&
        part.state.status === "completed"
      ) {
        features.add(ModelRequestSessionFeature.ToolSearchCalled);
      }
    }
  }
  return features;
}

export function buildSessionFeaturesEntry(
  sessionId: SessionId,
  features: Iterable<ModelRequestSessionFeature>,
): SessionEntryInfo {
  const timestamp = Date.now();
  const data: SessionFeaturesEntryData = { features: [...new Set(features)].sort() };
  return {
    id: `${sessionId}:runtime-session-features`,
    sessionID: sessionId,
    type: SESSION_ENTRY_SESSION_FEATURES,
    touchSession: false,
    time: { created: timestamp, updated: timestamp },
    data,
  };
}

/**
 * Tags outside the vocabulary in entry (for example, downgraded from a newer version) are directly ignored; they do not enter the memory and will be deleted during subsequent merge and write operations.
 * (spec "Inheritance and Restoration").
 */
export function parseSessionFeaturesEntryData(data: unknown): ModelRequestSessionFeature[] {
  if (!isRecord(data) || !Array.isArray(data.features)) return [];
  return data.features.filter(isModelRequestSessionFeature);
}

/**
 * Read the tag in entry; if the reading fails, undefined will be returned and warn will be recorded.
 * Reason for repair (MR !3185 review SG-01): Initially, if you directly await the read, the store will throw an error (SQLite busy, data corruption).
 * The entire cold recovery failed. Tags are only used for statistics. Both reading and writing are processed according to best-effort and cannot change the results of the main recovery process.
 */
async function readSessionFeaturesEntry(
  runtime: AgentRuntimeInternal,
  traceContext?: TraceContext,
): Promise<ModelRequestSessionFeature[] | undefined> {
  try {
    const entries = await runtime.sessionStore?.sessionEntries?.({
      sessionID: runtime.sessionId,
      type: SESSION_ENTRY_SESSION_FEATURES,
    });
    return parseSessionFeaturesEntryData(entries?.at(-1)?.data);
  } catch (error) {
    runtime.logger?.warn("Session features entry read failed", {
      ...traceContextToLogContext(traceContext ?? runtime.rootTraceContext),
      error: error instanceof Error ? error.message : String(error),
      event: "session_features.entry_read_failed",
      module: "core.runtime",
      sessionId: runtime.sessionId,
    });
    return undefined;
  }
}

/**
 * Writes are executed serially, and the latest set is read while executing: the write that completes later must contain all the tags of the write that completed earlier,
 * Concurrency management will not let the old collection overwrite the new collection. The returned Promise will not be rejected.
 *
 * Before each write, the entry is read, and the union with the memory set is obtained before writing; if the entry cannot be read, the write is skipped.
 * Reason for repair (MR !3185 second round of review SG-01): Failed to read entry during cold recovery, the memory collection lacks those in entry
 * Tags that cannot be derived from history; if any subsequent management is directly overwritten with the entire memory collection, these tags will be permanently lost.
 * Tags only increase but not decrease, so merged writing is the correct semantics; the read tags are merged back into the memory at the same time, and are also brought with subsequent requests.
 */
function scheduleSessionFeaturesEntryWrite(
  runtime: AgentRuntimeInternal,
  traceContext?: TraceContext,
): Promise<void> {
  const next = runtime.sessionFeaturesWrite
    .then(async () => {
      const stored = await readSessionFeaturesEntry(runtime, traceContext);
      if (stored === undefined) return;
      for (const feature of stored) runtime.sessionFeatures.add(feature);
      await runtime.sessionStore?.saveSessionEntry?.(
        buildSessionFeaturesEntry(runtime.sessionId, runtime.sessionFeatures),
      );
    })
    .catch((error: unknown) => {
      runtime.logger?.warn("Session features entry write failed", {
        ...traceContextToLogContext(traceContext ?? runtime.rootTraceContext),
        error: error instanceof Error ? error.message : String(error),
        event: "session_features.entry_write_failed",
        module: "core.runtime",
        sessionId: runtime.sessionId,
      });
    });
  runtime.sessionFeaturesWrite = next;
  return next;
}

function isSuccessfulCreateWorkflowDisplay(display: unknown): boolean {
  return isRecord(display) && display.kind === CREATE_WORKFLOW_DISPLAY_KIND && display.ok === true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
