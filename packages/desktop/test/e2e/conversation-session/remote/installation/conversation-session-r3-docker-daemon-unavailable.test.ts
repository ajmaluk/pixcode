// R3A-TRN-02: Connect to the Docker container when the local Docker daemon is unavailable (socket does not exist, socket does not have permission).
// The connection screen reports "Connection failed", and the detailed information is retained as the docker CLI reason; it does not report that the container environment check failed or there is no container write permission.
// After the daemon is restored, the same container enters the installation confirmation normally, indicating that the successful path is not affected.
//
// Only the docker context under the application HOME is changed: WDIO shares the isolated E2E HOME with the application and does not affect other docker calls on the local machine.
import { execFile } from "node:child_process";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { resolve } from "node:path";
import { promisify } from "node:util";
import {
  TID_DOCKER_CONTAINER_INPUT,
  TID_REMOTE_KIND_DOCKER,
  TID_SSH_DIALOG,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { readRemoteDockerContainer } from "#e2e/helpers/remote-docker-target";
import {
  clickLastEnabledSSHDialogButton,
  openRemoteConnectionSelection,
  waitForSSHError,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const MARKER = "E2E_R3_DOCKER_DAEMON_UNAVAILABLE";
const CONTEXT_NAME = `pixcode-e2e-daemon-down-${process.pid}`;
const MISSING_SOCKET = `/tmp/pixcode-e2e-docker-missing-${process.pid}.sock`;
const DENIED_SOCKET = `/tmp/pixcode-e2e-docker-denied-${process.pid}.sock`;
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-docker-daemon-unavailable",
);
const run = promisify(execFile);

interface DaemonCase {
  name: string;
  socket: string;
  /** Docker CLI reason snippet that must be kept in details. */
  details: readonly string[];
}

const CASES: DaemonCase[] = [
  {
    name: "socket-missing",
    socket: MISSING_SOCKET,
    details: [
      "check if the path is correct and if the daemon is running",
      // The system diagnosis after the second bare socket path must also be retained, and you cannot only assert the description after the first URL.
      "dial unix [redacted-path]: connect: no such file or directory",
    ],
  },
  {
    name: "socket-denied",
    socket: DENIED_SOCKET,
    details: ["permission denied while trying to connect to the docker API at [redacted-url]"],
  },
];

/** The docker context is written under .docker in the application HOME; the docker CLI using spawn reads the same configuration as here. */
function dockerInAppHome(args: string[]) {
  return run("docker", args, { env: { ...process.env, HOME: getE2EAppDataPaths().homeDir } });
}

async function pointAppDockerAt(socket: string | null): Promise<void> {
  if (socket === null) {
    await dockerInAppHome(["context", "use", "default"]);
    await dockerInAppHome(["context", "rm", "--force", CONTEXT_NAME]).catch(() => undefined);
    return;
  }
  await dockerInAppHome(["context", "rm", "--force", CONTEXT_NAME]).catch(() => undefined);
  await dockerInAppHome(["context", "create", CONTEXT_NAME, "--docker", `host=unix://${socket}`]);
  await dockerInAppHome(["context", "use", CONTEXT_NAME]);
}

/** For sockets that are monitored but the current user does not have permission to connect: connect will get EACCES, which is the same as users outside the docker group. */
async function startDeniedSocket(): Promise<Server> {
  await rm(DENIED_SOCKET, { force: true });
  const server = createServer();
  await new Promise<void>((done) => server.listen(DENIED_SOCKET, done));
  await chmod(DENIED_SOCKET, 0o000);
  return server;
}

async function connectDockerContainer(container: string): Promise<void> {
  await openRemoteConnectionSelection();
  await clickTestIdByDom(TID_REMOTE_KIND_DOCKER, {
    timeout: 30_000,
    timeoutMsg: `${MARKER}: Could not select Docker transport`,
  });
  const input = $(`[data-testid="${TID_DOCKER_CONTAINER_INPUT}"]`);
  await input.waitForDisplayed({ timeout: 30_000 });
  await input.setValue(container);
  await clickLastEnabledSSHDialogButton(MARKER);
}

async function closeConnectionDialog(): Promise<void> {
  await browser.keys("Escape");
  await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForExist({ reverse: true, timeout: 15_000 });
}

describe(`${MARKER}: local Docker daemon is unavailable`, () => {
  let deniedSocket: Server | undefined;
  const facts: Record<string, unknown> = {};
  after(async () => {
    await pointAppDockerAt(null).catch(() => undefined);
    await new Promise<void>((done) => (deniedSocket ? deniedSocket.close(() => done()) : done()));
    await rm(DENIED_SOCKET, { force: true });
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "daemon-unavailable.json"),
      JSON.stringify(facts, null, 2),
    );
    await clearAppData();
  });

  it("R3A-TRN-02 When the daemon is unavailable, the docker CLI reason is displayed and is not misclassified. After recovery, the installation confirmation is entered normally.", async function () {
    this.timeout(10 * 60_000);
    // These environment variables will override the docker context, and the use case cannot just let the application see the unavailable daemon.
    for (const name of ["DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG"]) {
      if (process.env[name])
        throw new Error(`${MARKER}: Must run in an environment where ${name} is unset`);
    }
    const container = readRemoteDockerContainer(MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    deniedSocket = await startDeniedSocket();

    for (const item of CASES) {
      await pointAppDockerAt(item.socket);
      await connectDockerContainer(container);
      const errorText = await waitForSSHError(`${MARKER} ${item.name}`);
      const details = await browser.execute(
        () => document.querySelector('[data-testid="ssh-error"] details pre')?.textContent ?? "",
      );
      facts[item.name] = { errorText, details };
      const detailsPanel = $('[data-testid="ssh-error"] details');
      if ((await detailsPanel.getAttribute("open")) === null) {
        await detailsPanel.$("summary").click();
      }
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(resolve(artifactDir, `${item.name}.png`));
      // Before repair: If the socket does not exist, it will report "Container environment check failed", if there is no permission, it will report "No container write permission", and the reason will be truncated to uni[redacted-path].
      // Error copy below is zh-CN locale text; the suite asserts the zh-CN UI.
      expect(errorText).toContain("连接失败");
      expect(errorText).not.toContain("容器环境检查失败");
      expect(errorText).not.toContain("没有容器写入权限");
      expect(details).toContain("当前系统未检测到可用的 Docker 环境");
      for (const detail of item.details) expect(details).toContain(detail);
      expect(details).not.toMatch(/\buni\[redacted-path\]/u);
      await closeConnectionDialog();
    }

    await pointAppDockerAt(null);
    await connectDockerContainer(container);
    await browser.waitUntil(
      () =>
        browser.execute((dialogTestId) => {
          const dialog = document.querySelector(`[data-testid="${dialogTestId}"]`);
          return Array.from(dialog?.querySelectorAll("button") ?? []).some((button) =>
            /安装并继续|Install and continue/u.test(button.textContent ?? ""),
          );
        }, TID_SSH_DIALOG),
      {
        timeout: 120_000,
        interval: 500,
        timeoutMsg: `${MARKER}: Did not enter installation confirmation after the daemon recovered`,
      },
    );
    facts.recoveredToInstallConfirmation = true;
    await browser.saveScreenshot(resolve(artifactDir, "daemon-recovered.png"));
    await closeConnectionDialog();
  });
});
