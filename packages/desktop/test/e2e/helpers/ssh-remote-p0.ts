import { installHandoffRpcProbe, callHandoffHost } from "#e2e/helpers/remote-project-handoff-probe";
import { selectRemoteProjectDirectory } from "./project-sidebar.js";
// The SSH configuration entry is the root of determination of "this spec requires remote release"; after reading the configuration, check that onPrepare has been staged.
// Import fails directly here when it determines that a use case is missing (docs/testing/conversation-session-automatic-e2e-ci.md).
import { assertRemoteReleaseStaged } from "./e2e-remote-release-requirement.js";
/* eslint-disable max-lines -- SSH P0 helper centrally maintains the real connection, remote identity, process and replay tunnel life cycle, and dismantling them will hide the same security boundary. */
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { Client as SSHClient, type ClientChannel, type TcpConnectionDetails } from "ssh2";
import {
  ServiceChannels,
  type SourceServerManagementSnapshot,
  parseRemoteWorkspaceIdentity,
} from "@pixcode/shared";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_REMOTE_KIND_SSH,
  TID_VIRTUAL_PROJECT_ADD,
  TID_SSH_DIALOG,
  TID_SSH_ERROR,
  TID_SSH_HOST_INPUT,
  TID_SSH_PASSWORD_INPUT,
  TID_SSH_PORT_INPUT,
  TID_SSH_SUCCESS,
  TID_SSH_USERNAME_INPUT,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clickTestIdByDom,
  clickTestIdByWebDriver,
  hoverTestIdByWebDriver,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
  waitForWorkspaceApp,
  switchToNewestWindow,
} from "./desktop-app.js";
import { resolveSeededReplayBaseUrl } from "./custom-openai-provider-store.js";

/** Wait for the first screen before skipping the boot to avoid the empty DOM at startup causing old use cases to misjudge "no need to process". */
export async function prepareSSHConnectionPage(caseMarker: string): Promise<void> {
  await switchToNewestWindow();
  await browser.waitUntil(
    async () =>
      await browser.execute(() =>
        Boolean(
          document.querySelector(
            '[data-testid="onboarding-page"], [data-testid^="v4-session-pane-"], [data-testid="login-use-api-key-button"]',
          ),
        ),
      ),
    { timeout: 30_000, timeoutMsg: `${caseMarker}: SSH test first screen is not ready` },
  );
  if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
}

export const SSH_CONNECT_TIMEOUT_MS = 10 * 60_000;
export const SSH_WORKSPACE_READY_TIMEOUT_MS = 2 * 60_000;
const SSH_CONTROL_HANDSHAKE_TIMEOUT_MS = 30_000;
const SSH_CONTROL_COMMAND_TIMEOUT_MS = 60_000;

export interface SSHConnectionConfig {
  host: string;
  password: string;
  port: number;
  username: string;
}

export interface SSHRuntimeConfig extends SSHConnectionConfig {
  workspacePaths: readonly [string, string];
}

export interface SingleSSHWorkspaceRuntimeConfig extends SSHConnectionConfig {
  workspacePath: string;
}

export interface DualSSHRuntimeConfig {
  targets: readonly [SSHConnectionConfig, SSHConnectionConfig];
  workspacePath: string;
}

export interface RemoteTabSnapshot {
  activeWorkspaceIdentity: string | null;
  activeWorkspacePath: string | null;
  remoteHost: string | null;
  remoteKind: string | null;
  remoteSessionId: string | null;
  secretPersistedInTab: boolean;
  workspaceIdentity: string | null;
  workspacePath: string | null;
}

export interface ReplayTunnel {
  baseURL: string;
  close(): Promise<void>;
}

export interface SSHReplayTunnelOptions {
  username?: string;
  // Let the remote end listen on the same port number as the local replay server. In this way, the remote Agent uses the information issued by the local machine.
  // provider baseURL(http://127.0.0.1:<replayPort>) can directly hit replay server,
  // Cases no longer need to create their own providers - for those cases (shares) that continue to use the default replay provider.
  mirrorLocalPort?: boolean;
  // Forward other local loopback services (such as account package mock); forward this round of replay provider by default.
  // 127.0.0.1 in the container is the container itself. When the remote end reads the issued mock address, it must go through this tunnel to hit the host.
  targetBaseURL?: string;
  // The listening port in the container is still determined by targetBaseURL (cooperated with mirrorLocalPort), and the actual connection is changed to this address.
  // Used to insert a proxy on the host side (for example, only adding a delay to remote requests), and the address seen by the remote end remains unchanged.
  forwardBaseURL?: string;
}

export interface FirstConnectionStallingSSHProxy {
  firstConnectionAccepted: Promise<void>;
  port: number;
  waitForFirstConnectionClosed(): Promise<void>;
  close(): Promise<void>;
}

