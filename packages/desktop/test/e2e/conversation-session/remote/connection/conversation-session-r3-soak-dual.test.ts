import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import {
  TID_TASK_ITEM,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  listRemoteAgentProcesses,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  readHostProcesses,
  readRemoteTabSnapshot,
  runSSHCommand,
} from "#e2e/helpers/ssh-remote-p0";
import {
  getV4Messages,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_SOAK_DUAL";
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-soak-dual");
// There is no macOS version of Chrome on the Linux e2e server: Use R3_MOBILE_CHROME to point to the machine downloaded by playwright
// chromium (the default still falls back to the macOS path of the development machine), otherwise this case will not be able to launch the mobile browser directly on the server.
const CHROME =
  process.env.R3_MOBILE_CHROME?.trim() ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const MOBILE_VIEWPORT = { width: 390, height: 844 };
const run = promisify(execFile);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PwPage = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PwContext = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PwBrowser = any;

async function countRemoteSshSessions(container: string): Promise<number> {
  const { stdout } = await run("docker", [
    "exec",
    container,
    "sh",
    "-c",
    "ps -o user=,args= -C sshd | grep -c '^dev ' || true",
  ]);
  return Number.parseInt(stdout.trim() || "0", 10);
}

/** Open the "Mobile Remote Control" dialog box of Desktop and intercept the clipboard to obtain the pairing link (including pairing materials, only leaving memory, no records). */
async function obtainPairUrl(): Promise<string> {
  await browser.execute(() => {
    const clipboard = navigator.clipboard;
    const original = clipboard.writeText.bind(clipboard);
    (
      window as Window & { __r3RestoreClipboard?: () => void; __r3PairUrl?: string }
    ).__r3RestoreClipboard = () => {
      clipboard.writeText = original;
    };
    clipboard.writeText = async (text: string) => {
      (window as Window & { __r3PairUrl?: string }).__r3PairUrl = text;
    };
  });
  // Mobile-control labels below are zh-CN locale strings; this suite pins the zh-CN locale.
  const trigger = $('button[aria-label="移动端远程控制"]');
  await trigger.waitForClickable({ timeout: 30_000 });
  await trigger.click();
  await $('[data-testid="web-remote-control-dialog-scroll"]').waitForDisplayed({ timeout: 30_000 });
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(
            '[data-testid="web-remote-control-dialog-scroll"] button',
          ),
        ).find((b) => b.innerText.trim() === "复制链接" && !b.disabled);
        button?.click();
        return Boolean(button);
      }),
    {
      timeout: 60_000,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: Copy link button is unavailable (relay not ready?)`,
    },
  );
  let url = "";
  await browser.waitUntil(
    async () => {
      url = (await browser.execute(
        () => (window as Window & { __r3PairUrl?: string }).__r3PairUrl ?? "",
      )) as string;
      return url.startsWith("http");
    },
    { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Did not obtain a pairing link` },
  );
  await browser.execute(() => {
    const w = window as Window & { __r3RestoreClipboard?: () => void; __r3PairUrl?: string };
    w.__r3RestoreClipboard?.();
    delete w.__r3RestoreClipboard;
    delete w.__r3PairUrl;
  });
  return url;
}

async function readDesktopMobileStatus(): Promise<string> {
  return browser.execute(
    () =>
      document
        .querySelector<HTMLElement>('[data-testid="web-remote-control-connection-card"]')
        ?.innerText.replace(/\s+/gu, " ")
        .slice(0, 200) ?? "",
  );
}

async function closeRemoteControlDialog(): Promise<void> {
  await browser.keys(["Escape"]);
  await browser
    .waitUntil(
      () =>
        browser.execute(
          () => !document.querySelector('[data-testid="web-remote-control-dialog-scroll"]'),
        ),
      { timeout: 10_000, timeoutMsg: `${CASE_MARKER}: Remote-control dialog did not close` },
    )
    .catch(() => undefined);
}

async function mobileText(page: PwPage): Promise<string> {
  return (await page.evaluate(() => document.body?.innerText ?? "")) as string;
}

const SOAK_MINUTES = Number(process.env.R3_SOAK2_MINUTES?.trim() || "25");

interface Sample {
  round: number;
  t: number;
  hosts: number;
  agents: number;
  ssh: number;
  remoteLogBytes: number;
  desktopTurnMs: number;
  mobileTurnMs: number;
  mobileOfflineRecovered: boolean | null;
  mobileEchoOk: boolean | null;
  rssMb: number | null;
}

