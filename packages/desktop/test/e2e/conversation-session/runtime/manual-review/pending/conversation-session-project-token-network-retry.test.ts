import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { CODING_PLAN_TEAM_MOCK_BASE_URL_ENV } from "#e2e/helpers/coding-plan-mock-env";
import {
  E2E_PLAN_NON_DEFAULT_MODEL,
  restartIntoWorkspace,
  seedAccountProviderConnectionSelection,
  seedAccountProviderOAuthCredential,
  seedPersistedModelSelection,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import {
  getV4Messages,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

// PTN: Cold cache certificate replacement and network disconnection (feedback ZCT-2122890271808978944, etc.). Before fixing Host returns headersApplied:false,
// This round failed immediately; after repair, it was incorporated into the model network_error budget, the interface displayed general reconnection, and the original message continued after recovery.
const INDIVIDUAL = "e2e-account-individual-coding-plan";
const MARKER = "E2E_PTN_RECOVER";
// The package data plane defaults to SSE reply; you cannot use the text in the prompt word to determine that the model has replied.
const PLAN_REPLY = "coding-plan-e2e-ok";
// The Chinese alternative below matches the zh-CN locale resource.
const RECONNECTING = /重新连接中|Reconnecting/;
// Short-lived PAT means that there is no old token that can be downgraded in the cache when sending, and it must be re-issued.
// It is delivered by wdio case-mode according to spec (restarting will reset the mock again). Only the effective values ​​are checked here.
const SHORT_LIFETIME_SECONDS = 3;

type TokenState = {
  lifetimeSeconds: number;
  networkDown: boolean;
  issueAttempts: number;
  droppedAttempts: number;
  latestExpiresAtMs: number;
};

async function tokenControl(patch: Partial<Pick<TokenState, "lifetimeSeconds" | "networkDown">>) {
  const base = process.env[CODING_PLAN_TEAM_MOCK_BASE_URL_ENV];
  if (!base) throw new Error("Missing Coding Plan team mock");
  const response = await fetch(`${base}/__e2e/coding-plan/project-token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
  expect(response.ok).toBe(true);
  return (await response.json()) as TokenState;
}

async function save(name: string, state: TokenState) {
  const dir = process.env.PIXCODE_E2E_ARTIFACT_DIR!;
  await browser.saveScreenshot(join(dir, `${name}.png`));
  await writeFile(join(dir, `${name}.json`), JSON.stringify(state, null, 2));
}

describe("Project Token recovery from network disconnection", () => {
  after(async () => {
    await tokenControl({ lifetimeSeconds: 600, networkDown: false }).catch(() => undefined);
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("PTN-01: Cold cache certificate replacement and network disconnection show reconnection. After recovery, the original message is completed and not repeated.", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await seedPersistedModelSelection({
      modelId: E2E_PLAN_NON_DEFAULT_MODEL,
      providerId: INDIVIDUAL,
      reasoningLevel: "high",
    });
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({ kind: "individual-coding-plan" });
        await seedAccountProviderOAuthCredential();
      },
    });
    await waitForSelectedModel(INDIVIDUAL, E2E_PLAN_NON_DEFAULT_MODEL);

    // Disconnect the network first and wait for the issued PAT to expire: During this period, the background certificate replacement will only fail and no new valid token will be generated.
    let state = await tokenControl({ networkDown: true });
    expect(state.lifetimeSeconds).toBe(SHORT_LIFETIME_SECONDS);
    expect(state.latestExpiresAtMs).toBeGreaterThan(0);
    await browser.waitUntil(async () => Date.now() > (await tokenControl({})).latestExpiresAtMs, {
      timeout: 20_000,
      timeoutMsg: "The issued short-lived PAT did not expire",
    });
    const droppedBefore = (await tokenControl({})).droppedAttempts;

    await sendV4Prompt(`${MARKER}: reply briefly.`);
    await browser.waitUntil(async () => RECONNECTING.test(await browser.$("body").getText()), {
      timeout: 30_000,
      timeoutMsg:
        "The generic reconnecting state did not appear after the token exchange lost network",
    });
    state = await tokenControl({});
    // Each model attempts a maximum of 2 HTTP attempts at the issuance layer; entering a reconnection indicates that at least one complete model attempt has been completed.
    expect(state.droppedAttempts - droppedBefore).toBeGreaterThanOrEqual(2);
    expect(await browser.$("body").getText()).not.toContain(PLAN_REPLY);
    await save("project-token-network-retrying", state);

    state = await tokenControl({ networkDown: false });
    await waitForV4TimelineContaining(PLAN_REPLY, 90_000);
    await waitForV4Pane((pane) => !pane.canStop, "Task did not finish after the network recovered");
    expect((await getV4Messages("user")).filter((row) => row.text.includes(MARKER))).toHaveLength(
      1,
    );
    expect(await browser.$('[data-testid="chat-error-banner"]').isExisting()).toBe(false);
    await save("project-token-network-recovered", await tokenControl({}));
  });
});
