import { describe, expect, it } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSessionId, SessionEventType, type SessionId } from "@pixcode/contracts";
import { createRecordingSubagentSessionStore } from "./subagent-test-store.js";
import { createTestAgentRuntime } from "./test-agent-runtime.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { createTestModelFactory } from "./test-runtime-model.js";

// Regression 2026-11-10: The sub-agent facts were originally not recorded, and the parent transcript only had the `agentId:` and `output_file:` of the text visible to the model.
// line with the start receipt prefix. Cold loading and reconstruction of Agent rows, sub-session directory query, and crash reconciliation can only be searched regularly from the text; parts that failed to be synchronized
// It is an error state. The `agentId:` row is only in metadata.modelContent. Cold loading cannot read it. The row identity returns tool call id and no
// Subsession entry. The identity and background activation facts are now structured into the Agent tool part's part.metadata.

const AGENT_CALL_ID = "call_identity_agent";
const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };

async function runParentAgentCall(
  agentInput: Record<string, unknown>,
  child: (parentTurnDone: Promise<void>) => Promise<unknown>,
  subagents: { autoBackgroundMs?: number } = {},
) {
  const sessionId = createSessionId(`runtime-agent-part-identity-${crypto.randomUUID()}`);
  const outputRootDir = await mkdtemp(join(tmpdir(), "pixcode-agent-part-identity-"));
  const eventStore = createTestSessionEventStore();
  const sessionStore = createRecordingSubagentSessionStore();
  const parentTurnDone = Promise.withResolvers<void>();
  let parentCalls = 0;
  const runtime = createTestAgentRuntime(
    sessionId,
    {
      mode: "build",
      workingDirectory: "/workspace/project",
      // These use cases are written according to the foreground Agent, and the "Agent is always in the background" switch is turned off (07-subagent.md "PixCode Current Implementation").
      subagents: { outputRootDir, alwaysBackground: false, ...subagents },
    },
    {
      eventStore,
      sessionStore,
      modelFactory: createTestModelFactory({
        async generateText(_request: unknown, observation: any) {
          if (observation.invocationContext?.metadata?.querySource === "subagent") {
            return child(parentTurnDone.promise);
          }
          parentCalls++;
          if (parentCalls > 1) return { finishReason: "stop", text: "parent done", usage };
          return {
            finishReason: "tool-calls",
            text: "",
            toolCalls: [{ id: AGENT_CALL_ID, name: "Agent", input: agentInput }],
            usage,
          };
        },
      } as never),
    },
  );
  await runtime.executeTurn("Use an agent to review the module");
  parentTurnDone.resolve();
  await (
    runtime as unknown as { subagentPort?: { waitForIdle?: () => Promise<void> } }
  ).subagentPort?.waitForIdle?.();
  const messages = await sessionStore.messages({ sessionID: sessionId });
  // The test store adds one copy each time it is saved, and the real store overwrites it by part id: the last saved copy is taken.
  const agentPart = messages
    .flatMap((message) => message.parts)
    .filter((part) => part.type === "tool" && part.callID === AGENT_CALL_ID)
    .at(-1);
  const spawned = (await eventStore.getEvents(sessionId)).find(
    (event) => event.type === SessionEventType.SubagentSpawned,
  );
  await runtime.close();
  return {
    agentPart: agentPart as
      | { metadata?: Record<string, unknown>; state: { status: string } }
      | undefined,
    outputDirOf: (agentId: string | undefined) => join(outputRootDir, sessionId, agentId ?? ""),
    spawned: spawned?.payload as { agentId?: string; childSessionId?: SessionId } | undefined,
  };
}

const reviewInput = {
  description: "Review module",
  prompt: "Review the module.",
  subagent_type: "general-purpose",
};

describe("Agent tool part subagent facts", () => {
  it.each([
    [
      "a completed sync agent",
      reviewInput,
      async () => ({ finishReason: "stop", text: "Findings: module A is fine.", usage }),
      {},
      "completed",
      false,
    ],
    [
      "a sync agent that failed after its child session was ready",
      reviewInput,
      async () => {
        throw new Error("Provider rate limited the request (HTTP 429)");
      },
      {},
      "error",
      false,
    ],
    [
      "a background agent launch",
      { ...reviewInput, run_in_background: true },
      async () => ({ finishReason: "stop", text: "Background findings.", usage }),
      {},
      "completed",
      true,
    ],
    [
      "a foreground agent moved to the background",
      reviewInput,
      async (parentTurnDone: Promise<void>) => {
        // The child does not return before the parent wheel ends: waiting in the foreground must be interrupted by automatically switching to the background.
        await parentTurnDone;
        return { finishReason: "stop", text: "Findings after moving.", usage };
      },
      { autoBackgroundMs: 1 },
      "completed",
      true,
    ],
  ] as const)(
    "stores the facts on %s",
    async (_name, input, child, subagents, partStatus, background) => {
      const { agentPart, outputDirOf, spawned } = await runParentAgentCall(input, child, subagents);

      expect(agentPart?.state.status).toBe(partStatus);
      expect(spawned?.agentId).toMatch(/^agent_/);
      // Same value as SubagentSpawned: both identities come from the same moment when the child session is ready. Remember the runner in both synchronization and background
      // The output file set for this run (metadata.json is in the same directory) will be found according to the cold recovery, and will not be calculated based on the current storage configuration.
      expect(agentPart?.metadata).toMatchObject({
        agentId: spawned?.agentId,
        childSessionId: spawned?.childSessionId,
        outputFile: join(outputDirOf(spawned?.agentId), "output.txt"),
      });
      expect(spawned?.childSessionId).toBe(createSessionId(`subagent_${spawned?.agentId}`));
      if (background) {
        expect(agentPart?.metadata).toMatchObject({ background: true });
      } else {
        expect(agentPart?.metadata).not.toHaveProperty("background");
      }
    },
  );

  it("stores no facts when the agent fails before a child session exists", async () => {
    const { agentPart, spawned } = await runParentAgentCall(
      { ...reviewInput, subagent_type: "missing-agent-type" },
      async () => {
        throw new Error("a child must not start");
      },
    );

    expect(agentPart?.state.status).toBe("error");
    expect(spawned).toBeUndefined();
    expect(agentPart?.metadata).not.toHaveProperty("agentId");
    expect(agentPart?.metadata).not.toHaveProperty("childSessionId");
    expect(agentPart?.metadata).not.toHaveProperty("outputFile");
  });
});
