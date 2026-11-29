import { describe, expect, it } from "vitest";
import { updateOffPeakToolPolicy } from "../src/pixcode-protocol/off-peak-tool-policy.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";

function makeContext() {
  return {
    appRuntimePreferences: {
      askUserQuestionAutoResolutionEnabled: true,
      modelIoFullRetentionEnabled: false,
      offPeakToolEnabled: false,
    },
  } as unknown as PixCodeProtocolAgentServerContext;
}

describe("workspace/updateOffPeakToolPolicy (D49 workspace level tool surface access control)", () => {
  it("Cache the access control determined by the host for subsequent create/resume/v4 cold recovery to read, and echo the results", async () => {
    const context = makeContext();
    const workspace = { workspaceKey: "/w", workspacePath: "/w" };
    const result = await updateOffPeakToolPolicy(context, { workspace, enabled: true });
    expect(context.appRuntimePreferences.offPeakToolEnabled).toBe(true);
    expect(result).toEqual({ workspace, enabled: true });

    await updateOffPeakToolPolicy(context, { workspace, enabled: false });
    expect(context.appRuntimePreferences.offPeakToolEnabled).toBe(false);
  });

  it("strict schema rejects unknown keys (prevents host from misrepresenting per-session fields)", async () => {
    await expect(
      updateOffPeakToolPolicy(makeContext(), {
        workspace: { workspaceKey: "/w", workspacePath: "/w" },
        enabled: true,
        sessionId: "s1",
      }),
    ).rejects.toThrow();
  });
});
