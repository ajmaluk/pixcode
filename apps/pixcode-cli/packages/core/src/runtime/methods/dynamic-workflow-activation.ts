// ============================================================
// On-demand activation of dynamic workflow toolface (docs/dynamic-workflow/launch.md "On demand: activation")
// ============================================================
// Sessions with grayscale mode `onDemand` do not register ten workflow tools when they are born (there is no such line in the Agent/Task description)
// CreateWorkflow), until they are actually used for the first time in this session: the user types `/workflow`, the GUI presses run on this session
// Resume / Configure, launch a saved workflow directly from the hub, or resume a session that already has a workflow in the record. Activation only adds but does not subtract:
// Once there is a run in the session, the model will always need tools such as GetWorkflowRun to receive notifications - compaction does not turn it off.
// (Compare the skill gate: the one asks "Is the model still visible at this moment?", this one asks "has there been a workflow in this session?").
//
// The state owner is runtime (dynamicWorkflowToolsActivated), not config: AgentRuntime is constructed
// I copied a copy of config, and the runtimeConfig object in the assembly layer closure cannot see the runtime flip.

import {
  SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
  type MessageWithParts,
  type SessionEntryInfo,
  type SessionId,
  type TraceContext,
} from "@pixcode/contracts";
import { traceContextToLogContext } from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { AgentRuntimeConfig } from "../types.js";
import { isDynamicWorkflowToolName } from "../../tool/index.js";
import { refreshBranchAwareBuiltInTools } from "./embedded-search-branch.js";

/** The source of activation falls into the session entry for troubleshooting; the four are equivalent in behavior. */
export type DynamicWorkflowActivationSource =
  | "command"
  | "run_control"
  | "resume_entry"
  | "resume_history";

export interface DynamicWorkflowActivationEntryData {
  activated: true;
  source: DynamicWorkflowActivationSource;
}

/**
 * Built-in `/workflow` command name (BUILTIN_WORKFLOW_COMMAND_NAME in bootstrap/src/builtin-workflow-command.ts).
 * Core does not rely on bootstrap. It is written according to the literal values ​​in the reserved word table; user messages are persisted using `displayInput` - the original text of the command.
 * The historical derivation of session capability tags (session-features) reuses the same criterion.
 */
export const WORKFLOW_COMMAND_TEXT_PATTERN = /^\/workflow(?:\s|$)/i;

/** Birth-activated sessions: non-onDemand (field not set for alwaysOn, TUI/headless/subagents). */
export function resolveInitialDynamicWorkflowToolsActivated(config: AgentRuntimeConfig): boolean {
  return config.dynamicWorkflowToolsOnDemand !== true;
}

/**
 * Activates the workflow toolface for this session. When activated (including activated at birth), it is no-op and returns false.
 * Sequence: first scroll through the status, then re-register (the door shared by the two registration entrances reads this status), then enter entry - the re-registration is completed simultaneously.
 * So the first model request the caller makes after it returns must bring ten tools with it.
 */
export async function activateDynamicWorkflowTools(
  this: AgentRuntimeInternal,
  input: { source: DynamicWorkflowActivationSource; traceContext?: TraceContext },
): Promise<boolean> {
  if (this.dynamicWorkflowToolsActivated) return false;
  markDynamicWorkflowToolsActivated(this, input.source);
  // If the entry fails to be written, only warn and will not be thrown upward. Reason: In the past, throwing an error would cause `/workflow`/Resume to report an error, but the tool surface has
  // Activated (only adding, not subtracting), subsequent calls will be no-op due to activation, resulting in "operation failed but status has taken effect". entry is just cold recovery
  // Shortcut to history scanning - each activation source will leave a `/workflow` or CreateWorkflow call in the log,
  // restoreDynamicWorkflowActivationOnResume When entry is missing, the activation is determined based on history and filled in.
  try {
    await persistDynamicWorkflowActivation(this);
  } catch (error) {
    this.logger?.warn("Dynamic workflow activation entry write failed", {
      ...traceContextToLogContext(input.traceContext ?? this.rootTraceContext),
      error: error instanceof Error ? error.message : String(error),
      event: "dynamic_workflow.activation_entry_write_failed",
      module: "core.runtime",
      sessionId: this.sessionId,
    });
  }
  this.logger?.info("Dynamic workflow tools activated", {
    ...traceContextToLogContext(input.traceContext ?? this.rootTraceContext),
    event: "dynamic_workflow.tools_activated",
    module: "core.runtime",
    sessionId: this.sessionId,
    source: input.source,
  });
  return true;
}

