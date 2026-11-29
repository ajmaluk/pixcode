import { describe, expect, it, vi } from "vitest";
import {
  createModelId,
  createModelProviderId,
  type ModelNetworkStatusEvent,
} from "@pixcode/contracts";
import { createStatusContext, publishModelStatus } from "../src/model/runner-status.js";

const event: ModelNetworkStatusEvent = {
  attempt: 1,
  maxAttempts: 1,
  providerId: createModelProviderId("provider"),
  modelId: createModelId("model"),
  requestId: "request",
  timestamp: "2026-07-22T00:00:00.000Z",
  traceId: "trace" as never,
  transport: "http",
  type: "model_request_started",
};

describe("publishModelStatus", () => {
  it("Bring Core stream recovery attribution to all Adapter status events", () => {
    const streamRecovery = {
      attemptId: "recovery-attempt",
      maxRetries: 10,
      recoveredFromRequestId: "failed-request",
      retryNumber: 2,
    };
    const context = createStatusContext({
      maxAttempts: 1,
      request: {
        messages: [],
        streamRecovery,
      },
      resolved: {
        baseURL: "https://api.example.com/v1",
        providerKind: "anthropic",
        providerId: event.providerId,
        modelId: event.modelId,
      } as never,
      transport: "sse",
    });

    expect(context.streamRecovery).toEqual(streamRecovery);
  });

  it("Deliver request sink and adapter telemetry sink at the same time", async () => {
    const requestPublish = vi.fn();
    const telemetryPublish = vi.fn();
    await publishModelStatus(event, {
      requestStatusSink: { publish: requestPublish },
      statusSink: { publish: telemetryPublish },
    });
    expect(requestPublish).toHaveBeenCalledWith(event);
    expect(telemetryPublish).toHaveBeenCalledWith(event);
  });

  it("The same sink will not be delivered repeatedly", async () => {
    const publish = vi.fn();
    const sink = { publish };
    await publishModelStatus(event, { requestStatusSink: sink, statusSink: sink });
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("The original failure is only handed over to the process-level observation sink and does not enter the request sink.", async () => {
    const failureEvent: ModelNetworkStatusEvent = {
      ...event,
      durationMs: 10,
      message: "Provider request failed.",
      reason: "network_error",
      retryable: false,
      type: "model_request_failed",
    };
    const rawError = Object.assign(new Error("socket reset by peer"), {
      code: "ECONNRESET",
    });
    const requestPublish = vi.fn();
    const telemetryPublish = vi.fn();
    const telemetryPublishFailure = vi.fn();

    await publishModelStatus(failureEvent, {
      failureError: rawError,
      requestStatusSink: { publish: requestPublish },
      statusSink: {
        publish: telemetryPublish,
        publishFailure: telemetryPublishFailure,
      },
    });

    expect(requestPublish).toHaveBeenCalledWith(failureEvent);
    expect(requestPublish).not.toHaveBeenCalledWith(failureEvent, rawError);
    expect(telemetryPublish).not.toHaveBeenCalled();
    expect(telemetryPublishFailure).toHaveBeenCalledWith(failureEvent, rawError);
  });

  it("When one sink fails, it will still deliver to another sink without polluting the main link of the model.", async () => {
    const logger = {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    };
    const telemetryPublish = vi.fn();
    await expect(
      publishModelStatus(event, {
        logger: logger as never,
        requestStatusSink: {
          publish: () => {
            throw new Error("usage sink unavailable");
          },
        },
        statusSink: { publish: telemetryPublish },
      }),
    ).resolves.toBeUndefined();
    expect(telemetryPublish).toHaveBeenCalledWith(event);
    expect(logger.warn).toHaveBeenCalledOnce();
  });
});