export async function createFirstConnectionStallingSSHProxy(
  config: Pick<SSHRuntimeConfig, "host" | "port">,
  caseMarker: string,
): Promise<FirstConnectionStallingSSHProxy> {
  let markFirstConnectionAccepted!: () => void;
  const firstConnectionAccepted = new Promise<void>((resolve) => {
    markFirstConnectionAccepted = resolve;
  });
  let markFirstConnectionClosed!: () => void;
  const firstConnectionClosed = new Promise<void>((resolve) => {
    markFirstConnectionClosed = resolve;
  });
  const sockets = new Set<Socket>();
  let connectionCount = 0;
  const trackSocket = (socket: Socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  };
  const server = createServer((client) => {
    trackSocket(client);
    connectionCount += 1;
    if (connectionCount === 1) {
      // The first TCP connection intentionally does not forward the SSH handshake, stabilizing the pending cancel window.
      // Reason for the bug: Only the close monitoring is mounted and the socket is not read. The connection will always stay in the paused state. The client
      // The banner and subsequent FIN remain in the kernel buffer, end/close is never triggered, and the closing fact after cancellation
      // It can't be observed. Here resume() discards client data (without forwarding it upstream), just to make FIN observable.
      client.resume();
      markFirstConnectionAccepted();
      client.once("error", () => client.destroy());
      client.once("close", markFirstConnectionClosed);
      return;
    }

    const upstream = createConnection({ host: config.host, port: config.port });
    trackSocket(upstream);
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
  const port = await listenOnLoopback(server, caseMarker);

  return {
    firstConnectionAccepted,
    port,
    waitForFirstConnectionClosed: () => firstConnectionClosed,
    async close() {
      for (const socket of sockets) {
        socket.destroy();
      }
      await closeServer(server);
    },
  };
}

export function readSSHRuntimeConfig(caseMarker: string): SSHRuntimeConfig {
  const host = requireSecretEnv("PIXCODE_E2E_SSH_HOST", caseMarker);
  const username = requireSecretEnv("PIXCODE_E2E_SSH_USERNAME", caseMarker);
  const password = requireSecretEnv("PIXCODE_E2E_SSH_PASSWORD", caseMarker);
  const portText = process.env.PIXCODE_E2E_SSH_PORT?.trim() || "22";
  const port = Number.parseInt(portText, 10);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${caseMarker}: PIXCODE_E2E_SSH_PORT must be an integer in 1..65535`);
  }

  const workspacePaths = (
    process.env.PIXCODE_E2E_SSH_WORKSPACE_PATHS?.split(",") ?? ["/root", "/home"]
  )
    .map((value) => value.trim())
    .filter(Boolean);
  if (
    workspacePaths.length !== 2 ||
    workspacePaths.some((value) => !value.startsWith("/")) ||
    workspacePaths[0] === workspacePaths[1]
  ) {
    throw new Error(
      `${caseMarker}: PIXCODE_E2E_SSH_WORKSPACE_PATHS must be two distinct absolute paths`,
    );
  }

  assertRemoteReleaseStaged(caseMarker);
  return {
    host,
    password,
    port,
    username,
    workspacePaths: [workspacePaths[0]!, workspacePaths[1]!],
  };
}

export function readSingleSSHWorkspaceRuntimeConfig(
  caseMarker: string,
): SingleSSHWorkspaceRuntimeConfig {
  const host = requireSecretEnv("PIXCODE_E2E_SSH_HOST", caseMarker);
  const username = requireSecretEnv("PIXCODE_E2E_SSH_USERNAME", caseMarker);
  const password = requireSecretEnv("PIXCODE_E2E_SSH_PASSWORD", caseMarker);
  const port = parseSSHPort(
    process.env.PIXCODE_E2E_SSH_PORT?.trim() || "22",
    `${caseMarker}: PIXCODE_E2E_SSH_PORT`,
  );
  const workspacePath =
    process.env.PIXCODE_E2E_SSH_WORKSPACE_PATH?.trim() ||
    process.env.PIXCODE_E2E_SSH_SHARED_WORKSPACE_PATH?.trim() ||
    "/root/workspace";
  if (!workspacePath.startsWith("/")) {
    throw new Error(`${caseMarker}: PIXCODE_E2E_SSH_WORKSPACE_PATH must be an absolute path`);
  }

  assertRemoteReleaseStaged(caseMarker);
  return { host, password, port, username, workspacePath };
}

export function readDualSSHRuntimeConfig(caseMarker: string): DualSSHRuntimeConfig {
  const commonHost = process.env.PIXCODE_E2E_SSH_HOST?.trim();
  const commonUsername = process.env.PIXCODE_E2E_SSH_USERNAME?.trim();
  const commonPassword = process.env.PIXCODE_E2E_SSH_PASSWORD?.trim();
  const workspacePath = process.env.PIXCODE_E2E_SSH_SHARED_WORKSPACE_PATH?.trim() || "/workspace";
  if (!workspacePath.startsWith("/")) {
    throw new Error(
      `${caseMarker}: PIXCODE_E2E_SSH_SHARED_WORKSPACE_PATH must be an absolute path`,
    );
  }

  const readTarget = (suffix: "A" | "B"): SSHConnectionConfig => {
    const host = process.env[`PIXCODE_E2E_SSH_${suffix}_HOST`]?.trim() || commonHost;
    const username = process.env[`PIXCODE_E2E_SSH_${suffix}_USERNAME`]?.trim() || commonUsername;
    const password = process.env[`PIXCODE_E2E_SSH_${suffix}_PASSWORD`]?.trim() || commonPassword;
    const portText = process.env[`PIXCODE_E2E_SSH_${suffix}_PORT`]?.trim();
    if (!host || !username || !password || !portText) {
      throw new Error(
        `${caseMarker}: dual SSH target ${suffix} is missing host/username/password/port`,
      );
    }
    const port = parseSSHPort(portText, `${caseMarker}: target ${suffix}`);
    return { host, password, port, username };
  };

  const targets = [readTarget("A"), readTarget("B")] as const;
  if (
    targets[0].host === targets[1].host &&
    targets[0].port === targets[1].port &&
    targets[0].username === targets[1].username
  ) {
    throw new Error(`${caseMarker}: dual SSH target must produce two distinct remote identities`);
  }
  assertRemoteReleaseStaged(caseMarker);
  return { targets, workspacePath };
}

export async function connectSSHWorkspace(options: {
  caseMarker: string;
  config: SSHConnectionConfig;
  workspacePath: string;
}): Promise<RemoteTabSnapshot> {
  await openSSHRemoteDialog(options.caseMarker);
  await fillSSHPasswordSettings(options.config);
  await clickLastEnabledSSHDialogButton(options.caseMarker);
  const flow = await waitForSSHDirectoryStep(options.caseMarker);
  if (flow !== "directory") {
    throw new Error(
      `${options.caseMarker}: A new device connection must select a project directory first and must not enter a projectless chat automatically`,
    );
  }
  await selectSSHRemoteDirectory(options.workspacePath, options.caseMarker);
  await waitForWorkspaceApp(options.workspacePath, SSH_WORKSPACE_READY_TIMEOUT_MS);

  return waitForRemoteTab({
    caseMarker: options.caseMarker,
    expectedPath: options.workspacePath,
  });
}

/** Explicitly select the project after the first connection is completed; replace the deactivated connect-and-chat pre-process. */
export async function completeSSHProjectConnection(
  config: SSHRuntimeConfig,
  caseMarker: string,
): Promise<RemoteTabSnapshot> {
  const phase = await waitForSSHDirectoryStep(caseMarker);
  if (phase === "directory") await selectSSHRemoteDirectory(config.workspacePaths[0], caseMarker);
  return waitForRemoteTab({ caseMarker, expectedPath: config.workspacePaths[0] });
}

/** There is no composer for offline projects; the unified list is opened from the sidebar global entrance. */
export async function openRemoteProjectSelection(): Promise<void> {
  if (await $('[data-testid="settings-page"]').isDisplayed())
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
  if (!(await $('[data-testid="virtual-project-name"]').isDisplayed())) {
    await waitForTestIdByDom("sidebar", { timeout: 30_000 });
    await hoverTestIdByWebDriver("project-section");
    await clickTestIdByWebDriver(TID_VIRTUAL_PROJECT_ADD);
  }
  await clickTestIdByWebDriver("virtual-project-device");
  await $('[role="option"][data-slot="select-item"]').waitForDisplayed();
  await $(
    // zh-CN locale copy: the option selectors accept the localized zh-CN labels.
    '//*[@role="option"][normalize-space(.)="添加远程设备…" or normalize-space(.)="Add remote device…"]',
  ).click();
  await waitForTestIdByDom(TID_SSH_HOST_INPUT);
}

/** Set the new setting to directly enter the classification form, and successfully stay in the device management; the project entry has independent completion semantics. */
export async function openRemoteConnectionSelection(): Promise<void> {
  // The settings page is retained after the independent wizard is closed; the global portal blocked by the settings cannot be clicked again when retrying.
  if (!(await $('[data-testid="settings-page"]').isDisplayed())) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  }
  await waitForTestIdByDom(TID_SETTINGS_PAGE);
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const page = document.querySelector('[data-testid="settings-page"]');
        const button = Array.from(page?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
          (item) =>
            item.getClientRects().length > 0 &&
            !item.disabled &&
            ["新建连接", "New connection"].includes(item.textContent?.trim() ?? ""),
        );
        button?.click();
        return Boolean(button);
      }),
    { timeout: 15_000, timeoutMsg: "Remote device settings has no available new-connection entry" },
  );
  await waitForTestIdByDom(TID_SSH_HOST_INPUT);
}

export async function openSSHRemoteDialog(
  caseMarker: string,
  options: { entry?: "project" | "settings" } = {},
): Promise<void> {
  if (options.entry === "settings") await openRemoteConnectionSelection();
  else await openRemoteProjectSelection();
  // The selection screen will asynchronously insert the Docker discovery results; the native coordinate click once landed on the newly inserted container row, and actually enters the Docker installation.
  // The connection business case dispatches clicks according to the specified testId; mouse/double-click and keyboard entries are also verified by the corresponding interaction case.
  await clickTestIdByDom(TID_REMOTE_KIND_SSH, {
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: Unified picker has no new SSH entry`,
  });
  await waitForTestIdByDom(TID_SSH_HOST_INPUT, {
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: SSH connection form did not appear`,
  });
}

/** Open the directory selection process of a known SSH Source for reuse when adding workspaces to the same device. */
export async function openSSHSourceDirectory(
  config: SSHConnectionConfig,
  caseMarker: string,
  _options: { entry?: "project" | "settings" } = {},
): Promise<void> {
  // The directory belongs to the project form; the setting is added successfully and has been completed independently. You cannot continue to pretend to set up the directory.
  if (await $('[data-testid="settings-page"]').isDisplayed())
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
  if (!(await $('[data-testid="virtual-project-name"]').isDisplayed())) {
    await hoverTestIdByWebDriver("project-section");
    await clickTestIdByWebDriver(TID_VIRTUAL_PROJECT_ADD);
  }
  if (!(await browser.execute(() => Boolean(window.__remoteProjectHandoffRpc?.ready))))
    await installHandoffRpcProbe();
  const snapshot = await callHandoffHost<SourceServerManagementSnapshot>(
    ServiceChannels.SourceServerManagement,
    "getSnapshot",
  );
  const profile = snapshot.profiles.find(
    (item) =>
      item.transport === "ssh" &&
      item.lifecycleState !== "retired" &&
      item.target.host === config.host &&
      (item.target.port ?? 22) === config.port &&
      item.target.username === config.username,
  );
  if (!profile?.sourceServerId) throw new Error(`${caseMarker}: recognized SSH Source missing`);
  await clickTestIdByWebDriver("virtual-project-device");
  const option = $(`[role="option"][data-device-id="remote:server:${profile.sourceServerId}"]`);
  await option.waitForDisplayed({
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: saved device missing`,
  });
  await option.click();
  await clickTestIdByWebDriver("virtual-project-browse");
}

