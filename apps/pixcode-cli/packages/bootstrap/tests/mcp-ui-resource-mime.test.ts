import { describe, expect, it, vi } from "vitest";
import { MCP_APPS_UI_READ_RESOURCE_MAX_BYTES } from "@pixcode/shared/mcp-apps";
import { createExampleSessionAccess } from "../src/pixcode-protocol/mcp-ui/contract.example.js";
import type { McpUiReadResourceParams } from "../src/pixcode-protocol/mcp-ui/contract.js";
import { createMcpUiHandlers } from "../src/pixcode-protocol/mcp-ui/handlers.js";

const params: McpUiReadResourceParams = {
  instance: { runtimeId: "test", token: "test-token", generation: 1, appIdentity: "a".repeat(64) },
  sessionId: "test-session",
  pluginId: "example-plugin",
  serverName: "plugin:example-plugin:widget",
  uri: "fixture://document.pdf",
};

describe("MCP App common resource reading", () => {
  it("PDF and SVG return original content and MIME without leaking resource metadata", async () => {
    const access = createExampleSessionAccess();
    const contents = [
      { uri: params.uri, mimeType: "Application/PDF; version=1.7", blob: "JVBERi0xLjcK" },
      {
        uri: "fixture://vector.svg",
        mimeType: "image/svg+xml",
        text: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      },
    ];
    access.readResourceForUi = vi.fn(async () => ({
      contents: contents.map((content) => ({ ...content, _meta: { private: "server-only" } })),
    }));
    await expect(createMcpUiHandlers().readResourceForUi(access, params)).resolves.toEqual({
      contents,
    });
    expect(access.readResourceForUi).toHaveBeenCalledWith(params.serverName, params.uri, undefined);
  });

  it.each(["application/x-msdownload", "application/vnd.example.unknown", undefined])(
    "still rejects blobs with unsupported or missing MIME: %s",
    async (mimeType) => {
      const access = createExampleSessionAccess();
      access.readResourceForUi = async () => ({
        contents: [{ uri: params.uri, mimeType, blob: "YQ==" }],
      });
      await expect(createMcpUiHandlers().readResourceForUi(access, params)).rejects.toMatchObject({
        reason: "mime_not_allowed",
      });
    },
  );

  it("The newly added format still accumulates 8 MiB based on the entire content. If the boundary is passed or exceeded, the entire content will be rejected.", async () => {
    const access = createExampleSessionAccess();
    const blob = Buffer.alloc(MCP_APPS_UI_READ_RESOURCE_MAX_BYTES / 2).toString("base64");
    const contents = [
      { uri: params.uri, mimeType: "application/pdf", blob },
      { uri: "fixture://archive.zip", mimeType: "application/zip", blob },
    ];
    access.readResourceForUi = async () => ({ contents });
    await expect(createMcpUiHandlers().readResourceForUi(access, params)).resolves.toEqual({
      contents,
    });
    access.readResourceForUi = async () => ({
      contents: [...contents, { uri: "fixture://extra", text: "a" }],
    });
    await expect(createMcpUiHandlers().readResourceForUi(access, params)).rejects.toMatchObject({
      reason: "too_large",
    });
  });

  it("Allowed MIMEs do not bypass server ownership checks", async () => {
    const access = createExampleSessionAccess();
    access.readResourceForUi = vi.fn(async () => ({
      contents: [{ uri: params.uri, mimeType: "application/pdf", blob: "YQ==" }],
    }));
    await expect(
      createMcpUiHandlers().readResourceForUi(access, {
        ...params,
        serverName: "plugin:other:srv",
      }),
    ).rejects.toMatchObject({ code: -32602 });
    expect(access.readResourceForUi).not.toHaveBeenCalled();
  });
});
