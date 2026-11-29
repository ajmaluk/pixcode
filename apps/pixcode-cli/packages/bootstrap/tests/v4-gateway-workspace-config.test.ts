// ConversationV4Gateway’s workspace-config integration test (M5 deletion wave 2):
//   1. subscribeWorkspaceConfig: host hook seed → snapshot frame (configuration directory + slash directory)
//   2. publishWorkspaceConfig → Subscribers receive config.updated incremental frames; publishing conflated with the same value does not generate frames.
//   3. Subscription precedes any publication and the host has no hooks → empty directory snapshot (not explode)
//   4. No more frames will be received after unsubscribeWorkspaceConfig
//   5. Base water level resume: same-generation seq alignment → resume and no initial frame
import { describe, expect, it } from "vitest";
import type {
  WorkspaceConfigState,
  WorkspaceConfigTopicFrame,
} from "@pixcode/shared/pixcode-protocol-v4";
import { workspaceConfigTopic } from "@pixcode/shared/pixcode-protocol-v4";
import { ConversationV4Gateway } from "../src/pixcode-protocol-v4/index.js";

const configA: WorkspaceConfigState = {
  configOptions: [
    {
      id: "model",
      name: "Model",
      category: "model",
      type: "select",
      currentValue: "anthropic/haiku-4.5",
      options: [
        {
          value: "anthropic/haiku-4.5",
          name: "Haiku 4.5",
          modelProviderId: "anthropic",
          modelProviderName: "Anthropic",
        },
      ],
    },
  ],
  slashCommands: [{ name: "compact", description: "Compact", source: "builtin" }],
};

const configB: WorkspaceConfigState = {
  ...configA,
  configOptions: [
    {
      ...configA.configOptions[0]!,
      currentValue: "anthropic/opus-4.6",
    },
  ],
};

interface Stub {
  frames: WorkspaceConfigTopicFrame[];
  hostConfig: WorkspaceConfigState | null;
}

function makeGateway(stub: Stub, opts: { withConfigHook: boolean } = { withConfigHook: true }) {
  return new ConversationV4Gateway(
    {
      sessionExists: () => false,
      emitWireFrame: (wire) => {
        if (wire.kind === "complete" && wire.topic.startsWith("workspace-config/")) {
          stub.frames.push(wire.frame as WorkspaceConfigTopicFrame);
        }
      },
      executeCommand: async () => undefined,
      ...(opts.withConfigHook ? { getWorkspaceConfig: async () => stub.hostConfig } : {}),
    },
    { now: () => 1_700_000_999_000, createLogEpoch: () => "epoch-wc" },
  );
}

async function subscribe(gateway: ConversationV4Gateway, base?: { logEpoch: string; seq: number }) {
  return gateway.subscribeWorkspaceConfig({
    topic: workspaceConfigTopic("ws-1"),
    connectionId: "conn-1",
    clientMode: "desktop-continuous",
    ...(base ? { base } : {}),
  });
}

