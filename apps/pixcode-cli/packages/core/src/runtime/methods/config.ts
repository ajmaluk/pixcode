import { resolveToolSearchMode } from "../../tool/search/exposure.js";
import { WAIT_FOR_MCP_SERVERS_TOOL_NAME } from "@pixcode/contracts";
import { isMcpServerWaitOffered } from "./mcp.js";
import type {
  CollaborationMode,
  ExecutionShellSelection,
  Model,
  ModelSelection,
  ModelToolContract,
  PermissionBrokerRequest,
  ProjectId,
  SessionEvent,
  SessionEventSink,
  SessionEventStorePort,
  SessionId,
  SessionProjection,
  TraceContext,
  ToolExecutor,
  ToolRegistry,
  ContextBuilder,
} from "../deps.js";
import { isInspectablePermissionBroker, projectIdFromDirectory } from "../helpers/index.js";
import {
  deriveChildClientPorts,
  type ChildClientPortsContext,
  type ClientFacingPorts,
} from "../helpers/child-client-ports.js";
import type { AgentRuntimeConfig, ActiveTurnInfo } from "../types.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { cloneModelSelection } from "../model-selection.js";
import { applyRuntimeExecutionState } from "../execution-state.js";

import { mirrorSubagentInteractionEvent } from "../../subagent/tool-event-mirror.js";
import { orderProviderVisibleToolContracts } from "../../tool/provider-visible-order.js";
import { projectToolModelContract } from "../../tool/model-contract.js";
import { rebuildContextPrefix } from "./context-refresh.js";
import { supersedeContextComposition } from "../context-composition/state.js";
import { filterEmbeddedSearchRuntimeVisibleTools } from "./embedded-search-branch.js";
import {
  getSessionShellSelection as readSessionShellSelection,
  initializeSessionShellEnvironmentIfNeeded as initializeSessionShellEnvironment,
  type SessionShellEnvironmentCandidate,
} from "./session-shell-environment.js";

export async function setExecutionState(
  this: AgentRuntimeInternal,
  input: { mode?: string; planEnabled?: boolean },
  traceContext?: TraceContext,
): Promise<void> {
  await applyRuntimeExecutionState(this, input, { source: "command", traceContext });
}

export function updateConfig(
  this: AgentRuntimeInternal,
  patch: Pick<AgentRuntimeConfig, "mode" | "planEnabled" | "outputStyle">,
): void {
  if (patch.mode !== undefined || patch.planEnabled !== undefined) {
    const previous = resolveExecutionState(this.config);
    const next = resolveExecutionState(patch, previous);
    Object.assign(this.config, next);
    if (previous.planEnabled !== next.planEnabled)
      this.needsPlanModeExitReminder = !next.planEnabled;
  }
  if ("outputStyle" in patch) {
    this.config.outputStyle = patch.outputStyle;
    if (!this.activeTurn) {
      rebuildContextPrefix(this);
    }
  }
}

export function initializeSessionShellEnvironmentIfNeeded(
  this: AgentRuntimeInternal,
  selection: SessionShellEnvironmentCandidate,
): boolean {
  return initializeSessionShellEnvironment(this, selection);
}

export function getSessionShellSelection(
  this: AgentRuntimeInternal,
): ExecutionShellSelection | undefined {
  return readSessionShellSelection(this);
}

export function getMode(this: AgentRuntimeInternal): CollaborationMode {
  return this.config.mode ?? "build";
}

export function getPlanEnabled(this: AgentRuntimeInternal): boolean {
  return resolveExecutionState(this.config).planEnabled;
}

export function getSessionModelSelection(this: AgentRuntimeInternal): ModelSelection | undefined {
  return this.sessionModelSelection && cloneModelSelection(this.sessionModelSelection);
}

export function setSessionModelSelection(
  this: AgentRuntimeInternal,
  selection: ModelSelection | undefined,
): void {
  // Restoration/configuration refresh can clear stale selections; unbound should not borrow the default model, nor affect the executing Active Model.
  this.sessionModelSelection = selection && cloneModelSelection(selection);
}

export function getProjectId(this: AgentRuntimeInternal): ProjectId {
  // Bash cd will change the execution cwd, but the project identity cannot drift with the cwd in the tool.
  // Managed worktree sessions are derived from paths mapped back to the source repository and share permission records with the project (docs/git/worktree.md §6.6.3).
  return projectIdFromDirectory(this.config.projectDirectory ?? this.workspaceRoot);
}

