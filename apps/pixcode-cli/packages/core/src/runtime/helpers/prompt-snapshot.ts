// ============================================================
// Main session prompt snapshot (docs/design/v2/loop/prompt-snapshot.md)
// ============================================================
// The system issued by the main session is recorded, and subsequent requests are sent as records. The system bytes remain unchanged after cold recovery and upgrade.
// Tools do not log: MCP tools change mid-session, and each request is sent according to the current registry.
// session_entry exists (one row per session, overwrite); runtime.promptSnapshot is a memory copy,
// undefined means there is no snapshot yet, null means compaction has been cleared.

import { SESSION_ENTRY_PROMPT_SNAPSHOT, type ModelInputMessage } from "@pixcode/contracts";
import {
  countContextPrefixMessages,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import { traceContextToLogContext, type Model, type TraceContext } from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { querySourceForTask } from "../methods/turn-model-step-usage.js";

type ModelIdentity = Pick<Model, "providerId" | "modelId">;

export interface PromptSnapshot {
  model: { providerId: string; modelId: string };
  system: ModelInputMessage[];
}

/** Only the main session with session store uses snapshots; child agents and workflow actors do not. */
export function usesPromptSnapshot(runtime: AgentRuntimeInternal): boolean {
  return (
    Boolean(runtime.sessionStore) && querySourceForTask(runtime.config.taskType) === "main_turn"
  );
}

/** Return the snapshot when the request model is the same as the snapshot model (only compare provider and model id). */
export function promptSnapshotFor(
  runtime: AgentRuntimeInternal,
  model: ModelIdentity | undefined,
): PromptSnapshot | undefined {
  const snapshot = runtime.promptSnapshot;
  if (!snapshot || !model || !usesPromptSnapshot(runtime)) return undefined;
  return snapshot.model.providerId === model.providerId && snapshot.model.modelId === model.modelId
    ? snapshot
    : undefined;
}

/** Read the snapshot when restoring the session; failure to read or invalid data will be treated as if there is no snapshot, and recovery will not be blocked. */
export async function loadPromptSnapshot(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<void> {
  runtime.promptSnapshot = undefined;
  if (!usesPromptSnapshot(runtime)) return;
  try {
    const entries = await runtime.sessionStore?.sessionEntries?.({
      sessionID: runtime.sessionId,
      type: SESSION_ENTRY_PROMPT_SNAPSHOT,
    });
    runtime.promptSnapshot = parsePromptSnapshot(entries?.at(-1)?.data);
  } catch (error) {
    runtime.logger?.warn("Prompt snapshot read failed", {
      ...traceContextToLogContext(traceContext),
      error: error instanceof Error ? error.message : String(error),
      event: "prompt_snapshot.read_failed",
    });
  }
}

/**
 * Called after main loop request preparation: when there is no available snapshot and the request uses a session model (not a fixed execution model),
 * Record system according to the prefix of this request.
 */
export async function recordPromptSnapshot(
  runtime: AgentRuntimeInternal,
  input: {
    model: ModelIdentity;
    modelSelectionScope?: "execution";
    entries: readonly RuntimeMessageEntry[];
    traceContext: TraceContext;
  },
): Promise<void> {
  if (!usesPromptSnapshot(runtime) || promptSnapshotFor(runtime, input.model)) return;
  if (input.modelSelectionScope === "execution" || !isSessionModel(runtime, input.model)) return;
  const snapshot: PromptSnapshot = {
    model: { providerId: input.model.providerId, modelId: input.model.modelId },
    system: leadingSystemMessages(input.entries),
  };
  runtime.promptSnapshot = snapshot;
  await savePromptSnapshotEntry(runtime, snapshot, input.traceContext);
}

/** Clear the snapshot after compaction is successful; return whether there is a previous snapshot (if yes, the caller needs to rebuild the prefix). */
export async function clearPromptSnapshot(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<boolean> {
  if (!usesPromptSnapshot(runtime)) return false;
  const hadSnapshot = Boolean(runtime.promptSnapshot);
  runtime.promptSnapshot = null;
  // Reason for repair: It turns out that if there is no snapshot in the memory, the clear mark will not be written. When cold recovery fails to read the snapshot, the memory is empty, but the library is still
  // The line before compression; exit without recording after compression, and the next cold recovery will use the pre-compression system to the post-compression window.
  // Whether rows in the library are cleared cannot be determined by the memory copy. The main session writes every time the compression is successful.
  await savePromptSnapshotEntry(runtime, { cleared: true }, traceContext);
  return hadSnapshot;
}

/** Copy to the entry of the child session when forking; do not copy when there is no snapshot. */
export function buildForkedPromptSnapshotEntry(
  runtime: AgentRuntimeInternal,
  childSessionId: AgentRuntimeInternal["sessionId"],
) {
  const snapshot = runtime.promptSnapshot;
  if (!snapshot || !usesPromptSnapshot(runtime)) return undefined;
  return promptSnapshotEntry(childSessionId, structuredClone(snapshot));
}

/**
 * Legacy fork copies the current snapshot of the parent session after creating the child; it does not write if there is no snapshot.
 * If writing fails, only a warning will be recorded and the fork will not be interrupted. It is the same as the snapshot writing of the main session: one less snapshot of the child is harmless, and the first request will
 * Record it yourself; interruption will leave a child with no messages.
 */
export async function copyPromptSnapshotToFork(
  runtime: AgentRuntimeInternal,
  childSessionId: AgentRuntimeInternal["sessionId"],
  traceContext: TraceContext,
): Promise<void> {
  const entry = buildForkedPromptSnapshotEntry(runtime, childSessionId);
  if (entry) await saveEntry(runtime, entry, traceContext);
}

function isSessionModel(runtime: AgentRuntimeInternal, model: ModelIdentity): boolean {
  const selection = runtime.getSessionModelSelection();
  return selection?.providerId === model.providerId && selection.modelId === model.modelId;
}

function leadingSystemMessages(entries: readonly RuntimeMessageEntry[]): ModelInputMessage[] {
  return entries.slice(0, countContextPrefixMessages(entries)).flatMap((entry) =>
    entry.kind !== "attachment" && entry.message.role === "system"
      ? [
          {
            role: "system" as const,
            content: structuredClone(entry.message.content),
            ...(entry.message.cacheControl
              ? { cacheControl: { ...entry.message.cacheControl } }
              : {}),
          },
        ]
      : [],
  );
}

async function savePromptSnapshotEntry(
  runtime: AgentRuntimeInternal,
  data: PromptSnapshot | { cleared: true },
  traceContext: TraceContext,
): Promise<void> {
  await saveEntry(runtime, promptSnapshotEntry(runtime.sessionId, data), traceContext);
}

/** Only a warning will be recorded if the snapshot line writing fails and the caller will not be interrupted. */
async function saveEntry(
  runtime: AgentRuntimeInternal,
  entry: ReturnType<typeof promptSnapshotEntry>,
  traceContext: TraceContext,
): Promise<void> {
  try {
    await runtime.sessionStore?.saveSessionEntry?.(entry);
  } catch (error) {
    runtime.logger?.warn("Prompt snapshot write failed", {
      ...traceContextToLogContext(traceContext),
      error: error instanceof Error ? error.message : String(error),
      event: "prompt_snapshot.write_failed",
    });
  }
}

function promptSnapshotEntry(
  sessionId: AgentRuntimeInternal["sessionId"],
  data: PromptSnapshot | { cleared: true },
) {
  const timestamp = Date.now();
  return {
    id: `${sessionId}:runtime-prompt-snapshot`,
    sessionID: sessionId,
    type: SESSION_ENTRY_PROMPT_SNAPSHOT,
    touchSession: false,
    time: { created: timestamp, updated: timestamp },
    data,
  };
}

export function parsePromptSnapshot(data: unknown): PromptSnapshot | null | undefined {
  if (!isRecord(data)) return undefined;
  if (data.cleared === true) return null;
  const { model, system } = data;
  if (
    !isRecord(model) ||
    typeof model.providerId !== "string" ||
    typeof model.modelId !== "string" ||
    !Array.isArray(system)
  )
    return undefined;
  const systemValid = system.every(
    (message) =>
      isRecord(message) &&
      message.role === "system" &&
      (typeof message.content === "string" || Array.isArray(message.content)) &&
      (message.cacheControl === undefined || isRecord(message.cacheControl)),
  );
  if (!systemValid) return undefined;
  return {
    model: { providerId: model.providerId, modelId: model.modelId },
    system: system as ModelInputMessage[],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
