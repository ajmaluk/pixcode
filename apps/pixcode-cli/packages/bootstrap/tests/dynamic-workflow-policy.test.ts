import { describe, expect, it } from "vitest";
import { updateDynamicWorkflowPolicy } from "../src/pixcode-protocol/dynamic-workflow-policy.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { closeSession, createSessionRecordForV4 } from "../src/pixcode-protocol/server-operations.js";
import { listProtocolSlashCommands } from "../src/pixcode-protocol/slash-commands.js";
import type { PixCodeAppOptions } from "../src/app/types.js";
import { createFakeApp } from "./helpers/fake-pixcode-app.js";

const workspace = { workspaceKey: "/w", workspacePath: "/w" };

function makeContext() {
  return {
    appRuntimePreferences: {
      askUserQuestionAutoResolutionEnabled: true,
      modelIoFullRetentionEnabled: false,
      offPeakToolEnabled: false,
      dynamicWorkflowEnabled: false,
    },
  } as unknown as PixCodeProtocolAgentServerContext;
}

describe("workspace/updateDynamicWorkflowPolicy (grayscale workspace level fact)", () => {
  it("Cache host determination for subsequent create/resume/v4 cold recovery to read, and echo the results", async () => {
    const context = makeContext();
    const result = await updateDynamicWorkflowPolicy(context, { workspace, enabled: true });
    expect(context.appRuntimePreferences.dynamicWorkflowEnabled).toBe(true);
    expect(result).toEqual({ workspace, enabled: true });

    await updateDynamicWorkflowPolicy(context, { workspace, enabled: false });
    expect(context.appRuntimePreferences.dynamicWorkflowEnabled).toBe(false);
  });

  // launch.md "On demand: activation" "How the mode travels": mode goes with Boolean; cleared when closing.
  it("mode is cached with Boolean; cleared when closed to prevent the old Host from only publishing the expired onDemand.", async () => {
    const context = makeContext();
    await updateDynamicWorkflowPolicy(context, { workspace, enabled: true, mode: "onDemand" });
    expect(context.appRuntimePreferences.dynamicWorkflowMode).toBe("onDemand");
    await updateDynamicWorkflowPolicy(context, { workspace, enabled: false, mode: "onDemand" });
    expect(context.appRuntimePreferences.dynamicWorkflowMode).toBeUndefined();
    await updateDynamicWorkflowPolicy(context, { workspace, enabled: true });
    expect(context.appRuntimePreferences.dynamicWorkflowMode).toBeUndefined();
  });

  it("mode only recognizes three values", async () => {
    await expect(
      updateDynamicWorkflowPolicy(makeContext(), { workspace, enabled: true, mode: "sometimes" }),
    ).rejects.toThrow();
  });

  it("strict schema rejects unknown keys (prevents host from misrepresenting per-session fields)", async () => {
    await expect(
      updateDynamicWorkflowPolicy(makeContext(), { workspace, enabled: true, sessionId: "s1" }),
    ).rejects.toThrow();
  });
});

/**
 * The protocol server half of DWG-03: write the grayscale conclusion as an explicit Boolean on runtimeConfig when the session is created.
 * The default is false (fail-closed) - older hosts that don't know this method won't accidentally get the tool surface.
 */