export async function ensureSSHProjectDirectoryStep(
  config: SSHConnectionConfig,
  caseMarker: string,
): Promise<void> {
  // Root cause: The old loop only recognized the SSH pop-up window, misjudged the new version of the project selection page as closed, and then clicked on the obscured sidebar.
  // The waiting entry of the identified item selection page is uniformly reused and the second connection state machine is not maintained.
  if ((await waitForSSHDirectoryStep(caseMarker)) === "directory") return;
  await openSSHSourceDirectory(config, caseMarker);
  await waitForSSHDirectoryStep(caseMarker);
}

export async function fillSSHPasswordSettings(config: SSHConnectionConfig): Promise<void> {
  await setInputValueByTestIdDom(TID_SSH_HOST_INPUT, config.host);
  await setInputValueByTestIdDom(TID_SSH_PORT_INPUT, String(config.port));
  await setInputValueByTestIdDom(TID_SSH_USERNAME_INPUT, config.username);
  await setInputValueByTestIdDom(TID_SSH_PASSWORD_INPUT, config.password);
}

export async function clickLastEnabledSSHDialogButton(caseMarker: string): Promise<void> {
  let lastState = "dialog-missing";
  await browser.waitUntil(
    async () => {
      const result = await browser.execute((dialogTestId) => {
        const dialog = document.querySelector<HTMLElement>(`[data-testid="${dialogTestId}"]`);
        if (!dialog || dialog.getClientRects().length === 0) {
          return { clicked: false, reason: "dialog-missing" };
        }
        // The main action of the connection screen is embedded within the credentials stage, and the last item in the footer is now Cancel Connection.
        const credentialSubmit = dialog
          .querySelector<HTMLInputElement>('li input[type="password"]')
          ?.closest("form")
          ?.querySelector<HTMLButtonElement>('button[type="submit"]');
        const button =
          credentialSubmit ??
          Array.from(dialog.querySelectorAll<HTMLButtonElement>("button"))
            .filter((candidate) => candidate.getClientRects().length > 0)
            .at(-1);
        if (!button) return { clicked: false, reason: "button-missing" };
        if (button.disabled) {
          return { clicked: false, reason: "button-disabled" };
        }
        button.click();
        return { clicked: true, reason: "clicked" };
      }, TID_SSH_DIALOG);
      lastState = result.reason;
      return result.clicked;
    },
    {
      timeout: 30_000,
      interval: 100,
      timeoutMsg: `${caseMarker}: SSH wizard primary action is not clickable (${lastState})`,
    },
  );
}