export function setWorkingDirectory(this: AgentRuntimeInternal, cwd: string): void {
  // Bash cwd persistence should only affect the current runtime session, not the workspace identity.
  this.workingDirectory = cwd;
}

export async function ensureSessionPersistedForExternalActivity(
  this: AgentRuntimeInternal,
  input: string,
  options?: { traceContext?: TraceContext },
): Promise<void> {
  await this.ensureSessionPersisted(input, options?.traceContext ?? this.rootTraceContext);
}

export function getActiveTurnInfo(this: AgentRuntimeInternal): ActiveTurnInfo | undefined {
  const activeTurn = this.activeTurn;
  if (!activeTurn) return undefined;
  return {
    kind: activeTurn.kind,
    ...(activeTurn.inputId === undefined ? {} : { inputId: activeTurn.inputId }),
    queueLength: activeTurn.pendingInputs.length,
    steerable: activeTurn.steerable,
    turnId: activeTurn.turnId,
  };
}

export function getTools(this: AgentRuntimeInternal, model?: Model): ModelToolContract[] {
  this.cachedTools ??= filterRuntimeVisibleTools.call(this, this.registry.toContracts());
  return this.cachedTools
    .filter(
      (tool) =>
        (tool.name !== "ToolSearch" && tool.name !== "DeferredToolCall") ||
        !model ||
        resolveToolSearchMode(model, this.config.toolSearch?.mode) !== "off",
    )
    .filter((tool) => tool.name !== "WebSearch" || shouldExposeWebSearch.call(this, model))
    .filter(
      (tool) => tool.name !== WAIT_FOR_MCP_SERVERS_TOOL_NAME || isMcpServerWaitOffered(this, model),
    )
    .map((tool) => projectToolModelContract(tool, this.registry.get(tool.name), { model }));
}

export function invalidateToolCache(this: AgentRuntimeInternal): void {
  this.cachedTools = null;
  // The set of tools changes (MCP, page tools, registry rewrite): the composition of the next request changes accordingly.
  supersedeContextComposition(this, "tools");
}

export function getToolRegistry(this: AgentRuntimeInternal): ToolRegistry {
  return this.registry;
}

export function getToolExecutor(this: AgentRuntimeInternal): ToolExecutor {
  return this.executor;
}

export function subscribeEvents(this: AgentRuntimeInternal, sink: SessionEventSink): () => void {
  this.eventSinks.add(sink);
  return () => {
    this.eventSinks.delete(sink);
  };
}

/**
 * Seam of external sub-runtime (1): Hand over the session event store of this runtime.
 *
 * Child runtimes constructed outside of class (bootstrap's dwf actor / legacy script workflow) must be consistent with the parent
 * The runtime shares the same store, otherwise sub-session events only fall in a private store that no one can read, v4
 * `loadPersistedEvents(childSessionId)` is always empty - the transcript is always blank. Child events are still held in their own
 * The sessionId is stored in the library, and the two sessions do not cover each other in the same store (`subagent.ts:280`
 * `eventStore: this.eventStore` is the same contract).
 */
export function getSessionEventStore(this: AgentRuntimeInternal): SessionEventStorePort {
  return this.eventStore;
}

/**
 * Seam of external sub-runtime (2): Fan out the original events of the sub-session to the external sink set of this runtime.
 *
 * The semantics are the same as `notifyEventSinks(event, {...trace, sessionId: childSessionId})` of `subagent.ts:338`
 * Exactly the same: retain the sub-sessionId (the protocol layer routes it to the detached live session), only notify, not append.
 *
 * The child runtime must install this call as its own `deps.eventSink` during construction:
 * `ensureSessionPersistedForExternalActivity` writes SessionTitleUpdated as sequenceNumber 1,
 * The v4 gateway only drains consecutive seqs - subscriptions that are hung after construction, starting from seq 2, will always wait for seq 1 that will never come again.
 */
