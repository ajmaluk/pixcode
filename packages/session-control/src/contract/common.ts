import { z } from "zod";

// Command and session identities must not be silently trimmed, otherwise two distinct requests could collide on the same idempotency key.
export const identifierSchema = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (value) => value.trim() === value && !value.includes("\0"),
    "Identifier must be canonical",
  );
export const requestIdSchema = identifierSchema;
export const workspacePathSchema = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (value) => /^(?:\/|[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/.test(value) && !value.includes("\0"),
    "Expected an absolute workspace path",
  );
export const cliScopeSchema = z.strictObject({
  kind: z.literal("cli"),
  workspacePath: workspacePathSchema,
  workspaceIdentity: identifierSchema.optional(),
});
export const appProjectRefSchema = z.strictObject({
  kind: z.literal("app"),
  projectId: identifierSchema,
  sourceServerId: identifierSchema.optional(),
});
export const appWorkspaceRefSchema = z.strictObject({
  kind: z.literal("app"),
  workspacePath: workspacePathSchema,
  workspaceIdentity: identifierSchema.optional(),
  sourceServerId: identifierSchema.optional(),
});
export const appScopeSchema = z.discriminatedUnion("scope", [
  z.strictObject({
    kind: z.literal("app"),
    scope: z.literal("host"),
    sourceServerId: identifierSchema.optional(),
  }),
  appProjectRefSchema.extend({ scope: z.literal("project") }),
  appWorkspaceRefSchema.extend({ scope: z.literal("workspace") }),
]);
export const cliSessionRefSchema = cliScopeSchema.extend({ sessionId: identifierSchema });
export const appSessionRefSchema = appWorkspaceRefSchema.extend({
  sessionId: identifierSchema,
  project: appProjectRefSchema.optional(),
});
export const sessionRefSchema = z.discriminatedUnion("kind", [
  cliSessionRefSchema,
  appSessionRefSchema,
]);
export type CliScope = z.infer<typeof cliScopeSchema>;
export type AppProjectRef = z.infer<typeof appProjectRefSchema>;
export type AppWorkspaceRef = z.infer<typeof appWorkspaceRefSchema>;
export type AppScope = z.infer<typeof appScopeSchema>;
export type CliSessionRef = z.infer<typeof cliSessionRefSchema>;
export type AppSessionRef = z.infer<typeof appSessionRefSchema>;
export type SessionRef = CliSessionRef | AppSessionRef;
export type Scope = CliScope | AppScope;

// The model may pass only a session ID; the trusted side resolves it to a full ref before running normal authorization and owner checks.
// Both historical session ID formats must be accepted: current `sess_<UUID v4>`, and 3.16 Host-persisted
// `session_<32hex>` / `session_<UUID>`. Reads must look up the exact original identity without rewriting prefixes
// (docs/session-context-tool.md "Session identity compatibility").
// Format validation does more than reject bad values: models have passed placeholders like "dummy", which without
// format constraints reached authorization and failed with a misleading unauthorized error instead of an invalid ID error.
const SESSION_ID_PATTERN = /^(?:sess|session)_[A-Za-z0-9._-]+$/;
export const sessionIdSchema = identifierSchema.regex(
  SESSION_ID_PATTERN,
  "Session id must look like sess_… or the legacy session_… form",
);
const targetMessage = "Provide exactly one of session or sessionId";

/**
 * Request identity replayed when retrying the same request (Spec 0.14).
 *
 * Idempotency protection only pays off on retries, yet the cost used to hit every call: previously `requestId`
 * was required, so on normal calls the model had to invent an id — reusing one hit conflict, while generating
 * a new one on retry created duplicate sessions or messages. Now the tool layer injects the request identity
 * from execution context and returns it in the receipt; the model only replays that value in `retryOf`.
 */
export const retryOfSchema = identifierSchema.describe(
  "Only when retrying a request whose result was inconclusive: pass the requestId from that call's result. Leave it out otherwise, and never invent one.",
);

/**
 * Translate a port field shape into a tool-surface shape: remove `requestId` and add optional `retryOf`.
 *
 * `requestId` at the port and use-case layers is unchanged (it remains the idempotency key); only who provides it changes.
 */
function toolShape<T extends z.ZodRawShape>(shape: T) {
  if (!("requestId" in shape)) return shape;
  const { requestId: _requestId, ...rest } = shape as T & { requestId: unknown };
  return { ...rest, retryOf: retryOfSchema.optional() };
}

/**
 * Two schemas for write operations that do not target an existing session but need an idempotency key (currently only `CreateSession`).
 * Same rule as withSessionTarget: the port receives `requestId`, while the tool surface only exposes `retryOf`.
 * `portOnly` enters only the port and not the tool surface (same as withSessionTarget): permission mode when extensions create sessions
 * (docs/plugins/extension-host.md §17.12), leaving the tool schema seen by the model unchanged.
 */
export function withRequestIdentity<
  T extends z.ZodRawShape,
  P extends z.ZodRawShape = Record<never, never>,
>(shape: T, portOnly?: P) {
  const port = z.strictObject({ ...shape, ...(portOnly as P) });
  const tool = z.strictObject(toolShape(shape));
  return Object.assign(port, { tool });
}
/**
 * Two schemas for the target session field, sharing the same business field definitions:
 * - `port`: used by port and use-case layers, accepting either `session` or `sessionId` (full ref remains the carrier for internal routing and display).
 * - `tool`: exposed to the model by the tool layer, with only required `sessionId`.
 *
 * Spec 0.11: the model treated both fields as required and filled `session` with placeholders like "dummy", failing the entire round of calls.
 * It cannot reliably construct this nested reference, so we hide it; strictObject rejects extra `session` instead of silently ignoring it.
 *
 * `portOnly` enters only the port and not the tool surface: fields for trusted non-session clients (docs/plugins/extension-host.md §18.1 H10,
 * where extension sendToSession can pass model), leaving the tool schema seen by the model unchanged.
 */
export function withSessionTarget<
  R extends z.ZodType,
  T extends z.ZodRawShape,
  P extends z.ZodRawShape = Record<never, never>,
>(ref: R, shape: T, portOnly?: P) {
  const port = z
    .strictObject({
      session: ref.optional(),
      sessionId: sessionIdSchema.optional(),
      ...shape,
      ...(portOnly as P),
    })
    .refine(
      (value) => {
        const target = value as { session?: unknown; sessionId?: unknown };
        return (target.session === undefined) !== (target.sessionId === undefined);
      },
      { message: targetMessage },
    );
  const tool = z.strictObject({
    sessionId: sessionIdSchema.describe(
      "The target session id, for example sess_1a2b3c4d-… . Older sessions use session_… . Take it from a tool result or the user, never invent one.",
    ),
    ...toolShape(shape),
  });
  return Object.assign(port, { tool });
}

/** Resolved input passed to ports: contains only full ref, no longer carries sessionId. */
export type ResolvedTarget<T, R> = Omit<T, "session" | "sessionId"> & { session: R };

export const actionSchema = z.enum([
  "listSessions",
  "readSession",
  "createSession",
  "forkSession",
  "sendToSession",
  "waitSessions",
  "interruptSession",
  "renameSession",
  "listProjects",
  "openSession",
  "setSessionArchived",
  "setSessionPinned",
]);
export type SessionControlAction = z.infer<typeof actionSchema>;

// Trusted identity can only be constructed by bootstrap wiring or a real RPC connection, never deserialized from tool JSON.
interface TrustedContextBase<S extends Scope> {
  callerId: string;
  allowedScopes: readonly S[];
  signal?: AbortSignal;
  uiTarget?: string;
  traceId?: string;
  turnId?: string;
  toolCallId?: string;
}
/**
 * Session caller: model's session-control tool. rootSession is the caller's own session, checked for self_wait.
 * Omitting `caller` defaults to session: existing CLI and callers omit this field with unchanged behavior (docs/plugins/extension-host.md §17.2).
 */
export interface SessionCallerContext<
  R extends SessionRef,
  S extends Scope,
> extends TrustedContextBase<S> {
  caller?: "session";
  rootSession: R;
}
/**
 * Client caller: trusted non-session client (constructed for extensions via Host's bindClient). Has no rootSession, so no
 * self_wait; allowed scopes still come only from trusted wiring. Exists only in App context.
 */
export interface ClientCallerContext<S extends Scope> extends TrustedContextBase<S> {
  caller: "client";
  rootSession?: never;
}
/**
 * Client callers appear only in App scope: when S has no App scope (CLI) this evaluates to never, so CLI ports still receive only session callers.
 * Wrapped in a tuple with Extract to avoid distributing into multiple client types per AppScope member.
 */
type ClientCallerFor<S extends Scope> = [Extract<S, AppScope>] extends [never]
  ? never
  : ClientCallerContext<Extract<S, AppScope>>;
export type TrustedContext<R extends SessionRef = SessionRef, S extends Scope = Scope> =
  | SessionCallerContext<R, S>
  | ClientCallerFor<S>;
/** CLI has only session callers (model tools); context shape is unchanged. */
export type CliTrustedContext = SessionCallerContext<CliSessionRef, CliScope> & {
  /**
   * Read-only scope injected by bootstrap wiring: when present, list/read can access any session in the local CLI session store.
   * Cannot be reused as authorization for create/fork/send/interrupt/rename; write operations still check only allowedScopes.
   */
  readAnyLocalSession?: boolean;
};
interface AppContextFields {
  // Read-only discovery scopes injected by Host; cannot be reused as permission for content, execution, organization, or navigation actions.
  discoveryScopes?: readonly AppScope[];
}
export type AppSessionTrustedContext = SessionCallerContext<AppSessionRef, AppScope> &
  AppContextFields;
export type AppClientTrustedContext = ClientCallerContext<AppScope> & AppContextFields;
export type AppTrustedContext = AppSessionTrustedContext | AppClientTrustedContext;

// fence is an authorization/generation token verifiable by the owner. Final commit must re-verify atomically; never treat preflight as a license.
export interface AccessGrant<S extends Scope = Scope> {
  scope: S;
  fence: string;
}
export interface AccessRequest<R extends SessionRef, S extends Scope> {
  action: SessionControlAction;
  scope: S;
  session?: R;
}
export interface AccessPort<R extends SessionRef, S extends Scope> {
  authorize(context: TrustedContext<R, S>, request: AccessRequest<R, S>): Promise<AccessGrant<S>>;
}
export interface Deadline {
  expired: Promise<void>;
  close(): void;
}
export interface DeadlinePort {
  create(timeoutMs: number): Deadline;
}

export const sessionControlErrorCodeSchema = z.enum([
  "invalid_input",
  "invalid_output",
  "forbidden",
  "self_wait",
  "unavailable",
  "conflict",
  "cancelled",
  "observation_invalid",
]);
export type SessionControlErrorCode = z.infer<typeof sessionControlErrorCodeSchema>;
export class SessionControlError extends Error {
  readonly code: SessionControlErrorCode;
  constructor(code: SessionControlErrorCode, message: string) {
    super(message);
    this.name = "SessionControlError";
    this.code = code;
  }
}

export const paginationShape = {
  cursor: identifierSchema
    .optional()
    .describe(
      "The nextCursor from the previous page of this same call. Omit it for the first page.",
    ),
  limit: z.number().int().min(1).max(200).optional(),
};
export const queryShape = { query: z.string().max(4096).optional(), ...paginationShape };
export const promptSchema = z
  .string()
  .min(1)
  .max(1_000_000)
  .refine((value) => value.trim().length > 0, "Prompt must not be blank");
export const titleSchema = z.string().trim().min(1).max(1024);
export const modelSchema = identifierSchema.describe(
  "A model id from ListModels, either `modelId` or `providerId/modelId`. It must match exactly one configured model. Omit it to use the configured default.",
);
/** Stable fork boundary (Spec 0.14): sourced from ReadSession(view=messages) messages[].id under a different name. */
export const atMessageSchema = identifierSchema.describe(
  "A message id from ReadSession with view=messages — the `id` of the entry to fork at. Never invent one.",
);

/**
 * Target execution to interrupt (Spec 0.14): sourced from executionId in ListSessions / WaitSessions receipts under a different name.
 * The source field is optional — omitted when the session is idle, meaning there is no interruptible execution and the model should not guess one.
 */
export const executionIdSchema = identifierSchema.describe(
  "The executionId reported by ListSessions or WaitSessions for this session. If neither reports one the session is not executing, so there is nothing to interrupt.",
);

export const messageSchema = z.strictObject({
  id: identifierSchema,
  role: z.enum(["user", "assistant", "system", "tool"]),
  text: z.string(),
});
export const mutationResultSchema = z.strictObject({
  status: z.enum(["applied", "rejected", "unknown"]),
  // Spec 0.14: retry identity must come from the receipt rather than being invented by the model.
  requestId: identifierSchema.describe(
    "This request's identity. Pass it as `retryOf` only if you must retry this exact request.",
  ),
  reason: z.string().optional(),
});
export type MutationResult = z.infer<typeof mutationResultSchema>;
export const openSessionResultSchema = z.strictObject({
  status: z.enum(["opened", "unavailable"]),
  uiTarget: identifierSchema.optional(),
  reason: z.string().optional(),
});
export type OpenSessionResult = z.infer<typeof openSessionResultSchema>;
