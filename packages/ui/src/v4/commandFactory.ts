// Command Envelope Factory.
// commandId = uuid v7 (time-ordered, unchanged on retries); clientId is stable and persistent for each client instance,
// Both the server-side idempotent table and the display of pendingCommands use it to distinguish the submitting side.
import {
  COMMANDS_REQUIRING_BASE_REVISION,
  ROW_TARGETING_COMMANDS,
  type CommandEnvelope,
  type CommandPayloadMap,
  type CommandType,
} from "@pixcode/shared/pixcode-protocol-v4";
import { uuidv7 } from "@pixcode/shared";
export { uuidv7 } from "@pixcode/shared";

const CLIENT_ID_STORAGE_KEY = "pixcode-v4-client-id:v1";
let cachedClientId: string | null = null;

/**
 * The stable clientId of this client instance. Prioritize localStorage persistence (unchanged after refresh,
 * Idempotent tables can still recognize retries across refreshes); the storage-less environment degrades to in-process stability.
 */
export function getV4ClientId(): string {
  if (cachedClientId) return cachedClientId;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
  } catch {
    // The incognito/node test environment has no localStorage and degrades to memory cache.
  }
  const clientId = stored ?? `client-${uuidv7()}`;
  if (!stored) {
    try {
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, clientId);
    } catch {
      // Same as above, ignore
    }
  }
  cachedClientId = clientId;
  return clientId;
}

const EDITOR_ID_STORAGE_KEY = "pixcode-v4-editor-id:v1";
let cachedEditorId: string | null = null;

/**
 * The editor instance id of this window (each web tab) serves as the ownership of the queue edit lock
 * (docs/ui/composer-edit-mode.md). sessionStorage makes it unchanged after refreshing and different for different windows;
 * The clientId exists in localStorage and is shared by multiple windows on the same device. The lock holder cannot be distinguished individually.
 */
export function getV4EditorId(): string {
  if (cachedEditorId) return cachedEditorId;
  let stored: string | null = null;
  try {
    stored = sessionStorage.getItem(EDITOR_ID_STORAGE_KEY);
  } catch {
    // No sessionStorage environment degrades to in-process stable
  }
  const editorId = stored ?? `editor-${uuidv7()}`;
  if (!stored) {
    try {
      sessionStorage.setItem(EDITOR_ID_STORAGE_KEY, editorId);
    } catch {
      // Same as above, ignore
    }
  }
  cachedEditorId = editorId;
  return editorId;
}

/** When the current id is occupied by another online page (copied tab page), change the id to a new one and write it back to sessionStorage for refresh. */
export function regenerateV4EditorId(): string {
  const editorId = `editor-${uuidv7()}`;
  try {
    sessionStorage.setItem(EDITOR_ID_STORAGE_KEY, editorId);
  } catch {
    // No sessionStorage environment only takes effect within the process
  }
  cachedEditorId = editorId;
  return editorId;
}

export interface CreateCommandEnvelopeInput<T extends CommandType> {
  type: T;
  payload: CommandPayloadMap[T];
  /** null when createSession. */
  sessionId: string | null;
  baseRevision?: number;
  baseLogEpoch?: string;
}

/** Construct the command envelope; if the CAS command lacks baseRevision, it will be thrown directly (client programming errors will be exposed on the spot). */
export function createCommandEnvelope<T extends CommandType>(
  input: CreateCommandEnvelopeInput<T>,
): CommandEnvelope {
  if (COMMANDS_REQUIRING_BASE_REVISION.has(input.type) && input.baseRevision === undefined) {
    throw new Error(
      `command ${input.type} is a CAS command and must carry baseRevision (10-protocol-spec §6.4)`,
    );
  }
  if (ROW_TARGETING_COMMANDS.has(input.type) && !input.baseLogEpoch) {
    throw new Error(`command ${input.type} is the row target command and must carry baseLogEpoch`);
  }
  // Session ID Recovery UUID v4; assigned when the envelope is first constructed, avoiding retries to regenerate and reserving another task.
  const payload =
    input.type === "createSession"
      ? {
          ...input.payload,
          sessionId:
            (input.payload as CommandPayloadMap["createSession"]).sessionId ??
            `sess_${crypto.randomUUID()}`,
        }
      : input.payload;
  return {
    commandId: uuidv7(),
    clientId: getV4ClientId(),
    sessionId: input.sessionId,
    ...(input.baseRevision !== undefined ? { baseRevision: input.baseRevision } : {}),
    ...(input.baseLogEpoch ? { baseLogEpoch: input.baseLogEpoch } : {}),
    type: input.type,
    payload,
    issuedAt: Date.now(),
  };
}