describe("session creation: runtimeConfig.dynamicWorkflowEnabled", () => {
  async function createdRuntimeGate(params: {
    dynamicWorkflowEnabled?: boolean;
    dynamicWorkflowMode?: "disabled" | "onDemand" | "alwaysOn";
    preference?: boolean;
    preferenceMode?: "disabled" | "onDemand" | "alwaysOn";
  }): Promise<{ enabled: boolean | undefined; onDemand: boolean | undefined }> {
    let appOptions: PixCodeAppOptions | undefined;
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp: (options) => {
        appOptions = options;
        return createFakeApp(options);
      },
    });
    const context = (server as unknown as { context: PixCodeProtocolAgentServerContext }).context;
    if (params.preference !== undefined) {
      await updateDynamicWorkflowPolicy(context, {
        workspace,
        enabled: params.preference,
        ...(params.preferenceMode === undefined ? {} : { mode: params.preferenceMode }),
      });
    }
    const created = await createSessionRecordForV4(context, {
      workspace: { workspacePath: "/fixture", workspaceKey: "/fixture" },
      ...(params.dynamicWorkflowEnabled === undefined
        ? {}
        : { dynamicWorkflowEnabled: params.dynamicWorkflowEnabled }),
      ...(params.dynamicWorkflowMode === undefined
        ? {}
        : { dynamicWorkflowMode: params.dynamicWorkflowMode }),
    });
    try {
      return {
        enabled: appOptions?.runtimeConfig?.dynamicWorkflowEnabled,
        onDemand: appOptions?.runtimeConfig?.dynamicWorkflowToolsOnDemand,
      };
    } finally {
      await closeSession(context, { sessionId: created.sessionId });
    }
  }

  it.each([
    { params: { preference: true }, expected: true },
    // The relationship between per-session explicit true and workspace conclusion is OR (same as off-peak).
    { params: { dynamicWorkflowEnabled: true, preference: false }, expected: true },
    { params: { dynamicWorkflowEnabled: false, preference: true }, expected: true },
  ])("%j", async ({ params, expected }) => {
    await expect(createdRuntimeGate(params)).resolves.toMatchObject({ enabled: expected });
  });

  // launch.md "On demand: activation" "How the mode travels": mode values ​​are taken in the same order - this parameter takes precedence.
  // Read the workspace conclusion again, and press alwaysOn in both cases; both fields must be explicit booleans.
  it.each([
    { params: {}, expected: { enabled: false, onDemand: false } },
    { params: { dynamicWorkflowEnabled: true }, expected: { enabled: true, onDemand: false } },
    {
      params: { dynamicWorkflowEnabled: true, dynamicWorkflowMode: "onDemand" as const },
      expected: { enabled: true, onDemand: true },
    },
    {
      params: { dynamicWorkflowEnabled: true, dynamicWorkflowMode: "alwaysOn" as const },
      expected: { enabled: true, onDemand: false },
    },
    {
      params: { preference: true, preferenceMode: "onDemand" as const },
      expected: { enabled: true, onDemand: true },
    },
    // The parameters only take Boolean, and the workspace conclusion takes mode: mode is added from the workspace conclusion.
    {
      params: {
        dynamicWorkflowEnabled: true,
        preference: true,
        preferenceMode: "onDemand" as const,
      },
      expected: { enabled: true, onDemand: true },
    },
    // The mode of this parameter takes precedence over the workspace conclusion.
    {
      params: {
        dynamicWorkflowEnabled: true,
        dynamicWorkflowMode: "alwaysOn" as const,
        preference: true,
        preferenceMode: "onDemand" as const,
      },
      expected: { enabled: true, onDemand: false },
    },
    // The on-demand flag must also be false when closed and cannot be left floating.
    {
      params: { dynamicWorkflowMode: "onDemand" as const },
      expected: { enabled: false, onDemand: false },
    },
  ])("mode derivation %j", async ({ params, expected }) => {
    await expect(createdRuntimeGate(params)).resolves.toEqual(expected);
  });
});

describe("`/` directory: no workflow when the rollout is disabled", () => {
  it("Turn off culling, turn on retention and follow the goal (built-in command, does not rely on any plug-ins)", async () => {
    const options = {
      env: { PIXCODE_ENV: "test" },
      skipUserConfig: true,
      workingDirectory: process.cwd(),
    };
    const disabled = await listProtocolSlashCommands({
      ...options,
      dynamicWorkflowEnabled: false,
    });
    expect(disabled.some((command) => command.name === "workflow")).toBe(false);
    // Reverse assertion: only workflow is shaved, other built-in commands are not affected.
    expect(disabled.some((command) => command.name === "goal")).toBe(true);

    const enabled = await listProtocolSlashCommands({
      ...options,
      dynamicWorkflowEnabled: true,
    });
    const names = enabled.map((command) => command.name);
    expect(names.indexOf("workflow")).toBe(names.indexOf("goal") + 1);
    expect(enabled.find((command) => command.name === "workflow")?.source).toBe("builtin");
  });
});
