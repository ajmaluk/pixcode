// M4 access control: switchModelConfig (v4 control strip model configuration form).
// Evidence layer L3: Create session → fill in provider/model/thought application → switchModelConfig command →
// v4-bridge → app.setModel + emitModelSelected → ModelSelected event → reducer onModelSelected →
// config.provider/model/thought update (the first selection does not produce markers) → control bar data-* synchronization.
// Prove the full link of model switching (ModelSelected reissue + config projection + common configuration form UI).
import { clearAppData } from "#e2e/helpers/desktop-app";
import { UPSTREAM_MODEL, UPSTREAM_PROVIDER_ID } from "#e2e/helpers/upstream-provider";
import {
  getV4ModelConfig,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Model,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 M4 access control: switchModelConfig", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Create session → apply model configuration (thought=max) → config projection update", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_MODEL_SWITCH_SEED establish the session");
    await waitForV4TimelineContaining("V4_MODEL_SWITCH_SEED_OK", 45000);
    await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null,
      "session was not established",
      45000,
    );

    // Switch to the current registered model + thought=max (guaranteed that setModel directory parsing is successful)
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL, "max");

    // config projection updated to target value
    await browser.waitUntil(
      async () => {
        const cfg = await getV4ModelConfig();
        return cfg.model === UPSTREAM_MODEL && cfg.thought === "max";
      },
      { timeout: 30000, timeoutMsg: "model config was not updated to the target value" },
    );
    const cfg = await getV4ModelConfig();
    expect(cfg.provider).toBe(UPSTREAM_PROVIDER_ID);
    expect(cfg.model).toBe(UPSTREAM_MODEL);
    expect(cfg.thought).toBe("max");
  });
});
