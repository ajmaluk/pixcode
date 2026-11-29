import { describe, expect, it, vi } from "vitest";
import { respondToWebRemoteControlActionRequest } from "#src/main/web-remote-relay/index.js";

describe("respondToWebRemoteControlActionRequest", () => {
  const pin = {
    pixcode_type: "task-pin-request" as const,
    requestId: "pin-1",
    taskId: "t1",
    workspacePath: "/w",
    pinned: false,
  };

  it("Renderer failure is converted to success:false response", async () => {
    const run = vi.fn(async () => {
      throw new Error("Web remote control action timed out.");
    });
    await expect(respondToWebRemoteControlActionRequest(1, pin, run)).resolves.toEqual({
      pixcode_type: "task-pin-response",
      requestId: "pin-1",
      taskId: "t1",
      success: false,
      error: "Web remote control action timed out.",
    });
  });

  it("When the Renderer is not connected, all three types of requests will fail instead of throwing an error.", async () => {
    await expect(
      respondToWebRemoteControlActionRequest(
        1,
        { pixcode_type: "task-archive-request", requestId: "a", taskId: "t1", workspacePath: "/w" },
        undefined,
      ),
    ).resolves.toMatchObject({ pixcode_type: "task-archive-response", success: false });
    await expect(
      respondToWebRemoteControlActionRequest(
        1,
        { pixcode_type: "workspace-create-request", requestId: "c", name: "demo" },
        undefined,
      ),
    ).resolves.toMatchObject({ pixcode_type: "workspace-create-response", success: false });
  });

  it("Unarchive: archived:false is transmitted transparently to Renderer and echoed", async () => {
    const run = vi.fn(async () => ({ requestId: "ipc", success: true as const }));
    await expect(
      respondToWebRemoteControlActionRequest(
        1,
        {
          pixcode_type: "task-archive-request",
          requestId: "u",
          taskId: "t1",
          workspacePath: "/w",
          archived: false,
        },
        run,
      ),
    ).resolves.toEqual({
      pixcode_type: "task-archive-response",
      requestId: "u",
      taskId: "t1",
      success: true,
      archived: false,
    });
    expect(run).toHaveBeenCalledWith(1, {
      kind: "task-archive",
      taskId: "t1",
      workspacePath: "/w",
      archived: false,
    });
  });

  it("If a new project lacks a path, it will be considered a failure.", async () => {
    const run = vi.fn(async () => ({ requestId: "ipc", success: true as const }));
    await expect(
      respondToWebRemoteControlActionRequest(
        1,
        { pixcode_type: "workspace-create-request", requestId: "c", name: "demo" },
        run,
      ),
    ).resolves.toEqual({
      pixcode_type: "workspace-create-response",
      requestId: "c",
      success: false,
      error: "Workspace creation returned no path.",
    });
  });
});