describe(`${CASE_MARKER}: shortened soak running Desktop continuous and Mobile replayable simultaneously`, () => {
  let provider: SSHLifecycleProvider | null = null;
  let mobileBrowser: PwBrowser = null;
  const facts: Record<string, unknown> = {};
  const samples: Sample[] = [];

  after(async () => {
    facts.samples = samples;
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "soak-dual.json"), JSON.stringify(facts, null, 2));
    await mobileBrowser?.close().catch(() => undefined);
    mobileBrowser = null;
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it(`R3A-SOAK-02 ${SOAK_MINUTES} minutes: desktop and mobile alternate input, and mobile loses and regains network every 3 rounds; no hangs or lost input; Host/Agent/remote log-size trends are explainable`, async function () {
    if (!Number.isFinite(SOAK_MINUTES) || SOAK_MINUTES <= 0) {
      throw new Error(
        `${CASE_MARKER}: R3_SOAK2_MINUTES must be a positive number; the soak loop cannot be skipped`,
      );
    }
    this.timeout((SOAK_MINUTES + 20) * 60_000);
    const container = process.env.PIXCODE_E2E_SSH_CONTAINER?.trim();
    if (!container) throw new Error(`${CASE_MARKER}: Missing PIXCODE_E2E_SSH_CONTAINER`);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const remoteLogBytes = async () =>
      Number.parseInt(
        (
          await runSSHCommand(
            prepared.config,
            'F=$(ls -t ~/.pixcode/cli/log/*.jsonl | head -n1); stat -c %s "$F"',
          )
        ).stdout.trim() || "0",
        10,
      );
    const rss = async () => {
      const value = await browser.electron.execute((electron) =>
        electron.app.getAppMetrics().reduce((sum, m) => sum + (m.memory?.workingSetSize ?? 0), 0),
      );
      return typeof value === "number" ? Math.round(value / 1024) : null;
    };
    const baseline = {
      hosts: (await readHostProcesses()).length,
      ssh: await countRemoteSshSessions(container),
      agents: (await listRemoteAgentProcesses(prepared.config)).length,
      remoteLogBytes: await remoteLogBytes(),
      rssMb: await rss(),
    };
    facts.baseline = baseline;

    const pairUrl = await obtainPairUrl();
    const { chromium } = (await import("playwright-core")) as {
      chromium: { launch(o: object): Promise<PwBrowser> };
    };
    mobileBrowser = await chromium.launch({ headless: true, executablePath: CHROME });
    const mobileContext: PwContext = await mobileBrowser.newContext({
      viewport: MOBILE_VIEWPORT,
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    // The new browser context does not inherit the Desktop test account; otherwise it stops at the login page and has not yet entered a stable loop.
    await seedMobileFixtureLogin(mobileContext);
    const mobile: PwPage = await mobileContext.newPage();
    await openMobilePairingPage(mobile, pairUrl, {
      artifactDir,
      caseMarker: CASE_MARKER,
      phase: "initial",
      readySelector: `[data-testid="${testId(TID_TASK_ITEM, taskA.taskId)}"]`,
    });
    await browser.waitUntil(async () => (await readDesktopMobileStatus()).includes("手机已连接"), {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Desktop did not show the phone as connected`,
    });
    await closeRemoteControlDialog();
    await mobile
      .locator(`[data-testid="${testId(TID_TASK_ITEM, taskA.taskId)}"]`)
      .first()
      .click();
    await mobile.getByText(taskA.firstReply, { exact: false }).first().waitFor({ timeout: 60_000 });

    const deadline = Date.now() + SOAK_MINUTES * 60_000;
    let round = 0;
    let lostInputs = 0;
    // 0911 Fixed (record of first run 214): getV4Messages/mobileText reads the DOM virtualization window.
    // The closing full reconciliation window only contains a small number of rows in the high round of replay (428+ messages).
    // desktopMissing=207/214 false failed. Change to round-by-round incremental reconciliation: the mark just sent must be at the bottom of the window.
    let desktopMissingLive = 0;
    let mobileMissingOnDesktopLive = 0;
    let mobileEchoMissing = 0;
    while (Date.now() < deadline) {
      round += 1;
      const sample: Sample = {
        round,
        t: 0,
        hosts: 0,
        agents: 0,
        ssh: 0,
        remoteLogBytes: 0,
        desktopTurnMs: 0,
        mobileTurnMs: 0,
        mobileOfflineRecovered: null,
        mobileEchoOk: null,
        rssMb: null,
      };
      const t0 = Date.now();
      // Table round.
      const d0 = Date.now();
      const dMarker = `${CASE_MARKER}_D${round}`;
      const start = await getUpstreamRequestRecordCount();
      await sendV4PromptAndWaitAccepted(
        `${dMarker} please reply`,
        dMarker,
        `round ${round}: desktop input was not accepted`,
      );
      await waitForUpstreamRequest(
        { lastUserMessageIncludes: [dMarker] },
        `round ${round}: desktop input did not reach replay`,
        90_000,
        { afterIndex: start - 1 },
      );
      await waitForV4ConversationState(
        (s) => s.taskId === taskA.taskId && s.state === "idle",
        `round ${round}: desktop round did not complete`,
        120_000,
      );
      sample.desktopTurnMs = Date.now() - d0;
      // Mobile phone round (every 3 rounds, disconnect from the Internet for 10 seconds and then restore it before sending).
      if (round % 3 === 0) {
        await mobileContext.setOffline(true);
        await browser.pause(10_000);
        await mobileContext.setOffline(false);
        let recovered = false;
        for (let i = 0; i < 20 && !recovered; i += 1) {
          recovered = (await mobileText(mobile)).includes(dMarker);
          if (!recovered) await browser.pause(1_500);
        }
        sample.mobileOfflineRecovered = recovered;
      }
      const m0 = Date.now();
      const mMarker = `${CASE_MARKER}_M${round}`;
      const start2 = await getUpstreamRequestRecordCount();
      const composer = mobile.locator(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).first();
      await composer.waitFor({ timeout: 30_000 });
      await composer.click();
      await mobile.keyboard.type(`${mMarker} please reply`);
      await mobile.locator(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).first().click();
      const arrived = await waitForUpstreamRequest(
        { lastUserMessageIncludes: [mMarker] },
        "mobile",
        90_000,
        { afterIndex: start2 - 1 },
      )
        .then(() => true)
        .catch(() => false);
      if (!arrived) lostInputs += 1;
      await waitForV4ConversationState(
        (s) => s.taskId === taskA.taskId && s.state === "idle",
        `round ${round}: mobile round did not complete`,
        120_000,
      );
      // Incremental reconciliation: This round of _D/_M has just occurred, both at the bottom of the desktop timeline virtualization window; the same is true for the mobile phone echo.
      const usersNow = (await getV4Messages("user")).map((m) => m.text ?? "");
      if (!usersNow.some((t) => t.includes(dMarker))) desktopMissingLive += 1;
      if (!usersNow.some((t) => t.includes(mMarker))) mobileMissingOnDesktopLive += 1;
      // 0911 Repair (round 29 recording 24/225): The mobile phone DOM is also virtualized, and the network is disconnected and restored after remounting.
      // Read now innerText may not contain the latest news yet. Change the waiting mode (up to ~15s) to tolerate remounting.
      // Round-by-round results are recorded in sample for distribution analysis.
      let mobileEchoOk = false;
      for (let i = 0; i < 10 && !mobileEchoOk; i += 1) {
        mobileEchoOk = (await mobileText(mobile)).includes(mMarker);
        if (!mobileEchoOk) await browser.pause(1_500);
      }
      if (!mobileEchoOk) mobileEchoMissing += 1;
      sample.mobileEchoOk = mobileEchoOk;
      sample.mobileTurnMs = Date.now() - m0;
      sample.hosts = (await readHostProcesses()).length;
      sample.ssh = await countRemoteSshSessions(container);
      sample.agents = (await listRemoteAgentProcesses(prepared.config)).length;
      sample.remoteLogBytes = await remoteLogBytes();
      sample.rssMb = await rss();
      sample.t = Date.now() - t0;
      samples.push(sample);
    }
    facts.summary = {
      rounds: round,
      lostInputs,
      desktopMissing: desktopMissingLive,
      mobileMissingOnDesktop: mobileMissingOnDesktopLive,
      mobileEchoMissing: mobileEchoMissing,
      hostsMax: Math.max(...samples.map((s) => s.hosts)),
      agentsMax: Math.max(...samples.map((s) => s.agents)),
      remoteLogGrowthBytes: (samples.at(-1)?.remoteLogBytes ?? 0) - baseline.remoteLogBytes,
      rssMbFirst: samples[0]?.rssMb ?? null,
      rssMbLast: samples.at(-1)?.rssMb ?? null,
      offlineRecoveryFailures: samples.filter((s) => s.mobileOfflineRecovered === false).length,
    };
    expect(lostInputs).toBe(0);
    // Samples with zero round/untriggered disconnection cannot prove long-term stability; recovery failure must affect the verdict and cannot just be written as facts.
    expect(samples.length).toBeGreaterThanOrEqual(3);
    expect(samples.some((sample) => sample.mobileOfflineRecovered !== null)).toBe(true);
    expect(samples.filter((sample) => sample.mobileOfflineRecovered === false)).toHaveLength(0);
    expect((facts.summary as { desktopMissing: number }).desktopMissing).toBe(0);
    expect((facts.summary as { mobileMissingOnDesktop: number }).mobileMissingOnDesktop).toBe(0);
    expect((facts.summary as { mobileEchoMissing: number }).mobileEchoMissing).toBe(0);
    expect((facts.summary as { hostsMax: number }).hostsMax).toBe(baseline.hosts);
    expect((facts.summary as { agentsMax: number }).agentsMax).toBeLessThanOrEqual(
      baseline.agents + 1,
    );
    await mobileContext.close();
  });
});
