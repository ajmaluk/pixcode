import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelNetworkStatusEvent, ModelRequestSessionType } from "@pixcode/contracts";
import { TestAiSdkModelAdapter, TestProviderConfigFixture } from "./test-provider-config.js";
import { executeAdapterGenerateText, executeAdapterStreamText } from "./test-adapter-model.js";

const QUERY_SOURCE_HEADER = "x-pixcode-query-source";
const CAPTURE_ERROR = "query source captured";
afterEach(() => vi.unstubAllGlobals());
const providerKinds = ["anthropic", "openai", "openai-compatible"] as const;
const querySources = [
  "main_turn",
  "subagent",
  "compact",
  "session_title",
  "goal_summary_title",
  "project_memory_extract",
  "project_memory_dream",
  "project_memory_recall",
  "future.source:v2-test",
] as const;

describe.each(providerKinds)("%s query source HTTP header", (providerKind) => {
  it.each([false, true])("side_chat and request purpose are passed through separately, streaming=%s", async (streaming) => {
    const { adapter, requests } = createCapture(providerKind);
    const sources = ["main_turn", "compact", "session_title", "project_memory_recall"];
    for (const source of sources) {
      await captureCall(adapter, source, streaming, [], "side_chat");
    }
    expect(
      requests.map((request) => [
        request.headers.get("x-pixcode-session-type"),
        request.headers.get(QUERY_SOURCE_HEADER),
      ]),
    ).toEqual(sources.map((source) => ["side_chat", source]));
  });

  it.each([false, true])("passes each purpose through and isolates concurrent calls, streaming=%s", async (streaming) => {
    const { adapter, requests } = createCapture(providerKind);
    await Promise.all(
      querySources.map((querySource) => captureCall(adapter, querySource, streaming)),
    );

    expect(requests).toHaveLength(querySources.length);
    expect(requests.map((request) => request.headers.get(QUERY_SOURCE_HEADER)).sort()).toEqual(
      [...querySources].sort(),
    );
    for (const request of requests) {
      const source = request.headers.get(QUERY_SOURCE_HEADER);
      expect(request.headers.get("x-session-id")).toBe(source);
      expect(request.headers.get("x-pixcode-session-type")).toBe("main");
      expect(request.headers.get("x-static-marker")).toBe("preserved");
      expect(await request.json()).not.toHaveProperty("querySource");
    }
  });

  it.each([false, true])("missing or invalid sources must not fall back to the static header, streaming=%s", async (streaming) => {
    const { adapter, requests } = createCapture(providerKind);
    const invalidSources = [
      undefined,
      "",
      "   ",
      "compact\r\nx-injected: yes",
      "memory",
      "a".repeat(129),
      42,
    ];
    for (const querySource of invalidSources) await captureCall(adapter, querySource, streaming);

    expect(requests).toHaveLength(invalidSources.length);
    expect(requests.every((request) => !request.headers.has(QUERY_SOURCE_HEADER))).toBe(true);
  });

  it.each([false, true])("other attribution headers keep the existing SDK merge behavior, streaming=%s", async (streaming) => {
    const staticHeaders = {
      "X-Request-ID": "static-request",
      "X-Session-ID": "static-session",
      "X-PixCode-Session-Type": "other",
      "X-PixCode-Trace-ID": "static-trace",
    };
    const events: ModelNetworkStatusEvent[] = [];
    const { adapter, requests } = createCapture(providerKind, false, staticHeaders);
    await captureCall(adapter, "compact", streaming, events);

    expect(requests).toHaveLength(1);
    const started = events.find((event) => event.type === "model_request_started")!;
    expect(started).toBeDefined();
    // HEAD actual measurement: The case conflict results of SDK streaming and non-streaming are different. This function only closes query-source.
    const expectedHeaders = streaming
      ? staticHeaders
      : {
          "X-Request-ID": started.requestId,
          "X-Session-ID": "compact",
          "X-PixCode-Session-Type": "main",
          "X-PixCode-Trace-ID": started.traceId,
        };
    for (const [name, value] of Object.entries(expectedHeaders)) {
      expect(requests[0]!.headers.get(name)).toBe(value);
    }
    expect(requests[0]!.headers.get(QUERY_SOURCE_HEADER)).toBe("compact");
  });

  it.each([false, true])(
    "trims surrounding whitespace; retry keeps the source and updates the request id, streaming=%s",
    async (streaming) => {
      const events: ModelNetworkStatusEvent[] = [];
      const { adapter, requests } = createCapture(providerKind, true);
      await captureCall(adapter, "  compact  ", streaming, events);

      expect(requests).toHaveLength(2);
      expect(requests.map((request) => request.headers.get(QUERY_SOURCE_HEADER))).toEqual([
        "compact",
        "compact",
      ]);
      expect(requests[0]!.headers.get("x-request-id")).not.toBe(
        requests[1]!.headers.get("x-request-id"),
      );
      expect(events.filter((event) => event.type === "model_request_started")).toHaveLength(2);
    },
  );
});

function createCapture(
  providerKind: (typeof providerKinds)[number],
  retry = false,
  headers: Record<string, string> = {},
) {
  const requests: Request[] = [];
  const transport: typeof fetch = async (input, init) => {
    requests.push(new Request(input, init));
    return Response.json(
      { type: "error", error: { type: "invalid_request_error", message: CAPTURE_ERROR } },
      { status: retry && requests.length === 1 ? 503 : 400 },
    );
  };
  vi.stubGlobal("fetch", transport);
  const registry = new TestProviderConfigFixture({
    env: {},
    defaultHeaders: { "X-PixCode-Query-Source": "stale_default" },
    providers: {
      fixture: {
        kind: providerKind,
        apiKey: "fake-key",
        baseURL: "https://provider.example.test/v1",
        headers: {
          "x-pixcode-query-source": "stale_provider",
          "x-static-marker": "preserved",
          ...headers,
        },
      },
    },
  });
  const adapter = new TestAiSdkModelAdapter({
    registry,
    retry: { baseDelayMs: 0, maxDelayMs: 0, jitter: false, maxAttempts: retry ? 2 : 1 },
  });
  return { adapter, requests };
}

async function captureCall(
  adapter: TestAiSdkModelAdapter,
  querySource: unknown,
  streaming: boolean,
  events: ModelNetworkStatusEvent[] = [],
  sessionType: ModelRequestSessionType = "main",
) {
  const request = {
    providerId: "fixture" as never,
    modelId: "model-a" as never,
    modelRequestSessionType: sessionType,
    messages: [{ role: "user" as const, content: "header capture" }],
    metadata: {
      querySource,
      sessionId:
        typeof querySource === "string" && querySource.trim()
          ? `sess_${querySource.trim().replace(/[^a-zA-Z0-9_.:-]/gu, "_")}`
          : "sess_missing",
      // Memory's transcript switch cannot block request header propagation.
      skipTranscript: true,
    },
    statusSink: {
      publish: (event: ModelNetworkStatusEvent) => {
        events.push(event);
      },
    },
  };
  const send = async () => {
    if (streaming) {
      for await (const _event of executeAdapterStreamText(adapter, request)) {
        // Expected catch errors returned by consuming into the transport.
      }
    } else {
      await executeAdapterGenerateText(adapter, request);
    }
  };
  await expect(send()).rejects.toThrow("Provider rejected the model request.");
}
