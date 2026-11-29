import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_SECONDARY_MODEL,
  ensureUpstreamModelForE2E,
  selectUpstreamModelById,
} from "#e2e/helpers/upstream-provider";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";

const CASE_TIMEOUT_MS = 120_000;
const MAIN_MARKER = "E2E_RUNNING_MODEL_SWITCH_USAGE";
const EXPECTED_TOTAL_TOKENS = 132;

interface ModelUsageRow {
  computedTotalTokens: number;
  modelId: string;
  providerId: string;
  status: string;
}

describe("N16: Usage attribution of ordinary streaming response mid-cut model", () => {
  before(async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The token after the current request is completed should belong to the actual execution model, not the session default model after switching", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await startNewV4Draft();
    await selectUpstreamModelById(UPSTREAM_MODEL);

    const marker = `${MAIN_MARKER}_${Date.now()}`;
    await sendV4Prompt(`${marker}: Reply with exactly "upstream-e2e-ok" and no other text.`);
    await waitForV4ComposerText("", "composer input was not cleared after the N16 first send");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "N16 first turn did not enter streaming",
      30_000,
    );
    await waitForUpstreamNetworkRequestStarted(marker);

    const runningSnapshot = await getV4ConversationState();
    const sessionId = requireSessionId(runningSnapshot.sessionId);
    expect(runningSnapshot.state).toBe("streaming");

    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    expect((await getV4ConversationState()).state).toBe("streaming");

    const completedRequest = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(completedRequest, {
      expectedText: marker,
      model: UPSTREAM_MODEL,
    });
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "N16 old model request did not complete",
      60_000,
    );

    const usage = await waitForMainTurnUsage(sessionId);
    expect(usage).toEqual({
      computedTotalTokens: EXPECTED_TOTAL_TOKENS,
      modelId: UPSTREAM_MODEL,
      providerId: UPSTREAM_PROVIDER_ID,
      status: "completed",
    });
  });
});

function requireSessionId(value: string | null): string {
  if (!value) {
    throw new Error("N16 streaming session is missing sessionId");
  }
  return value;
}

async function waitForMainTurnUsage(sessionId: string): Promise<ModelUsageRow> {
  let latest: ModelUsageRow | null = null;
  await browser.waitUntil(
    () => {
      latest = readMainTurnUsage(sessionId);
      return latest !== null;
    },
    {
      timeout: 30_000,
      timeoutMsg: `N16 could not read main_turn model_usage: sessionId=${sessionId}`,
    },
  );
  if (!latest) {
    throw new Error(
      `N16 main_turn model_usage still missing after waiting to complete: sessionId=${sessionId}`,
    );
  }
  return latest;
}

function readMainTurnUsage(sessionId: string): ModelUsageRow | null {
  // Node's built-in SQLite currently only provides a synchronous read-only interface; E2E only reads one row at a time and closes the handle immediately.
  const database = new DatabaseSync(
    join(getE2EAppDataPaths().storageRoot, "cli", "db", "db.sqlite"),
    { readOnly: true },
  );
  try {
    return (
      (database
        .prepare(
          `select
             provider_id as providerId,
             model_id as modelId,
             status,
             computed_total_tokens as computedTotalTokens
           from model_usage
           where session_id = ? and query_source = 'main_turn'
           order by started_at desc
           limit 1`,
        )
        .get(sessionId) as ModelUsageRow | undefined) ?? null
    );
  } finally {
    database.close();
  }
}
