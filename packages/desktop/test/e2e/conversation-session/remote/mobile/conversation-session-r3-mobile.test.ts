import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { readV4UserMessagesInBrowser } from "#e2e/helpers/mobile-message-evidence";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { parseRemoteWorkspaceIdentity, parseWebRemoteControlAppPayload } from "@pixcode/shared";
import { BufferReader, deserialize, VSBuffer } from "@pixcode/rpc";
import type { Page, WebSocketRoute } from "playwright-core";
import {
  TID_TASK_ITEM,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  TID_V4_SESSION_PANE,
  TID_SSH_CONNECT_TRIGGER,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
import { disconnectRemoteSource } from "#e2e/helpers/remote-project-actions";
import {
  countUpstreamRequests,
  getUpstreamRequestEvidence,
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
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
  readHostProcesses,
  readRemoteTabSnapshot,
  runSSHCommand,
} from "#e2e/helpers/ssh-remote-p0";
import {
  prepareV4ConversationE2E,
  getV4ConversationState,
  getV4Messages,
  getV4QueueItems,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4Pane,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_MOBILE";
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-mobile");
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
  // Remote-control labels below are zh-CN locale copy; this suite runs with the zh-CN UI.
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

async function mobileUserRows(page: PwPage): Promise<Array<{ id: string; text: string }>> {
  return page.evaluate(readV4UserMessagesInBrowser, testId(TID_V4_SESSION_PANE, "workspace-main"));
}

/** Only frames are read before actual sending; SSH, Host and business services are not replaced, and the product's failure notification entrance is still used for recovery. */
async function installSubmissionBridgeProbe(page: Page) {
  let armed = false;
  let bridgeId: string | undefined;
  let held: { bridgeId: string; sequence: number; release(): void; invalidate(): void } | undefined;
  let commandMarker: string | undefined;
  let accepted:
    | { bridgeId: string; rpcId: unknown; invalidate(): void; releaseLate(): void }
    | undefined;
  let lateReply: string | Buffer | undefined;
  let currentRoute: WebSocketRoute | undefined;
  let currentServer: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/api\/v1\/remote\/ws2(?:\?|$)/u, (route) => {
    const server = route.connectToServer();
    currentRoute = route;
    currentServer = server;
    route.onMessage((message) => {
      const payload = parseWebRemoteControlAppPayload(JSON.parse(String(message)).payload);
      if (
        commandMarker &&
        !accepted &&
        payload?.pixcode_type === "rpc-frame" &&
        payload.fragmentCount === 1
      ) {
        const reader = new BufferReader(VSBuffer.wrap(Buffer.from(payload.dataBase64, "base64")));
        const header = deserialize(reader) as unknown[];
        if (
          header[0] === 100 &&
          header[2] === "pixcode-agent" &&
          header[3] === "sendConversationCommandV4"
        ) {
          const args = deserialize(reader) as Array<{ envelope?: { payload?: { text?: string } } }>;
          if (args[0]?.envelope?.payload?.text?.includes(commandMarker)) {
            accepted = {
              bridgeId: payload.bridgeSessionId,
              rpcId: header[1],
              invalidate: () =>
                route.send(
                  JSON.stringify({
                    type: "data",
                    payload: {
                      pixcode_type: "bridge-degraded",
                      bridgeSessionId: payload.bridgeSessionId,
                      reason: "rpc-transport-fault",
                    },
                  }),
                ),
              releaseLate: () => {
                if (lateReply) currentRoute?.send(lateReply);
              },
            };
          }
        }
      }
      // During the frame deduction period, its replay and subsequent old bridge data are also held to prevent the fixture from creating missing pieces or missing the original request.
      if (
        held &&
        payload?.pixcode_type === "rpc-frame" &&
        payload.bridgeSessionId === held.bridgeId &&
        payload.messageSeq >= held.sequence
      )
        return;
      if (armed && !held && payload?.pixcode_type === "rpc-frame" && payload.fragmentCount === 1) {
        const header = deserialize(
          new BufferReader(VSBuffer.wrap(Buffer.from(payload.dataBase64, "base64"))),
        ) as unknown[];
        if (header[0] === 100 && header[2] === "gen-ui" && header[3] === "listState") {
          armed = false;
          held = {
            bridgeId: payload.bridgeSessionId,
            sequence: payload.messageSeq,
            release: () => currentServer?.send(message),
            invalidate: () =>
              route.send(
                JSON.stringify({
                  type: "data",
                  payload: {
                    pixcode_type: "bridge-degraded",
                    bridgeSessionId: payload.bridgeSessionId,
                    reason: "rpc-transport-fault",
                  },
                }),
              ),
          };
          return;
        }
      }
      server.send(message);
    });
    server.onMessage((message) => {
      const payload = parseWebRemoteControlAppPayload(JSON.parse(String(message)).payload);
      // MRS06 releases the real submission and only deducts the downstream generation; the model request is independent evidence of remote acceptance.
      if (
        accepted &&
        payload?.pixcode_type === "rpc-frame" &&
        payload.bridgeSessionId === accepted.bridgeId
      ) {
        if (payload.fragmentCount === 1) {
          const header = deserialize(
            new BufferReader(VSBuffer.wrap(Buffer.from(payload.dataBase64, "base64"))),
          ) as unknown[];
          if (header[0] === 201 && header[1] === accepted.rpcId) lateReply = message;
        }
        return;
      }
      if (payload?.pixcode_type === "workspace-bridge-ready") bridgeId = payload.bridgeSessionId;
      route.send(message);
    });
  });
  return {
    arm: () => {
      armed = true;
    },
    held: () => held,
    bridgeId: () => bridgeId,
    armAcceptedCommand: (marker: string) => {
      commandMarker = marker;
    },
    accepted: () => accepted,
    hasLateReply: () => lateReply !== undefined,
  };
}

async function readMobileControllerServices(
  page: Page,
  target: {
    remoteSessionId: string;
    workspacePath: string;
    identity: string;
    taskId: string;
  },
) {
  return page.evaluate(
    async ({ moduleUrl, target }) => {
      // Read the current real service registration, do not write test status to the store, and do not establish another RPC connection.
      const { getRemoteWorkspaceSession } = await import(moduleUrl);
      const services = getRemoteWorkspaceSession(target.remoteSessionId)?.services;
      if (!services) throw new Error("MRS05 remote services unavailable");
      const device = await services.feedbackService.getDeviceSnapshot();
      const widgets = await services.genUiService.listState({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.identity,
        sessionId: target.taskId,
      });
      return {
        osPlatform: device.osPlatform,
        appVersion: device.appVersion,
        widgets: widgets.length,
      };
    },
    {
      moduleUrl: `/@fs${resolve(process.cwd(), "../ui/src/store/remoteWorkspaceSessionStore.ts")}`,
      target,
    },
  );
}

describe(`${CASE_MARKER}: mobile viewport pairs through the real relay, selects an SSH task, recovers from network loss, and alternates input between both ends`, () => {
  let provider: SSHLifecycleProvider | null = null;
  let mobileBrowser: PwBrowser = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "mobile.json"), JSON.stringify(facts, null, 2));
    await mobileBrowser?.close().catch(() => undefined);
    mobileBrowser = null;
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-MOB-01/02/03/07 Pairing is successful and the number of Host/SSH/Agent does not increase; the mobile phone disconnects from the network and resumes independent replay and desktop continuous; both ends alternately input the same FIFO without loss and duplication; the mobile phone does not have the ability to create a new remote", async function () {
    this.timeout(40 * 60_000);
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
    const baseline = {
      hosts: (await readHostProcesses()).length,
      ssh: await countRemoteSshSessions(container),
      agents: (await listRemoteAgentProcesses(prepared.config)).length,
    };
    facts.baseline = baseline;

    // MOB-01: Pairing.
    const pairUrl = await obtainPairUrl();
    const parsed = new URL(pairUrl);
    facts.pairEntry = {
      origin: parsed.origin,
      pathname: parsed.pathname,
      hasPairingMaterial: Boolean(parsed.search || parsed.hash),
    };
    const { chromium } = (await import("playwright-core")) as {
      chromium: { launch(o: object): Promise<PwBrowser> };
    };
    mobileBrowser = await chromium.launch({ headless: true, executablePath: CHROME });
    let pairingAttempt = 0;
    const newMobileContext = async (instrumentSubmission = false) => {
      const context = await mobileBrowser.newContext({
        viewport: MOBILE_VIEWPORT,
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      await seedMobileFixtureLogin(context);
      const page = await context.newPage();
      const submissionProbe = instrumentSubmission
        ? await installSubmissionBridgeProbe(page)
        : undefined;
      await openMobilePairingPage(page, pairUrl, {
        artifactDir,
        caseMarker: CASE_MARKER,
        phase: `pairing-${++pairingAttempt}`,
        readySelector: `[data-testid="${testId(TID_TASK_ITEM, taskA.taskId)}"]`,
      });
      return { context, page, submissionProbe };
    };
    const first = await newMobileContext(true);
    if (!first.submissionProbe) throw new Error("MRS05 wire probe unavailable");
    const submissionProbe = first.submissionProbe;
    let mobile: PwPage = first.page;
    let mobileContext: PwContext = first.context;
    await browser.waitUntil(async () => (await readDesktopMobileStatus()).includes("手机已连接"), {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Desktop did not show the phone as connected`,
    });
    facts.paired = { desktopCard: await readDesktopMobileStatus() };
    await closeRemoteControlDialog();
    // The mobile homepage lists remote workspaces and SSH tasks; click to enter.
    const homeText = await mobileText(mobile);
    const hasNewRemoteEntry = await mobile.evaluate(
      (triggerId: string) =>
        Array.from(
          document.querySelectorAll<HTMLElement>(
            `[data-testid="${triggerId}"], button, [role="menuitem"]`,
          ),
        ).some(
          (node) =>
            node.getClientRects().length > 0 &&
            !node.hasAttribute("disabled") &&
            node.getAttribute("aria-disabled") !== "true" &&
            (node.dataset.testid === triggerId ||
              /新建远程|添加设备|新建连接|New remote|Add device|New connection/iu.test(
                node.innerText || node.getAttribute("aria-label") || "",
              )),
        ),
      TID_SSH_CONNECT_TRIGGER,
    );
    facts.mobileHome = {
      hasRemoteKind: homeText.includes("远程"),
      hasWorkspaceA: homeText.includes("r3-workspace-a"),
      hasTask: homeText.includes(taskA.firstPrompt.slice(0, 20)),
      summary: homeText.match(/\d+ 个工作区 · \d+ 个任务/u)?.[0] ?? null,
      hasNewRemoteEntry,
    };
    expect(hasNewRemoteEntry).toBe(false);
    const taskLocator = mobile.locator(`[data-testid="${testId(TID_TASK_ITEM, taskA.taskId)}"]`);
    await taskLocator.first().waitFor({ timeout: 30_000 });
    await taskLocator.first().click();
    await mobile.getByText(taskA.firstReply, { exact: false }).first().waitFor({ timeout: 60_000 });
    const afterOpen = {
      hosts: (await readHostProcesses()).length,
      ssh: await countRemoteSshSessions(container),
      agents: (await listRemoteAgentProcesses(prepared.config)).length,
    };
    facts.afterMobileOpen = afterOpen;
    expect(afterOpen.hosts).toBe(baseline.hosts);
    expect(afterOpen.ssh).toBeLessThanOrEqual(baseline.ssh);
    expect(afterOpen.agents).toBeLessThanOrEqual(baseline.agents);
    expect((await readRemoteTabSnapshot(taskA.identity)).remoteSessionId).toBe(
      taskA.remoteSessionId,
    );

    // MRS05: Console feedback/Gen UI reads through real phone attachment, without falling to Linux Source or waiting for unknown channels.
    const controllerServices = await readMobileControllerServices(mobile, {
      remoteSessionId: taskA.remoteSessionId,
      workspacePath: workspaceA,
      identity: taskA.identity,
      taskId: taskA.taskId,
    });
    expect(controllerServices.osPlatform).toBe(process.platform);
    expect(controllerServices.widgets).toBeGreaterThanOrEqual(0);
    const submissionMarker = `${CASE_MARKER}_MRS_UNSENT`;
    const submissionInput = mobile.getByTestId(TID_V4_COMPOSER_INPUT).first();
    submissionProbe.arm();
    await submissionInput.fill(submissionMarker);
    await mobile.getByTestId(TID_V4_COMPOSER_SEND).first().click();
    await browser.waitUntil(() => Boolean(submissionProbe.held()), {
      timeout: 30_000,
      timeoutMsg: "MRS05 did not capture a real gen-ui.listState request",
    });
    const heldSubmission = submissionProbe.held()!;
    heldSubmission.invalidate();
    await browser.waitUntil(() => submissionProbe.bridgeId() !== heldSubmission.bridgeId, {
      timeout: 60_000,
      timeoutMsg: "MRS05 did not rebuild the failed bridge",
    });
    await mobile.waitForFunction(
      (marker: string) =>
        document.querySelector('[data-testid="v4-composer-input"]')?.textContent?.includes(marker),
      submissionMarker,
    );
    heldSubmission.release();
    expect(await countUpstreamRequests({ lastUserMessageIncludes: [submissionMarker] })).toBe(0);
    await mobile.screenshot({ path: resolve(artifactDir, "mrs05-draft-recovered.png") });
    await submissionInput.fill("");
    facts.mrs05 = { controllerServices, draftRestored: true, staleFrameReleased: true };

    // MRS06: The real Agent has been accepted, but the mobile phone has not received the ACK/projection; the old RPC cannot be re-sent or cleared of subsequent drafts.
    const acceptedMarker = `${CASE_MARKER}_MRS_ACK`;
    const laterDraft = `${CASE_MARKER}_MRS_LATER_DRAFT`;
    const acceptedStart = await getUpstreamRequestRecordCount();
    submissionProbe.armAcceptedCommand(acceptedMarker);
    await submissionInput.fill(acceptedMarker);
    await mobile.getByTestId(TID_V4_COMPOSER_SEND).first().click();
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [acceptedMarker] },
      "MRS06 original command did not reach the remote model",
      60_000,
      { afterIndex: acceptedStart - 1 },
    );
    const accepted = submissionProbe.accepted();
    expect(accepted).toBeDefined();
    await browser.waitUntil(() => submissionProbe.hasLateReply(), {
      timeout: 30_000,
      timeoutMsg: "MRS06 did not hold the real command ACK; the recovery fault cannot be injected",
    });
    await submissionInput.fill(laterDraft);
    accepted!.invalidate();
    await browser.waitUntil(() => submissionProbe.bridgeId() !== accepted!.bridgeId, {
      timeout: 60_000,
      timeoutMsg: "MRS06 bridge did not recover after the command was admitted",
    });
    await browser.waitUntil(
      async () => (await mobileUserRows(mobile)).some((row) => row.text.includes(acceptedMarker)),
      {
        timeout: 60_000,
        timeoutMsg: "MRS06 mobile did not restore the admitted input",
      },
    );
    await mobile.waitForFunction(
      (marker: string) =>
        document.querySelector('[data-testid="v4-composer-input"]')?.textContent?.includes(marker),
      laterDraft,
    );
    expect(submissionProbe.hasLateReply()).toBe(true);
    accepted!.releaseLate();
    await readMobileControllerServices(mobile, {
      remoteSessionId: taskA.remoteSessionId,
      workspacePath: workspaceA,
      identity: taskA.identity,
      taskId: taskA.taskId,
    });
    expect(
      (await mobileUserRows(mobile)).filter((row) => row.text.includes(acceptedMarker)),
    ).toHaveLength(1);
    expect(await submissionInput.textContent()).toContain(laterDraft);
    expect(
      await countUpstreamRequests(
        { lastUserMessageIncludes: [acceptedMarker] },
        { afterIndex: acceptedStart - 1 },
      ),
    ).toBe(1);
    expect(await countUpstreamRequests({ lastUserMessageIncludes: [laterDraft] })).toBe(0);
    facts.mrs06 = { acceptedOnce: true, laterDraftPreserved: true, lateReplyReleased: true };
    await mobile.screenshot({ path: resolve(artifactDir, "mrs06-accepted-recovered.png") });
    await submissionInput.fill("");

    // WebSocket routing is only used for MRS05 frame deduction. The original setOffline return must use a new connection without interception.
    // Prevent Playwright's forwarded connection from changing the browser's actual disconnection behavior.
    await mobileContext.close();
    const uninstrumented = await newMobileContext();
    mobile = uninstrumented.page;
    mobileContext = uninstrumented.context;
    await mobile
      .locator(`[data-testid="${testId(TID_TASK_ITEM, taskA.taskId)}"]`)
      .first()
      .click();
    await mobile.getByText(taskA.firstReply, { exact: false }).first().waitFor({ timeout: 60_000 });

    // MOB-02: The desktop initiates a slow round (running), the mobile phone disconnects from the network for 15 seconds and then resumes: the mobile phone independently replays to complete the process, and the desktop continues to advance.
    const slowStart = await getUpstreamRequestRecordCount();
    await sendV4Prompt(`${CASE_MARKER}_SLOW answer slowly`);
    await waitForV4TimelineContaining("R3_MOBILE_STREAMING", 60_000);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_SLOW`] },
      `${CASE_MARKER}: Slow turn did not reach replay`,
      60_000,
      { afterIndex: slowStart - 1 },
    );
    await mobile
      .getByText(`${CASE_MARKER}_SLOW`, { exact: false })
      .first()
      .waitFor({ timeout: 30_000 });
    const mobileSawSlowStart = (await mobileText(mobile)).includes(`${CASE_MARKER}_SLOW`);
    await mobileContext.setOffline(true);
    await browser.pause(15_000);
    const desktopDuringOffline = await getV4ConversationState();
    expect(desktopDuringOffline.state).toBe("streaming");
    // Ending the desktop stream while the phone is still offline, the standalone completion marker will only appear after the phone resumes replay.
    await releaseControlledReplay("r3-mob-slow");
    await waitForV4AssistantMessageContaining("R3_MOBILE_STREAM_DONE", 120_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Slow turn did not complete`,
      120_000,
    );
    expect(await mobile.getByText("R3_MOBILE_STREAM_DONE", { exact: false }).count()).toBe(0);
    facts.desktopCompletedWhileMobileOffline = true;
    await mobileContext.setOffline(false);
    let mobileRecovered = false;
    for (let i = 0; i < 30 && !mobileRecovered; i += 1) {
      const text = await mobileText(mobile);
      mobileRecovered =
        text.includes("R3_MOBILE_STREAM_DONE") && !/连接中|重新连接/u.test(text.slice(0, 200));
      if (!mobileRecovered) await browser.pause(2_000);
    }
    facts.offlineRecovery = {
      mobileSawSlowStart,
      desktopStateDuringMobileOffline: desktopDuringOffline.state,
      mobileRecovered,
      desktopCard: await readDesktopMobileStatus().catch(() => ""),
    };
    expect(desktopDuringOffline.state).toBe("streaming");
    expect(mobileRecovered).toBe(true);
    expect(
      await countUpstreamRequests(
        {
          lastUserMessageIncludes: [`${CASE_MARKER}_SLOW`],
          excludes: ["Generate a concise title"],
        },
        { afterIndex: slowStart - 1 },
      ),
    ).toBe(1);

    // Tunnel Health Probe: The playback tunnel port on the remote loopback must still be connectable before the phone can send (differentiating tunnel drops from product issues).
    const tunnelPort = new URL(provider.tunnel.baseURL).port;
    const probeTunnel = async (label: string) => {
      const result = await runSSHCommand(
        prepared.config,
        `python3 - <<'PY'
import socket
s=socket.socket();s.settimeout(3)
try:
    s.connect(("127.0.0.1",${tunnelPort}));print("open")
except Exception as e:
    print("closed:"+str(e))
finally:
    s.close()
PY`,
      );
      const value = result.stdout.trim();
      (facts.tunnelProbes as Record<string, string>)[label] = value;
      return value;
    };
    facts.tunnelProbes = {};
    await probeTunnel("afterOfflineRecovery");

    // MOB-03: When the mobile phone round is running, desktop input enters the same queue; after release, it is consumed in order, and each end is displayed once.
    const fifoStart = await getUpstreamRequestRecordCount();
    const mobilePrompt = `${CASE_MARKER}_FROM_MOBILE please reply`;
    const composer = mobile.locator(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).first();
    await composer.waitFor({ timeout: 30_000 });
    await composer.click();
    await mobile.keyboard.type(mobilePrompt);
    await mobile.locator(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).first().click();
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_FROM_MOBILE`] },
      `${CASE_MARKER}: Mobile input did not reach replay`,
      90_000,
      { afterIndex: fifoStart - 1 },
    ).catch(async (error) => {
      await probeTunnel("mobilePromptNoRequest");
      throw error;
    });
    await probeTunnel("afterMobilePromptRequest");
    await waitForV4AssistantMessageContaining("R3_MOBILE_FROM_MOBILE_RUNNING", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "streaming",
      `${CASE_MARKER}: Desktop did not see the mobile round running`,
      30_000,
    );
    const desktopPrompt = `${CASE_MARKER}_FROM_DESKTOP please reply`;
    await sendV4Prompt(desktopPrompt);
    await waitForV4QueueCount(1, 30_000);
    const queued = await getV4QueueItems();
    expect(queued[0]?.text).toContain(desktopPrompt);
    expect(
      await countUpstreamRequests(
        {
          lastUserMessageIncludes: [`${CASE_MARKER}_FROM_DESKTOP`],
          excludes: ["Generate a concise title"],
        },
        { afterIndex: fifoStart - 1 },
      ),
    ).toBe(0);
    facts.desktopInputQueuedBehindMobile = true;
    await releaseControlledReplay("r3-mob-from-mobile");
    await waitForV4AssistantMessageContaining("R3_MOBILE_FROM_MOBILE_REPLY", 90_000);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_FROM_DESKTOP`] },
      `${CASE_MARKER}: Desktop input did not reach replay`,
      90_000,
      { afterIndex: fifoStart - 1 },
    );
    await waitForV4AssistantMessageContaining("R3_MOBILE_FROM_DESKTOP_REPLY", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Desktop round did not complete`,
      120_000,
    );
    await mobile
      .getByText("R3_MOBILE_FROM_DESKTOP_REPLY", { exact: false })
      .first()
      .waitFor({ timeout: 60_000 });
    const desktopUsers = (await getV4Messages("user")).map((m) => m.text ?? "");
    const mobileUsers = (await mobileUserRows(mobile)).map((row) => row.text);
    const sequence = (rows: string[]) =>
      rows
        .filter(
          (text) =>
            text.includes(`${CASE_MARKER}_FROM_MOBILE`) ||
            text.includes(`${CASE_MARKER}_FROM_DESKTOP`),
        )
        .map((text) => (text.includes(`${CASE_MARKER}_FROM_MOBILE`) ? "mobile" : "desktop"));
    const requestCounts = await Promise.all(
      ["MOBILE", "DESKTOP"].map((side) =>
        countUpstreamRequests(
          {
            lastUserMessageIncludes: [`${CASE_MARKER}_FROM_${side}`],
            excludes: ["Generate a concise title"],
          },
          { afterIndex: fifoStart - 1 },
        ),
      ),
    );
    const requestOrder = (await getUpstreamRequestEvidence({}, { afterIndex: fifoStart - 1 }))
      .map((request) => request.fixtureId)
      .filter((id) => id === "r3-mob-from-mobile" || id === "r3-mob-from-desktop");
    facts.fifo = {
      desktopMobilePromptCount: desktopUsers.filter((t) => t.includes(`${CASE_MARKER}_FROM_MOBILE`))
        .length,
      desktopDesktopPromptCount: desktopUsers.filter((t) =>
        t.includes(`${CASE_MARKER}_FROM_DESKTOP`),
      ).length,
      mobileMobilePromptCount: mobileUsers.filter((text) =>
        text.includes(`${CASE_MARKER}_FROM_MOBILE`),
      ).length,
      mobileDesktopPromptCount: mobileUsers.filter((text) =>
        text.includes(`${CASE_MARKER}_FROM_DESKTOP`),
      ).length,
      desktopSequence: sequence(desktopUsers),
      mobileSequence: sequence(mobileUsers),
      requestCounts,
      requestOrder,
    };
    expect(facts.fifo).toMatchObject({
      desktopMobilePromptCount: 1,
      desktopDesktopPromptCount: 1,
      mobileMobilePromptCount: 1,
      mobileDesktopPromptCount: 1,
      desktopSequence: ["mobile", "desktop"],
      mobileSequence: ["mobile", "desktop"],
      requestCounts: [1, 1],
      requestOrder: ["r3-mob-from-mobile", "r3-mob-from-desktop"],
    });

    // New browser context re-pairing (same link): restore to the same task, no new Host/SSH/Agent is added.
    await mobileContext.close();
    const second = await newMobileContext();
    mobile = second.page;
    mobileContext = second.context;
    await mobile
      .locator(`[data-testid="${testId(TID_TASK_ITEM, taskA.taskId)}"]`)
      .first()
      .click();
    await mobile
      .getByText("R3_MOBILE_FROM_DESKTOP_REPLY", { exact: false })
      .first()
      .waitFor({ timeout: 60_000 });
    const afterRepair = {
      hosts: (await readHostProcesses()).length,
      ssh: await countRemoteSshSessions(container),
      agents: (await listRemoteAgentProcesses(prepared.config)).length,
    };
    facts.afterRepair = afterRepair;
    // The contract is "no increase": the remote agent may decrease due to idle collection.
    expect(afterRepair.hosts).toBe(baseline.hosts);
    expect(afterRepair.ssh).toBeLessThanOrEqual(baseline.ssh);
    expect(afterRepair.agents).toBeLessThanOrEqual(baseline.agents);
    await waitForV4Pane(
      (s) => s.sessionId === taskA.taskId,
      `${CASE_MARKER}: Desktop pane is not on task A`,
      10_000,
    );
    // RDUX-08: Keep the mobile network online, disconnect the real SSH Source, and verify that the device is disconnected and the projection is reconnected to the mobile phone.
    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: Missing Source identity`);
    const unsentDraft = `${CASE_MARKER}_DISCONNECTED_DRAFT`;
    const mobileDraftInput = mobile.locator(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).first();
    await mobileDraftInput.click();
    await mobile.keyboard.type(unsentDraft);
    await disconnectRemoteSource(sourceId, CASE_MARKER);
    const disconnectedBanner = mobile.getByTestId("remote-conversation-banner");
    await disconnectedBanner.waitFor({ timeout: 30_000 }).catch(async (error: unknown) => {
      await mobile.screenshot({
        path: resolve(artifactDir, "mobile-source-disconnect-failure.png"),
      });
      facts.sourceDisconnectFailure = {
        bannerCount: await disconnectedBanner.count(),
        composerCount: await mobileDraftInput.count(),
      };
      throw error;
    });
    expect(await disconnectedBanner.getAttribute("data-connection-state")).toBe("offline");
    expect(await mobileDraftInput.textContent()).toContain(unsentDraft);
    expect(
      await mobile.locator(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).first().isDisabled(),
    ).toBe(true);
    await mobile.getByTestId("remote-send-unavailable").waitFor();
    // Check the dark and light theme when the device is disconnected under the same real mobile web attachment, retaining the existing replayable link.
    await mkdir(artifactDir, { recursive: true });
    for (const [theme, label] of [
      ["light", "浅色主题"],
      ["dark", "深色主题"],
    ]) {
      await mobile.getByRole("button", { name: "选择主题", exact: true }).click();
      await mobile.getByRole("menuitemradio", { name: label, exact: true }).click();
      await mobile.waitForFunction(
        (value: string) => document.documentElement.classList.contains(`theme-zai-${value}`),
        theme,
      );
      await mobile.getByRole("menu").waitFor({ state: "hidden" });
      await mobile.screenshot({
        path: resolve(artifactDir, `mobile-disconnected-conversation-${theme}.png`),
        fullPage: true,
        animations: "disabled",
      });
    }
    await disconnectedBanner.getByRole("button", { name: "重新连接", exact: true }).click();
    await disconnectedBanner.waitFor({ state: "hidden", timeout: 60_000 });
    await mobileDraftInput.waitFor().catch(async (error: unknown) => {
      await mobile.screenshot({
        path: resolve(artifactDir, "mobile-source-reconnect-failure.png"),
      });
      facts.sourceReconnectFailure = {
        text: (await mobileText(mobile)).slice(0, 3000),
        historyPage: await mobile.evaluate(() => window.history.state?.pixcodeMobilePage ?? null),
      };
      throw error;
    });
    expect(await mobileDraftInput.textContent()).toContain(unsentDraft);
    expect(await getV4QueueItems()).toHaveLength(0);
    expect((await mobileUserRows(mobile)).some((row) => row.text.includes(unsentDraft))).toBe(
      false,
    );
    expect(await countUpstreamRequests({ lastUserMessageIncludes: [unsentDraft] })).toBe(0);
    facts.sourceDisconnect = {
      draftRetained: true,
      sendDisabledWhileOffline: true,
      mobileReconnected: true,
      draftAutoSubmitted: false,
      themes: ["light", "dark"],
    };
    expect(await countUpstreamRequests({ lastUserMessageIncludes: [submissionMarker] })).toBe(0);
    await mobileContext.close();
  });

  it("RDUX-MOBILE-DRAFT model-free message: The mobile phone retains the draft in the dark and light themes and prohibits sending, and the banner is reconnected to the original project", async function () {
    this.timeout(15 * 60_000);
    const marker = `${CASE_MARKER}_DRAFT_ONLY`;
    const config = readSSHRuntimeConfig(marker);
    const workspacePath = config.workspacePaths[0];
    await mkdir(artifactDir, { recursive: true });
    await prepareSSHConnectionPage(marker);
    // The previous scene is still stuck in the remote task; the preparation function requires the default project and cannot wait for it to automatically switch back.
    // When running alone, the normal login path is retained; project navigation is performed only when there is a sidebar.
    if (await $('[data-testid="sidebar"]').isDisplayed())
      await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await prepareV4ConversationE2E({ skipProvider: true });
    const requestBaseline = await getUpstreamRequestRecordCount();
    const connected = await connectSSHWorkspace({ caseMarker: marker, config, workspacePath });
    const identity = connected.workspaceIdentity;
    const sourceId = identity ? parseRemoteWorkspaceIdentity(identity)?.sourceServerId : undefined;
    if (!identity || !sourceId)
      throw new Error(`${marker}: SSH project is missing a stable device identity`);
    const projectId = await $(`[data-project-workspace-identity="${identity}"]`).getAttribute(
      "data-project-id",
    );
    if (!projectId) throw new Error(`${marker}: SSH project is missing projectId`);
    // Project creation has opened the draft of the source it belongs to; global new will be changed to local uncategorized tasks.
    await browser.execute(() => {
      const actions = (window as Window & { __testActions?: { setLocale(locale: string): void } })
        .__testActions;
      if (!actions) throw new Error("Missing locale actions");
      actions.setLocale("zh-CN");
    });
    await waitForV4Pane(
      (pane) => pane.sessionId === "draft",
      `${marker}: Desktop is not an empty draft`,
    );
    expect(await getV4Messages("user")).toHaveLength(0);

    const pairUrl = await obtainPairUrl();
    const { chromium } = await import("playwright-core");
    // The previous scenario only closed the context; close the old browser owned by this cycle before overwriting the handle to avoid leaking the process.
    await mobileBrowser?.close();
    mobileBrowser = null;
    mobileBrowser = await chromium.launch({ headless: true, executablePath: CHROME });
    const context: import("playwright-core").BrowserContext = await mobileBrowser.newContext({
      viewport: MOBILE_VIEWPORT,
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    await seedMobileFixtureLogin(context);
    const mobile = await context.newPage();
    let phase = "pairing";
    try {
      await openMobilePairingPage(mobile, pairUrl, {
        artifactDir,
        caseMarker: marker,
        phase: "draft-only-pairing",
        readySelector: `[data-project-id="${projectId}"]`,
      });
      await browser.waitUntil(
        async () => (await readDesktopMobileStatus()).includes("手机已连接"),
        { timeout: 60_000 },
      );
      await closeRemoteControlDialog();
      // The ProjectSidebar is shared between the mobile phone and the desktop; enter the empty draft through the new entrance of the original project, and no preparation message is sent.
      const workspaceCard = mobile.locator(`[data-project-id="${projectId}"]`);
      await workspaceCard.waitFor();
      expect(await workspaceCard.count()).toBe(1);
      phase = "open-draft";
      await workspaceCard.getByTestId("virtual-project-create-task").click();
      const composer = mobile.getByTestId(TID_V4_COMPOSER_INPUT).first();
      await composer.waitFor({ timeout: 60_000 });
      const pane = mobile.getByTestId(testId(TID_V4_SESSION_PANE, "workspace-main"));
      expect(await pane.getAttribute("data-session-id")).toBe("draft");
      const unsentDraft = `${marker}_UNSENT`;
      await composer.click();
      await mobile.keyboard.type(unsentDraft);
      // Project drafts have been isolated by client/host/project; the old workspace draft key no longer hosts __draft__.
      // Check the persistent text of this project, and do not use the old key to misjudge the product as a lost draft due to timeout.
      await mobile.waitForFunction(
        ({ text, projectId, hostId }: { text: string; projectId: string; hostId: string }) => {
          const prefix = "pixcode-v4-composer-project-drafts:v1:";
          return Object.keys(localStorage).some((key) => {
            if (!key.startsWith(prefix)) return false;
            const [client, host, project] = JSON.parse(key.slice(prefix.length));
            if (!String(client).startsWith("mobile:") || host !== hostId || project !== projectId)
              return false;
            const stored = JSON.parse(localStorage.getItem(key) ?? "{}");
            return stored.scopes?.__draft__?.text === text;
          });
        },
        { text: unsentDraft, projectId, hostId: `remote:server:${sourceId}` },
      );
      expect(await mobileUserRows(mobile)).toHaveLength(0);
      // Following RDUX-08-07: the mobile phone keeps the current chat owner, without creating additional cold status from the homepage/browser history.
      phase = "disconnect-source";
      await disconnectRemoteSource(sourceId, marker);
      await browser.waitUntil(
        async () => !(await readRemoteTabSnapshot(identity)).remoteSessionId,
        { timeout: 30_000 },
      );
      phase = "retained-disconnected-draft";
      const banner = mobile.getByTestId("remote-conversation-banner");
      await banner.waitFor({ timeout: 60_000 });
      expect(await banner.getAttribute("data-connection-state")).toBe("offline");
      expect(await composer.textContent()).toContain(unsentDraft);
      expect(await mobile.getByTestId(TID_V4_COMPOSER_SEND).first().isDisabled()).toBe(true);
      await mobile.getByTestId("remote-send-unavailable").waitFor();
      expect(await composer.evaluate((element) => Boolean(element.closest("[inert]")))).toBe(true);
      for (const [theme, label] of [
        ["light", "浅色主题"],
        ["dark", "深色主题"],
      ] as const) {
        await mobile.getByRole("button", { name: "选择主题", exact: true }).click();
        await mobile.getByRole("menuitemradio", { name: label, exact: true }).click();
        await mobile.waitForFunction(
          (value: string) => document.documentElement.classList.contains(`theme-zai-${value}`),
          theme,
        );
        await mobile.getByRole("menu").waitFor({ state: "hidden" });
        phase = `disconnected-${theme}`;
        expect(await composer.textContent()).toContain(unsentDraft);
        expect(await mobile.getByTestId(TID_V4_COMPOSER_SEND).first().isDisabled()).toBe(true);
        await mobile.screenshot({
          path: resolve(artifactDir, `mobile-retained-draft-${theme}.png`),
          fullPage: true,
          animations: "disabled",
        });
      }
      phase = "reconnect-original-project";
      await banner.getByRole("button", { name: "重新连接", exact: true }).click();
      await banner.waitFor({ state: "hidden", timeout: 120_000 });
      await composer.waitFor({ timeout: 60_000 });
      expect(await composer.textContent()).toContain(unsentDraft);
      expect(await pane.getAttribute("data-session-id")).toBe("draft");
      const restored = await readRemoteTabSnapshot(identity);
      expect(restored.workspaceIdentity).toBe(identity);
      expect(restored.workspacePath).toBe(workspacePath);
      expect(restored.remoteSessionId).toBeTruthy();
      expect(await mobileUserRows(mobile)).toHaveLength(0);
      expect(await getV4Messages("user")).toHaveLength(0);
      expect(await getV4QueueItems()).toHaveLength(0);
      const capturedModelRequests = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim()
        ? await countUpstreamRequests({}, { afterIndex: requestBaseline - 1 })
        : null;
      if (capturedModelRequests !== null) expect(capturedModelRequests).toBe(0);
      facts.draftOnly = {
        identity,
        workspacePath,
        viewport: MOBILE_VIEWPORT,
        themes: ["light", "dark"],
        draftRetained: true,
        noSubmission: true,
        capturedModelRequests,
        scope: "retained draft owner; not cold placeholder, page bootstrap, or streaming gap",
      };
    } catch (error) {
      facts.draftOnlyFailure = {
        phase,
        desktop: await readRemoteTabSnapshot(identity).catch(() => null),
        mobile: await mobile
          .evaluate(
            (ids) => {
              const composer = document.querySelector(`[data-testid="${ids.input}"]`);
              const send = document.querySelector<HTMLButtonElement>(`[data-testid="${ids.send}"]`);
              const banner = document.querySelector('[data-testid="remote-conversation-banner"]');
              return {
                chatVisible: Boolean(document.querySelector('[data-mobile-page="chat"]')),
                bannerState: banner?.getAttribute("data-connection-state") ?? null,
                composerPresent: Boolean(composer),
                composerInert: Boolean(composer?.closest("[inert]")),
                sendDisabled: send?.disabled ?? null,
                unavailableHint: Boolean(
                  document.querySelector('[data-testid="remote-send-unavailable"]'),
                ),
                coldPlaceholder: Boolean(
                  document.querySelector('[data-testid="remote-conversation-unavailable"]'),
                ),
              };
            },
            { input: TID_V4_COMPOSER_INPUT, send: TID_V4_COMPOSER_SEND },
          )
          .catch(() => null),
      };
      await mobile
        .screenshot({
          path: resolve(artifactDir, "mobile-retained-draft-failure.png"),
          fullPage: true,
        })
        .catch(() => undefined);
      throw error;
    } finally {
      await context.close();
    }
  });
});