describe("v4 gateway workspace-config topic", () => {
  it("saturated mobile config subscriber does not block desktop and drains only itself", async () => {
    const stub: Stub = { frames: [], hostConfig: configA };
    const gateway = makeGateway(stub);
    const desktop = await gateway.subscribeWorkspaceConfig({
      topic: workspaceConfigTopic("ws-1"),
      connectionId: "desktop-config",
      clientMode: "desktop-continuous",
    });
    const mobile = await gateway.subscribeWorkspaceConfig({
      topic: workspaceConfigTopic("ws-1"),
      connectionId: "mobile-config",
      clientMode: "web-remote-replayable",
    });

    gateway.setConnectionFlowState({ connectionId: "mobile-config", state: "saturated" });
    gateway.publishWorkspaceConfig("ws-1", configB);
    expect(stub.frames.map((frame) => frame.subscriptionId)).toEqual([
      desktop.ack.subscriptionId,
    ]);

    gateway.setConnectionFlowState({ connectionId: "mobile-config", state: "drained" });
    expect(stub.frames.map((frame) => frame.subscriptionId)).toEqual([
      desktop.ack.subscriptionId,
      mobile.ack.subscriptionId,
    ]);
  });

  it("workspace-config recovery commit If there is no new publish after commit, it will also flush the latest status in transit.", async () => {
    const stub: Stub = { frames: [], hostConfig: configA };
    const gateway = makeGateway(stub);
    const subscribed = await subscribe(gateway);
    const recovery = gateway.resyncReserved({
      topic: workspaceConfigTopic("ws-1"),
      connectionId: "conn-1",
      subscriptionId: subscribed.ack.subscriptionId,
      base: {
        logEpoch: subscribed.ack.logEpoch,
        seq: subscribed.initialFrame?.toSeq ?? 0,
      },
    });

    gateway.publishWorkspaceConfig("ws-1", configB);
    expect(stub.frames).toEqual([]);
    expect(recovery.commit()).toBe(true);
    expect(stub.frames).toHaveLength(1);
    expect(stub.frames[0]).toMatchObject({
      payload: { kind: "deltas", deltas: [{ op: "config.updated", config: configB }] },
    });
  });

  it("Failure of initial physical encode will roll back workspace-config subscription", async () => {
    const stub: Stub = {
      frames: [],
      hostConfig: {
        configOptions: [],
        slashCommands: [
          { name: "oversized", description: "x".repeat(17 * 1024 * 1024), source: "builtin" },
        ],
      },
    };
    const gateway = makeGateway(stub);
    await expect(subscribe(gateway)).rejects.toThrow("proto.frameAssemblyTooLarge");
    const publishers = (
      gateway as unknown as {
        configPublishers: Map<string, { hasSubscribers(): boolean }>;
      }
    ).configPublishers;
    expect(publishers.get("ws-1")?.hasSubscribers()).toBe(false);
  });

  it("When subscribing, pull the seed through the host hook and return the snapshot frame to be put into the outbox", async () => {
    const stub: Stub = { frames: [], hostConfig: configA };
    const gateway = makeGateway(stub);
    const result = await subscribe(gateway);
    expect(result.ack.mode).toBe("snapshot");
    expect(result.ack.logEpoch).toBe("epoch-wc");
    expect(result.initialFrame?.payload.kind).toBe("snapshot");
    if (result.initialFrame?.payload.kind === "snapshot") {
      expect(result.initialFrame.payload.snapshot.config).toEqual(configA);
      expect(result.initialFrame.payload.snapshot.workspaceId).toBe("ws-1");
    }
  });

  it("publishWorkspaceConfig pushes config.updated incremental frames; publishing conflated with the same value does not produce frames", async () => {
    const stub: Stub = { frames: [], hostConfig: configA };
    const gateway = makeGateway(stub);
    await subscribe(gateway);
    gateway.publishWorkspaceConfig("ws-1", configB);
    expect(stub.frames).toHaveLength(1);
    const frame = stub.frames[0]!;
    expect(frame.payload.kind).toBe("deltas");
    if (frame.payload.kind === "deltas") {
      expect(frame.payload.deltas).toEqual([{ op: "config.updated", config: configB }]);
    }
    // Re-release with the same value: conflated to debounce and not generate new frames.
    gateway.publishWorkspaceConfig("ws-1", configB);
    expect(stub.frames).toHaveLength(1);
  });

  it("When the host has no hook, subscribe to get an empty directory snapshot (compatible with old hosts)", async () => {
    const stub: Stub = { frames: [], hostConfig: null };
    const gateway = makeGateway(stub, { withConfigHook: false });
    const result = await subscribe(gateway);
    expect(result.initialFrame?.payload.kind).toBe("snapshot");
    if (result.initialFrame?.payload.kind === "snapshot") {
      expect(result.initialFrame.payload.snapshot.config).toEqual({
        configOptions: [],
        slashCommands: [],
      });
    }
  });

  it("No more frames will be collected after unsubscribeWorkspaceConfig", async () => {
    const stub: Stub = { frames: [], hostConfig: configA };
    const gateway = makeGateway(stub);
    const result = await subscribe(gateway);
    gateway.unsubscribe({
      topic: workspaceConfigTopic("ws-1"),
      subscriptionId: result.ack.subscriptionId,
      connectionId: "conn-1",
    });
    gateway.publishWorkspaceConfig("ws-1", configB);
    expect(stub.frames).toHaveLength(0);
  });

  it("Resume when base water level is aligned and there is no initial frame", async () => {
    const stub: Stub = { frames: [], hostConfig: configA };
    const gateway = makeGateway(stub);
    const first = await subscribe(gateway);
    const alignedSeq = first.initialFrame?.toSeq ?? 0;
    const resumed = await subscribe(gateway, {
      logEpoch: first.ack.logEpoch,
      seq: alignedSeq,
    });
    expect(resumed.ack.mode).toBe("resume");
    expect(resumed.initialFrame).toBeNull();
  });
});
