import { TID_TOOL_SUMMARY_TRIGGER, testId } from "@pixcode/shared/test-ids";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { seedCustomAnthropicMessagesProvider } from "#e2e/helpers/custom-openai-provider";
import { restartIntoWorkspace } from "#e2e/helpers/model-provider-restart";
import {
  DEFAULT_WORKSPACE,
  readSettings,
  seedSettings,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestToolNames,
} from "#e2e/helpers/conversation-session-network";
import {
  waitForFoldedToolCallBlockByToolCallId,
  waitForToolCallBlockByToolCallId,
} from "#e2e/helpers/conversation-session-tool";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import {
  selectUpstreamProviderModelById,
  waitForUpstreamModelSelected,
} from "#e2e/helpers/upstream-provider";
import {
  clickV4Stop,
  getV4TimelineScrollState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const CASE_NAME = "conversation-session-tool-discovery-card";
const MODEL_ID = "e2e-tool-discovery-card-model";
let replay: Awaited<ReturnType<typeof startConversationModelProviderReplayServer>>;

describe("LocalToolSearch and ToolSearch share a non-expandable card", () => {
  before(async function () {
    this.timeout(240_000);
    replay = await startConversationModelProviderReplayServer(CASE_NAME);
    // Workspace helper exits the new profile boot via Escape, avoiding the old skip button path waiting for hidden elements.
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
    const providerId = "e2e-tool-discovery-card-provider";
    const providerName = "Tool discovery card E2E";
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedCustomAnthropicMessagesProvider({
          baseURL: replay.baseUrl,
          modelId: MODEL_ID,
          providerId,
          providerName,
        });
        // Write Local before Electron starts: Settings page switching only takes effect for new/cold recovery, pre-created drafts are still requested according to the old value.
        await seedSettings({ toolSearchMode: "local" });
      },
    });
    await prepareV4ConversationE2E({ skipProvider: true });
    // New drafts have independent model preferences; select the model on the final draft to avoid reusing the default model for subsequent initializations.
    await selectUpstreamProviderModelById(MODEL_ID, {
      includePlainModelFallback: false,
      providerId,
      providerName,
    });
    await waitForUpstreamModelSelected(MODEL_ID, {
      includePlainModelFallback: false,
      providerId,
    });
  });

  after(async () => {
    await replay?.stop();
  });

  it("TS14-SUMMARY: empty input, single selection, multiple selection, keywords, no matching and failure to display only summary", async function () {
    this.timeout(180_000);
    await sendV4Prompt(
      "E2E_TOOL_DISCOVERY_CARD_SUMMARY search for tools and check the card without executing the target tool.",
    );
    // The fixture first submits the text, bypasses the original retryable prelude buffer, and then observes the real tool occupancy and releases the parameters.
    try {
      // The Chinese alternatives below match the zh-CN locale resource.
      await expectCard("card_single", /^(搜索工具|Search tools)$/u, "pending");
    } finally {
      await releaseControlledReplay("tool-discovery-card-summary");
    }
    await waitForV4AssistantMessageContaining("E2E_TOOL_DISCOVERY_CARD_DONE");
    await waitForV4Pane((pane) => !pane.canStop, "Search turn did not finish", 30_000);
    const toolNames = await getUpstreamRequestToolNames({
      includes: ["E2E_TOOL_DISCOVERY_CARD_SUMMARY"],
      excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
    });
    expect(toolNames).toContain("LocalToolSearch");
    expect(toolNames).not.toContain("ToolSearch");

    for (const [id, query] of [
      ["card_single", "TodoRead"],
      ["card_multi", "Read, TodoRead, TaskOutput"],
      ["card_keyword", "background"],
      ["card_none", "zztoolcardnomatch987654321"],
      ["card_invalid", "TodoRead"],
    ] as const) {
      await expectCard(
        id,
        new RegExp(`(?:搜索工具：|Search tools: )${query}`),
        id === "card_invalid" ? "failed" : "completed",
      );
      const result = await getLatestUpstreamToolResultByToolCallId(id);
      expect(result).not.toBeNull();
      expect(result!.isError).toBe(id === "card_invalid");
      if (id === "card_invalid") expect(result!.content).toContain("max_results");
      else if (id === "card_none") {
        // Asynchronous MCP can attach connection diagnostics; this example verifies that there are no matching and summary cards, and the legacy diagnostic long sentences are not bound.
        expect(result!.content).toMatch(/^No matching deferred tools found(?:\.|$)/u);
        expect(result!.content).not.toContain("<functions>");
      } else expect(result!.content).toContain("<functions>");
    }

    for (const locale of ["zh-CN", "en-US"] as const) {
      for (const theme of ["pixcode-light", "pixcode-dark"] as const) {
        await setPresentation(locale, theme);
        const label = locale === "zh-CN" ? "搜索工具：" : "Search tools: ";
        await expectCard(
          "card_multi",
          new RegExp(`${label}Read, TodoRead, TaskOutput`),
          "completed",
        );
        await expectCard("card_invalid", new RegExp(`${label}TodoRead`), "failed");
      }
    }
  });

  it("TS14-STOP: Parameter streaming generation is stopped, and the card does not display part of the JSON or results.", async function () {
    this.timeout(90_000);
    await sendV4Prompt(
      "E2E_TOOL_DISCOVERY_CARD_STOP search for tools and stop before the arguments are complete.",
    );
    await expectCard("card_stopped", /搜索工具|Search tools/u, "pending");
    await clickV4Stop();
    await waitForV4Pane((pane) => !pane.canStop, "Session is still running after stop", 30_000);
    await expectCard("card_stopped", /搜索工具|Search tools/u, "stopped");
    expect(await getLatestUpstreamToolResultByToolCallId("card_stopped")).toBeNull();
    // User stop closes the HTTP connection and cancels the test gate without releasing the canceled stream.
  });

  it("TS14-DEFERRED: Hide wrapper parameter preview and todo, keep wrapper errors", async function () {
    this.timeout(90_000);
    expect((await readSettings()).messageStreamShowTodos ?? false).toBe(false);
    const before = await getV4TimelineScrollState();
    await sendV4Prompt(
      "E2E_TOOL_DISCOVERY_CARD_DEFERRED read the todo list and check the wrapper error.",
    );
    try {
      await browser.waitUntil(
        async () => {
          const response = await fetch(`${replay.baseUrl}/__e2e__/gates`);
          return ((await response.json()) as string[]).includes("tool-discovery-card-deferred");
        },
        {
          timeout: 15_000,
          timeoutMsg: "Wrapper call did not enter the controlled argument stream",
        },
      );
      await waitForV4AssistantMessageContaining("Preparing a deferred todo.");
      // Wait for the original projection to contain this round's header, user, body, and wrapper lines to avoid asserting non-existence before the event arrives.
      await browser.waitUntil(
        async () => (await getV4TimelineScrollState()).totalRowCount >= before.totalRowCount + 4,
        { timeout: 15_000, timeoutMsg: "Wrapper row has not reached the UI projection yet" },
      );
      expect(await browser.$('[data-tool-call-id="card_deferred_todo"]').isExisting()).toBe(false);
      await waitForV4Pane(
        (pane) => pane.canStop,
        "Stop entry was lost after hiding the card",
        10_000,
      );
    } finally {
      await releaseControlledReplay("tool-discovery-card-deferred");
    }
    await waitForV4AssistantMessageContaining("E2E_TOOL_DISCOVERY_CARD_DEFERRED_DONE");
    await waitForV4Pane((pane) => !pane.canStop, "Wrapper call turn did not finish", 30_000);
    const result = await getLatestUpstreamToolResultByToolCallId("card_deferred_todo");
    expect(result?.isError).toBe(false);
    // TodoWrite is resident, and the packaging target is changed to TodoRead, a deferred tool belonging to the todo family; the new session reads an empty list.
    expect(JSON.parse(result!.content)).toEqual({ todos: [] });
    expect(await browser.$('[data-tool-call-id="card_deferred_todo"]').isExisting()).toBe(false);
    const failed = await waitForToolCallBlockByToolCallId("card_deferred_invalid");
    expect(failed.toolName).toBe("DeferredToolCall");
    expect(failed.status).toBe("failed");
  });
});

