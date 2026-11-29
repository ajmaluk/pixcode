import { z } from "zod";
import {
  SessionControlError,
  type AccessGrant,
  type AccessPort,
  type AppTrustedContext,
  type CliTrustedContext,
  type Scope,
  type SessionControlAction,
  type SessionRef,
  type TrustedContext,
} from "#session-control/contract/common";
import { assertScope, sameScope } from "#session-control/domain/reference-scope";

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new SessionControlError("invalid_input", result.error.message);
  return result.data;
}
export function parseOutput<T>(schema: z.ZodType<T>, output: unknown): T {
  const result = schema.safeParse(output);
  if (!result.success) throw new SessionControlError("invalid_output", result.error.message);
  return result.data;
}
/**
 * Resolve either-or target from the tool layer into a full ref. When only sessionId is provided, look it up via the trusted port
 * in this Host or local session store; the resolved result is equivalent to the model passing a full ref directly and still goes
 * through the same authorization and owner checks without adding a new permission path.
 */
/**
 * Track which refs were supplied as full refs by the caller (rather than resolved from sessionId).
 * Spec 0.10: models with only a bare ID often invent refs, fail authorization on wrong fields, and do not know what to do next;
 * use this to append fixed guidance to the rejection message. Using WeakSet avoids changing signatures or polluting business data, and entries are GC'd automatically.
 */
const callerProvidedRefs = new WeakSet<object>();
const SESSION_ID_HINT =
  "If you only have the session id, pass it as sessionId instead of building a session reference.";

/** When a target is rejected, append guidance only if the caller invented the ref; does not inspect existence, so visibility elsewhere is not leaked. */
export function targetRejection(session: SessionRef | undefined, message: string): string {
  return session && callerProvidedRefs.has(session) ? `${message} ${SESSION_ID_HINT}` : message;
}

export async function resolveTarget<
  R extends SessionRef,
  T extends { session?: R; sessionId?: string },
>(
  ctx: { signal?: AbortSignal },
  input: T,
  resolve: (sessionId: string) => Promise<R | undefined>,
): Promise<Omit<T, "session" | "sessionId"> & { session: R }> {
  const { session, sessionId, ...rest } = input;
  if (session) {
    callerProvidedRefs.add(session);
    return { ...rest, session };
  }
  assertActive(ctx);
  const resolved = await resolve(sessionId!);
  assertActive(ctx);
  // Consistent with a full ref that does not exist in this scope: never reveal whether the target exists in another source.
  if (!resolved) throw new SessionControlError("forbidden", "Target is outside the trusted scope");
  if (resolved.sessionId !== sessionId)
    throw new SessionControlError("invalid_output", "Owner resolved a different session");
  return { ...rest, session: resolved };
}
export function assertActive(ctx: { signal?: AbortSignal }): void {
  if (ctx.signal?.aborted)
    throw new SessionControlError("cancelled", "Call cancelled before owner admission");
}
export async function authorize<R extends SessionRef, S extends Scope>(
  access: AccessPort<R, S>,
  ctx: TrustedContext<R, S>,
  action: SessionControlAction,
  scope: S,
  session?: R,
): Promise<AccessGrant<S>> {
  assertActive(ctx);
  // Caller facade is determined by the discriminant: client callers exist only in App context and have no rootSession;
  // session callers check rootSession.kind (docs/plugins/extension-host.md §17.2).
  const surface = ctx.caller === "client" ? "app" : ctx.rootSession.kind;
  // List discovery previously misused operation permissions and missed other projects. Only these two intents select discovery; owner still receives the original ctx.
  const discoveryScopes =
    surface === "app" && (action === "listProjects" || action === "listSessions")
      ? (ctx as AppTrustedContext).discoveryScopes
      : undefined;
  // Standalone CLI reads do not require owner: when wiring declares local session store readable, list/read skip workspace narrowing.
  // Write operations do not enter this branch and are still checked by allowedScopes and owner.
  const readsLocalStore =
    surface === "cli" &&
    (action === "listSessions" || action === "readSession") &&
    (ctx as CliTrustedContext).readAnyLocalSession === true &&
    scope.kind === "cli";
  if (!readsLocalStore) {
    try {
      assertScope(
        discoveryScopes ? { ...ctx, allowedScopes: discoveryScopes } : ctx,
        scope,
        session,
      );
    } catch (error) {
      // When a self-built ref is rejected, append how to fix it; error code and original wording stay unchanged, still not revealing whether the target exists elsewhere.
      if (error instanceof SessionControlError && error.code === "forbidden")
        throw new SessionControlError("forbidden", targetRejection(session, error.message));
      throw error;
    }
  }
  const grant = await access.authorize(ctx, { action, scope, ...(session ? { session } : {}) });
  assertActive(ctx);
  if (
    !grant ||
    typeof grant.fence !== "string" ||
    !grant.fence ||
    !grant.scope ||
    !sameScope(grant.scope, scope)
  )
    throw new SessionControlError("forbidden", "Access grant does not match the target scope");
  return grant;
}