/**
 * Cold recovery: Determine whether this session has a workflow by entry or history (the third line of "What activates" in launch.md).
 * The historical criterion covers two types of sessions: those born in alwaysOn and later converted to onDemand as Host; and those placed before this rule.
 * There is only something to do when the runtime has not yet been activated; messages are all persistent messages in the session store (including those before rewind -
 * "Have you passed" does not change with the branch).
 */
export async function restoreDynamicWorkflowActivationOnResume(
  this: AgentRuntimeInternal,
  messages: readonly MessageWithParts[],
): Promise<void> {
  if (this.dynamicWorkflowToolsActivated) return;
  const entries = await this.sessionStore?.sessionEntries?.({
    sessionID: this.sessionId,
    type: SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
  });
  const source: DynamicWorkflowActivationSource | undefined =
    entries !== undefined && entries.length > 0
      ? "resume_entry"
      : persistedMessagesShowDynamicWorkflow(messages)
        ? "resume_history"
        : undefined;
  if (source === undefined) return;
  markDynamicWorkflowToolsActivated(this, source);
  // It will not be rewritten when the entry is already present; if one is added based on the history, there is no need to scan it again next time it is restored. Write directly without going through
  // persistDynamicWorkflowActivation: sessionPersisted in resume is not set until the end, and the session being resumed
  // It must already exist in the store.
  if (source === "resume_history") await writeDynamicWorkflowActivationEntryIfActivated(this);
}

/** Is there a `/workflow` command or a call to any of the ten tools in the persistent message? */
export function persistedMessagesShowDynamicWorkflow(
  messages: readonly MessageWithParts[],
): boolean {
  for (const message of messages) {
    const role = message.info.role;
    for (const part of message.parts) {
      if (
        role === "user" &&
        part.type === "text" &&
        WORKFLOW_COMMAND_TEXT_PATTERN.test(part.text.trim())
      )
        return true;
      if (role === "assistant" && part.type === "tool" && isDynamicWorkflowToolName(part.tool))
        return true;
    }
  }
  return false;
}

/**
 * When persisting for the first time (ensureSessionPersisted in events.ts), add entry: `/workflow` as the first round of the session.
 * The activation occurs before the session is dropped, at that moment persistDynamicWorkflowActivation has nowhere to write.
 */
export async function writeDynamicWorkflowActivationEntryIfActivated(
  runtime: AgentRuntimeInternal,
): Promise<void> {
  if (runtime.config.dynamicWorkflowToolsOnDemand !== true) return;
  if (
    !runtime.dynamicWorkflowToolsActivated ||
    runtime.dynamicWorkflowActivationSource === undefined
  )
    return;
  await runtime.sessionStore?.saveSessionEntry?.(
    buildDynamicWorkflowActivationEntry(runtime.sessionId, runtime.dynamicWorkflowActivationSource),
  );
}

export function buildDynamicWorkflowActivationEntry(
  sessionId: SessionId,
  source: DynamicWorkflowActivationSource,
): SessionEntryInfo {
  const timestamp = Date.now();
  const data: DynamicWorkflowActivationEntryData = { activated: true, source };
  return {
    id: `${sessionId}:runtime-dynamic-workflow-activation`,
    sessionID: sessionId,
    type: SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION,
    touchSession: false,
    time: { created: timestamp, updated: timestamp },
    data,
  };
}

function markDynamicWorkflowToolsActivated(
  runtime: AgentRuntimeInternal,
  source: DynamicWorkflowActivationSource,
): void {
  runtime.dynamicWorkflowToolsActivated = true;
  runtime.dynamicWorkflowActivationSource = source;
  // Refresh the same entry as the branch: it will re-register all built-in tools according to the shared gate (Agent/Task description will be replaced with
  // That version of CreateWorkflow) and clear cachedTools.
  refreshBranchAwareBuiltInTools(runtime);
}

async function persistDynamicWorkflowActivation(runtime: AgentRuntimeInternal): Promise<void> {
  if (!runtime.sessionPersisted) return;
  await writeDynamicWorkflowActivationEntryIfActivated(runtime);
}
