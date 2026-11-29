import { describe, expect, it } from "vitest";
import {
  createSessionId,
  createToolCallId,
  createTraceId,
  createTurnId,
  type PermissionBrokerRequest,
  type PermissionBrokerResult,
} from "@pixcode/contracts";
import { deriveChildClientPorts } from "../src/runtime/helpers/child-client-ports.js";
import { createRefreshRuntimeHeadersBeforeModelAttempt } from "../src/runtime/methods/model-runtime-headers.js";

/**
 * docs/pixcode-protocol-model-backed-control-requests.md "Session Routing and Termination Guarantees for Backed Requests" Contract 2.
 *
 * Return to background (2026-09-09): dwf actor and legacy workflow child once inserted the workspace level port into the
 * runtime deps, so Zi runtime Bring your own `sess_dwf-…` Ask the desktop; the desktop cannot be found session,
 * The response is never sent, and the subagent hangs before the first model request. Three properties of derivation are pinned here.
 */
describe("deriveChildClientPorts", () => {
  const rootSessionId = createSessionId("root-session");
  const childSessionId = createSessionId("child-session");
  const grandchildSessionId = createSessionId("grandchild-session");

  it("Sub-session PAT recovery carries the scope and fingerprint through the core original port and is still routed to the root session", async () => {
    const received: unknown[] = [];
    const response = {
      headersApplied: true,
      requestAuth: { apiKey: "fresh-pat", accountScope: "a".repeat(64) },
    };
    const ports = deriveChildClientPorts(
      {
        providerRuntimeHeadersPort: {
          refreshBeforeModelRequest: async (input) => {
            received.push(input);
            return response;
          },
        },
      },
      { agentId: "agent", agentType: "explore", childSessionId, parentSessionId: rootSessionId },
    );
    const refresh = createRefreshRuntimeHeadersBeforeModelAttempt(
      { sessionId: childSessionId, ...ports } as never,
      {
        model: { providerId: "account", modelId: "glm" } as never,
        traceContext: { traceId: createTraceId() },
      },
    )!;
    const recovery = {
      attempt: 2,
      expectedAccountScope: "a".repeat(64),
      rejectedProjectTokenFingerprint: "b".repeat(64),
    };
    expect(await refresh(recovery)).toEqual(response);
    expect(received).toEqual([
      expect.objectContaining({
        sessionId: rootSessionId,
        expectedAccountScope: recovery.expectedAccountScope,
        rejectedProjectTokenFingerprint: recovery.rejectedProjectTokenFingerprint,
      }),
    ]);
  });

  function makeRequest(sessionId = grandchildSessionId): PermissionBrokerRequest {
    return {
      requestId: "req-1",
      sessionId,
      turnId: createTurnId(),
      traceId: createTraceId(),
      toolCallId: createToolCallId(),
      toolName: "Bash",
      input: { command: "ls" },
      mode: "build",
      ruleId: "rule-1",
      reason: "test",
      riskLevel: "low",
      requestedAt: new Date(0),
    } as PermissionBrokerRequest;
  }

  function recordingBroker() {
    const seen: PermissionBrokerRequest[] = [];
    return {
      seen,
      port: {
        requestPermission(request: PermissionBrokerRequest): Promise<PermissionBrokerResult> {
          seen.push(request);
          return Promise.resolve({ decision: "allow" } as PermissionBrokerResult);
        },
      },
    };
  }

  const originContext = {
    agentId: "agent-1",
    agentType: "explore",
    childSessionId,
    description: "child agent",
  };

  function headersInput(sessionId: ReturnType<typeof createSessionId>) {
    return {
      modelId: "model-a",
      providerId: "provider-a",
      reason: "model-request" as const,
      sessionId,
      traceContext: { traceId: createTraceId() } as never,
    };
  }

  it("Provider runtime headers request is rewritten into the parent session; two levels of nesting converge to the root", async () => {
    const seen: string[] = [];
    const parentPort = {
      shouldRefreshBeforeModelRequest: () => true,
      refreshBeforeModelRequest: async (input: { sessionId: string }) => {
        seen.push(input.sessionId);
        return { headersApplied: true };
      },
    };

    // root → child
    const childPorts = deriveChildClientPorts(
      { providerRuntimeHeadersPort: parentPort },
      { ...originContext, parentSessionId: rootSessionId },
    );
    await childPorts.providerRuntimeHeadersPort!.refreshBeforeModelRequest(
      headersInput(childSessionId),
    );
    expect(seen).toEqual([rootSessionId]);
    expect(
      childPorts.providerRuntimeHeadersPort!.shouldRefreshBeforeModelRequest?.({
        modelId: "model-a",
        providerId: "provider-a",
      }),
    ).toBe(true);

    // child → grandchild: The outer layer (the layer closer to the client) is rewritten last, and the final value must be the root session.
    const grandchildPorts = deriveChildClientPorts(
      { providerRuntimeHeadersPort: childPorts.providerRuntimeHeadersPort! },
      {
        agentId: "agent-2",
        agentType: "general-purpose",
        childSessionId: grandchildSessionId,
        description: "grandchild agent",
        parentSessionId: childSessionId,
      },
    );
    await grandchildPorts.providerRuntimeHeadersPort!.refreshBeforeModelRequest(
      headersInput(grandchildSessionId),
    );
    expect(seen).toEqual([rootSessionId, rootSessionId]);
  });

  it("Do not synthesize empty implementation when parent has no port (key is absent, not undefined value)", () => {
    const derived = deriveChildClientPorts(
      {},
      { ...originContext, parentSessionId: rootSessionId },
    );

    expect("providerRuntimeHeadersPort" in derived).toBe(false);
    expect("permissionBroker" in derived).toBe(false);
  });

  it("The permission request is rewritten to the parent session and brings the child agent origin", async () => {
    const parent = recordingBroker();

    const derived = deriveChildClientPorts(
      { permissionBroker: parent.port },
      { ...originContext, parentSessionId: rootSessionId },
    );
    await derived.permissionBroker!.requestPermission(makeRequest(childSessionId));

    expect(parent.seen).toHaveLength(1);
    expect(parent.seen[0]!.sessionId).toBe(rootSessionId);
    expect(parent.seen[0]!.origin).toMatchObject({
      kind: "subagent",
      agentId: "agent-1",
      childSessionId,
      parentSessionId: rootSessionId,
    });
  });

  it("Two levels of nesting: sessionId converges to the root, origin retains the innermost sub-agent", async () => {
    const root = recordingBroker();

    // root → child
    const childPorts = deriveChildClientPorts(
      { permissionBroker: root.port },
      { ...originContext, parentSessionId: rootSessionId },
    );
    // child → grandchild (the parent session is child itself)
    const grandchildPorts = deriveChildClientPorts(
      { permissionBroker: childPorts.permissionBroker! },
      {
        agentId: "agent-2",
        agentType: "general-purpose",
        childSessionId: grandchildSessionId,
        description: "grandchild agent",
        parentSessionId: childSessionId,
      },
    );

    await grandchildPorts.permissionBroker!.requestPermission(makeRequest());

    expect(root.seen).toHaveLength(1);
    // The outer layer (the layer closer to the client) finally rewrites the sessionId, so the final value is the root session -
    // The client only knows it.
    expect(root.seen[0]!.sessionId).toBe(rootSessionId);
    // origin in turn retains the innermost layer: the origin is the grandson proxy that actually initiated the request, not the middle layer.
    expect(root.seen[0]!.origin).toMatchObject({
      agentId: "agent-2",
      childSessionId: grandchildSessionId,
    });
  });
});
