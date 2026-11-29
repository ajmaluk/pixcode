import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, readAgentsState } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_ALTERNATE_MODEL,
  UPSTREAM_ALTERNATE_PROVIDER_ID,
} from "#e2e/helpers/upstream-provider";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart";
import type {
  E2ENetworkCaptureArtifact,
  E2ENetworkCaptureRecord,
} from "#e2e/helpers/network-capture-proxy";
import { requirePluginManualReview } from "#e2e/helpers/plugin-management-lifecycle";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import {
  prepareV4ConversationE2E,
  switchV4Model,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

// The built-in documentation plugin no longer provides subagents; use the fixture plugin installed with the wdio seed e2e-subagent-refresh:reviewer
// (profile does not declare model, and the override can take effect directly).
const AGENT_NAME = "e2e-subagent-refresh:reviewer";
const AGENT_ID = "plugin:e2e-subagent-refresh@e2e-fixture:reviewer";
const PARENT = "E2E_PLUGIN_OVERRIDE_COLD_PARENT";
const CHILD = "E2E_PLUGIN_OVERRIDE_COLD_CHILD";
const RESULT = "E2E_PLUGIN_OVERRIDE_COLD_RESULT";
const FINAL = "plugin-override-cold-done";

describe("PLM-LC-020 plug-in Subagent overrides cold start requests", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After a complete restart, the plug-in subagent uses the saved model/high, and the parent continuation maintains the original model/max.", async () => {
    requirePluginManualReview();
    await prepareV4ConversationE2E({ skipProvider: true });
    const selection = {
      providerId: UPSTREAM_ALTERNATE_PROVIDER_ID,
      modelId: UPSTREAM_ALTERNATE_MODEL,
      options: { reasoningLevel: "high" },
    };
    // SE-04 Verified UI save; here only a test copy of the same format is constructed, and the setup service is no longer called after a cold start.
    await writeFile(
      join(resolveE2EStorageRoot(), "v2", "agents-state.json"),
      JSON.stringify({
        ...(await readAgentsState()),
        pluginAgentModelSelectionOverrides: { [AGENT_ID]: selection },
      }),
    );
    await restartIntoWorkspacePreservingProfile();
    await prepareV4ConversationE2E({ skipProvider: true });
    // Recent is the next creation preference and will not overwrite the high of the existing draft; verify the child isolation after actually selecting the parent configuration.
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL, "max");
    await sendV4PromptAndWaitAccepted(
      `${PARENT}: Use Agent with subagent_type ${AGENT_NAME}, then report its result.`,
      PARENT,
      "Plugin override cold-start message was not accepted",
    );
    await waitForV4AssistantMessageContaining(FINAL);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Did not return to idle after plugin execution",
      30_000,
    );
    expect((await waitForToolCallBlockByToolName("Agent")).status).toBe("completed");

    const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH;
    if (!capturePath) throw new Error("Missing plugin request capture file path");
    const capture = JSON.parse(await readFile(capturePath, "utf8")) as E2ENetworkCaptureArtifact;
    // You cannot just search the entire request: the parent continuation also contains the child prompt; it is distinguished by the type of the latest user block.
    const child = capture.records.find((record) => latestUserContains(record, "text", CHILD));
    const parent = capture.records.find((record) =>
      latestUserContains(record, "tool_result", RESULT),
    );
    if (!child || !parent)
      throw new Error(
        "Missing the independent child or the parent tool_result continuation request",
      );
    assertUpstreamRequestCapture(child, { expectedText: CHILD, model: UPSTREAM_ALTERNATE_MODEL });
    assertUpstreamThoughtLevelCapture(child, "high");
    assertUpstreamRequestCapture(parent, { expectedText: RESULT, model: UPSTREAM_MODEL });
    assertUpstreamThoughtLevelCapture(parent, "max");
    expect((await readAgentsState()).pluginAgentModelSelectionOverrides).toEqual({
      [AGENT_ID]: selection,
    });
  });
});

function latestUserContains(
  record: E2ENetworkCaptureRecord,
  type: string,
  marker: string,
): boolean {
  if (record.method !== "POST" || record.status !== "complete") return false;
  const request = record.requestJson as { messages?: Array<{ role?: string; content?: unknown }> };
  const content = request?.messages?.findLast((message) => message.role === "user")?.content;
  return (
    Array.isArray(content) &&
    content.some((part) => part?.type === type && JSON.stringify(part).includes(marker))
  );
}
