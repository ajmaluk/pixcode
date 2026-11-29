import { randomUUID } from "node:crypto";
import type { BrowserControlPort, TraceContext } from "@pixcode/contracts";
import {
  pixcodeBrowserExecuteResultSchema,
  pixcodeBrowserListResultSchema,
  pixcodeProtocolMethods,
} from "@pixcode/shared";
import {
  protocolTraceFromTraceContext,
  requireSession,
  type PixCodeProtocolAgentServerContext,
  type PixCodeProtocolClientRequestOptions,
} from "./server-types.js";

/**
 * The broker status of a server context. The broker is created twice in the same context - used by the process-level node_repl broker
 * That (server.ts) and each app's runtime port (server-operations.ts) - state must be shared.
 *
 * Bug root cause (2026-09-30): The connection memory originally existed in their respective closures. The execute of node_repl is recorded in the process level instance.
 * The runtime's turnEnded / closeSession accesses the app instance, where I have only seen commands issued by the app instance itself (screenshot at the end of the wheel).
 * So the life cycle only reaches the desktop in the round where the picture happens to be intercepted (desktop log 2026-09-30: session sess_fc6b0f61 used
 * Browser, there is no turnEnded at all). The same applies to sub-session registration: the actor runtime is registered on the app instance, and the actor's browser
 * The request instead arrives via a process-level instance.
 */
type BrowserRoute = Omit<ReturnType<typeof buildBrowserRequestContext>, "requestId" | "turnId">;
interface BrowserConnection {
  browserId: string;
  browserGeneration: number;
  route: BrowserRoute;
  controlScopeId?: string;
  opening?: Promise<void>;
  closing?: boolean;
}

interface ProtocolBrowserBrokerState {
  scopedBackends: Set<string>;
  connectionsBySession: Map<string, Map<string, BrowserConnection>>;
  /** A subsession not known to the client (dwf/core Agent subagent) → initiates its client session. Only written by forChildSession. */
  childSessionParents: Map<string, { parentSessionId: string }>;
  /** The parent session is the child session to which the tab belongs (core Agent sub-agent, tabOwner: "parent"). */
  parentTabOwnerChildren: Set<string>;
}

const brokerStateByContext = new WeakMap<
  PixCodeProtocolAgentServerContext,
  ProtocolBrowserBrokerState
>();

function brokerState(context: PixCodeProtocolAgentServerContext): ProtocolBrowserBrokerState {
  let state = brokerStateByContext.get(context);
  if (!state) {
    state = {
      scopedBackends: new Set(),
      connectionsBySession: new Map(),
      childSessionParents: new Map(),
      parentTabOwnerChildren: new Set(),
    };
    brokerStateByContext.set(context, state);
  }
  return state;
}

/**
 * ProtocolBrowserControlBroker - agent-side BrowserControlPort implementation.
 *
 * Each call to browser-client's agent.browsers.* turns a BrowserCommand into
 * PixCode Protocol's interaction/browserExecute reverse request, by app (host→main webview/CDP)
 * Execute and return results. Injected in parallel with permission broker (createWorkspacePixCodeApp options of server-operations).
 */
