import { expect, it, vi } from "vitest";
// Large factory modules are loaded during the preparation phase to avoid conversion overhead from eating up the timeout budget of the port behavior use case.
import { createWorkspacePixCodeApp } from "../src/pixcode-protocol/workspace-model-runtime.js";
import { createProviderRuntimeHeadersPort } from "../src/pixcode-protocol/provider-runtime-headers.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";
import type { PixCodeAppOptions } from "../src/app/types.js";
import type { PixCodeProviderRuntimeHeadersRequestParams } from "@pixcode/shared";
const workspace = {
  workspacePath: "/work",
  workspaceIdentity: "ssh:host:/work",
  workspaceKey: "ssh:host:/work",
};
it("The real factory is also equipped with a unique request port, and the complete account is transparently transmitted without writing the old ModelRef", async () => {
  const requestAuth = { apiKey: "team-key", headers: { "X-Team": "team-a" } };
  const requestClient = vi.fn(
    async (_method: string, _params: PixCodeProviderRuntimeHeadersRequestParams) => ({
      headersApplied: true,
      requestAuth,
    }),
  );
  const createPixCodeApp = vi.fn(async (_options: Omit<PixCodeAppOptions, "providerRegistry">) => ({}));
  await createWorkspacePixCodeApp(
    {
      deps: { createPixCodeApp },
      requestClient,
      notify: vi.fn(),
    } as unknown as PixCodeProtocolAgentServerContext,
    workspace,
    {},
  );
  const port = createPixCodeApp.mock.calls[0]![0].providerRuntimeHeadersPort!;
  const input = {
    sessionId: "session",
    providerId: "account:pixcode-team-coding-plan",
    modelId: "glm",
    traceContext: { traceId: "test-trace" },
    accountAccess: {
      type: "account",
      accountType: "pixcode",
      mode: "team-coding-plan",
      entitled: true,
    } as const,
    reason: "model-request" as const,
  };
  vi.spyOn(Date, "now").mockReturnValue(1);
  try {
    await expect(port.refreshBeforeModelRequest(input)).resolves.toEqual({
      headersApplied: true,
      requestAuth,
    });
    await port.refreshBeforeModelRequest(input);
    const first = requestClient.mock.calls[0]![1];
    const second = requestClient.mock.calls[1]![1];
    expect(first).toMatchObject({
      workspace,
      modelSelection: { providerId: input.providerId, modelId: "glm" },
      accountAccess: input.accountAccess,
    });
    expect(first).not.toHaveProperty("modelRef");
    expect(second.requestId).not.toBe(first.requestId);
  } finally {
    vi.restoreAllMocks();
  }
});
it("Send a dedicated cancellation notification to the Host for the same request after canceling runtime headers reverse RPC", async () => {
  const controller = new AbortController();
  const notify = vi.fn();
  const requestClient = vi.fn(
    (_method, _params, _schema, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        });
      }),
  );
  const port = createProviderRuntimeHeadersPort(
    { requestClient, notify } as unknown as PixCodeProtocolAgentServerContext,
    workspace,
  );
  const pending = port.refreshBeforeModelRequest({
    traceContext: { traceId: "test-trace" },
    sessionId: "session",
    turnId: "turn",
    providerId: "account:pixcode-start-plan",
    modelId: "glm",
    reason: "model-request",
    abortSignal: controller.signal,
  });
  controller.abort();
  await expect(pending).rejects.toThrow("aborted");
  expect(notify).toHaveBeenCalledExactlyOnceWith({
    method: "interaction/providerRuntimeHeadersCancelled",
    trace: { traceId: "test-trace" },
    params: {
      workspace,
      sessionId: "session",
      requestId: requestClient.mock.calls[0]![1].requestId,
    },
  });
});
it("No cancellation is sent on success or normal error, the original response and failure reason are retained", async () => {
  const notify = vi.fn();
  const response = {
    headersApplied: true,
    requestAuth: { headers: { "X-Runtime-Token": "test" } },
  };
  const requestClient = vi
    .fn()
    .mockResolvedValueOnce(response)
    .mockRejectedValueOnce(new Error("network-failure"));
  const port = createProviderRuntimeHeadersPort(
    { requestClient, notify } as unknown as PixCodeProtocolAgentServerContext,
    workspace,
  );
  const input = {
    traceContext: { traceId: "test-trace" },
    sessionId: "session",
    providerId: "account:pixcode-start-plan",
    modelId: "glm",
    reason: "model-request" as const,
  };
  expect(await port.refreshBeforeModelRequest(input)).toEqual(response);
  await expect(port.refreshBeforeModelRequest(input)).rejects.toThrow("network-failure");
  expect(notify).not.toHaveBeenCalled();
});

