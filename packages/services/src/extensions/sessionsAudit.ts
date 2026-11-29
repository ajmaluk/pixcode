import type { ExtensionAuditEntry } from "@pixcode/shared/extension-host";

// Write action audit line (docs/plugins/extension-host.md §17.8, implements P3c-1): only take the identity, target and length from the entry result,
// Do not write the prompt word, title, text, path, original error text, nor the reason why the result may be free text.

interface SessionRefLike {
  sourceServerId?: unknown;
  sessionId?: unknown;
  project?: { projectId?: unknown } | undefined;
}

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** turn out rejected / unknown time audit record error(`result.<state>`);status,creation,admission Choose one of three. */
function resultCode(result: unknown): string | undefined {
  const value = record(result);
  const state = text(value.status) ?? text(value.creation) ?? text(value.admission);
  return state === "rejected" || state === "unknown" ? `result.${state}` : undefined;
}

/**
 * The normal result of answer and switch (§17.12) is stale / unchanged: the outcome is still ok, and the errorCode is also recorded to distinguish "no command issued".
 * Only for these two abilities: the unchanged status of other writing actions remains the same as before.
 */
const NOOP_RESULT_CAPABILITIES = new Set([
  "sessions.resolveInteraction",
  "sessions.setPermissionMode",
]);
function noopCode(capability: string, result: unknown): string | undefined {
  if (!NOOP_RESULT_CAPABILITIES.has(capability)) return undefined;
  const state = text(record(result).status);
  return state === "stale" || state === "unchanged" ? `result.${state}` : undefined;
}

export function buildSessionWriteAudit(options: {
  pluginId: string;
  gen: number;
  capability: string;
  sourceServerId: string;
  input: unknown;
  result?: unknown;
  errorCode?: string;
  /** Supplementary fields for answers and switches (§17.12): interaction type, selection type, mode. Contains no content. */
  details?: { interactionKind?: "permission" | "userInput"; choice?: string; mode?: string };
  durationMs: number;
}): Omit<ExtensionAuditEntry, "v" | "ts"> {
  const input = record(options.input);
  const result = record(options.result);
  const session = (record(input.session) as SessionRefLike) ?? {};
  const resultSession = record(result.session) as SessionRefLike;
  const operation = record(result.operation);
  const sessionId =
    text(input.sessionId) ?? text(session.sessionId) ?? text(resultSession.sessionId);
  const projectId =
    text(record(input.project).projectId) ??
    text(record(session.project).projectId) ??
    text(record(resultSession.project).projectId);
  const prompt = typeof input.prompt === "string" ? input.prompt : undefined;
  const errorCode = options.errorCode ?? resultCode(options.result);
  const noop = errorCode ? undefined : noopCode(options.capability, options.result);
  // The permission mode of createSession is also recorded (§17.12); the mode of answer and switch comes from details.
  const mode = options.details?.mode ?? text(input.mode);
  return {
    gen: options.gen,
    pluginId: options.pluginId,
    capability: options.capability,
    grant: "sessions.write",
    ...(text(input.requestId) ? { requestId: text(input.requestId) } : {}),
    ...(text(operation.commandId) ? { commandId: text(operation.commandId) } : {}),
    target: {
      sourceServerId: text(session.sourceServerId) ?? options.sourceServerId,
      ...(sessionId ? { sessionId } : {}),
      ...(projectId ? { projectId } : {}),
    },
    outcome: errorCode ? "error" : "ok",
    ...(errorCode ? { errorCode } : noop ? { errorCode: noop } : {}),
    ...(prompt !== undefined ? { promptChars: prompt.length } : {}),
    ...(options.details?.interactionKind
      ? { interactionKind: options.details.interactionKind }
      : {}),
    ...(options.details?.choice ? { choice: options.details.choice } : {}),
    ...(mode ? { mode } : {}),
    durationMs: Math.max(0, Math.round(options.durationMs)),
  };
}
