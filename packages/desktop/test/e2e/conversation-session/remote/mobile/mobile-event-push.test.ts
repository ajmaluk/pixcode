import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clickTestIdByDom, readSettings } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  startNewV4Draft,
} from "#e2e/helpers/v4-conversation";

const MOBILE_PUSH_SWITCH = "settings-mobile-push-switch";

interface PushEvidence {
  queries: number;
  notifications: Array<{
    device_sid: string;
    event: { kind: string; run_id: string; event_id: string };
  }>;
}
/** E2E's Main log has an independent directory, and the location of the test log cannot be inferred using the production configuration directory. */
async function readPushLogLines(): Promise<
  Array<{ line: string; fields: Record<string, string> }>
> {
  const logDir = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR);
  if (!logDir) throw new Error("missing E2E runtime log directory");
  const logFiles = (await readdir(logDir)).filter((name) => name.endsWith(".log"));
  const logs = (
    await Promise.all(logFiles.map((name) => readFile(join(logDir, name), "utf8")))
  ).join("\n");
  return logs
    .split("\n")
    .filter((line) => line.includes("[mobile-push]"))
    .map((line) => {
      const json = line.slice(line.indexOf("{"));
      try {
        return { line, fields: JSON.parse(json) as Record<string, string> };
      } catch {
        return { line, fields: {} };
      }
    });
}
/** Real setting page switch; returns the value in the setting file after switching, proving that the only data source is written. */
async function setMobilePushSwitch(enabled: boolean) {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15_000 });
  await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed({ timeout: 15_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), { timeout: 15_000 });
  const toggle = $(`[data-testid="${MOBILE_PUSH_SWITCH}"]`);
  await toggle.waitForDisplayed({ timeout: 15_000 });
  const target = enabled ? "checked" : "unchecked";
  if ((await toggle.getAttribute("data-state")) !== target)
    await clickTestIdByDom(MOBILE_PUSH_SWITCH, { timeout: 15_000 });
  await browser.waitUntil(async () => (await toggle.getAttribute("data-state")) === target, {
    timeout: 15_000,
    timeoutMsg: `Mobile push switch did not change to ${target}`,
  });
  await browser.waitUntil(async () => (await readSettings()).mobilePushEnabled === enabled, {
    timeout: 15_000,
    timeoutMsg: `Settings file did not write mobilePushEnabled=${enabled}`,
  });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
}
/** Send a prompt and wait for the round to complete; the reply text is fixed, indicating that the current round has fallen into the timeline. */
async function sendAndWaitComplete(prompt: string) {
  await sendV4Prompt(prompt);
  await waitForV4Pane(
    (pane) =>
      pane.sessionId !== "draft" && !pane.canStop && pane.timelineText.includes("mobile-push-ok"),
    `Round did not complete: ${prompt}`,
    60_000,
  );
}