// Use real RPC pending/timeout/response implementation to avoid mocks from creating timeouts to cover up unconfigured time limits.
it("No response fails and is canceled after the total time limit. Late responses are invalid and the next request can succeed.", async () => {
  const { PixCodeProtocolAgentServer } = await import("../src/pixcode-protocol/server.js");
  vi.useFakeTimers();
  try {
    const server = new PixCodeProtocolAgentServer({ createPixCodeApp: vi.fn() });
    const sink = vi.fn();
    server.setNotificationSink(sink);
    const context = (server as unknown as { context: PixCodeProtocolAgentServerContext }).context;
    const port = createProviderRuntimeHeadersPort(context, workspace);
    const input = {
      traceContext: { traceId: "timeout-trace" },
      sessionId: "session",
      providerId: "account:pixcode-start-plan",
      modelId: "glm",
      reason: "model-request" as const,
    };
    const baselineTimers = vi.getTimerCount();
    const result = port.refreshBeforeModelRequest(input).catch((error: unknown) => error);
    const request = sink.mock.calls[0]![0];
    await vi.advanceTimersByTimeAsync(179_999);
    expect(sink).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(baselineTimers + 1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sink).toHaveBeenCalledTimes(2);
    const error = await result;
    expect(error).toMatchObject({ code: -32022 });
    expect((error as Error).message).toContain("request timed out");
    expect((error as Error).cause).toMatchObject({ code: -32022 });
    expect(sink.mock.calls[1]![0]).toEqual({
      method: "interaction/providerRuntimeHeadersCancelled",
      trace: { traceId: "timeout-trace" },
      params: { workspace, sessionId: "session", requestId: request.params.requestId },
    });
    expect(vi.getTimerCount()).toBe(baselineTimers);
    const response = {
      headersApplied: true,
      requestAuth: {
        headers: {
          "X-Runtime-Token": "fresh",
          "X-Runtime-Region": "cn",
        },
      },
    };
    await server.handleMessage({ id: request.id, result: response });
    const next = port.refreshBeforeModelRequest(input);
    const nextRequest = sink.mock.calls[2]![0];
    expect(nextRequest.params.requestId).not.toBe(request.params.requestId);
    await server.handleMessage({ id: nextRequest.id, result: response });
    await expect(next).resolves.toEqual(response);
    expect(vi.getTimerCount()).toBe(baselineTimers);
  } finally {
    vi.useRealTimers();
  }
});

it("The idle scope is retained through execution projection and private reverse RPC, and the SSH workspace identity remains unchanged.", async () => {
  const { createModelExecutionContext } = await import("../src/pixcode-protocol/model-execution.js");
  const {
    pixcodeSessionSendParamsSchema,
    pixcodeProviderRuntimeHeadersRequestParamsSchema,
    pixcodeProviderRuntimeHeadersResponseSchema,
  } = await import("@pixcode/shared");
  const accountScope = "a".repeat(64);
  const execution = createModelExecutionContext(
    pixcodeSessionSendParamsSchema.parse({
      sessionId: "session",
      content: "continue",
      modelSelection: { providerId: "idle", modelId: "glm" },
      modelExecution: {
        selectionScope: "execution",
        requestAuth: { apiKey: "jwt", accountScope, headers: { "X-Off-Peak-Ticket-ID": "ticket" } },
      },
    }).modelExecution!,
  );
  const auth = await execution.requestDependencies!.requestAuth!.source!.resolve({
    attempt: 1,
    providerId: "idle",
    modelId: "glm",
  });
  expect(auth?.accountScope).toBe(accountScope);
  const requestClient = vi.fn(async (_method, params) => {
    expect(pixcodeProviderRuntimeHeadersRequestParamsSchema.parse(params)).toMatchObject({
      expectedAccountScope: accountScope,
      rejectedProjectTokenFingerprint: "b".repeat(64),
      workspace,
    });
    return pixcodeProviderRuntimeHeadersResponseSchema.parse({
      headersApplied: true,
      requestAuth: { apiKey: "fresh-pat", accountScope },
    });
  });
  const port = createProviderRuntimeHeadersPort(
    { requestClient, notify: vi.fn() } as unknown as PixCodeProtocolAgentServerContext,
    workspace,
  );
  await expect(
    port.refreshBeforeModelRequest({
      sessionId: "session",
      providerId: "account:pixcode-off-peak",
      modelId: "glm",
      reason: "model-request",
      traceContext: { traceId: "test-trace" },
      expectedAccountScope: auth?.accountScope,
      rejectedProjectTokenFingerprint: "b".repeat(64),
      accountAccess: {
        type: "account",
        accountType: "pixcode",
        mode: "off-peak",
        entitled: true,
      },
    }),
  ).resolves.toMatchObject({ requestAuth: { apiKey: "fresh-pat", accountScope } });
});
