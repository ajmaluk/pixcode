// @vitest-environment node
/**
 * MCP result projection: priority model visible content, empty content falls back to structuredContent.
 *
 * Background (2026-08-19 Product Feedback): Successful results such as CUA carry structuredContent: undefined
 * When the key is empty, the generic bridge still appends "Structured content:\n" (stringify(undefined)
 * is an empty string), the model sees an uninformative tail every time.
 *
 * The producer writes the error recovery details required by the model into content, and the application reads structuredContent.
 */
import { describe, expect, it } from "vitest";

import { formatMcpToolResult, registerMcpTools } from "../src/mcp/index.js";
import { createMcpAppProvidedToolEntry } from "../src/mcp/app-tools.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { McpPort } from "@pixcode/shared";

describe("formatMcpToolResult structuredContent projection", () => {
  // Minimal mock port (same shape as createMockMcpPort of mcp-tool-bridge.test.ts);
  // This use case group only consumes the descriptor→entry registration of registerMcpTools, and the port is not called.
  const createMockMcpPort = (): McpPort =>
    ({
      connectConfiguredServers: async () => ({ statuses: {}, tools: [] }),
      connectServer: async () => ({
        status: "connected",
        transport: "stdio",
        toolCount: 1,
        updatedAt: "now",
      }),
      disconnectServer: async () => undefined,
      status: async () => ({}),
      listTools: async () => [],
      callTool: async () => ({ content: [] }),
      close: async () => {},
    }) as McpPort;

  function structuredToolEntry(toolName = "structured", serverName = "modern") {
    const registry = createToolRegistry();
    registerMcpTools(registry, createMockMcpPort(), [
      {
        serverName,
        toolName,
        inputSchema: { type: "object" },
      },
    ]);
    return registry.get(`mcp__${serverName}__${toolName}`);
  }

  it("Undefined values ​​are not projected (CUA success result empty tail repair)", () => {
    const entry = structuredToolEntry();
    expect(
      entry?.formatModelContent?.({
        content: [{ type: "text", text: '{"pid":18067}' }],
        structuredContent: undefined,
      }),
    ).toBe('{"pid":18067}');
  });

  it("null / empty object / empty array value is also not projected", () => {
    const entry = structuredToolEntry();
    for (const empty of [null, {}, []]) {
      expect(
        entry?.formatModelContent?.({
          content: [{ type: "text", text: "ok" }],
          structuredContent: empty,
        }),
      ).toBe("ok");
    }
  });

  it("Error results also take priority content", () => {
    expect(
      structuredToolEntry()?.formatModelContent?.({
        content: [{ type: "text", text: "blocked" }],
        isError: true,
        structuredContent: { action_sent: true, request_delivery_state: "possibly_sent" },
      }),
    ).toBe("MCP tool returned an error:\nblocked");
  });

  it.each([null, {}, [], false, 0, "result", [1, 2]])(
    "empty content falls back to the JSON value %j",
    (structuredContent) => {
      expect(
        structuredToolEntry()?.formatModelContent?.({
          content: [{ type: "text", text: "" }],
          structuredContent,
        }),
      ).toBe(`Structured content:\n${JSON.stringify(structuredContent, null, 2)}`);
    },
  );

  describe.each(["tavily_search", "tavily_extract", "lookup_record"])("%s", (toolName) => {
    it.each(["tavily", "custom_search", "plugin_tavily_search"])(
      "the same JSON is projected once, with the server name %s",
      (serverName) => {
        const structuredContent = {
          results: [{ url: "https://example.com", content: "unique result" }],
          response_time: 0.2,
        };
        const text = JSON.stringify(
          {
            response_time: 0.2,
            results: [{ content: "unique result", url: "https://example.com" }],
          },
          null,
          2,
        );
        const output = { content: [{ type: "text", text }], structuredContent };
        const original = structuredClone(output);

        expect(structuredToolEntry(toolName, serverName)?.formatModelContent?.(output)).toBe(text);
        expect(output).toEqual(original);
      },
    );

    it.each([
      ["non-JSON", { results: ["complete result"] }],
      ['{"results":["partial result"]}', { results: ["complete result"] }],
      ['{"results":["complete result"]}', { results: ["complete result"], failed_results: ["failed"] }],
      ["[2,1]", [1, 2]],
      ['"1"', 1],
    ])("Prioritize content, no need to parse or compare JSON %s", (text, structuredContent) => {
      const result = structuredToolEntry(toolName)?.formatModelContent?.({
        content: [{ type: "text", text }],
        structuredContent,
      });
      expect(result).toBe(text);
    });

    it.each([[[1, "two"]], ["result"], [false], [0]])("supports JSON value %j", (structuredContent) => {
      const text = JSON.stringify(structuredContent);
      expect(
        structuredToolEntry(toolName)?.formatModelContent?.({
          content: [{ type: "text", text }],
          structuredContent,
        }),
      ).toBe(text);
    });

    it("Keep additional instructions, images and resources", () => {
      const structuredContent = { results: ["unique result"] };
      const text = JSON.stringify(structuredContent);
      const result = structuredToolEntry(toolName)?.formatModelContent?.({
        content: [
          { type: "text", text: "result explanation" },
          { type: "image", data: "aGVsbG8=", mimeType: "image/png" },
          { type: "text", text },
          { type: "resource", resource: { uri: "https://example.com", text: "resource" } },
        ],
        structuredContent,
      });
      expect(result).toEqual([
        { type: "text", text: "result explanation" },
        expect.objectContaining({ type: "image" }),
        { type: "text", text },
        { type: "text", text: expect.stringContaining("resource") },
      ]);
    });

    it("Keep error flags with results of structuredContent only", () => {
      const structuredContent = { error: "quota" };
      const text = JSON.stringify(structuredContent);
      const entry = structuredToolEntry(toolName);
      expect(
        entry?.formatModelContent?.({
          content: [{ type: "text", text }],
          structuredContent,
          isError: true,
        }),
      ).toBe(`MCP tool returned an error:\n${text}`);
      expect(entry?.formatModelContent?.({ content: [], structuredContent })).toBe(
        `Structured content:\n${JSON.stringify(structuredContent, null, 2)}`,
      );
      expect(entry?.formatModelContent?.({ content: [{ type: "text", text }] })).toBe(text);
    });
  });

  it("Public projection first model visible content", () => {
    const structuredContent = { records: [{ id: 1 }] };
    const text = JSON.stringify(structuredContent);
    expect(formatMcpToolResult({ content: [{ type: "text", text }], structuredContent })).toBe(
      text,
    );
  });

  it("MCP Apps app-provided tools reuse public selection rules", () => {
    const structuredContent = { records: [{ id: 1 }] };
    const text = JSON.stringify(structuredContent);
    const entry = createMcpAppProvidedToolEntry(
      {
        modelName: "app__records__lookup",
        serverName: "records",
        pluginId: "records",
        scopeId: "scope",
        generation: 1,
        toolName: "lookup",
        inputSchema: { type: "object" },
      },
      async () => ({ content: [] }),
    );
    expect(
      entry.formatModelContent?.({ content: [{ type: "text", text }], structuredContent }),
    ).toBe(text);
  });
});