/** MP01/MP02: Real Electron Main/Credentials/HTTP/WS, only replaces the external server. MP13: Native push switch. */
describe("Mobile event notification connection", () => {
  it("Automatic HTTP qualification query does not connect to the remote control. After closing the remote control, the connection is released and the notification qualification is still available.", async function () {
    this.timeout(120_000);
    const origin = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL,
      artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!origin || !artifacts) throw new Error("missing mobile push fixture");
    const evidence = async () =>
      (await (await fetch(`${origin}/__e2e/push`)).json()) as {
        queries: number;
        messages: Array<{
          message: { type: string; device_sid?: string };
        }>;
      };
    const devices = async () =>
      (
        await (
          await fetch(`${origin}/api/v1/remote/device`, {
            headers: { Authorization: "Bearer mock-token" },
          })
        ).json()
      ).data as Array<{ device_sid: string; online: boolean }>;
    await browser.waitUntil(async () => (await evidence()).queries > 0, {
      timeout: 45_000,
      timeoutMsg: "HTTP notification eligibility was not queried",
    });
    expect((await devices()).filter((d) => d.online)).toHaveLength(0);
    expect((await evidence()).messages.some((m) => m.message.type === "auth_init")).toBe(false);
    await browser.waitUntil(
      async () => {
        if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
        for (const button of await $$(
          'button[aria-label="Mobile remote control"],button[aria-label="移动端远程控制"]',
        ))
          if (await button.isDisplayed()) {
            await button.click();
            return true;
          }
        return false;
      },
      { timeout: 60_000 },
    );
    // Control is enabled by the real remote control pop-up window and does not directly call the internal manager.
    const card = $('[data-testid="web-remote-control-connection-card"]');
    await card.waitForDisplayed({ timeout: 40_000 });
    await browser.waitUntil(async () => (await devices()).some((d) => d.online), {
      timeout: 40_000,
    });
    expect((await devices()).filter((d) => d.online)).toHaveLength(1);
    await card.$("button").waitForEnabled({ timeout: 40_000 });
    await card.$("button").click();
    await browser.waitUntil(async () => (await devices()).every((d) => !d.online), {
      timeout: 10_000,
    });
    const pushLogs = (await readPushLogLines()).map((entry) => entry.line).join("\n");
    expect(pushLogs).toContain("eligibility");
    expect(pushLogs).toContain('"status":"available"');
    expect(pushLogs).not.toContain("mock-token");
    expect(pushLogs).not.toContain("x-auth-sign");
    await writeFile(join(artifacts, "mobile-push-logs.txt"), pushLogs);
    await writeFile(
      join(artifacts, "mobile-push-connection.json"),
      JSON.stringify(await evidence(), null, 2),
    );
  });

  it("MP13 No reporting after turning off mobile phone push notifications, only reporting new events after reopening them", async function () {
    this.timeout(240_000);
    const origin = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL,
      artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!origin || !artifacts) throw new Error("missing mobile push fixture");
    const evidence = async () =>
      (await (await fetch(`${origin}/__e2e/push`)).json()) as PushEvidence;
    // The remote control pop-up window may still be stuck at the end of MP01; close it first and then return to the session that can be sent.
    await browser.keys("Escape");
    await prepareV4ConversationE2E();
    // Eligibility was confirmed in MP01; confirm it again here to avoid pre-qualification events when running this example alone.
    await browser.waitUntil(async () => (await evidence()).queries > 0, {
      timeout: 45_000,
      timeoutMsg: "HTTP notification eligibility was not queried",
    });

    await setMobilePushSwitch(false);
    await startNewV4Draft();
    await sendAndWaitComplete("E2E_MOBILE_PUSH_DISABLED");
    // Events during shutdown are skipped by Main after reading the settings; skipping the log is the only signal that this round of events has been processed.
    let disabledLine: Record<string, string> | undefined;
    await browser.waitUntil(
      async () => {
        disabledLine = (await readPushLogLines()).find(
          ({ fields }) =>
            fields.reason === "user_disabled" &&
            fields.result === "skipped" &&
            fields.kind === "task_completed",
        )?.fields;
        return Boolean(disabledLine);
      },
      {
        timeout: 30_000,
        timeoutMsg: "No user_disabled task_completed log appeared during the disabled period",
      },
    );
    const afterDisabled = await evidence();
    expect(afterDisabled.notifications).toHaveLength(0);

    await setMobilePushSwitch(true);
    await sendAndWaitComplete("E2E_MOBILE_PUSH_ENABLED");
    await browser.waitUntil(async () => (await evidence()).notifications.length > 0, {
      timeout: 30_000,
      timeoutMsg: "No new events were reported after re-enabling",
    });
    const afterEnabled = await evidence();
    expect(afterEnabled.notifications).toHaveLength(1);
    const posted = afterEnabled.notifications[0]!;
    expect(posted.event.kind).toBe("task_completed");
    const started = (await readPushLogLines()).filter(
      ({ fields }) => fields.result === "http_started" && fields.kind === "task_completed",
    );
    // The first round (closed) and the second round (open) each have one http_started; the one reported must be the second round, and the first round will not be reissued.
    expect(started).toHaveLength(2);
    expect(started[0]!.fields.run_id).toBe(disabledLine!.run_id);
    expect(posted.event.run_id).toBe(started[1]!.fields.run_id);
    expect(posted.event.run_id).not.toBe(disabledLine!.run_id);
    expect(posted.event.event_id).not.toBe(disabledLine!.event_id);
    const logs = (await readPushLogLines()).map((entry) => entry.line).join("\n");
    expect(logs).not.toContain("mock-token");
    await writeFile(join(artifacts, "mobile-push-switch-logs.txt"), logs);
    await writeFile(
      join(artifacts, "mobile-push-switch-evidence.json"),
      JSON.stringify({ afterDisabled, afterEnabled }, null, 2),
    );
  });
});
