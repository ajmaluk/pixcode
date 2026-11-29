import { describe, expect, it } from "vitest";
import {
  CoreErrorType,
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
} from "@pixcode/contracts";
import { PermissionService, defaultPermissionConfig } from "../src/permission/service.js";
import { createToolExecutor } from "../src/tool/executor.js";
import { createToolRegistry } from "../src/tool/registry.js";
import { modelContentForToolResult } from "../src/runtime/helpers/tool-result.js";
import type { ToolEntry, ToolExecutionContext } from "../src/tool/types.js";

/**
 * Spec 0.15: Tools can append reconciliation instructions to the error text when the call times out or cancels before the handler returns.
 *
 * The session control writing tool relies on the receipt to hand over the request identity to the model; but when the receipt is not sent back, the model only sees "timed out" and cannot get it.
 * The identity can only make a new request, so re-establish the session or re-send the message. The executor calls on both errors
 * `describeUnsettledCall` allows the identity to be sent to the model along with an error.
 */
const NOTE = "requestId=R1; pass it as retryOf to retry this exact request.";

function entry(input: {
  name: string;
  timeoutMs: number;
  handler: (context: ToolExecutionContext) => Promise<unknown>;
  describeUnsettledCall?: ToolEntry["describeUnsettledCall"];
}): ToolEntry {
  return {
    capability: "test",
    metadata: {
      name: input.name,
      description: "test tool",
      readOnly: false,
      destructive: false,
      concurrentSafe: false,
      timeoutMs: input.timeoutMs,
      maxOutputBytes: 1000,
      sideEffectScope: "none",
      riskLevel: "low",
      needsApproval: false,
    },
    handler: (_input: unknown, context: ToolExecutionContext) => input.handler(context),
    inputSchema: { type: "object", properties: {} },
    outputSchema: { type: "object", properties: {} },
    ...(input.describeUnsettledCall ? { describeUnsettledCall: input.describeUnsettledCall } : {}),
  } as unknown as ToolEntry;
}

/** A handler that never returns: only timeout or cancellation can end it. */
const hang = (context: ToolExecutionContext) =>
  new Promise<never>((_resolve, reject) => {
    context.abortSignal.addEventListener("abort", () => reject(context.abortSignal.reason));
  });

async function run(tool: ToolEntry, options: { signal?: AbortSignal } = {}) {
  const sessionId = createSessionId("unsettled-call");
  const turnId = createTurnId("unsettled-call");
  const traceContext = createRootTraceContext({ sessionId, turnId });
  const registry = createToolRegistry();
  registry.register(tool);
  const executor = createToolExecutor({
    emitEvent: async () => undefined,
    permissionService: new PermissionService(defaultPermissionConfig),
    registry,
    sessionId,
    turnId,
    traceContext,
  });
  const callId = createToolCallId("unsettled-call");
  const result = await executor.execute(
    { id: callId, input: { probe: true }, name: tool.metadata.name },
    { traceContext, ...options },
  );
  return { result, callId, text: String(modelContentForToolResult(result)) };
}

describe("describeUnsettledCall", () => {
  it("appends the note to a timeout and passes the call's input and id", async () => {
    const seen: unknown[] = [];
    const { result, callId, text } = await run(
      entry({
        name: "TimesOut",
        timeoutMs: 20,
        handler: hang,
        describeUnsettledCall: (input, toolCallId) => {
          seen.push({ input, toolCallId });
          return NOTE;
        },
      }),
    );
    expect(result.success).toBe(false);
    expect(result.error?.type).toBe(CoreErrorType.ToolTimeout);
    expect(text).toContain("timed out after 20ms");
    expect(text).toContain(NOTE);
    expect(seen).toEqual([{ input: { probe: true }, toolCallId: callId }]);
  });

  it("appends the note when the call is cancelled mid-execution", async () => {
    const controller = new AbortController();
    const pending = run(
      entry({
        name: "Cancelled",
        timeoutMs: 60_000,
        handler: (context) => {
          // The handler has already been executed (the request may have been submitted) before being canceled - this is the moment when identity is required.
          setTimeout(() => controller.abort(), 10);
          return hang(context);
        },
        describeUnsettledCall: () => NOTE,
      }),
      { signal: controller.signal },
    );
    const { result, text } = await pending;
    expect(result.success).toBe(false);
    expect(result.error?.type).toBe(CoreErrorType.ToolCancelled);
    expect(text).toContain(NOTE);
  });

  it("leaves a timeout untouched for tools that do not declare it", async () => {
    const { result, text } = await run(
      entry({ name: "PlainTimeout", timeoutMs: 20, handler: hang }),
    );
    expect(result.error?.type).toBe(CoreErrorType.ToolTimeout);
    expect(text).not.toContain("requestId");
  });

  // Only works on timeout and cancellation: the error thrown by the handler itself occurs where it can return structured results.
  // Session control converts the exception after submission into a receipt with requestId, so it should not be appended here.
  it("does not touch errors the handler throws itself", async () => {
    const { result, text } = await run(
      entry({
        name: "Throws",
        timeoutMs: 60_000,
        handler: async () => {
          throw new Error("owner refused");
        },
        describeUnsettledCall: () => NOTE,
      }),
    );
    expect(result.success).toBe(false);
    expect(text).toContain("owner refused");
    expect(text).not.toContain(NOTE);
  });

  it("skips the note when the tool returns nothing to add", async () => {
    const { text } = await run(
      entry({
        name: "NothingToAdd",
        timeoutMs: 20,
        handler: hang,
        describeUnsettledCall: () => undefined,
      }),
    );
    expect(text).toContain("timed out after 20ms");
    expect(text).not.toContain("requestId");
  });
});