export function createProtocolBrowserControlBroker(
  context: PixCodeProtocolAgentServerContext,
): BrowserControlPort {
  const state = brokerState(context);
  const { connectionsBySession, childSessionParents } = state;

  const rememberConnection = (
    {
      requestId: _requestId,
      turnId: _turnId,
      ...route
    }: ReturnType<typeof buildBrowserRequestContext>,
    browserId: string,
    browserGeneration: number,
  ) => {
    const connections = connectionsBySession.get(route.sessionId) ?? new Map();
    const backendKey = `${browserId}\u0000${browserGeneration}`;
    // Routing is also part of the resource identity; mobile/desktop and remote scopes cannot cover each other.
    const key = JSON.stringify([
      browserId,
      browserGeneration,
      route.workspaceKey,
      route.workspaceIdentity,
      route.remoteSessionId,
      route.clientMode,
    ]);
    const existing = connections.get(key);
    const connection: BrowserConnection = existing?.controlScopeId
      ? existing
      : { browserId, browserGeneration, route };
    connections.set(key, connection);
    connectionsBySession.set(route.sessionId, connections);
    if (state.scopedBackends.has(backendKey)) connection.controlScopeId ??= randomUUID();
    if (connection.controlScopeId && !connection.opening && !connection.closing) {
      connection.opening = (async () => {
        const result = await context.requestClient(
          pixcodeProtocolMethods.interactionBrowserExecute,
          {
            ...route,
            requestId: randomUUID(),
            browserId,
            browserGeneration,
            controlScopeId: connection.controlScopeId,
            command: { method: "openScope" },
          },
          pixcodeBrowserExecuteResultSchema,
        );
        if (
          result.ok &&
          result.scope?.id === connection.controlScopeId &&
          result.scope?.state === "open"
        )
          return;
        // Records are revoked only if the establishment is explicitly rejected; timeouts/lost responses do not prove that Main is not registered.
        if (
          result.scope?.id === connection.controlScopeId &&
          result.scope?.state === "rejected" &&
          connections.get(key) === connection
        ) {
          connections.delete(key);
          if (!connections.size && connectionsBySession.get(route.sessionId) === connections)
            connectionsBySession.delete(route.sessionId);
        }
        throw new Error(result.error?.message ?? "Browser scope admission was not confirmed");
      })().catch((error) => {
        // Unknown results still retain the release responsibility of the original ID; a failed flight does not mean a permanent failure, and the next business can be retried idempotently.
        connection.opening = undefined;
        throw error;
      });
    }
    return connection;
  };

  const sendLifecycle = async (
    sessionId: string,
    turnId: string | undefined,
    command:
      | { method: "turnEnded"; turnId?: string }
      | { method: "closeSession"; closeTabs?: boolean },
  ): Promise<void> => {
    const connections = connectionsBySession.get(sessionId);
    if (!connections) return;
    const results = await Promise.allSettled(
      [...connections].map(async ([key, connection]) => {
        const { browserId, browserGeneration, route, controlScopeId } = connection;
        if (command.method === "closeSession") connection.closing = true;
        // Wait for the creation result first; refuse to create deleted records. If the result is unknown, it will still be handed over to the owner to confirm the release.
        if (connection.opening) await connection.opening.catch(() => undefined);
        if (connections.get(key) !== connection) return;
        const result = await context.requestClient(
          pixcodeProtocolMethods.interactionBrowserExecute,
          {
            ...route,
            requestId: randomUUID(),
            ...(turnId ? { turnId } : {}),
            browserId,
            browserGeneration,
            ...(controlScopeId ? { controlScopeId } : {}),
            command:
              controlScopeId && command.method === "closeSession"
                ? { method: "releaseScope", closeTabs: command.closeTabs }
                : command,
          },
          pixcodeBrowserExecuteResultSchema,
        );
        if (!result.ok)
          throw new Error(result.error?.message ?? "Browser lifecycle request failed");
        if (
          controlScopeId &&
          command.method === "closeSession" &&
          (result.scope?.id !== controlScopeId ||
            !["released", "absent"].includes(result.scope.state))
        ) {
          throw new Error("Browser scope release was not confirmed by owner");
        }
        // allSettled cannot swallow failure, nor can it allow the old shutdown callback to delete subsequently registered new control resources.
        if (command.method === "closeSession" && connections.get(key) === connection) {
          connections.delete(key);
        }
      }),
    );
    if (connections.size === 0 && connectionsBySession.get(sessionId) === connections) {
      connectionsBySession.delete(sessionId);
    }
    const errors = results.flatMap((result) =>
      result.status === "rejected" ? [result.reason] : [],
    );
    if (errors.length) throw new AggregateError(errors, "Browser lifecycle cleanup failed");
  };

  const port: BrowserControlPort = {
    async list({ sessionId, turnId, traceContext, signal }) {
      const result = await context.requestClient(
        pixcodeProtocolMethods.interactionBrowserList,
        buildBrowserRequestContext(context, state, { sessionId, turnId, traceContext }),
        pixcodeBrowserListResultSchema,
        buildRequestOptions(traceContext, signal),
      );
      for (const browser of result.browsers) {
        if (browser.metadata?.controlScopes === "1")
          state.scopedBackends.add(`${browser.id}\u0000${browser.generation}`);
      }
      return result.browsers;
    },

    async execute({
      browserId,
      browserGeneration,
      sessionId,
      turnId,
      command,
      traceContext,
      signal,
    }) {
      const requestContext = buildBrowserRequestContext(context, state, {
        sessionId,
        turnId,
        traceContext,
      });
      // Pass session verification first and then remember the connection: Rejected requests (unregistered/closed subsessions) must not leave entries in the shared state.
      // The connection is recorded under the ownership of the actually issued tab: for child agents that share the parent session tab, their connections will be terminated by the life cycle of the parent session.
      const connection = rememberConnection(requestContext, browserId, browserGeneration);
      if (connection.closing) throw new Error("Browser control scope is closing");
      if (connection.opening) await connection.opening;
      if (connection.closing) throw new Error("Browser control scope is closing");
      const scopeContext = connection.controlScopeId
        ? { controlScopeId: connection.controlScopeId }
        : {};
      const cancelBackendRequest = () => {
        // Only canceling the requestClient on the agent side will allow the CDP action of host/main to continue executing.
        // Here, the same backend/generation is used to send the internal cancelRequest, and main interrupts the waiter according to the original requestId;
        // When the issued action cannot be proven to have no side effects, the manager returns the uncertain flag.
        void context
          .requestClient(
            pixcodeProtocolMethods.interactionBrowserExecute,
            {
              // Cancellation is an admitted request; desktop actions must be canceled even if the runtime is stopping.
              ...requestContext,
              ...scopeContext,
              requestId: randomUUID(),
              browserId,
              browserGeneration,
              command: { method: "cancelRequest", requestId: requestContext.requestId },
            },
            pixcodeBrowserExecuteResultSchema,
            buildRequestOptions(traceContext, undefined),
          )
          .catch(() => undefined);
      };
      if (signal?.aborted) cancelBackendRequest();
      else signal?.addEventListener("abort", cancelBackendRequest, { once: true });
      try {
        return await context.requestClient(
          pixcodeProtocolMethods.interactionBrowserExecute,
          {
            ...requestContext,
            ...scopeContext,
            browserId,
            browserGeneration,
            command,
          },
          pixcodeBrowserExecuteResultSchema,
          buildRequestOptions(traceContext, signal),
        );
      } finally {
        signal?.removeEventListener("abort", cancelBackendRequest);
      }
    },

    async turnEnded({ sessionId, turnId }) {
      await sendLifecycle(sessionId, turnId, { method: "turnEnded", turnId });
    },

    async closeSession({ sessionId, turnId }) {
      await sendLifecycle(sessionId, turnId, { method: "closeSession" });
    },

    forChildSession({ childSessionId, parentSessionId, tabOwner = "child" }) {
      const binding = { parentSessionId };
      childSessionParents.set(childSessionId, binding);
      const release = () => {
        if (childSessionParents.get(childSessionId) !== binding) return;
        childSessionParents.delete(childSessionId);
        state.parentTabOwnerChildren.delete(childSessionId);
      };
      if (tabOwner === "parent") {
        state.parentTabOwnerChildren.add(childSessionId);
        // The tab belongs to the current conversation: the end of the subagent's turn or the end of the run cannot end/close the tab for the parent session.
        // That will free the tab the user is looking at. The closing is handled by the parent session's own turnEnded / closeSession.
        return {
          list: port.list,
          execute: port.execute,
          async turnEnded() {},
          async closeSession() {
            release();
          },
        };
      }
      state.parentTabOwnerChildren.delete(childSessionId);
      return {
        list: port.list,
        execute: port.execute,
        turnEnded: port.turnEnded,
        async closeSession({ sessionId, turnId }) {
          if (childSessionParents.get(childSessionId) !== binding) return;
          // The temporary tab of the independent sub-session needs to be closed; on failure, resources and bindings are retained for the owner to finally finish and retry.
          await sendLifecycle(sessionId, turnId, { method: "closeSession", closeTabs: true });
          release();
        },
      };
    },
  };
  return port;
}

