import { describe, expect, it } from "vitest";
import {
  normalizeWebRemoteControlWorkspaceName,
  resolveUnrecognizedWebRemoteControlRequest,
} from "../src/web-remote-relay/index.js";
import {
  parseWebRemoteControlAppPayload,
  webRemoteControlRendererActionRequestSchema,
  webRemoteControlRendererActionResultSchema,
} from "../src/validation.js";

describe("Mobile phone pin/archive/new project payload", () => {
  it.each([
    {
      pixcode_type: "task-pin-request",
      requestId: "r1",
      taskId: "t1",
      workspacePath: "/w",
      workspaceIdentity: "remote:ssh:h:/w",
      pinned: true,
    },
    {
      pixcode_type: "task-pin-response",
      requestId: "r1",
      taskId: "t1",
      success: true,
      pinned: false,
    },
    {
      pixcode_type: "task-pin-response",
      requestId: "r1",
      taskId: "t1",
      success: false,
      error: "x",
    },
    { pixcode_type: "task-archive-request", requestId: "r2", taskId: "t1", workspacePath: "/w" },
    {
      pixcode_type: "task-archive-request",
      requestId: "r2",
      taskId: "t1",
      workspacePath: "/w",
      archived: false,
    },
    {
      pixcode_type: "task-archive-response",
      requestId: "r2",
      taskId: "t1",
      success: true,
      archived: false,
    },
    {
      pixcode_type: "task-archive-response",
      requestId: "r2",
      taskId: "t1",
      success: true,
      archived: true,
    },
    { pixcode_type: "workspace-create-request", requestId: "r3", name: "demo" },
    {
      pixcode_type: "workspace-create-response",
      requestId: "r3",
      success: true,
      workspacePath: "/Users/u/PixCodeProject/demo",
      workspaceKey: "/Users/u/PixCodeProject/demo",
      projectId: "p1",
      hostId: "local",
    },
    { pixcode_type: "workspace-create-response", requestId: "r3", success: false, error: "bad" },
  ])("Parse $pixcode_type", (payload) => {
    expect(parseWebRemoteControlAppPayload(payload)).toEqual(payload);
  });

  it("Reject payloads with missing fields or successful responses with errors", () => {
    expect(
      parseWebRemoteControlAppPayload({
        pixcode_type: "task-pin-request",
        requestId: "r",
        taskId: "t",
      }),
    ).toBeNull();
    expect(
      parseWebRemoteControlAppPayload({
        pixcode_type: "task-archive-response",
        requestId: "r",
        taskId: "t",
        success: true,
      }),
    ).toBeNull();
  });

  it("Renderer IPC distinguishes requests by kind, and the results distinguish success/failure.", () => {
    expect(
      webRemoteControlRendererActionRequestSchema.safeParse({
        requestId: "a",
        kind: "workspace-create",
        name: "demo",
      }).success,
    ).toBe(true);
    expect(
      webRemoteControlRendererActionRequestSchema.safeParse({ requestId: "a", kind: "unknown" })
        .success,
    ).toBe(false);
    expect(
      webRemoteControlRendererActionResultSchema.safeParse({ requestId: "a", success: false })
        .success,
    ).toBe(false);
  });
});

describe("normalizeWebRemoteControlWorkspaceName", () => {
  it("Remove leading and trailing blanks", () => {
    expect(normalizeWebRemoteControlWorkspaceName("  demo ")).toBe("demo");
  });

  it.each(["", "   ", "a/b", "a\\b", ".", ".."])("rejects invalid name %j", (name) => {
    expect(() => normalizeWebRemoteControlWorkspaceName(name)).toThrow();
  });
});

describe("resolveUnrecognizedWebRemoteControlRequest", () => {
  it("Only returns an error for -request type with requestId", () => {
    expect(
      resolveUnrecognizedWebRemoteControlRequest({
        pixcode_type: "future-request",
        requestId: "r",
      }),
    ).toEqual({ requestId: "r", pixcodeType: "future-request" });
  });

  it.each([
    null,
    "text",
    { pixcode_type: "future-response", requestId: "r" },
    { pixcode_type: "future-request" },
    { pixcode_type: "future-request", requestId: "  " },
    { pixcode_type: 1, requestId: "r" },
  ])("Ignore %j", (value) => {
    expect(resolveUnrecognizedWebRemoteControlRequest(value)).toBeNull();
  });
});