export async function waitForSSHError(
  caseMarker: string,
  timeout = SSH_CONNECT_TIMEOUT_MS,
): Promise<string> {
  let errorText = "";
  await browser.waitUntil(
    async () => {
      errorText = await browser.execute((errorTestId) => {
        const error = document.querySelector<HTMLElement>(`[data-testid="${errorTestId}"]`);
        return error?.getClientRects().length ? error.innerText.trim() : "";
      }, TID_SSH_ERROR);
      return Boolean(errorText);
    },
    {
      timeout,
      interval: 500,
      timeoutMsg: `${caseMarker}: No error was shown after the SSH failure`,
    },
  );
  return errorText;
}

export async function waitForSSHDirectoryStep(
  caseMarker: string,
  timeoutMs = SSH_CONNECT_TIMEOUT_MS,
  options: { allowBoundaryAcknowledgement?: boolean } = {},
): Promise<"directory" | "closed"> {
  // A successful connection to an unspecified project should enter directory; closed is only used as a quick opening path to the specified directory.
  // Instead of interpreting closed as a remote conversation completion, the caller must verify the identity of the target item.
  let state: {
    errorText: string;
    status: "connecting" | "error" | "success" | "closed";
    buttonsSummary?: string;
  } = {
    errorText: "",
    status: "connecting",
  };
  let lastLoggedSummary = "";
  await browser.waitUntil(
    async () => {
      state = await browser.execute(
        (successTestId, errorTestId, confirmTestId, allowBoundaryAcknowledgement) => {
          const summarizeButtons = () => {
            const sshDialog = document.querySelector('[data-testid="ssh-dialog"]');
            const buttons = Array.from(
              sshDialog?.querySelectorAll<HTMLButtonElement>("button") ?? [],
            )
              .filter((button) => button.getClientRects().length > 0)
              .map(
                (button) =>
                  `${button.textContent?.trim() ?? ""}${button.disabled ? ":disabled" : ""}`,
              )
              .join(" | ")
              .slice(0, 500);
            // dialog existence + boundary/DOM existence of the installation confirmation pop-up window:
            // Distinguish between "dialog stopped at connecting (button disabled)" and "dialog closed (openConversation completed,
            // There are three modes: helper (no closed closing)" and "confirmation pop-up window hanging".
            const boundaryDialog = document.querySelector(
              '[data-testid="source-server-boundary-dialog"]',
            );
            const confirmHost = document.querySelector('[data-testid="confirm-dialog-confirm"]');
            return `[dialog:${sshDialog ? "present" : "absent"} confirm:${boundaryDialog ? "boundary-open" : confirmHost ? "other-open" : "closed"}] ${buttons}`;
          };
          const confirmation = document.querySelector<HTMLButtonElement>(
            `[data-testid="${confirmTestId}"]`,
          );
          if (confirmation?.getClientRects().length && !confirmation.disabled) {
            const intent =
              confirmation.closest<HTMLElement>("[data-confirm-intent]")?.dataset.confirmIntent;
            if (intent === "source-server-boundary" && !allowBoundaryAcknowledgement) {
              return {
                errorText: "First-time introduction appeared again after being confirmed",
                status: "error" as const,
                buttonsSummary: summarizeButtons(),
              };
            }
            if (intent !== "source-server-install" && intent !== "source-server-boundary") {
              return {
                errorText: `unexpected confirmation intent: ${intent ?? "missing"}`,
                status: "error" as const,
                buttonsSummary: summarizeButtons(),
              };
            }
            // Only confirm installation/boundary pop-ups that are explicitly allowed by this case; other confirmations must be exposed as failures and cannot be swallowed by blind spots.
            confirmation.click();
            return {
              errorText: "",
              status: "connecting" as const,
              buttonsSummary: summarizeButtons(),
            };
          }
          const error = document.querySelector<HTMLElement>(`[data-testid="${errorTestId}"]`);
          if (error?.getClientRects().length) {
            // The upgrade progress reuses the error panel; only looking at the existence of nodes will falsely report a failure in the middle of the upload and trigger cleanup.
            // Wait based on the existing connection status of the wizard, and the final error will still be brought out immediately by the original branch.
            const connecting = document.querySelector<HTMLElement>(
              '[data-testid="ssh-dialog"] [data-remote-connection-status="connecting"]',
            );
            if (connecting?.getClientRects().length) {
              return {
                errorText: "",
                status: "connecting" as const,
                buttonsSummary: summarizeButtons(),
              };
            }
            return {
              errorText: error.innerText.trim(),
              status: "error" as const,
              buttonsSummary: summarizeButtons(),
            };
          }
          // After the quick opening of the specified directory is completed, the wizard can be closed, and the caller is responsible for verifying the corresponding items.
          // Determined by the non-existence of the node (clientRects may be 0 during animation but the node is still there, so it is not counted as closed).
          const projectPicker = document.querySelector<HTMLButtonElement>(
            '[data-testid="remote-project-new"]',
          );
          // Historical conflicts will permanently disable the project button; just viewing disabled will timeout the full deployment and lose the cause of the error.
          const projectError = projectPicker
            ?.closest('[role="dialog"]')
            ?.querySelector<HTMLElement>('[role="alert"]');
          if (projectError?.getClientRects().length && projectError.innerText.trim())
            return {
              errorText: projectError.innerText.trim(),
              status: "error" as const,
              buttonsSummary: summarizeButtons(),
            };
          if (projectPicker)
            return {
              errorText: "",
              status: projectPicker.disabled ? ("connecting" as const) : ("success" as const),
              buttonsSummary: summarizeButtons(),
            };
          if (
            [
              ...document.querySelectorAll(
                '[data-testid="virtual-project-name"], [data-testid="virtual-project-directory-browser"]',
              ),
            ].some(
              (element) =>
                element.closest('[role="dialog"]')?.getAttribute("data-state") === "open",
            )
          )
            return {
              errorText: "",
              status: "success" as const,
              buttonsSummary: summarizeButtons(),
            };
          if (!document.querySelector('[data-testid="ssh-dialog"]')) {
            return { errorText: "", status: "closed" as const, buttonsSummary: summarizeButtons() };
          }
          // Reason for the bug: The installation confirmation has been moved into the connection step. The old helper only recognizes ConfirmDialog, and the first installation will always wait.
          // Only operate the authorized installation and directory actions in the current SSH pop-up window, and do not confirm other intentions such as upgrades/forced updates.
          const dialog = document.querySelector('[data-testid="ssh-dialog"]');
          const next = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
            (button) =>
              button.getClientRects().length > 0 &&
              !button.disabled &&
              [
                "安装并继续",
                "Install and continue",
                "前往选择目录",
                "Go to choose directory",
              ].includes(button.textContent?.trim() ?? ""),
          );
          if (next) {
            next.click();
            return {
              errorText: "",
              status: "connecting" as const,
              buttonsSummary: summarizeButtons(),
            };
          }
          const success = document.querySelector<HTMLElement>(`[data-testid="${successTestId}"]`);
          if (success?.getClientRects().length) {
            return {
              errorText: "",
              status: "success" as const,
              buttonsSummary: summarizeButtons(),
            };
          }
          return {
            errorText: "",
            status: "connecting" as const,
            buttonsSummary: summarizeButtons(),
          };
        },
        TID_SSH_SUCCESS,
        TID_SSH_ERROR,
        TID_CONFIRM_DIALOG_CONFIRM,
        options.allowBoundaryAcknowledgement !== false,
      );
      // When the button state changes, a line of log is dropped, which facilitates the direct restoration of the dialog's state machine advancement process from run.log.
      if (state.buttonsSummary && state.buttonsSummary !== lastLoggedSummary) {
        lastLoggedSummary = state.buttonsSummary;
        // eslint-disable-next-line no-console
        console.log(`[${caseMarker}] ssh-dialog buttons: ${state.buttonsSummary}`);
      }
      // 0911 Fix: After the wizard error panel (such as identity replacement/authentication failure) appears, continuing to wait for the full timeout will only occur after
      // Throw naked timeoutMsg after 10 minutes, discard errorText (uninstall 11th round record: identity change
      // The error waits for the entire process). error is also used as the closing condition. The throw in line 655 will bring errorText.
      return state.status === "success" || state.status === "closed" || state.status === "error";
    },
    {
      timeout: timeoutMs,
      interval: 500,
      timeoutMsg: `${caseMarker}: SSH deployment/connection did not finish`,
    },
  );
  if (state.status === "error") {
    throw new Error(`${caseMarker}: SSH connection failed: ${state.errorText}`);
  }
  return state.status === "closed" ? "closed" : "directory";
}

