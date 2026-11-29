import {
  SessionControlError,
  type AppSessionControl,
  type AppSessionTrustedContext,
  type AppTrustedContext,
} from "@pixcode/session-control/contracts";
import {
  appControlCancelMethod,
  appControlCancelResultSchema,
  appControlProtocol,
} from "@pixcode/shared";
import type { AppControlAction } from "@pixcode/shared";
import type { PixCodeProtocolTrace } from "@pixcode/shared";
import type { AppSessionControlBinding, AppSessionControlBindingOptions } from "./contract.js";
export type { AppSessionControlBinding, AppSessionControlBindingOptions } from "./contract.js";

const CONTROL_REQUEST_TIMEOUT_MS = 60_000;
const CONTROL_WAIT_TIMEOUT_MS = 310_000;

export function createAppSessionControlBinding(
  options: AppSessionControlBindingOptions,
): AppSessionControlBinding {
  const rootSession = {
    kind: "app" as const,
    workspacePath: options.workspacePath,
    sessionId: options.sessionId,
    ...(options.workspaceIdentity ? { workspaceIdentity: options.workspaceIdentity } : {}),
    ...(options.sourceServerId ? { sourceServerId: options.sourceServerId } : {}),
  };
  const context = (): AppSessionTrustedContext => ({
    callerId: options.sessionId,
    rootSession,
    allowedScopes: [{ ...rootSession, scope: "workspace" }],
  });
  async function call<A extends AppControlAction>(
    action: A,
    trusted: AppTrustedContext,
    input: unknown,
  ) {
    if (
      // Only the model tool (session class caller) is forwarded here; the client class caller is only constructed by the App Host and will not go through the CLI.
      trusted.caller === "client" ||
      trusted.rootSession.sessionId !== options.sessionId ||
      trusted.rootSession.workspacePath !== options.workspacePath ||
      trusted.rootSession.workspaceIdentity !== options.workspaceIdentity ||
      trusted.rootSession.sourceServerId !== options.sourceServerId ||
      !trusted.toolCallId
    ) {
      throw new SessionControlError(
        "forbidden",
        "App session control requires the bound root session and tool call.",
      );
    }
    trusted.signal?.throwIfAborted();
    const endpoint = appControlProtocol[action];
    const params = endpoint.params.parse({
      callerSessionId: options.sessionId,
      callId: trusted.toolCallId,
      ...(trusted.turnId ? { turnId: trusted.turnId } : {}),
      input,
    });
    const trace: PixCodeProtocolTrace | undefined = trusted.traceId
      ? { traceId: trusted.traceId }
      : undefined;
    const cancel = () => {
      // Tool cancellation can only release the observation of the call, and does not issue an interrupt, let alone retry the target task as if it has not been accepted.
      void options
        .requestClient(
          appControlCancelMethod,
          { callerSessionId: options.sessionId, callId: trusted.toolCallId },
          appControlCancelResultSchema,
          { timeoutMs: CONTROL_REQUEST_TIMEOUT_MS, trace },
        )
        .catch(() => undefined);
    };
    trusted.signal?.addEventListener("abort", cancel, { once: true });
    try {
      const result = endpoint.result.parse(
        await options.requestClient<unknown>(endpoint.method, params, endpoint.result, {
          signal: trusted.signal,
          trace,
          timeoutMs:
            action === "waitSessions" ? CONTROL_WAIT_TIMEOUT_MS : CONTROL_REQUEST_TIMEOUT_MS,
        }),
      );
      if (!result.ok) throw new SessionControlError(result.error.code, result.error.message);
      return result.result;
    } finally {
      trusted.signal?.removeEventListener("abort", cancel);
    }
  }
  // Limited method mapping corresponds to shared endpoint one-to-one; it only performs transmission and does not rerun App use cases or create runtime in CLI.
  const control: AppSessionControl = {
    listProjects: (ctx, input) =>
      call("listProjects", ctx, input) as ReturnType<AppSessionControl["listProjects"]>,
    listSessions: (ctx, input) =>
      call("listSessions", ctx, input) as ReturnType<AppSessionControl["listSessions"]>,
    readSession: (ctx, input) =>
      call("readSession", ctx, input) as ReturnType<AppSessionControl["readSession"]>,
    createSession: (ctx, input) =>
      call("createSession", ctx, input) as ReturnType<AppSessionControl["createSession"]>,
    forkSession: (ctx, input) =>
      call("forkSession", ctx, input) as ReturnType<AppSessionControl["forkSession"]>,
    sendToSession: (ctx, input) =>
      call("sendToSession", ctx, input) as ReturnType<AppSessionControl["sendToSession"]>,
    waitSessions: (ctx, input) =>
      call("waitSessions", ctx, input) as ReturnType<AppSessionControl["waitSessions"]>,
    interruptSession: (ctx, input) =>
      call("interruptSession", ctx, input) as ReturnType<AppSessionControl["interruptSession"]>,
    renameSession: (ctx, input) =>
      call("renameSession", ctx, input) as ReturnType<AppSessionControl["renameSession"]>,
    openSession: (ctx, input) =>
      call("openSession", ctx, input) as ReturnType<AppSessionControl["openSession"]>,
    setSessionArchived: (ctx, input) =>
      call("setSessionArchived", ctx, input) as ReturnType<AppSessionControl["setSessionArchived"]>,
    setSessionPinned: (ctx, input) =>
      call("setSessionPinned", ctx, input) as ReturnType<AppSessionControl["setSessionPinned"]>,
  };
  return { kind: "app", control, context };
}
