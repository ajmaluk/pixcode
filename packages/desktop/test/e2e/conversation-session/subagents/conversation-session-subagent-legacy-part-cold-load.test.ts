import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import {
  TID_CHAT_TOOL_CALL_BLOCK,
  TID_TASK_ITEM,
  TID_V4_SUBAGENT_OPEN_SIDE_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import { releaseControlledReplay, waitForControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import { expandAssistantHistoriesWithContent } from "#e2e/helpers/conversation-session-tool";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const PARENT = "E2E_SAT31_PARENT";
const PARENT_LAUNCHED = "E2E_SAT31_PARENT_LAUNCHED";
const NOTIFICATION_DONE = "E2E_SAT31_NOTIFICATION_DONE";
const SYNC_DONE = "E2E_SAT31_SYNC_DONE";
const BG_DONE = "E2E_SAT31_BG_DONE";
const SYNC_CALL = "toolu_e2e_sat31_sync";
const BG_CALL = "toolu_e2e_sat31_bg";
const BG_CHILD_FIXTURE = "conversation-session-subagent-legacy-part-cold-load-background-child";
// The structured fields newly written into part.metadata when the Agent tool is settled; parts written before the upgrade do not have them.
const STRUCTURED_FACT_KEYS = ["agentId", "childSessionId", "outputFile", "background"] as const;
const paths = getE2EAppDataPaths();

interface ChildEntry {
  childSessionId: string;
  toolCallId: string | null;
}

// Regression 2026-11-11 (!3624 review CR-01): When cold loading read-only structured fields, the Agent part written before upgrading (only the receipt text)
// There is no sub-session entry. The current version first runs out the real Agent part, then deletes the structured fields after the process exits when restarting, and gets the same results as before the upgrade.
// The same data: the receipt text remains unchanged, and there are no such fields in part.metadata.
describe("Agent part cold loading before SAT31 upgrade", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SAT31: The old Agent part without structured fields still has its own sub-session entry after cold loading.", async function () {
    this.timeout(300000);
    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();

    await sendV4PromptAndWaitAccepted(
      `${PARENT}: call Agent once in the foreground, then once in the background, then finish.`,
      PARENT,
      "SAT31 first-turn user message did not enter the timeline",
      90000,
    );
    await waitForV4AssistantMessageContaining(PARENT_LAUNCHED, 90000);
    await waitForV4Pane((state) => !state.canStop, "SAT31 first turn did not settle", 30000);
    // When the background child stops midway, the parent turn closes first; after release, the completion notification wakes up the parent session alone.
    await waitForControlledReplay(BG_CHILD_FIXTURE);
    await releaseControlledReplay(BG_CHILD_FIXTURE);
    await waitForV4AssistantMessageContaining(NOTIFICATION_DONE, 120000);
    await waitForV4Pane(
      (state) => !state.canStop,
      "SAT31 completion notification turn did not settle",
      30000,
    );
    await waitForUpstreamRequest(
      { includes: [PARENT, BG_DONE, "<task-notification>", "<status>completed</status>"] },
      "the background Agent completion notification did not return to the parent model",
      30000,
    );

    const parentId = (await getV4PaneSnapshot()).sessionId;
    if (!parentId) throw new Error("missing parent session");
    const children = readAgentChildren(parentId);
    expect(Object.keys(children).sort()).toEqual([BG_CALL, SYNC_CALL]);
    const expected = [
      { childSessionId: children[SYNC_CALL]!, toolCallId: SYNC_CALL },
      { childSessionId: children[BG_CALL]!, toolCallId: BG_CALL },
    ];
    expect(
      await waitForChildEntries(expected, "live Agent card has no child session entry"),
    ).toEqual(expected);

    // Really restart the CLI; after the process tree exits and before the new process starts, there are no other writers. Here, change part to the way it was before the upgrade.
    let stripped: string[] = [];
    await restartIntoWorkspacePreservingProfile(paths.workspace, {
      afterElectronProcessExit: () => {
        stripped = stripStructuredAgentFacts(parentId);
      },
    });
    expect(stripped.sort()).toEqual([BG_CALL, SYNC_CALL]);
    const parent = $(`[data-testid="${testId(TID_TASK_ITEM, parentId)}"]`);
    await parent.waitForDisplayed({ timeout: 30000 });
    await parent.click();
    await waitForV4AssistantMessageContaining(NOTIFICATION_DONE, 30000);

    // Repair point: The old part without structured fields reads the agentId line in the receipt text according to the original logic, and both cards have their own entries.
    expect(
      await waitForChildEntries(
        expected,
        "legacy Agent part has no child session entry after cold load",
      ),
    ).toEqual(expected);
    // The entry can open the history of the corresponding child.
    expect(await openChildAndReadAssistantText(children[SYNC_CALL]!)).toContain(SYNC_DONE);
    expect(await openChildAndReadAssistantText(children[BG_CALL]!)).toContain(BG_DONE);
  });
});