export async function selectSSHRemoteDirectory(
  workspacePath: string,
  caseMarker: string,
  options: { waitForDialogClose?: boolean } = {},
): Promise<void> {
  const before = new Set(
    await browser.execute(() =>
      [...document.querySelectorAll("[data-project-id]")].map((row) =>
        row.getAttribute("data-project-id"),
      ),
    ),
  );
  if (await $(`[data-testid="${TID_SSH_SUCCESS}"]`).isExisting()) {
    // The Setup Connection Wizard first selects the directory and then enters the project editor with pre-selected root; the project entry opens the editor first.
    const selectedPath = $('[data-testid="remote-directory-selected-path"]');
    await selectedPath.waitForDisplayed();
    // When the default directory meets the target, continue directly without repeatedly inputting and triggering remote directory IO.
    if (!(await selectedPath.getText()).trimEnd().endsWith(` ${workspacePath}`)) {
      const input = $(`[data-testid="${TID_SSH_SUCCESS}"] input[type="text"]`);
      await input.waitForDisplayed();
      await browser.waitUntil(async () => Boolean(await input.getValue()));
      await browser.execute((path) => {
        const field = document.querySelector<HTMLInputElement>(
          '[data-testid="ssh-success"] input[type="text"]',
        )!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          field,
          path,
        );
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }, workspacePath);
      await input.click();
      await browser.keys("Enter");
      await browser.waitUntil(async () =>
        (await $('[data-testid="remote-directory-selected-path"]').getText())
          .trimEnd()
          .endsWith(` ${workspacePath}`),
      );
    }
    const open = $(`[data-testid="${TID_SSH_SUCCESS}"]`).$(
      './/button[normalize-space(.)="在此目录打开工作区" or normalize-space(.)="Open workspace here"]',
    );
    await open.waitForEnabled();
    await open.click();
    await $('[data-testid="virtual-project-name"]').waitForDisplayed({ timeout: 30_000 });
  } else if (await $('[data-testid="virtual-project-name"]').isDisplayed()) {
    const root = $('[data-testid="virtual-project-root-name"]');
    const selected = (await root.isExisting()) ? await root.getAttribute("title") : null;
    if (selected !== workspacePath) await selectRemoteProjectDirectory(workspacePath);
  } else if (await $('[data-testid="virtual-project-directory-browser"]').isDisplayed()) {
    await selectRemoteProjectDirectory(workspacePath);
  } else {
    await $('[data-testid="remote-project-new"]').waitForEnabled({
      timeout: 30_000,
      timeoutMsg: `${caseMarker}: Remote project list is not ready`,
    });
    await $('[data-testid="remote-project-new"]').click();
    await selectRemoteProjectDirectory(workspacePath);
  }
  await $('[data-testid="virtual-project-name"]').setValue(
    workspacePath.split("/").filter(Boolean).at(-1) ?? workspacePath,
  );
  await $('[data-testid="virtual-project-save"]').click();
  await $('[data-testid="project-folder-trust-confirm"]').waitForDisplayed();
  await $('[data-testid="project-folder-trust-confirm"]').click();
  let projectId: string | null = null;
  await browser.waitUntil(
    async () => {
      const ids = await browser.execute(() =>
        [...document.querySelectorAll("[data-project-id]")].map((row) =>
          row.getAttribute("data-project-id"),
        ),
      );
      projectId = ids.find((id) => !before.has(id)) ?? null;
      return Boolean(projectId);
    },
    {
      timeout: 30_000,
      timeoutMsg: `${caseMarker}: No register entry appeared after saving the remote project`,
    },
  );
  if (await $(`[data-testid="${TID_SETTINGS_BACK_BUTTON}"]`).isDisplayed()) {
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
  }
  const project = $(`[data-project-id=${JSON.stringify(projectId)}]`);
  const projectIdentity = await project.getAttribute("data-project-workspace-identity");
  if (!projectIdentity)
    throw new Error(`${caseMarker}: New remote project is missing a workspace identity`);
  await project.moveTo();
  await project.$('[data-testid="virtual-project-create-task"]').click();
  // Negative examples where the directory exists but has a history conflict require direct observation of the failure page and cannot first wait for a workspace to be ready that will not occur by contract.
  if (options.waitForDialogClose === false) return;
  // When the old Source with the same path is active, only the path will return the old tab in advance; the identity of the new project can distinguish the target.
  await waitForRemoteTab({
    caseMarker,
    expectedIdentity: projectIdentity,
    expectedPath: workspacePath,
  });
  await waitForWorkspaceApp(workspacePath, SSH_WORKSPACE_READY_TIMEOUT_MS);
}

