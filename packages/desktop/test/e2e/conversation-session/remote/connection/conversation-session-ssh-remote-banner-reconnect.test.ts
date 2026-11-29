import { mkdir, writeFile } from "node:fs/promises";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { resolve } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  prepareSSHConnectionPage,
  readRemoteTabSnapshot,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { waitForV4ConversationState } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_SSH_BANNER_RECONNECT";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-remote-banner-reconnect",
);
const BANNER = '[data-testid="remote-conversation-banner"]';
const WIZARD = '[data-testid="ssh-dialog"]';

type ProxyMode = "forward" | "reset" | "close";

interface ResettingSSHProxy {
  port: number;
  /**
   * forward: transparently transmitted to the real sshd; reset: the existing connection sends RST, and the new connection sends RST after receiving the client data;
   * close: Normally close (FIN) existing and new connections, disconnect before handshake without system error code.
   */
  setMode(mode: ProxyMode): void;
  close(): Promise<void>;
}

/**
 * Native loopback TCP proxy: Desktop connects to the proxy port, and the proxy connects to the container sshd.
 * The fault injection in the verification report is "cut off the proxy and refuse subsequent connections", and what the Host sees is `read ECONNRESET`;
 * Here resetAndDestroy is used to reproduce the same error situation. The remote sshd is not killed, and both the remote task and the playback tunnel remain alive.
 */