/** Child session called by each Agent in the parent session (the current version is written on part.metadata). */
function readAgentChildren(parentId: string): Record<string, string> {
  const db = new DatabaseSync(join(paths.storageRoot, "cli", "db", "db.sqlite"), {
    readOnly: true,
  });
  try {
    const rows = db.prepare("SELECT data FROM part WHERE session_id = ?").all(parentId) as {
      data: string;
    }[];
    const children: Record<string, string> = {};
    for (const row of rows) {
      const part = JSON.parse(row.data) as {
        callID?: string;
        metadata?: Record<string, unknown>;
        tool?: string;
        type?: string;
      };
      const childSessionId = part.metadata?.childSessionId;
      if (part.type === "tool" && part.tool === "Agent" && part.callID) {
        if (typeof childSessionId !== "string") {
          throw new Error(
            `the current Agent part version has no structured childSessionId: ${part.callID}`,
          );
        }
        children[part.callID] = childSessionId;
      }
    }
    return children;
  } finally {
    db.close();
  }
}

/**
 * Delete the newly added structured field on the parent session Agent part and return the modified tool call id.
 * First make sure that the fields are complete and there is an agentId line in the receipt text: the part after deletion is the same as what was written before the upgrade.
 */
function stripStructuredAgentFacts(parentId: string): string[] {
  // node:sqlite only has a synchronous API; it is only rewritten in the offline window after the Electron process tree exits and before a new process starts.
  const db = new DatabaseSync(join(paths.storageRoot, "cli", "db", "db.sqlite"));
  const stripped: string[] = [];
  try {
    db.exec("BEGIN IMMEDIATE");
    const rows = db.prepare("SELECT id, data FROM part WHERE session_id = ?").all(parentId) as {
      data: string;
      id: string;
    }[];
    const update = db.prepare("UPDATE part SET data = ? WHERE id = ?");
    for (const row of rows) {
      const part = JSON.parse(row.data) as {
        callID: string;
        metadata?: Record<string, unknown>;
        state?: { output?: unknown; status?: string };
        tool?: string;
        type?: string;
      };
      if (part.type !== "tool" || part.tool !== "Agent") continue;
      const metadata = part.metadata ?? {};
      for (const key of ["agentId", "childSessionId", "outputFile"] as const) {
        if (typeof metadata[key] !== "string") {
          throw new Error(`Agent part ${part.callID} is missing structured field ${key}`);
        }
      }
      if (part.callID === BG_CALL && metadata.background !== true) {
        throw new Error("the background Agent part is missing background");
      }
      const output = part.state?.status === "completed" ? part.state.output : undefined;
      if (typeof output !== "string" || !/(?:^|\n)agentId: agent_/u.test(output)) {
        throw new Error(`the receipt text of Agent part ${part.callID} has no agentId line`);
      }
      for (const key of STRUCTURED_FACT_KEYS) delete metadata[key];
      part.metadata = metadata;
      update.run(JSON.stringify(part), row.id);
      stripped.push(part.callID);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  } finally {
    db.close();
  }
  return stripped;
}

/** All sub-session entries on the page and the Agent cards where they are located. */
async function readChildEntries(): Promise<ChildEntry[]> {
  await expandAssistantHistoriesWithContent();
  return browser.execute(
    (prefix, cardPrefix) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}-"]`)).map(
        (element) => {
          const card = element.closest<HTMLElement>(`[data-testid^="${cardPrefix}-"]`);
          return {
            childSessionId: (element.getAttribute("data-testid") ?? "").slice(prefix.length + 1),
            toolCallId: card
              ? (card.getAttribute("data-testid") ?? "").slice(cardPrefix.length + 1)
              : null,
          };
        },
      ),
    TID_V4_SUBAGENT_OPEN_SIDE_PANE,
    TID_CHAT_TOOL_CALL_BLOCK,
  );
}

async function waitForChildEntries(
  expected: readonly ChildEntry[],
  timeoutMsg: string,
): Promise<ChildEntry[]> {
  let entries: ChildEntry[] = [];
  await browser
    .waitUntil(
      async () => {
        entries = await readChildEntries();
        return JSON.stringify(entries) === JSON.stringify(expected);
      },
      { timeout: 30000, timeoutMsg },
    )
    .catch(() => undefined);
  return entries;
}

/** Click on the child session entrance, wait for the child pane on the right to load the history, and return the text of the assistant line. */
async function openChildAndReadAssistantText(childSessionId: string): Promise<string> {
  await browser.execute(
    (id) => {
      document.querySelector<HTMLElement>(`[data-testid=${JSON.stringify(id)}]`)?.click();
    },
    testId(TID_V4_SUBAGENT_OPEN_SIDE_PANE, childSessionId),
  );
  let text = "";
  await browser
    .waitUntil(
      async () => {
        text = await browser.execute((id) => {
          const pane = Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid^="v4-session-pane-"]'),
          ).find((candidate) => candidate.dataset.sessionId === id);
          const timeline = pane?.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
          // Do not read user prompt: DONE marker has been written in child's task.
          return Array.from(timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [])
            .filter((row) => row.classList.contains("group/assistant-row"))
            .map((row) => row.textContent ?? "")
            .join("\n");
        }, childSessionId);
        return text.length > 0;
      },
      {
        timeout: 30000,
        timeoutMsg: `the history of child ${childSessionId} did not open on the right`,
      },
    )
    .catch(() => undefined);
  return text;
}
