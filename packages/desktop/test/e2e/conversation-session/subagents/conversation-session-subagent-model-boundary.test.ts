import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestToolNames,
} from "#e2e/helpers/conversation-session-network";
import { readFile } from "node:fs/promises";
import { encodeCustomModelValue } from "@pixcode/shared";
import {
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_V4_STOP,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import {
  restartIntoWorkspacePreservingProfile,
  seedReplayProvider,
} from "#e2e/helpers/model-provider-restart";
import { sel } from "#e2e/helpers/selectors";
import { openComposerProviderList } from "#e2e/helpers/upstream-provider";

const START_PROVIDER_ID = "e2e-start-subagent-boundary";
const START_MODEL_ID = "start-subagent-boundary-model";
const CODING_PROVIDER_ID = "e2e-coding-subagent-boundary";
const CODING_MODEL_ID = "coding-subagent-boundary-model";

const BOUNDARY_PARENT = "E2E_SUBAGENT_MODEL_BOUNDARY_PARENT";
const BOUNDARY_CHILD = "E2E_SUBAGENT_MODEL_BOUNDARY_CHILD";
const BOUNDARY_PARENT_DONE = "E2E_SUBAGENT_MODEL_BOUNDARY_PARENT_DONE";
const BOUNDARY_NEXT_INPUT = "E2E_SUBAGENT_MODEL_BOUNDARY_NEXT_INPUT";
const NESTED_PARENT = "E2E_SUBAGENT_NESTED_PARENT";
const NESTED_CHILD = "E2E_SUBAGENT_NESTED_CHILD";
const NESTED_GRANDCHILD = "E2E_SUBAGENT_NESTED_GRANDCHILD";
const NESTED_CHILD_DONE = "E2E_SUBAGENT_NESTED_CHILD_DONE";
const NESTED_PARENT_DONE = "E2E_SUBAGENT_NESTED_PARENT_DONE";

interface CaptureRecord {
  requestJson?: unknown;
  status?: string;
}

describe("Subagent model snapshot boundary E2E", () => {
  afterEach(async () => {
    try {
      const pane = await getV4PaneSnapshot();
      if (pane.canStop) {
        await clickTestIdByDom(TID_V4_STOP, { timeout: 3000 }).catch(() => undefined);
      }
    } catch {
      // Cleanup failures do not overwrite the original assertion.
    }
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("F-SUBAGENT-013: Keep creation-time snapshot while child is in transit, new input from parent session adopts new model", async function () {
    this.timeout(300000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await seedReplayProvider({
      // The playback response in this case is the Messages protocol; the default Chat Completions seed will request the error route and return a fixture 500.
      apiFormat: "anthropic-messages",
      id: START_PROVIDER_ID,
      models: [START_MODEL_ID],
      name: "E2E Start Plan Subagent Boundary",
    });
    await seedReplayProvider({
      apiFormat: "anthropic-messages",
      id: CODING_PROVIDER_ID,
      models: [CODING_MODEL_ID],
      name: "E2E Coding Plan Subagent Boundary",
    });
    // A complete restart must preserve the browser profile; restoring only the model preferences will lose the API Key login mode.
    await restartIntoWorkspacePreservingProfile();
    await prepareV4ConversationE2E({ skipProvider: true });
    await selectV4ModelOnly(START_PROVIDER_ID, START_MODEL_ID);

    const runId = Date.now();
    const parentMarker = `${BOUNDARY_PARENT}_${runId}`;
    await sendV4PromptAndWaitAccepted(
      `${parentMarker}: launch one general-purpose Agent for ${BOUNDARY_CHILD}; after it returns reply exactly ${BOUNDARY_PARENT_DONE}.`,
      parentMarker,
      "parent session did not accept the subagent boundary prompt",
    );
    await waitForV4TimelineContaining(parentMarker, 30000);
    await waitForToolCallBlockByToolName("Agent", 30000);

    // Agent tool has appeared behind the parent timeline, and the child runtime has been created; switch the parent draft at this time
    // To the Coding Plan, the captured Start Plan execution snapshot of the child cannot be overwritten.
    await selectV4ModelOnly(CODING_PROVIDER_ID, CODING_MODEL_ID);
    // Subresponses are held in-transit by the latch; released when selection is complete, avoiding reliance on a fixed 30 second delay.
    await releaseControlledReplay("subagent-boundary-child-delayed");
    await waitForV4AssistantMessageContaining(BOUNDARY_PARENT_DONE, 120000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "did not return to idle after the subagent boundary case completed",
      120000,
    );

    const child = await waitForCaptureRequest(BOUNDARY_CHILD, BOUNDARY_PARENT);
    expect(readModel(child.requestJson)).toBe(START_MODEL_ID);
    // The parent continuation belongs to the original input; new selections should only be validated against new inputs explicitly submitted after the switch.
    await sendV4PromptAndWaitAccepted(
      `${BOUNDARY_NEXT_INPUT}_${runId}: reply exactly E2E_SUBAGENT_NEXT_DONE`,
      BOUNDARY_NEXT_INPUT,
      "parent session did not accept the new input after the switch",
    );
    await waitForV4AssistantMessageContaining("E2E_SUBAGENT_NEXT_DONE", 30000);
    const nextInput = await waitForCaptureRequest(BOUNDARY_NEXT_INPUT);
    expect(readModel(nextInput.requestJson)).toBe(CODING_MODEL_ID);
  });

  it("F-SUBAGENT-018: The child Agent does not expose recursive tools, rejects recursive calls and retains the identity of the parent-child model.", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await seedReplayProvider({
      apiFormat: "anthropic-messages",
      id: START_PROVIDER_ID,
      models: [START_MODEL_ID],
      name: "E2E Start Plan Nested Subagent",
    });
    // A complete restart must preserve the browser profile; restoring only the model preferences will lose the API Key login mode.
    await restartIntoWorkspacePreservingProfile();
    await prepareV4ConversationE2E({ skipProvider: true });
    await selectV4ModelOnly(START_PROVIDER_ID, START_MODEL_ID);

    const runId = Date.now();
    const parentMarker = `${NESTED_PARENT}_${runId}`;
    await sendV4PromptAndWaitAccepted(
      `${parentMarker}: launch a child Agent for ${NESTED_CHILD}; after it returns reply exactly ${NESTED_PARENT_DONE}.`,
      parentMarker,
      "nested subagent parent session did not accept the prompt",
    );
    await waitForV4AssistantMessageContaining(NESTED_PARENT_DONE, 120000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "did not return to idle after the nested subagent completed",
      120000,
    );

    // The child request will also contain the grandchild tag in the parent prompt, which must be isolated and asserted by parent/child identity.
    const children = (await readCaptureRecords(NESTED_CHILD)).filter(
      (record) => !JSON.stringify(record.requestJson).includes(NESTED_PARENT),
    );
    expect(children.length).toBeGreaterThanOrEqual(2);
    for (const record of [...children, ...(await readCaptureRecords(parentMarker))]) {
      expect(readModel(record.requestJson)).toBe(START_MODEL_ID);
    }
    const tools = await getUpstreamRequestToolNames({
      includes: [NESTED_CHILD],
      excludes: [NESTED_PARENT],
    });
    expect(tools.length).toBeGreaterThan(0);
    expect(tools).not.toContain("Agent");
    expect(tools).not.toContain("Task");
    const rejection = await getLatestUpstreamToolResultByToolCallId(
      "toolu_e2e_subagent_nested_grandchild",
    );
    // Unregistered tool name for model `<tool_use_error>Error: No such tool available: …</tool_use_error>`.
    expect(rejection?.content).toContain("No such tool available: Agent");
    expect(rejection?.isError).toBe(true);
    const grandchildren = (await readCaptureRecords(NESTED_GRANDCHILD)).filter((record) => {
      const request = JSON.stringify(record.requestJson);
      return !request.includes(NESTED_PARENT) && !request.includes(NESTED_CHILD);
    });
    expect(grandchildren).toHaveLength(0);
    expect((await readCaptureRecords(NESTED_CHILD_DONE)).length).toBeGreaterThan(0);
  });
});

async function selectV4ModelOnly(provider: string, model: string): Promise<void> {
  const value = encodeCustomModelValue(provider, model);
  const trigger = $(sel(TID_CHAT_MODEL_SELECT_TRIGGER));
  await trigger.waitForClickable({ timeout: 30000 });
  await trigger.click();
  const item = $(sel(testId(TID_CHAT_MODEL_SELECT_ITEM, value)));
  const group = $(sel(testId(TID_CHAT_MODEL_SELECT_GROUP, `registry-provider:${provider}`)));
  if (!(await item.isExisting())) {
    await openComposerProviderList();
    await group.waitForDisplayed({ timeout: 30000 });
    await group.click();
  }
  await item.waitForDisplayed({ timeout: 30000 });
  await item.click();
  await browser.waitUntil(
    async () =>
      (await $(sel(TID_CHAT_MODEL_SELECT_TRIGGER)).getAttribute("data-model-current-value")) ===
      value,
    { timeout: 30000, timeoutMsg: `did not switch to ${provider}/${model}` },
  );
}

async function waitForCaptureRequest(marker: string, excludes?: string): Promise<CaptureRecord> {
  let records: CaptureRecord[] = [];
  await browser.waitUntil(
    async () => {
      records = (await readCaptureRecords(marker)).filter(
        (record) => !excludes || !JSON.stringify(record.requestJson).includes(excludes),
      );
      return records.length > 0;
    },
    { timeout: 120000, interval: 500, timeoutMsg: `no subagent request captured: ${marker}` },
  );
  const record = records.at(-1);
  if (!record) throw new Error(`capture is missing ${marker}`);
  return record;
}

async function readCaptureRecords(marker: string): Promise<CaptureRecord[]> {
  const path = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!path) return [];
  try {
    const artifact = JSON.parse(await readFile(path, "utf8")) as { records?: CaptureRecord[] };
    return (artifact.records ?? []).filter(
      (record) =>
        JSON.stringify(record.requestJson).includes(marker) &&
        !JSON.stringify(record.requestJson).includes("Generate a concise title"),
    );
  } catch {
    return [];
  }
}

function readModel(requestJson: unknown): string | null {
  if (!requestJson || typeof requestJson !== "object" || Array.isArray(requestJson)) return null;
  const model = (requestJson as { model?: unknown }).model;
  return typeof model === "string" ? model : null;
}