export async function waitForRemoteTab(options: {
  caseMarker: string;
  expectedIdentity?: string;
  expectedPath: string;
  expectedRemoteSessionId?: string | null;
  requireActive?: boolean;
  timeoutMs?: number;
}): Promise<RemoteTabSnapshot> {
  let snapshot: RemoteTabSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        snapshot = await readRemoteTabSnapshot(options.expectedIdentity, options.expectedPath);
        const parsedIdentity = snapshot.workspaceIdentity
          ? parseRemoteWorkspaceIdentity(snapshot.workspaceIdentity)
          : null;
        const expectedIdentityMatches = options.expectedIdentity
          ? snapshot.workspaceIdentity === options.expectedIdentity
          : parsedIdentity?.kind === "server" &&
            parsedIdentity.workspacePath === options.expectedPath;
        return (
          snapshot.workspacePath === options.expectedPath &&
          expectedIdentityMatches &&
          Boolean(snapshot.remoteSessionId) &&
          (!options.expectedRemoteSessionId ||
            snapshot.remoteSessionId === options.expectedRemoteSessionId) &&
          (options.requireActive === false ||
            (snapshot.activeWorkspacePath === options.expectedPath &&
              snapshot.activeWorkspaceIdentity === snapshot.workspaceIdentity))
        );
      },
      {
        timeout: options.timeoutMs ?? SSH_WORKSPACE_READY_TIMEOUT_MS,
        interval: 1_000,
        timeoutMsg: `${options.caseMarker}: remote tab identity/session did not converge`,
      },
    );
  } catch (error) {
    throw new Error(
      `${options.caseMarker}: remote tab identity/session did not converge，latest=${JSON.stringify(snapshot)}`,
      { cause: error },
    );
  }
  if (!snapshot) {
    throw new Error(`${options.caseMarker}: remote tab snapshot is missing`);
  }
  return snapshot;
}