async function expectCard(callId: string, label: RegExp, status: string) {
  // Completed/failed cards belong to rounds that end with text and will be stored in the work record and remounted after the round ends;
  // Wait until the collection is completed before asserting. Cards in progress and stopped will continue to wait.
  const snapshot =
    status === "completed" || status === "failed"
      ? await waitForFoldedToolCallBlockByToolCallId(callId, 30_000)
      : await waitForToolCallBlockByToolCallId(callId, 30_000);
  const block = await browser.$(`[data-testid="${snapshot.testId}"]`);
  await browser.waitUntil(async () => (await block.getAttribute("data-status")) === status, {
    timeout: 15_000,
    timeoutMsg: `${callId} did not become ${status}`,
  });
  if (status === "pending" || status === "stopped") {
    expect(await block.getAttribute("data-tool-name")).toBe("LocalToolSearch");
  }
  const summary = await block.$(`[data-testid="${testId(TID_TOOL_SUMMARY_TRIGGER, callId)}"]`);
  await expect(summary).toHaveText(label);
  expect(await summary.getAttribute("title")).toBe("ToolSearch");
  expect(await summary.getAttribute("role")).not.toBe("button");
  expect(await summary.getAttribute("aria-expanded")).toBeNull();
  await summary.scrollIntoView();
  await summary.click();
  expect(await summary.getAttribute("aria-expanded")).toBeNull();
  expect(await block.$("pre").isExisting()).toBe(false);
  expect(await block.getText()).not.toMatch(
    /select:|max_results|<functions>|inputSchema|Tool loaded\./u,
  );
}

async function setPresentation(locale: "zh-CN" | "en-US", theme: "pixcode-light" | "pixcode-dark") {
  const changed = await browser.execute(
    (nextLocale, nextTheme) => {
      const actions = (window as typeof window & { __testActions?: Record<string, unknown> })
        .__testActions;
      if (typeof actions?.setLocale !== "function" || typeof actions.setTheme !== "function")
        return false;
      (actions.setLocale as (value: string) => void)(nextLocale);
      (actions.setTheme as (value: string) => void)(nextTheme);
      return true;
    },
    locale,
    theme,
  );
  expect(changed).toBe(true);
  await browser.waitUntil(
    async () =>
      (await browser.$("html").getAttribute("class"))?.split(" ").includes(`theme-${theme}`),
    {
      timeout: 10_000,
      timeoutMsg: "Theme did not update",
    },
  );
}