export async function notifyExternalChildSessionEvent(
  this: AgentRuntimeInternal,
  input: {
    childSessionId: SessionId;
    event: SessionEvent;
    traceContext?: TraceContext;
    interactionOrigin?: ChildClientPortsContext;
  },
): Promise<void> {
  const traceContext = input.traceContext ?? this.rootTraceContext;
  // Only notify, never append: the child runtime has dropped this event according to its own sessionId.
  // Using the append link of the parent runtime will cause the same event to appear twice in the shared store.
  await this.notifyEventSinks(input.event, { ...traceContext, sessionId: input.childSessionId });
  if (input.interactionOrigin === undefined) return;
  // Bug root cause (2026-09-23 real machine): The permission request of the guarded dwf actor reaches the desktop through the parent broker, but the V4
  // The confirmation window is only generated from the PermissionRequested real-time projection of the **parent session**; this event only occurs in the child session, and the window does not appear.
  // The actor waits forever. The same image as the core subagent (only image interaction, the parent timeline does not receive tool activities), also only notifies but does not append.
  const mirrored = mirrorSubagentInteractionEvent(input.event, {
    ...input.interactionOrigin,
    parentSessionId: this.sessionId,
  });
  if (mirrored === undefined) return;
  await this.notifyEventSinks(mirrored, { ...traceContext, sessionId: this.sessionId });
}

/**
 * Seam of external sub-runtime (3): Cast the **external interaction** port of the sub-runtime.
 *
 * The child runtime's ledger identity (child sessionId) is not an identity that the protocol client can respond to. dwf actor and legacy
 * The workflow child used to take `providerRuntimeHeadersPort` / `permissionBroker` directly from `appOptions`,
 * So I took it with me `sess_dwf-…`Ask the desktop; on the desktop return path `requireSession` Wrong throw,response Never send out,
 * Subagent hangs forever before first model request (8 subagents, 80 minutes without any events). Core's built-in subagent relied on
 * Two private wrappers are bypassed, and three assemblies, two of which are wrong, and one of which is wrong - indicate that rules will definitely drift if they are scattered at the call point.
 *
 * Fix: Derived convergence to `deriveChildClientPorts`, and can only be called by **parent runtime** - `parentSessionId`
 * It is filled in by the parent himself, and the caller cannot give the wrong value. Any assembly that constructs a subruntime outside of class (dwf actor, legacy
 * workflow child) must get the port here.
 */
export function createChildClientPorts(
  this: AgentRuntimeInternal,
  context: ChildClientPortsContext,
): ClientFacingPorts {
  return deriveChildClientPorts(
    {
      ...(this.permissionBroker === undefined ? {} : { permissionBroker: this.permissionBroker }),
      ...(this.providerRuntimeHeadersPort === undefined
        ? {}
        : { providerRuntimeHeadersPort: this.providerRuntimeHeadersPort }),
    },
    { ...context, parentSessionId: this.sessionId },
  );
}

export function getContextBuilder(this: AgentRuntimeInternal): ContextBuilder {
  if (!this.contextBuilder) {
    this.contextBuilder = this.createContextBuilderFromSnapshot(
      this.createConfigOnlyContextSnapshot(this.workingDirectory),
      undefined,
      { persistEnvInfo: false },
    );
  }
  // This getter can only provide a synchronized preview builder and cannot initialize messageHistory.
  // Otherwise, the first round of executeTurn will skip the asynchronous context source parsing, causing the real workspace context to be lost.
  return this.contextBuilder;
}

export function getPendingPermissionRequests(
  this: AgentRuntimeInternal,
): PermissionBrokerRequest[] {
  if (!isInspectablePermissionBroker(this.permissionBroker)) return [];
  return this.permissionBroker.listPendingRequests();
}

export async function getProjection(this: AgentRuntimeInternal): Promise<SessionProjection> {
  return this.rebuildProjection();
}

export function getSessionId(this: AgentRuntimeInternal): SessionId {
  return this.sessionId;
}

function filterRuntimeVisibleTools(
  this: AgentRuntimeInternal,
  tools: ModelToolContract[],
): ModelToolContract[] {
  const visibleTools = filterEmbeddedSearchRuntimeVisibleTools(this, tools);
  // The provider-visible tool order belongs to the final output boundary; toolset only determines the set of visible tools.
  return orderProviderVisibleToolContracts(visibleTools);
}

function shouldExposeWebSearch(this: AgentRuntimeInternal, model?: Model): boolean {
  // Model-less calls only enumerate the complete registry for persistence and UI metadata; real execution is always passed in
  // The current Active Model and only reads its frozen full capability facts.
  if (!model) return true;
  return model.properties.supportsNativeWebSearch;
}

import { resolveExecutionState } from "@pixcode/shared";