export function readRemoteTabSnapshot(
  expectedIdentity?: string,
  expectedPath?: string,
): Promise<RemoteTabSnapshot> {
  return browser.execute(
    (identity, workspacePath) => {
      type RemoteTab = {
        remoteSessionId?: string;
        remoteTarget?: Record<string, unknown>;
        workspaceIdentity?: string;
        workspacePath?: string;
      };
      const store = (
        window as Window & {
          __pixcodeTabStoreE2E?: {
            getState?: () => {
              activeWorkspaceIdentity?: string | null;
              activeWorkspacePath?: string | null;
              tabs?: RemoteTab[];
            };
          };
        }
      ).__pixcodeTabStoreE2E;
      const state = store?.getState?.();
      const candidates =
        state?.tabs?.filter((candidate) =>
          identity
            ? candidate.workspaceIdentity === identity
            : workspacePath
              ? candidate.workspacePath === workspacePath
              : candidate.workspaceIdentity === state?.activeWorkspaceIdentity &&
                candidate.workspacePath === state?.activeWorkspacePath,
        ) ?? [];
      // The same remote path may be opened by different Source Servers each with a tab (dual target use case); when matching only by path
      // The currently activated one must be taken first, otherwise the tab connected first will always be hit, and the identity convergence of the later connected party will never be established.
      const tab =
        candidates.find(
          (candidate) => candidate.workspaceIdentity === state?.activeWorkspaceIdentity,
        ) ?? candidates[0];
      const target = tab?.remoteTarget;
      return {
        activeWorkspaceIdentity: state?.activeWorkspaceIdentity ?? null,
        activeWorkspacePath: state?.activeWorkspacePath ?? null,
        remoteHost: typeof target?.host === "string" ? target.host : null,
        remoteKind: typeof target?.kind === "string" ? target.kind : null,
        remoteSessionId: tab?.remoteSessionId ?? null,
        secretPersistedInTab: Boolean(
          target && ("password" in target || "privateKeyPassphrase" in target),
        ),
        workspaceIdentity: tab?.workspaceIdentity ?? null,
        workspacePath: tab?.workspacePath ?? null,
      };
    },
    expectedIdentity ?? null,
    expectedPath ?? null,
  );
}

/** wait SSH Source of conversation workspace(~/.pixcode/workspace/default) into the available state. */
export async function waitForSSHConversation(
  config: SSHConnectionConfig,
  caseMarker: string,
): Promise<RemoteTabSnapshot> {
  let snapshot: RemoteTabSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      snapshot = await browser.execute(
        (host: string, port: number) => {
          type RemoteTab = {
            remoteSessionId?: string;
            remoteTarget?: Record<string, unknown>;
            workspaceIdentity?: string;
            workspacePath?: string;
          };
          const store = (
            window as Window & {
              __pixcodeTabStoreE2E?: {
                getState?: () => {
                  activeWorkspaceIdentity?: string | null;
                  activeWorkspacePath?: string | null;
                  tabs?: RemoteTab[];
                };
              };
            }
          ).__pixcodeTabStoreE2E;
          const state = store?.getState?.();
          // In the dual target scenario, the device connected first will automatically open its own device level when the form is submitted.
          // conversation(The paths are the same as ~/.pixcode/workspace/default). Matching only by path will A of
          // conversation was mistaken for B's (entry-attribution real hammer: sourceB was parsed into A's
          // sourceServerId). The tab's connection target (host+port) must also be verified.
          const tab = state?.tabs?.find((candidate) => {
            if (
              !candidate.workspacePath?.replace(/\\/gu, "/").endsWith("/.pixcode/workspace/default")
            ) {
              return false;
            }
            const target = candidate.remoteTarget;
            return target?.kind === "ssh" && target.host === host && target.port === port;
          });
          const target = tab?.remoteTarget;
          return {
            activeWorkspaceIdentity: state?.activeWorkspaceIdentity ?? null,
            activeWorkspacePath: state?.activeWorkspacePath ?? null,
            remoteHost: typeof target?.host === "string" ? target.host : null,
            remoteKind: typeof target?.kind === "string" ? target.kind : null,
            remoteSessionId: tab?.remoteSessionId ?? null,
            secretPersistedInTab: Boolean(
              target && ("password" in target || "privateKeyPassphrase" in target),
            ),
            workspaceIdentity: tab?.workspaceIdentity ?? null,
            workspacePath: tab?.workspacePath ?? null,
          };
        },
        config.host,
        config.port,
      );
      return Boolean(
        snapshot?.workspacePath && snapshot.remoteSessionId && snapshot.workspaceIdentity,
      );
    },
    {
      timeout: SSH_WORKSPACE_READY_TIMEOUT_MS,
      interval: 500,
      timeoutMsg: `${caseMarker}: SSH conversation workspace did not become usable`,
    },
  );
  if (!snapshot) throw new Error(`${caseMarker}: SSH conversation workspace snapshot is missing`);
  return snapshot;
}

export async function readHostProcesses(): Promise<Array<{ name: string; pid: number }>> {
  // utilityProcess's serviceName is exposed in Main's metrics.name; read-only for the same authoritative PID.
  // Opening the explorer will steal the focus of the business window and allow the failed recording to be recorded on the probe itself, especially affecting short rounds/soaks.
  let hosts: Array<{ name: string; pid: number }> = [];
  await browser.waitUntil(
    async () => {
      hosts = await browser.electron.execute((electron) =>
        electron.app
          .getAppMetrics()
          .filter((metric) => metric.name?.startsWith("pixcode-host-"))
          .map((metric) => ({ name: metric.name!, pid: metric.pid }))
          .sort((a, b) => a.pid - b.pid),
      );
      return hosts.length > 0;
    },
    {
      timeout: 15_000,
      interval: 200,
      timeoutMsg: "Main process metrics did not include the Window Host",
    },
  );
  return hosts;
}

