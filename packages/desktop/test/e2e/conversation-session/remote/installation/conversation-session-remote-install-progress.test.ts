import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { prepareSourceServerUpdateArchive } from "#e2e/helpers/source-server-update-fixture";
import {
  connectRemoteSourceFromSettings,
  disconnectRemoteSource,
} from "#e2e/helpers/remote-project-actions";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clearAppData, switchToNewestWindow } from "#e2e/helpers/desktop-app";
import {
  connectSSHWorkspace,
  runSSHCommand,
  readSingleSSHWorkspaceRuntimeConfig,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_REMOTE_INSTALL_PROGRESS";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-install-progress",
);

interface Observation {
  phase: string;
  failedSubtitle: boolean;
  percentage: string | null;
}
type ObservedWindow = Window & {
  __installObservations?: Observation[];
  __duplicateUpdateToasts?: string[];
  __installObserver?: MutationObserver;
};

describe(`${CASE_MARKER}: real remote installation phases`, () => {
  after(async () => {
    const observations = await browser.execute(() => {
      const state = window as ObservedWindow;
      state.__installObserver?.disconnect();
      return {
        phases: state.__installObservations ?? [],
        duplicateUpdateToasts: state.__duplicateUpdateToasts ?? [],
      };
    });
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "install-progress.json"),
      JSON.stringify(observations, null, 2),
    );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("RDUX-16 shows real-time verification and restart during automatic update, then stays in device management", async function () {
    this.timeout(10 * 60_000);
    // Harness's target suffix supports named batches, not hexadecimal; only its independent container namespace is still allowed.
    // Every time the local Docker runner creates a new pixcode-local-remote-* container, it is also an independent namespace; if I missed it in the past,
    // The assertion fails on the first line when running natively.
    // In this case, it is actually first installed, and then the new SHA verification update of the same version is produced.
    expect(process.env.PIXCODE_E2E_SSH_CONTAINER).toMatch(
      /^pixcode-(?:progress-e2e-|r3-server-|local-remote-)[a-z0-9-]+$/u,
    );
    const config = readSingleSSHWorkspaceRuntimeConfig(CASE_MARKER);
    // Isolate HOME to enter career guidance for the first time; exit the guidance first, and then use the existing workspace to prepare the chain.
    await browser.waitUntil(
      async () => {
        await switchToNewestWindow();
        return (
          (await $('[data-testid="onboarding-page"]').isDisplayed()) ||
          (await $('[data-testid^="v4-session-pane-"]').isDisplayed())
        );
      },
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: First-run onboarding or workspace did not appear`,
      },
    );
    if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
    await prepareV4ConversationE2E({ skipProvider: true });
    const initial = await connectSSHWorkspace({
      config,
      caseMarker: CASE_MARKER,
      workspacePath: config.workspacePath,
    });
    const sourceId = parseRemoteWorkspaceIdentity(initial.workspaceIdentity!)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: First install is missing the Source identity`);
    const installed = await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"');
    const oldSha = JSON.parse(installed.stdout).archiveSha256 as string;
    await disconnectRemoteSource(sourceId, CASE_MARKER);
    const update = await prepareSourceServerUpdateArchive(oldSha, CASE_MARKER);
    expect(update.newSha).not.toBe(update.oldSha);

    await browser.execute(() => {
      const state = window as ObservedWindow;
      state.__installObservations = [];
      state.__duplicateUpdateToasts = [];
      const capture = () => {
        // Continuously observe from before the connection is initiated, capturing repeated buttons that appear briefly between needs-upgrade and updating.
        const toastHost = document.querySelector<HTMLElement>("#pixcode-toast-host");
        if (
          [...(toastHost?.querySelectorAll("button") ?? [])].some((button) =>
            /^(立即更新|Update now)$/iu.test(button.textContent?.trim() ?? ""),
          )
        ) {
          const text = toastHost?.innerText ?? "";
          if (!state.__duplicateUpdateToasts?.includes(text))
            state.__duplicateUpdateToasts?.push(text);
        }
        const dialog = document.querySelector<HTMLElement>('[data-testid="ssh-dialog"]');
        const active = dialog?.querySelector<HTMLElement>("ol > li.bg-surface");
        const phase = active?.querySelector("p")?.textContent?.trim() ?? "";
        if (!phase) return;
        const observation = {
          phase,
          failedSubtitle: /连接失败 ·|Connection failed ·/u.test(dialog?.innerText ?? ""),
          percentage:
            active?.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow") ?? null,
        };
        const previous = state.__installObservations?.at(-1);
        if (JSON.stringify(previous) !== JSON.stringify(observation))
          state.__installObservations?.push(observation);
      };
      state.__installObserver = new MutationObserver(capture);
      state.__installObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
      });
    });
    await connectRemoteSourceFromSettings(sourceId, CASE_MARKER);
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Boolean(
            (window as ObservedWindow).__installObservations?.some(
              (item) => item.phase === "正在校验服务文件",
            ),
          ),
        ),
      {
        timeout: 300_000,
        interval: 200,
        timeoutMsg: `${CASE_MARKER}: Full-directory verification was not shown in real time`,
      },
    );
    await mkdir(artifactDir, { recursive: true });
    for (const theme of ["light", "dark"]) {
      await browser.execute((value) => {
        const actions = (window as Window & { __testActions?: { setTheme(value: string): void } })
          .__testActions;
        if (!actions) throw new Error("Missing theme test actions");
        actions.setTheme(value);
      }, theme);
      for (const width of [1400, 480]) {
        await browser.electron.execute((electron, nextWidth) => {
          const window = electron.BrowserWindow.getAllWindows().find(
            (candidate) => !candidate.isDestroyed(),
          );
          window?.setSize(nextWidth, 900);
        }, width);
        await browser.waitUntil(
          () =>
            browser.execute((expected) => {
              const rect = document
                .querySelector("[data-testid=ssh-dialog]")
                ?.getBoundingClientRect();
              return (
                Math.abs(window.innerWidth - expected) <= 1 &&
                Boolean(rect && rect.left >= 0 && rect.right <= window.innerWidth)
              );
            }, width),
          { timeout: 5000 },
        );
        await browser.executeAsync((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
        await browser.saveScreenshot(resolve(artifactDir, `verify-${theme}-${width}.png`));
      }
    }
    // The completion status of setting up the connection has been separated from the project entrance; after the progress is closed, it remains in the device management and no directory selection step is created.
    await browser.waitUntil(
      () => browser.execute(() => !document.querySelector("[data-testid=ssh-error]")),
      {
        timeout: 180_000,
        interval: 500,
        timeoutMsg: `${CASE_MARKER}: Update did not complete or showed an error`,
      },
    );
    const flow = await waitForSSHDirectoryStep(CASE_MARKER);
    expect(flow).toBe("closed");
    await $(
      `[data-source-server-card="${sourceId}"] [data-remote-connection-status="online"]`,
    ).waitForDisplayed();
    expect(await $('[data-testid="settings-page"]').isDisplayed()).toBe(true);
    expect(await $('[data-testid="virtual-project-name"]').isExisting()).toBe(false);
    const observations = await browser.execute(
      () => (window as ObservedWindow).__installObservations ?? [],
    );
    expect(
      await browser.execute(() => (window as ObservedWindow).__duplicateUpdateToasts ?? []),
    ).toEqual([]);
    for (const phase of [
      // Installation phase labels below are zh-CN locale copy.
      "正在上传安装包",
      "正在解压服务文件",
      "正在校验安装包",
      "正在校验服务文件",
      "正在重启远端服务",
    ]) {
      expect(observations.some((item) => item.phase === phase)).toBe(true);
    }
    expect(observations.every((item) => !item.failedSubtitle)).toBe(true);
    expect(
      observations
        .filter((item) => item.phase !== "正在上传安装包")
        .every((item) => item.percentage === null),
    ).toBe(true);
    await browser.saveScreenshot(resolve(artifactDir, "device-ready.png"));
  });
});