async function createResettingSSHProxy(
  config: Pick<SSHConnectionConfig, "host" | "port">,
): Promise<ResettingSSHProxy> {
  let mode: ProxyMode = "forward";
  const sockets = new Set<Socket>();
  const track = (socket: Socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  };
  const server: Server = createServer((client) => {
    track(client);
    if (mode === "reset") {
      // Resetting immediately after acceptance will compete with SSH first write and generate EPIPE; read-side ECONNRESET will be repeated after receiving the client ID.
      client.once("data", () => client.resetAndDestroy());
      return;
    }
    if (mode === "close") {
      client.end();
      return;
    }
    const upstream = createConnection({ host: config.host, port: config.port });
    track(upstream);
    const closeBoth = () => {
      client.destroy();
      upstream.destroy();
    };
    client.once("error", closeBoth);
    upstream.once("error", closeBoth);
    upstream.once("connect", () => client.pipe(upstream).pipe(client));
    client.once("close", () => upstream.destroy());
    upstream.once("close", () => client.destroy());
  });
  const port = await new Promise<number>((resolvePort, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error(`${CASE_MARKER}: Proxy did not get the port`));
        return;
      }
      resolvePort(address.port);
    });
  });
  return {
    port,
    setMode(next) {
      mode = next;
      if (next === "reset") for (const socket of sockets) socket.resetAndDestroy();
      if (next === "close") for (const socket of sockets) socket.end();
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}

async function waitForBannerFailed(): Promise<{ state: string | null; text: string }> {
  let banner = await readBannerText();
  await browser
    .waitUntil(
      async () => {
        banner = await readBannerText();
        return banner.state === "failed";
      },
      { interval: 1000, timeout: 180_000, timeoutMsg: "banner-failed" },
    )
    .catch((error: unknown) => {
      throw new Error(
        `${CASE_MARKER}: Banner did not enter the failed state after the recovery budget was exhausted: ${JSON.stringify(banner)}`,
        { cause: error },
      );
    });
  return banner;
}

async function readBannerText(): Promise<{ state: string | null; text: string }> {
  return browser.execute((selector) => {
    const banner = document.querySelector<HTMLElement>(selector);
    return {
      state: banner?.getAttribute("data-connection-state") ?? null,
      text: (banner?.innerText ?? "").replace(/\s+/gu, " ").trim(),
    };
  }, BANNER);
}

async function clickButtonByText(container: string, pattern: RegExp, label: string) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (selector, source, flags) => {
          const regex = new RegExp(source, flags);
          const button = Array.from(
            document.querySelectorAll<HTMLButtonElement>(`${selector} button`),
          ).find((item) => regex.test(item.innerText.trim()) && !item.disabled);
          button?.click();
          return Boolean(button);
        },
        container,
        pattern.source,
        pattern.flags,
      ),
    { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: No clickable ${label}` },
  );
}

describe(`${CASE_MARKER}: error classification and banner reconnect after an online disconnect exhausts the recovery budget`, () => {
  let provider: SSHLifecycleProvider | null = null;
  let proxy: ResettingSSHProxy | null = null;
  let reconnectedTaskId: string | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "banner-reconnect.json"), JSON.stringify(facts, null, 2));
    await proxy?.close().catch(() => undefined);
    proxy = null;
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("RDUX-09-banner-wizard After the link is reset, the banner shows that it cannot connect to the host; after recovery, the banner reconnects → the wizard retryes and returns to the original session.", async function () {
    this.timeout(20 * 60_000);
    await prepareSSHConnectionPage(CASE_MARKER);
    const prepared = await prepareSSHLifecycle(CASE_MARKER);
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    proxy = await createResettingSSHProxy(prepared.config);
    const config: SSHConnectionConfig = { ...prepared.config, port: proxy.port };

    const task = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    facts.task = { taskId: task.taskId, identity: task.identity, session: task.remoteSessionId };

    // Failure: The peer resets all SSH connections, recovers online in 2/4/8s, and is also RSTed after three retries, and the budget is exhausted and enters the failure final state.
    proxy.setMode("reset");
    const banner = await waitForBannerFailed();
    facts.bannerAfterBudgetExhausted = banner;
    await browser
      .saveScreenshot(resolve(artifactDir, "budget-exhausted.png"))
      .catch(() => undefined);
    // Question 1: ECONNRESET is a transfer failure, the banner reason line must be a processing description of "Unable to connect to host",
    // You cannot pretend that the installation pre-check failed ("the device environment does not meet the installation requirements").
    // Banner copy below is zh-CN locale text; this suite pins the zh-CN locale.
    expect(banner.text).toContain("检查设备地址和端口");
    expect(banner.text).not.toContain("不满足安装要求");
    expect(banner.text).not.toContain("环境检查失败");
    expect((await readRemoteTabSnapshot(task.identity)).remoteSessionId).toBeNull();

    // After the link is restored, the user reconnects from the session banner and clicks "Retry" in the unique wizard.
    proxy.setMode("forward");
    await clickButtonByText(BANNER, /^(重新连接|Reconnect)$/iu, "横幅重连按钮");
    await $(WIZARD).waitForDisplayed({
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Failed-state reconnect did not open the wizard`,
    });
    await clickButtonByText(WIZARD, /^(重试|Retry)$/iu, "向导重试按钮");

    let restored = await readRemoteTabSnapshot(task.identity);
    await browser.waitUntil(
      async () => {
        restored = await readRemoteTabSnapshot(task.identity);
        return (
          Boolean(restored.remoteSessionId) && restored.remoteSessionId !== task.remoteSessionId
        );
      },
      {
        interval: 1000,
        timeout: 180_000,
        timeoutMsg: `${CASE_MARKER}: Remote workspace did not come online with a new generation after the wizard retry`,
      },
    );
    facts.restoredSession = restored.remoteSessionId;
    await browser.waitUntil(async () => !(await $(WIZARD).isExisting()), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Wizard did not close after a successful connection`,
    });
    // Question 2: After hanging back, the original session selection must be maintained, and the original task cannot be overwritten into a new blank task.
    const conversation = await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === task.taskId,
      `${CASE_MARKER}: Wizard reconnect did not return to the original conversation (it entered a blank new task)`,
      60_000,
    );
    facts.conversationAfterReconnect = conversation;
    await browser.saveScreenshot(resolve(artifactDir, "reconnected.png")).catch(() => undefined);
    expect(await readBannerText()).toMatchObject({ state: null });
    reconnectedTaskId = task.taskId;
  });

  it("RDUX-09-banner-handshake-lost When the handshake is shut down normally (no system error code), the banner prompts that automatic recovery has stopped and does not pretend that the installation pre-check failed.", async function () {
    this.timeout(10 * 60_000);
    if (!proxy || !reconnectedTaskId) {
      throw new Error(
        `${CASE_MARKER}: Depends on the previous test bringing the original conversation back online`,
      );
    }
    // Fault: The agent sends FIN to both existing and new connections, and ssh2 reports Connection lost before handshake without ECONNRESET.
    proxy.setMode("close");
    const banner = await waitForBannerFailed();
    facts.bannerAfterHandshakeLost = banner;
    await browser
      .saveScreenshot(resolve(artifactDir, "handshake-lost-exhausted.png"))
      .catch(() => undefined);
    // Unidentified transmission failures are classified as unknown, and after the budget is exhausted, a processing description of "Automatic recovery has stopped" is displayed;
    // The failure of the installation preflight cannot be explained by the detection phase.
    expect(banner.text).toContain("请查看详细信息并按提示处理后重试");
    expect(banner.text).not.toContain("不满足安装要求");
    expect(banner.text).not.toContain("环境检查失败");
    proxy.setMode("forward");
  });
});