export async function runSSHCommand(
  config: SSHConnectionConfig,
  command: string,
  options: { timeoutMs?: number } = {},
): Promise<{ code: number | null; stderr: string; stdout: string }> {
  const client = await connectSSHClient(config);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise((resolve, reject) => {
      const timeoutMs = options.timeoutMs ?? SSH_CONTROL_COMMAND_TIMEOUT_MS;
      let timedOut = false;
      // The deadline must be overwritten by exec ACK; only after getting the channel, the timer will still be permanently occupied by the lost connection.
      timer = setTimeout(() => {
        timedOut = true;
        reject(
          new Error(`SSH control command exceeded ${timeoutMs}ms; target command did not finish`),
        );
        client.destroy();
      }, timeoutMs);
      client.exec(command, (error, channel) => {
        if (timedOut) {
          channel?.destroy();
          return;
        }
        if (error) {
          clearTimeout(timer);
          reject(error);
          return;
        }
        collectSSHChannel(channel).then(
          (result) => {
            clearTimeout(timer);
            resolve(result);
          },
          (error: Error) => {
            clearTimeout(timer);
            reject(error);
          },
        );
      });
    });
  } finally {
    clearTimeout(timer);
    client.end();
  }
}

export async function createSSHReplayTunnel(
  config: SSHConnectionConfig,
  caseMarker: string,
  options: SSHReplayTunnelOptions = {},
): Promise<ReplayTunnel> {
  const replayBaseURL = options.targetBaseURL ?? (await resolveSeededReplayBaseUrl());
  if (!replayBaseURL) {
    throw new Error(`${caseMarker}: Could not find the replay provider URL for this run`);
  }
  const replayURL = new URL(replayBaseURL);
  const replayPort = Number.parseInt(replayURL.port, 10);
  if (!Number.isSafeInteger(replayPort) || replayPort < 1) {
    throw new Error(`${caseMarker}: replay provider URL has no valid port`);
  }

  const forwardURL = options.forwardBaseURL ? new URL(options.forwardBaseURL) : replayURL;
  const forwardPort = Number.parseInt(forwardURL.port, 10);
  if (!Number.isSafeInteger(forwardPort) || forwardPort < 1) {
    throw new Error(`${caseMarker}: Tunnel forwarding address has no valid port`);
  }

  const client = new SSHClient();
  client.on("tcp connection", (_details: TcpConnectionDetails, accept) => {
    const channel = accept();
    const socket = createConnection({
      host: forwardURL.hostname,
      port: forwardPort,
    });
    const closeBoth = () => {
      channel.destroy();
      socket.destroy();
    };
    channel.once("error", closeBoth);
    socket.once("error", closeBoth);
    socket.once("connect", () => channel.pipe(socket).pipe(channel));
    socket.once("close", () => channel.destroy());
    channel.once("close", () => socket.destroy());
  });

  const remotePort = await new Promise<number>((resolve, reject) => {
    client.once("error", reject);
    client.once("ready", () => {
      client.forwardIn(
        "127.0.0.1",
        options.mirrorLocalPort ? replayPort : 0,
        (error, assignedPort) => {
          if (error) reject(error);
          else resolve(options.mirrorLocalPort ? replayPort : assignedPort);
        },
      );
    });
    client.connect(
      toSSHConnectOptions(
        options.username && options.username !== config.username
          ? { ...config, username: options.username }
          : config,
      ),
    );
  });

  return {
    baseURL: `http://127.0.0.1:${remotePort}`,
    close: () =>
      new Promise<void>((resolve) => {
        let closed = false;
        const finish = () => {
          if (closed) return;
          closed = true;
          clearTimeout(timer);
          client.end();
          client.destroy();
          resolve();
        };
        const timer = setTimeout(finish, 2_000);
        client.unforwardIn("127.0.0.1", remotePort, finish);
      }),
  };
}

function listenOnLoopback(server: Server, caseMarker: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => reject(error);
    server.once("error", onError);
    server.listen({ host: "127.0.0.1", port: 0 }, () => {
      server.off("error", onError);
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error(`${caseMarker}: Could not resolve the SSH pending-proxy listening port`));
        return;
      }
      resolve(address.port);
    });
  });
}

function closeServer(server: Server): Promise<void> {
  if (!server.listening) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function requireSecretEnv(name: string, caseMarker: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${caseMarker}: Missing ${name}`);
  return value;
}

function parseSSHPort(portText: string, context: string): number {
  const port = Number.parseInt(portText, 10);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${context}: SSH port must be an integer in 1..65535`);
  }
  return port;
}

function connectSSHClient(config: SSHConnectionConfig): Promise<SSHClient> {
  return new Promise((resolve, reject) => {
    const client = new SSHClient();
    client.once("error", reject);
    client.once("ready", () => resolve(client));
    client.connect(toSSHConnectOptions(config));
  });
}

function toSSHConnectOptions(config: SSHConnectionConfig) {
  return {
    host: config.host,
    password: config.password,
    port: config.port,
    readyTimeout: SSH_CONTROL_HANDSHAKE_TIMEOUT_MS,
    username: config.username,
  };
}

function collectSSHChannel(
  channel: ClientChannel,
): Promise<{ code: number | null; stderr: string; stdout: string }> {
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let exitCode: number | null = null;
    channel.setEncoding("utf8");
    channel.stderr.setEncoding("utf8");
    channel.on("data", (chunk: string) => {
      stdout += chunk;
    });
    channel.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    channel.once("exit", (code: number | null) => {
      exitCode = code;
    });
    channel.once("error", reject);
    channel.once("close", () => resolve({ code: exitCode, stderr, stdout }));
  });
}