function buildBrowserRequestContext(
  context: PixCodeProtocolAgentServerContext,
  state: ProtocolBrowserBrokerState,
  input: {
    sessionId: string;
    turnId?: string;
    traceContext?: TraceContext;
  },
) {
  // The workspace/clientMode of the sub-session is the client session that initiated it; the sessionId issued is that of the desktop browser scope
  // tab ownership, not routing identity (docs/pixcode-protocol-model-backed-control-requests.md contract 4): used by dwf subagents
  // The child session's own, core Agent sub-agent uses the parent session's. If there is no registration, please search according to the original ID. If you cannot find it, you will be rejected.
  const parentSessionId = state.childSessionParents.get(input.sessionId)?.parentSessionId;
  const record = requireSession(context, parentSessionId ?? input.sessionId);
  const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
  const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
  const workspacePath = record.workspace.workspacePath;

  return {
    requestId: randomUUID(),
    // The core Agent sub-agent shares the tab of the parent session: the desktop determines the tab ownership and panel expansion based on the sessionId.
    // The subsession id is not recognized by the desktop, and the tab opened with it does not expand the panel or appear in any dialog.
    sessionId:
      parentSessionId !== undefined && state.parentTabOwnerChildren.has(input.sessionId)
        ? parentSessionId
        : input.sessionId,
    ...((input.turnId ?? input.traceContext?.turnId)
      ? { turnId: String(input.turnId ?? input.traceContext?.turnId) }
      : {}),
    // The workspacePath may be the same in different remote workspaces, and the isolation key must be used first.
    // workspaceIdentity, to avoid browser backend/tab ownership cross-workspace threading.
    workspaceKey: workspaceIdentity ?? workspacePath,
    workspacePath,
    ...(workspaceIdentity ? { workspaceIdentity } : {}),
    ...(remoteSessionId ? { remoteSessionId } : {}),
    clientMode: record.deliveryKind ?? "desktop-continuous",
    sessionContext: "live" as const,
  };
}

function buildRequestOptions(
  traceContext: TraceContext | undefined,
  signal: AbortSignal | undefined,
): PixCodeProtocolClientRequestOptions {
  return {
    ...(signal ? { signal } : {}),
    ...(traceContext ? { trace: protocolTraceFromTraceContext(traceContext) } : {}),
  };
}
