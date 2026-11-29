/* eslint-disable max-lines -- Demonstrates the full function of stringing data synchronization in real user order. Splitting it will lose the continuity of chapters. */
import { execFile } from "node:child_process";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  TID_PROMPT_SUGGESTION_PANEL,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_COMPOSER_INPUT,
  TID_VIRTUAL_PROJECT_MENU,
  testId,
  virtualProjectActionTestId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  getE2EAppDataPaths,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  startElectronWindowRecording,
  type ElectronWindowRecordingSession,
} from "#e2e/helpers/electron-window-recorder";
import { createAndConfigurePersonalProvider } from "#e2e/helpers/personal-provider-settings";
import {
  addMarketplaceSourceThroughAgent,
  createPluginLifecycleFixture,
  installMarketplacePluginThroughAgent,
  PLUGIN_LIFECYCLE_ID,
  PLUGIN_LIFECYCLE_MARKETPLACE_ID,
  PLUGIN_LIFECYCLE_NAME,
} from "#e2e/helpers/plugin-management-lifecycle";
import { hoverProjectRow, projectSectionSelector } from "#e2e/helpers/project-sidebar";
import {
  bringRemoteDeviceOnline,
  chmodRemoteContainerPath,
  readRemoteContainerFile,
  readRemoteDockerContainer,
  remoteContainerPathExists,
  takeRemoteDeviceOffline,
  writeRemoteContainerFile,
} from "#e2e/helpers/remote-docker-target";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

/**
 * DSYNC-DEMO: Data synchronization function demonstration walkthrough (docs/remote/data-sync.md). Not an assertion use case: On the local Docker remote
 * Complete all functions of data synchronization in user order, record a window video for each chapter (superimpose subtitles on the page, highlight the target before clicking), and finally spell out
 * an mp4. The assertion only retains "the process has indeed reached this state"; if a certain chapter fails, only one failure will be recorded and the subsequent chapters will continue, and it will still fail in the end.
 * No video will be entered after long waiting (connection, installation, offline determination).
 */
const MARKER = "E2E_DSYNC_DEMO_WALKTHROUGH";
const artifact = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/data-sync-demo",
  "data-sync-demo",
);
const run = promisify(execFile);
const FFMPEG = process.env.PIXCODE_E2E_FFMPEG_PATH?.trim() || "ffmpeg";
const FFPROBE = process.env.PIXCODE_E2E_FFPROBE_PATH?.trim() || "ffprobe";
const WINDOW = { width: 1440, height: 900 };
const NARROW_WIDTH = 720;
const FRAME_INTERVAL_MS = 200;
const BEAT_MS = 2_200;
const LONG_BEAT_MS = 3_200;
const CLICK_LEAD_MS = 700;
const REMOTE_HOME = "/home/dev";
const REMOTE_CLI_CONFIG = `${REMOTE_HOME}/.pixcode/cli/config.json`;
const SCOPE_TRIGGER = '[data-plugin-scope-trigger="true"]';
const DIALOG = '[data-testid="remote-sync-dialog"]';
const DIALOG_CLOSE = `${DIALOG} [data-slot="dialog-close"]`;

const SKILL = {
  push: "demo-code-review",
  agentsDir: "demo-agents-dir",
  update: "demo-api-design",
  older: "demo-legacy-tips",
  differs: "demo-release-notes",
  synced: "demo-style-guide",
  blocked: "demo-linked-assets",
  remoteOnly: "remote-only-notes",
  conflict: "demo-conflict",
} as const;
const AGENT = { push: "demo-reviewer", synced: "demo-planner" } as const;
const MCP = { push: "demo-search", filesystem: "filesystem", differs: "demo-docs" } as const;
const PLUGIN = {
  update: "demo-toolkit",
  older: "demo-formatter",
  marketplace: PLUGIN_LIFECYCLE_ID.toLowerCase(),
} as const;
const COMMAND = { nested: "/demo/commit", agentsDir: "/demo-review", synced: "/demo-standup" };
const HOOK = {
  push: "echo demo: lint after bash",
  unchecked: "echo demo: guard writes",
  synced: "echo demo: check before edit",
  remoteOnly: "echo remote-only: format after edit",
};
// Dependency-hint and status copy below are zh-CN locale text asserted by the walkthrough.
const DEPENDENCY_HINT_BOTH = `远端缺少 MCP：${MCP.push}；远端缺少技能：${SKILL.push}`;
const DEPENDENCY_HINT_MCP = `远端缺少 MCP：${MCP.push}`;
const PROVIDER = {
  providerName: "Demo Provider",
  baseURL: "https://api.example.com/v1",
  apiKey: "sk-demo-0123456789abcd",
};
const SECOND_PROVIDER = {
  providerName: "Demo Provider Backup",
  baseURL: "https://backup.example.com/v1",
  apiKey: "sk-demo-backup-9876543210wxyz",
};

interface ClipEntry {
  chapter: string;
  title: string;
  file: string;
  durationSec?: number;
  error?: string;
}

const clips: ClipEntry[] = [];
const failures: string[] = [];
let activeRecording: { session: ElectronWindowRecordingSession; entry: ClipEntry } | null = null;

const tid = (id: string) => `[data-testid="${id}"]`;
const rowSelector = (key: string) => tid(`remote-sync-row-${key}`);
const ANY_ROW = '[data-testid^="remote-sync-row-"]:not([data-testid^="remote-sync-row-hint-"])';

// ---------- Recording ----------

/** Capture frames according to the logical size of the window: Retina screen capturePage returns 2x image, shrinking the logical size to reduce frame size and encoding time. */
async function captureLogicalFrame(): Promise<Buffer> {
  const pngBase64 = await browser.electron.execute(async (electron) => {
    const windows = electron.BrowserWindow.getAllWindows()
      .filter((win) => !win.isDestroyed())
      .sort((left, right) => Number(right.isFocused()) - Number(left.isFocused()));
    const target = windows.find((win) => win.isVisible()) ?? windows[0];
    if (!target) throw new Error("No Electron BrowserWindow is available for recording");
    const image = await target.webContents.capturePage();
    if (image.isEmpty())
      throw new Error("Electron BrowserWindow capturePage returned an empty image");
    const { width, height } = target.getContentBounds();
    const sized =
      image.getSize().width > width ? image.resize({ width, height, quality: "good" }) : image;
    return sized.toPNG().toString("base64");
  });
  return Buffer.from(String(pngBase64), "base64");
}

async function startPart(chapter: string, title: string): Promise<void> {
  const file = `clip-${String(clips.length + 1).padStart(2, "0")}-${chapter}.webm`;
  const entry: ClipEntry = { chapter, title, file };
  const session = await startElectronWindowRecording({
    browser,
    captureFrame: captureLogicalFrame,
    frameIntervalMs: FRAME_INTERVAL_MS,
    outputPath: resolve(artifact, file),
    encodeTimeoutMs: 5 * 60_000,
    stopTimeoutMs: 5 * 60_000,
  });
  clips.push(entry);
  activeRecording = { session, entry };
}

async function stopPart(): Promise<void> {
  const current = activeRecording;
  activeRecording = null;
  if (!current) return;
  try {
    await current.session.stop({ tailDurationMs: 400 });
  } catch (error) {
    current.entry.error = String(error instanceof Error ? error.message : error);
  }
}

/** If the video does not enter after waiting for a long time: stop the current segment and continue recording in the same chapter after waiting. */
async function offCamera<T>(fn: () => Promise<T>): Promise<T> {
  const current = activeRecording;
  if (!current) return await fn();
  await stopPart();
  try {
    return await fn();
  } finally {
    await startPart(current.entry.chapter, current.entry.title);
  }
}

// ---------- In-page overlays: subtitles, chapter cards, click highlights ----------

async function caption(text: string | null): Promise<void> {
  await browser.execute((value) => {
    const id = "pixcode-demo-caption";
    let node = document.getElementById(id);
    if (!value) {
      node?.remove();
      return;
    }
    if (!node) {
      node = document.createElement("div");
      node.id = id;
      Object.assign(node.style, {
        position: "fixed",
        left: "50%",
        bottom: "26px",
        transform: "translateX(-50%)",
        maxWidth: "min(1120px, 88vw)",
        padding: "10px 22px",
        borderRadius: "12px",
        background: "rgba(17, 17, 20, 0.9)",
        color: "#ffffff",
        font: "500 17px/1.55 -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', sans-serif",
        boxShadow: "0 10px 30px rgba(0, 0, 0, 0.35)",
        textAlign: "center",
        whiteSpace: "pre-line",
        zIndex: "2147483647",
        pointerEvents: "none",
      });
      document.body.appendChild(node);
    }
    node.textContent = value;
  }, text);
}

async function titleCard(title: string, bullets: readonly string[], ms = 4_200): Promise<void> {
  await browser.execute(
    (heading, items) => {
      document.getElementById("pixcode-demo-title")?.remove();
      const node = document.createElement("div");
      node.id = "pixcode-demo-title";
      Object.assign(node.style, {
        position: "fixed",
        inset: "0",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "22px",
        background: "rgba(12, 12, 16, 0.95)",
        color: "#ffffff",
        font: "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', sans-serif",
        zIndex: "2147483647",
        pointerEvents: "none",
      });
      const headingNode = document.createElement("div");
      headingNode.textContent = heading;
      Object.assign(headingNode.style, { font: "600 36px/1.3 inherit", letterSpacing: "0.5px" });
      node.appendChild(headingNode);
      if (items.length > 0) {
        const list = document.createElement("div");
        Object.assign(list.style, {
          display: "flex",
          flexDirection: "column",
          gap: "10px",
          maxWidth: "min(980px, 86vw)",
          font: "400 19px/1.6 inherit",
          color: "#d4d4d8",
        });
        for (const item of items) {
          const line = document.createElement("div");
          line.textContent = `·  ${item}`;
          list.appendChild(line);
        }
        node.appendChild(list);
      }
      document.body.appendChild(node);
    },
    title,
    [...bullets],
  );
  await browser.pause(ms);
  await browser.execute(() => document.getElementById("pixcode-demo-title")?.remove());
}

type LocateAction = "ring" | "ring-enabled" | "click";

/**
 * Find the target in the page and highlight or click: only take visible elements, and when match is given, take the smallest element whose text contains it;
 * When query is "*", it is positioned by text and then traced back to the row-level ancestor (used when the list row does not have a test id).
 * The overlay itself (match may also appear in subtitles) and the body/html containing the overlay are not included in the match.
 */
async function locate(selector: string, match: string | undefined, action: LocateAction) {
  return await browser.execute(
    (query, text, mode) => {
      const overlays = ["pixcode-demo-caption", "pixcode-demo-title", "pixcode-demo-spotlight"]
        .map((id) => document.getElementById(id))
        .filter((node): node is HTMLElement => Boolean(node));
      const area = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return rect.width * rect.height;
      };
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(query)).filter(
        (element) =>
          element.getClientRects().length > 0 &&
          !overlays.some(
            (node) => node === element || node.contains(element) || element.contains(node),
          ) &&
          (!text || (element.textContent ?? "").includes(text)) &&
          (mode === "ring" ||
            (!(element as HTMLButtonElement).disabled &&
              element.getAttribute("aria-disabled") !== "true")),
      );
      let target = text
        ? candidates.reduce<HTMLElement | undefined>(
            (best, element) => (!best || area(element) < area(best) ? element : best),
            undefined,
          )
        : candidates[0];
      if (!target) return false;
      if (query === "*") {
        const row = target.closest<HTMLElement>(
          'li, [role="row"], [role="listitem"], [role="option"], button, a, label, [data-testid]',
        );
        if (row && area(row) < (window.innerWidth * window.innerHeight) / 6) target = row;
      }
      document.getElementById("pixcode-demo-spotlight")?.remove();
      if (mode === "click") {
        target.click();
        return true;
      }
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
      const rect = target.getBoundingClientRect();
      const ring = document.createElement("div");
      ring.id = "pixcode-demo-spotlight";
      Object.assign(ring.style, {
        position: "fixed",
        left: `${rect.left - 5}px`,
        top: `${rect.top - 5}px`,
        width: `${rect.width + 10}px`,
        height: `${rect.height + 10}px`,
        border: "3px solid #f59e0b",
        borderRadius: "10px",
        boxShadow: "0 0 0 5px rgba(245, 158, 11, 0.28)",
        zIndex: "2147483646",
        pointerEvents: "none",
      });
      document.body.appendChild(ring);
      return true;
    },
    selector,
    match ?? null,
    action,
  );
}

async function spotlight(selector: string, match?: string): Promise<boolean> {
  return await locate(selector, match, "ring");
}

async function clearSpotlight(): Promise<void> {
  await browser.execute(() => document.getElementById("pixcode-demo-spotlight")?.remove());
}

async function beat(ms = BEAT_MS): Promise<void> {
  if (activeRecording) await browser.pause(ms);
}

async function say(text: string, ms = BEAT_MS): Promise<void> {
  await caption(text);
  await beat(ms);
}

/** Points to an element with subtitles (only stays during recording); the absence of the element is considered a failure of the segment. */
async function point(
  selector: string,
  text?: string,
  options: { match?: string; ms?: number } = {},
): Promise<void> {
  if (text) await caption(text);
  await browser.waitUntil(async () => await spotlight(selector, options.match), {
    timeout: 30_000,
    timeoutMsg: `${MARKER}: Could not find element to point at ${selector}${options.match ? ` (${options.match})` : ""}`,
  });
  await beat(options.ms ?? BEAT_MS);
  await clearSpotlight();
}

/** Click on a visible and available target; highlight it first and then click it when recording. */
async function demoClick(
  selector: string,
  options: { match?: string; leadMs?: number } = {},
): Promise<void> {
  const label = `${selector}${options.match ? `（${options.match}）` : ""}`;
  await browser.waitUntil(
    async () =>
      activeRecording
        ? await locate(selector, options.match, "ring-enabled")
        : await locate(selector, options.match, "click"),
    { timeout: 30_000, timeoutMsg: `${MARKER}: No clickable ${label}` },
  );
  if (!activeRecording) return;
  await browser.pause(options.leadMs ?? CLICK_LEAD_MS);
  const clicked = await locate(selector, options.match, "click");
  await clearSpotlight();
  if (!clicked) throw new Error(`${MARKER}: ${label} disappeared before the click`);
  await browser.pause(300);
}

// ---------- Page Navigation ----------

async function setLocaleAndTheme(locale: "zh-CN" | "en-US", theme: "light" | "dark") {
  await browser.execute(
    (language, color) => {
      const actions = (
        window as Window & {
          __testActions?: { setLocale(locale: string): void; setTheme(theme: string): void };
        }
      ).__testActions;
      if (!actions) throw new Error("Missing locale/theme test actions");
      actions.setLocale(language);
      actions.setTheme(color);
    },
    locale,
    theme,
  );
  await browser.executeAsync((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 120))),
  );
}

async function setWindowWidth(width: number) {
  await browser.electron.execute(
    (electron, size) => {
      const window = electron.BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
      window?.setMinimumSize(360, 600);
      window?.setSize(size.width, size.height);
    },
    { width, height: WINDOW.height },
  );
  await browser.pause(500);
}

async function parkPointer() {
  await browser.performActions([
    {
      type: "pointer",
      id: "park",
      parameters: { pointerType: "mouse" },
      actions: [{ type: "pointerMove", x: 2, y: 2, duration: 0 }],
    },
  ]);
  await browser.releaseActions();
}

async function isPresent(selector: string): Promise<boolean> {
  return await browser.execute((query) => Boolean(document.querySelector(query)), selector);
}

async function openSettingsSection(section: string): Promise<void> {
  if (!(await isPresent(tid(TID_SETTINGS_PAGE)))) {
    await demoClick(tid(TID_TASK_SETTINGS_BUTTON));
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
  }
  await demoClick(tid(testId(TID_SETTINGS_SECTION_NAV, section)));
}

async function leaveSettings(): Promise<void> {
  if (!(await isPresent(tid(TID_SETTINGS_PAGE)))) return;
  await demoClick(tid(TID_SETTINGS_BACK_BUTTON));
  await browser.waitUntil(async () => !(await isPresent(tid(TID_SETTINGS_PAGE))), {
    timeout: 30_000,
    timeoutMsg: `${MARKER}: Settings page did not close`,
  });
}

async function openDataSyncPage(): Promise<void> {
  await openSettingsSection("dataSync");
  await waitForTestIdByDom("remote-sync-section", { timeout: 30_000 });
}

async function readDeviceRow() {
  return await browser.execute(() => {
    const row = document.querySelector<HTMLElement>(
      '[data-testid="remote-sync-device-list"] [data-source-server-id]',
    );
    return {
      state: row?.dataset.deviceState ?? null,
      status:
        row?.querySelector('[data-testid="remote-sync-device-status"]')?.textContent?.trim() ?? "",
      action:
        row?.querySelector('[data-testid="remote-sync-device-action"]')?.textContent?.trim() ?? "",
    };
  });
}

async function waitForDevice(
  predicate: (row: Awaited<ReturnType<typeof readDeviceRow>>) => boolean,
  timeoutMsg: string,
  timeout = 60_000,
) {
  let last: Awaited<ReturnType<typeof readDeviceRow>> | undefined;
  await browser
    .waitUntil(
      async () => {
        last = await readDeviceRow();
        return predicate(last);
      },
      { timeout, interval: 500 },
    )
    .catch((error: unknown) => {
      throw new Error(`${MARKER}: ${timeoutMsg}（${JSON.stringify(last)}）`, { cause: error });
    });
}

async function waitForOverviewLoaded(): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const table = document.querySelector('[data-testid="remote-sync-overview-table"]');
        return Boolean(table && !(table.textContent ?? "").includes("加载中"));
      }),
    { timeout: 90_000, interval: 300, timeoutMsg: `${MARKER}: Overview did not finish loading` },
  );
}

async function openDataSyncDialog(): Promise<void> {
  await openDataSyncPage();
  await waitForDevice(
    (row) => row.action === "同步配置" || row.action === "重试",
    "Device cannot sync",
  );
  await demoClick(tid("remote-sync-device-action"));
  await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
}

/** Close the data synchronization pop-up window: Use "Close" at the bottom of the overview page, and use the close button in the upper right corner of the category page. */
async function closeDataSyncDialog(): Promise<void> {
  if (!(await isPresent(DIALOG))) return;
  if (await isPresent(tid("remote-sync-close"))) await demoClick(tid("remote-sync-close"));
  else await demoClick(DIALOG_CLOSE);
  await browser.waitUntil(async () => !(await isPresent(DIALOG)), {
    timeout: 30_000,
    timeoutMsg: `${MARKER}: Data sync dialog did not close`,
  });
}

/** Switch the pop-up window category; update the subtitles when text is given to avoid the subtitles in the previous step staying in the new category. */
async function openTab(id: string, text?: string, leadMs?: number): Promise<void> {
  if (text) await caption(text);
  await demoClick(tid(`remote-sync-tab-${id}`), { leadMs });
}

async function readRowState(key: string) {
  return await browser.execute((rowTestId) => {
    const row = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-testid]")).find(
      (element) => element.dataset.testid === rowTestId,
    );
    return row
      ? { status: row.dataset.syncStatus ?? null, checked: row.getAttribute("aria-checked") }
      : null;
  }, `remote-sync-row-${key}`);
}

async function waitForRow(key: string, status: string, timeout = 90_000): Promise<void> {
  let last: Awaited<ReturnType<typeof readRowState>> = null;
  await browser.waitUntil(
    async () => {
      last = await readRowState(key);
      return last?.status === status;
    },
    {
      timeout,
      interval: 300,
      timeoutMsg: `${MARKER}: ${key} did not become ${status} (${JSON.stringify(last)})`,
    },
  );
}

async function setRowChecked(key: string, checked: boolean): Promise<void> {
  if ((await readRowState(key))?.checked === String(checked)) return;
  await demoClick(rowSelector(key));
  await browser.waitUntil(async () => (await readRowState(key))?.checked === String(checked), {
    timeout: 10_000,
    timeoutMsg: `${MARKER}: ${key} checked state did not become ${checked}`,
  });
}

async function readText(selector: string): Promise<string> {
  return await browser.execute(
    (query) => document.querySelector(query)?.textContent?.trim() ?? "",
    selector,
  );
}

async function waitForText(selector: string, expected: string, timeout = 120_000): Promise<void> {
  await browser.waitUntil(async () => (await readText(selector)).includes(expected), {
    timeout,
    interval: 300,
    timeoutMsg: `${MARKER}: ${selector} did not show '${expected}' (currently '${await readText(selector)}')`,
  });
}

async function pushActiveCategory(): Promise<void> {
  await demoClick(tid("remote-sync-push"));
  await waitForText(tid("remote-sync-push"), "再次同步", 5 * 60_000);
}

async function readHint(key: string): Promise<string | null> {
  return await browser.execute(
    (hintId) => document.querySelector(`[data-testid="${hintId}"]`)?.textContent ?? null,
    `remote-sync-row-hint-${key}`,
  );
}

async function waitForHint(key: string, hint: string | null): Promise<void> {
  await browser.waitUntil(async () => (await readHint(key)) === hint, {
    timeout: 90_000,
    interval: 300,
    timeoutMsg: `${MARKER}: ${key} dependency hint did not become ${hint} (currently ${await readHint(key)})`,
  });
}

/** Radix menu requires pointerdown to be opened; only operates on currently visible triggers. */
async function openPointerMenu(trigger: string, menu = '[role="menu"]'): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (triggerQuery, menuQuery) => {
          if (document.querySelector(menuQuery)) return true;
          const element = Array.from(document.querySelectorAll<HTMLElement>(triggerQuery)).find(
            (item) => item.getClientRects().length > 0,
          );
          element?.dispatchEvent(
            new PointerEvent("pointerdown", {
              bubbles: true,
              cancelable: true,
              button: 0,
              pointerId: 1,
              pointerType: "mouse",
            }),
          );
          return false;
        },
        trigger,
        menu,
      ),
    {
      timeout: 15_000,
      interval: 400,
      timeoutMsg: `${MARKER}: Menu could not be opened: ${trigger}`,
    },
  );
}

async function readScopeKey(): Promise<string | null> {
  return await browser.execute((selector) => {
    const trigger = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
      (element) => element.getClientRects().length > 0,
    );
    return trigger?.dataset.pluginScopeKey ?? null;
  }, SCOPE_TRIGGER);
}

async function selectScopeKey(key: string): Promise<void> {
  await openPointerMenu(SCOPE_TRIGGER, '[role="menuitemradio"]');
  await demoClick(`[role="menuitemradio"][data-plugin-scope-key="${key}"]`);
  await browser.waitUntil(async () => (await readScopeKey()) === key, {
    timeout: 30_000,
    timeoutMsg: `${MARKER}: Scope did not switch to ${key}`,
  });
}

async function readActiveTab(): Promise<string | null> {
  return await browser.execute(
    () =>
      document
        .querySelector('[data-testid^="remote-sync-tab-"][aria-current="page"]')
        ?.getAttribute("data-testid")
        ?.replace("remote-sync-tab-", "") ?? null,
  );
}

async function waitForDialogTab(tab: string): Promise<void> {
  await browser.waitUntil(
    async () => (await isPresent(DIALOG)) && (await readActiveTab()) === tab,
    {
      timeout: 30_000,
      timeoutMsg: `${MARKER}: Data sync dialog did not jump to ${tab}`,
    },
  );
}

/** Retract the interface after the paragraph fails: close the menu and non-push pop-up windows. */
async function recover(): Promise<void> {
  await caption(null).catch(() => undefined);
  await clearSpotlight().catch(() => undefined);
  await browser.keys("Escape").catch(() => undefined);
  await browser.pause(300);
  if ((await isPresent(DIALOG)) && (await isPresent(DIALOG_CLOSE))) {
    await browser
      .execute((query) => document.querySelector<HTMLElement>(query)?.click(), DIALOG_CLOSE)
      .catch(() => undefined);
    await browser.pause(500);
  }
}

interface ChapterSpec {
  key: string;
  title: string;
  bullets: readonly string[];
  setup?: () => Promise<void>;
  run: () => Promise<void>;
  cleanup?: () => Promise<void>;
}

/** One video per chapter: complete the setup offline first, then start recording, chapter card → demonstration → stop; if it fails, it will only be recorded and the walkthrough will not be interrupted. */
async function chapter(spec: ChapterSpec): Promise<void> {
  try {
    await spec.setup?.();
    await startPart(spec.key, spec.title);
    await titleCard(spec.title, spec.bullets);
    await spec.run();
    await caption(null);
    await beat(900);
  } catch (error) {
    const detail = String(error instanceof Error ? error.message : error).slice(0, 400);
    failures.push(`${spec.title}：${detail}`);
    await browser
      .saveScreenshot(resolve(artifact, `FAILED-${spec.key}.png`))
      .catch(() => undefined);
    await recover();
  } finally {
    await caption(null).catch(() => undefined);
    await clearSpotlight().catch(() => undefined);
    await stopPart();
    await spec.cleanup?.().catch((error: unknown) => {
      failures.push(`${spec.title} (cleanup): ${String(error)}`);
    });
  }
}

// ----------Local and remote content ----------

function skillMarkdown(name: string, description: string, body: string): string {
  return `---\nname: ${name}\ndescription: ${description}\n---\n${body}\n`;
}

function agentMarkdown(name: string, extra: string[], body: string): string {
  return [
    "---",
    `name: ${name}`,
    `description: ${name} for the data sync demo`,
    ...extra,
    "---",
    body,
    "",
  ].join("\n");
}

function pluginManifest(name: string, version: string): string {
  return `${JSON.stringify({ name, version, description: `${name} for the data sync demo` }, null, 2)}\n`;
}

const STYLE_GUIDE = skillMarkdown(SKILL.synced, "Team style guide", "Follow the team style guide.");
const PLANNER = agentMarkdown(AGENT.synced, [], "Plan the work before writing code.");
const STANDUP = "---\ndescription: Summarize yesterday and today\n---\nWrite the standup notes.\n";
const SYNCED_HOOK = { matcher: "Edit", hooks: [{ type: "command", command: HOOK.synced }] };

async function writeText(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

async function readJson(path: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(path, "utf-8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Six categories of content on this machine: Each category has a "push" item, plus the control items required for "update/difference/synchronized/unsynchronized". */
async function writeLocalContent(home: string): Promise<void> {
  const pixcode = join(home, ".pixcode");
  const skills = join(pixcode, "skills");
  await writeText(
    join(skills, SKILL.push, "SKILL.md"),
    skillMarkdown(
      SKILL.push,
      "Review code with the team checklist",
      "Check tests, naming, errors.",
    ),
  );
  await writeText(
    join(home, ".agents", "skills", SKILL.agentsDir, "SKILL.md"),
    skillMarkdown(SKILL.agentsDir, "Skill from the ~/.agents compat directory", "Compat skill."),
  );
  await writeText(
    join(skills, SKILL.update, "SKILL.md"),
    skillMarkdown(SKILL.update, "API design rules", "Use nouns for resources. v1.2"),
  );
  await writeText(join(skills, SKILL.update, "_meta.json"), '{ "version": "1.2.0" }\n');
  await writeText(
    join(skills, SKILL.older, "SKILL.md"),
    skillMarkdown(SKILL.older, "Legacy migration tips", "Old tips."),
  );
  await writeText(join(skills, SKILL.older, "_meta.json"), '{ "version": "1.0.0" }\n');
  await writeText(
    join(skills, SKILL.differs, "SKILL.md"),
    skillMarkdown(SKILL.differs, "Release notes format", "Local release notes format."),
  );
  await writeText(join(skills, SKILL.synced, "SKILL.md"), STYLE_GUIDE);
  const blocked = join(skills, SKILL.blocked);
  await writeText(
    join(blocked, "SKILL.md"),
    skillMarkdown(SKILL.blocked, "Skill that links shared assets", "Uses linked assets."),
  );
  await symlink("SKILL.md", join(blocked, "linked.md"));

  await writeText(
    join(pixcode, "agents", `${AGENT.push}.md`),
    agentMarkdown(
      AGENT.push,
      ["tools: [Read, Grep, Glob]", `skills: [${SKILL.push}]`, `mcpServers: [${MCP.push}]`],
      "Review the change against the team checklist.",
    ),
  );
  await writeText(join(pixcode, "agents", `${AGENT.synced}.md`), PLANNER);

  await writeText(
    join(pixcode, "commands", "demo", "commit.md"),
    "---\ndescription: Write a commit message\n---\nWrite a commit message for the staged diff.\n",
  );
  await writeText(join(pixcode, "commands", "demo-standup.md"), STANDUP);
  await writeText(
    join(home, ".agents", "commands", "demo-review.md"),
    "---\ndescription: Review the diff (compat directory)\n---\nReview the diff.\n",
  );

  const pluginDirs: string[] = [];
  for (const [name, version] of [
    [PLUGIN.update, "1.1.0"],
    [PLUGIN.older, "1.0.0"],
  ] as const) {
    const dir = join(pixcode, "plugins", name);
    await writeText(join(dir, ".pixcode-plugin", "plugin.json"), pluginManifest(name, version));
    await writeText(join(dir, "README.md"), `${name} ${version}\n`);
    pluginDirs.push(dir);
  }

  const configPath = join(pixcode, "cli", "config.json");
  const config = await readJson(configPath);
  const plugins = (config.plugins ?? {}) as Record<string, unknown>;
  const mcp = (config.mcp ?? {}) as Record<string, unknown>;
  await writeText(
    configPath,
    `${JSON.stringify(
      {
        ...config,
        plugins: { ...plugins, dirs: [...((plugins.dirs as string[]) ?? []), ...pluginDirs] },
        mcp: {
          ...mcp,
          servers: {
            ...(mcp.servers as Record<string, unknown> | undefined),
            [MCP.push]: {
              command: "node",
              args: ["-e", "process.exit(0)", "search-server.js"],
              env: { SEARCH_API_KEY: "demo-search-key" },
            },
            [MCP.filesystem]: {
              command: "node",
              args: ["-e", "process.exit(0)", join(home, "projects")],
            },
            [MCP.differs]: { command: "node", args: ["-e", "process.exit(0)", "--local-docs"] },
          },
        },
        hooks: {
          enabled: true,
          events: {
            PostToolUse: [
              { matcher: "Bash", hooks: [{ type: "command", command: HOOK.push, timeout: 30 }] },
            ],
            PreToolUse: [
              SYNCED_HOOK,
              { matcher: "Write", hooks: [{ type: "command", command: HOOK.unchecked }] },
            ],
          },
        },
      },
      null,
      2,
    )}\n`,
  );
}

/** Existing content on the remote end: differences, synchronized and remote unique items; config.json is read and rewritten, and the fields written during connection are retained. */
async function seedRemote(container: string): Promise<void> {
  const write = (path: string, content: string) =>
    writeRemoteContainerFile(container, `${REMOTE_HOME}/${path}`, content);
  await write(
    `.pixcode/skills/${SKILL.update}/SKILL.md`,
    skillMarkdown(SKILL.update, "API design rules", "Use nouns for resources. v1.1"),
  );
  await write(`.pixcode/skills/${SKILL.update}/_meta.json`, '{ "version": "1.1.0" }\n');
  await write(
    `.pixcode/skills/${SKILL.older}/SKILL.md`,
    skillMarkdown(SKILL.older, "Legacy migration tips", "Newer tips on the remote."),
  );
  await write(`.pixcode/skills/${SKILL.older}/_meta.json`, '{ "version": "2.0.0" }\n');
  await write(
    `.pixcode/skills/${SKILL.differs}/SKILL.md`,
    skillMarkdown(SKILL.differs, "Release notes format", "Remote release notes format."),
  );
  await write(`.pixcode/skills/${SKILL.synced}/SKILL.md`, STYLE_GUIDE);
  await write(
    `.pixcode/skills/${SKILL.remoteOnly}/SKILL.md`,
    skillMarkdown(SKILL.remoteOnly, "Notes that only exist on the remote", "Remote only."),
  );
  await write(`.pixcode/agents/${AGENT.synced}.md`, PLANNER);
  await write(".pixcode/commands/demo-standup.md", STANDUP);
  const remotePluginDirs: string[] = [];
  for (const [name, version] of [
    [PLUGIN.update, "1.0.0"],
    [PLUGIN.older, "2.0.0"],
  ] as const) {
    await write(
      `.pixcode/plugins/${name}/.pixcode-plugin/plugin.json`,
      pluginManifest(name, version),
    );
    await write(`.pixcode/plugins/${name}/README.md`, `${name} ${version}\n`);
    await write(`.pixcode/plugins/${name}/data/state.json`, '{ "remote": true }\n');
    remotePluginDirs.push(`${REMOTE_HOME}/.pixcode/plugins/${name}`);
  }
  const config = (await remoteContainerPathExists(container, REMOTE_CLI_CONFIG))
    ? (JSON.parse(await readRemoteContainerFile(container, REMOTE_CLI_CONFIG)) as Record<
        string,
        unknown
      >)
    : {};
  const plugins = (config.plugins ?? {}) as Record<string, unknown>;
  const mcp = (config.mcp ?? {}) as Record<string, unknown>;
  await writeRemoteContainerFile(
    container,
    REMOTE_CLI_CONFIG,
    `${JSON.stringify(
      {
        ...config,
        plugins: {
          ...plugins,
          dirs: [...((plugins.dirs as string[]) ?? []), ...remotePluginDirs],
        },
        mcp: {
          ...mcp,
          servers: {
            ...(mcp.servers as Record<string, unknown> | undefined),
            [MCP.filesystem]: {
              command: "node",
              args: ["-e", "process.exit(0)", `${REMOTE_HOME}/projects`],
            },
            [MCP.differs]: { command: "node", args: ["-e", "process.exit(0)", "--remote-docs"] },
            "remote-only-mcp": { command: "node", args: ["-e", "process.exit(0)"] },
          },
        },
        hooks: {
          enabled: true,
          events: {
            PreToolUse: [SYNCED_HOOK],
            PostToolUse: [
              { matcher: "Edit", hooks: [{ type: "command", command: HOOK.remoteOnly }] },
            ],
          },
        },
      },
      null,
      2,
    )}\n`,
  );
}

// ---------- Splicing ----------

async function probeDuration(path: string): Promise<number | undefined> {
  try {
    const { stdout } = await run(FFPROBE, [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      path,
    ]);
    const value = Number.parseFloat(stdout.trim());
    return Number.isFinite(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function formatTimestamp(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

/** Each segment is scaled to the same canvas and then spliced ​​into H.264 mp4, and the chapter time points are written according to the length of the segment. */
async function assembleDemoVideo(): Promise<{ video?: string; error?: string }> {
  const usable = clips.filter((clip) => !clip.error);
  if (usable.length === 0) return { error: "No usable video clips" };
  for (const clip of usable) clip.durationSec = await probeDuration(resolve(artifact, clip.file));
  const output = resolve(artifact, "data-sync-demo.mp4");
  const args = ["-y", "-loglevel", "error"];
  for (const clip of usable) args.push("-i", resolve(artifact, clip.file));
  const { width, height } = WINDOW;
  const filters = usable.map(
    (_, index) =>
      `[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x18181b,setsar=1,fps=10[v${index}]`,
  );
  const concat = `${usable.map((_, index) => `[v${index}]`).join("")}concat=n=${usable.length}:v=1:a=0[out]`;
  args.push(
    "-filter_complex",
    [...filters, concat].join(";"),
    "-map",
    "[out]",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "20",
    "-preset",
    "medium",
    "-movflags",
    "+faststart",
    output,
  );
  try {
    await run(FFMPEG, args, { maxBuffer: 16 * 1024 * 1024, timeout: 15 * 60_000 });
  } catch (error) {
    return { error: String(error instanceof Error ? error.message : error).slice(0, 400) };
  }
  let offset = 0;
  let previous = "";
  const lines: string[] = [];
  for (const clip of usable) {
    if (clip.title !== previous) lines.push(`${formatTimestamp(offset)} ${clip.title}`);
    previous = clip.title;
    offset += clip.durationSec ?? 0;
  }
  await writeFile(resolve(artifact, "chapters.txt"), `${lines.join("\n")}\n`);
  return { video: output };
}

describe(`${MARKER}: Data sync feature demo walkthrough`, () => {
  let container = "";
  let offlineTarget: { host: string; port: number } | null = null;
  let providerDirLocked = false;

  after(async () => {
    if (offlineTarget)
      await bringRemoteDeviceOnline(container, offlineTarget).catch(() => undefined);
    if (providerDirLocked)
      await chmodRemoteContainerPath(container, "u+w", `${REMOTE_HOME}/.pixcode/v2`).catch(
        () => undefined,
      );
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-DEMO demonstrates all functions of data synchronization in user order and records video", async function () {
    this.timeout(90 * 60_000);
    await mkdir(artifact, { recursive: true });
    const config = readSSHRuntimeConfig(MARKER);
    container = readRemoteDockerContainer(MARKER);
    const workspacePath = config.workspacePaths[0]!;
    const { homeDir } = getE2EAppDataPaths();

    // ---------- Offline preparation: native content, marketplace plug-ins, model providers ----------
    await writeLocalContent(homeDir);
    await prepareSSHConnectionPage(MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    await setWindowWidth(WINDOW.width);
    await setLocaleAndTheme("zh-CN", "light");
    const fixture = await createPluginLifecycleFixture("1.0.0");
    await addMarketplaceSourceThroughAgent(fixture.marketplaceRoot);
    await installMarketplacePluginThroughAgent(
      PLUGIN_LIFECYCLE_NAME,
      PLUGIN_LIFECYCLE_MARKETPLACE_ID,
    );
    await openSettingsSection("modelProvider");
    await createAndConfigurePersonalProvider(PROVIDER);
    await leaveSettings();
    await parkPointer();

    await chapter({
      key: "intro",
      title: "PixCode Data Sync - Feature Demo",
      bullets: [
        "Push local user-level configuration to remote devices (SSH / WSL / Docker)",
        "Six categories: subagents, plugins, MCP servers, skills, commands, and hooks; model providers are read-only",
        "Pushing never deletes remote-only entries; items that are newer on the remote or differ in content are unchecked by default",
        "The remote in this demo is a Linux device simulated by a local Docker container",
      ],
      run: async () => {
        await beat(1_200);
      },
    });

    await chapter({
      key: "entry",
      title: "1. Entry: Settings > Data & Stats > Data Sync",
      bullets: [
        "When no remote device exists, an empty state and a Connect remote device action are shown",
        "The Migrate action opens the first migration-wizard step, Session",
        "The settings sidebar no longer has a separate Onboarding entry",
      ],
      run: async () => {
        await caption("Enter from Settings");
        await openSettingsSection("dataSync");
        await waitForTestIdByDom("remote-sync-empty", { timeout: 30_000 });
        await point(
          tid(testId(TID_SETTINGS_SECTION_NAV, "dataSync")),
          "Data Sync is added under the Data & Stats group; the sidebar no longer has a separate Onboarding entry",
        );
        await point(
          tid("remote-sync-empty"),
          "No remote devices yet: an empty state and a Connect remote device button are shown",
          {
            ms: LONG_BEAT_MS,
          },
        );
        await caption("Migrate in the top-right corner: import local data from other AI tools");
        await demoClick(tid("remote-sync-migrate"));
        await waitForTestIdByDom("onboarding-migration-dialog", { timeout: 30_000 });
        await say(
          "It opens the first wizard step, Session, without a welcome page; Cancel is in the bottom-left corner",
          LONG_BEAT_MS,
        );
        await demoClick(tid("onboarding-wizard-cancel"));
        await browser.waitUntil(
          async () => !(await isPresent(tid("onboarding-migration-dialog"))),
          {
            timeout: 15_000,
            timeoutMsg: `${MARKER}: Migration wizard did not close`,
          },
        );
        await say("Cancel closes the wizard and returns to the Data Sync page");
      },
    });

    // ---------- Offline preparation: Connect the device and open the remote project, preset the remote content ----------
    await leaveSettings();
    const remoteTab = await connectSSHWorkspace({ caseMarker: MARKER, config, workspacePath });
    const sourceServerId =
      parseRemoteWorkspaceIdentity(remoteTab.workspaceIdentity ?? "")?.sourceServerId ?? "";
    expect(sourceServerId).toBeTruthy();
    await seedRemote(container);
    await parkPointer();

    await chapter({
      key: "devices",
      title: "2. Device list and sync dialog",
      bullets: [
        "Device row: status dot, name, transport, target address, and last sync status",
        "Dialog: target device at the top, category navigation on the left, and a fixed action bar at the bottom",
        "Overview: local and remote counts per category, plus the number of changes or an In-sync state",
      ],
      run: async () => {
        await caption(
          "After connecting a remote device and opening a project, return to Settings > Data Sync",
        );
        await openDataSyncPage();
        await waitForDevice(
          (row) => row.action === "同步配置",
          "Device row has no 'Sync config' button",
        );
        await point(
          tid("remote-sync-device-list"),
          "Device row: green status dot, name, transport, and target address; it has never synced, so it shows Not synced",
          { ms: LONG_BEAT_MS },
        );
        await caption("Click Sync config to open that device's data sync dialog");
        await demoClick(tid("remote-sync-device-action"));
        await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
        await say(
          "The overview appears first; categories load independently and appear as soon as each is computed",
        );
        await waitForOverviewLoaded();
        await point(
          tid("remote-sync-dialog-device"),
          "The top shows the push target: status dot, device name, and target address",
        );
        await point(
          tid("remote-sync-overview-table"),
          "Overview: local and remote counts per category, plus the number of changes or an In-sync state",
          { ms: LONG_BEAT_MS },
        );
        await point(
          tid("remote-sync-overview-providers"),
          "Model providers are a read-only category: checkboxes are disabled and are not part of Push all",
        );
        await say(
          "Clicking a row's checkbox only changes its selection; clicking the row itself opens the category",
        );
      },
    });

    await chapter({
      key: "subagents",
      title: "3. Subagents: push original files and flag missing dependencies",
      bullets: [
        "Match by name and push the original file: model, tools, skills, and other fields are preserved as-is",
        "When a referenced MCP or skill does not exist on the remote, the row flags the missing item",
        "The hint does not affect selection or pushing; you decide whether to push dependencies too",
      ],
      run: async () => {
        await demoClick(tid("remote-sync-overview-subagents"));
        await waitForRow(AGENT.push, "push");
        await waitForHint(AGENT.push, DEPENDENCY_HINT_BOTH);
        await point(
          rowSelector(AGENT.push),
          "Subagent only on the local machine: green Push, checked by default",
        );
        await point(
          tid(`remote-sync-row-hint-${AGENT.push}`),
          "Its referenced MCP demo-search and skill demo-code-review are both missing on the remote: the row flags the missing items",
          { ms: LONG_BEAT_MS },
        );
        await point(
          rowSelector(AGENT.synced),
          "Content is identical on both sides: gray Synced, not selectable",
        );
      },
    });

    await chapter({
      key: "skills",
      title: "4. Skills: item state, selection, and push",
      bullets: [
        "Push (green), Update (blue), Difference (yellow), Synced (gray), Cannot sync (reason shown)",
        "The list is ordered Push, Update, Difference, Synced",
        "The list refreshes after a push; only explicitly checked difference items overwrite the remote",
      ],
      run: async () => {
        await openTab("skills");
        await waitForRow(SKILL.push, "push");
        await waitForRow(SKILL.update, "update");
        await say(
          "The list is ordered Push, Update, Difference, Synced, with items needing action first",
        );
        await point(rowSelector(SKILL.push), "Green Push: local only and checked by default");
        await point(
          rowSelector(SKILL.agentsDir),
          "Skills in the compatible ~/.agents/skills directory are also synced and written to the remote ~/.pixcode/skills",
        );
        await point(
          rowSelector(SKILL.update),
          "Blue Update: the local version is newer (1.1.0 to 1.2.0) and checked by default",
        );
        await point(
          rowSelector(SKILL.older),
          "Yellow Difference: the remote version is newer (the local version is older); unchecked by default so the remote is not downgraded accidentally",
        );
        await point(
          rowSelector(SKILL.differs),
          "Yellow Difference: no version number and content differs; unchecked by default",
        );
        await point(
          rowSelector(SKILL.synced),
          "Gray Synced: identical on both sides and not selectable",
        );
        await point(
          rowSelector(SKILL.blocked),
          "Items that cannot sync are not selectable and show the reason (here the directory contains a symlink)",
        );
        await say(
          "Remote-only skills (remote-only-notes) do not appear in the list, and pushing never deletes them",
        );
        await point(
          tid("remote-sync-selection-summary"),
          "The bottom shows how many items will be synced",
        );
        await caption("Select all also selects yellow difference items");
        await demoClick(tid("remote-sync-select-all"));
        await beat();
        await caption("Clear selection: it shows No items selected and disables the push button");
        await demoClick(tid("remote-sync-clear"));
        await beat(LONG_BEAT_MS);
        await caption("Check items individually: select only the default items");
        for (const key of [SKILL.push, SKILL.agentsDir, SKILL.update]) {
          await setRowChecked(key, true);
        }
        await beat(1_200);
        await caption(
          "Push skills: the button shows Syncing... and the dialog cannot close during the push",
        );
        await pushActiveCategory();
        await waitForRow(SKILL.push, "synced");
        await say(
          "After completion the button shows Sync again and the list refreshes automatically: pushed items become Synced, while unchecked difference items stay unchanged",
          LONG_BEAT_MS,
        );
        await caption(
          "Explicitly check the yellow difference item to overwrite the remote with local content",
        );
        await setRowChecked(SKILL.differs, true);
        await pushActiveCategory();
        await waitForRow(SKILL.differs, "synced");
        await point(rowSelector(SKILL.differs), "After the overwrite, the item becomes Synced");
        await caption("Back to subagents: the missing-dependency hint updates with both lists");
        await openTab("subagents");
        await waitForHint(AGENT.push, DEPENDENCY_HINT_MCP);
        await point(
          tid(`remote-sync-row-hint-${AGENT.push}`),
          "The skill demo-code-review has been pushed to the remote, so the hint now only mentions the missing MCP",
          { ms: LONG_BEAT_MS },
        );
      },
    });

    await chapter({
      key: "categories",
      title: "5. Plugins, MCP servers, commands, and hooks",
      bullets: [
        "Plugins: inline plugins are compared by version; marketplace plugins are reinstalled on the remote from the same source",
        "MCP: local home paths for filesystem servers are rewritten to the remote home",
        "Commands: matched by relative path, including the compatible ~/.agents/commands directory",
        "Hooks: each definition gets its own row, and a push merges only the selected definitions",
      ],
      run: async () => {
        await openTab("plugins");
        await waitForRow(`${PLUGIN.update}@inline`, "update");
        await point(
          rowSelector(`${PLUGIN.update}@inline`),
          "Inline plugin: 1.0.0 to 1.1.0, blue Update; the data/ runtime data in the remote plugin directory is preserved",
        );
        await point(
          rowSelector(`${PLUGIN.older}@inline`),
          "The remote version is higher: yellow Difference and Local version is older",
        );
        await point(
          rowSelector(PLUGIN.marketplace),
          "Marketplace plugins are reinstalled on the remote from the same source during a push; local-directory sources are mirrored to the remote first",
          { ms: LONG_BEAT_MS },
        );
        await openTab("mcp", "Switch to MCP servers");
        await waitForRow(MCP.push, "push");
        await point(
          rowSelector(MCP.push),
          "MCP servers: command, arguments, and environment variables are synced as-is",
        );
        await point(
          rowSelector(MCP.filesystem),
          "Filesystem MCP: the local home path is rewritten to the remote home before comparison; both sides match and show Synced",
          { ms: LONG_BEAT_MS },
        );
        await point(
          rowSelector(MCP.differs),
          "A same-name MCP has different config on the remote: yellow Difference",
        );
        await openTab("commands", "Switch to Commands");
        await waitForRow(COMMAND.nested, "push");
        await point(
          rowSelector(COMMAND.nested),
          "Commands are matched by relative path and nested directory structure is preserved",
        );
        await point(
          rowSelector(COMMAND.agentsDir),
          "Commands in the compatible ~/.agents/commands directory are written to the remote ~/.pixcode/commands",
        );
        await openTab("hooks", "Switch to Hooks");
        await browser.waitUntil(async () => await spotlight(ANY_ROW, HOOK.push), {
          timeout: 60_000,
          timeoutMsg: `${MARKER}: Hooks category did not show local hooks`,
        });
        await clearSpotlight();
        await point(
          ANY_ROW,
          "Each hook definition gets its own row showing the event, matcher, and full command, so it is clear what will run on the remote",
          { match: HOOK.push, ms: LONG_BEAT_MS },
        );
        await point(ANY_ROW, "Definitions identical to the remote show Synced", {
          match: HOOK.synced,
        });
        await say(
          "A push merges only the selected definitions; other existing remote hooks (here one remote-only hook) stay unchanged",
        );
        await caption("Uncheck one of them");
        await demoClick(ANY_ROW, { match: HOOK.unchecked });
        await beat();
      },
    });

    await chapter({
      key: "push-all",
      title: "6. Push all",
      bullets: [
        "The overview checkbox has all, partial, and none states, synced with the category pages",
        "Push all only pushes categories that contain checked items",
        "During the push the button shows Syncing all...; afterwards it shows All synced",
      ],
      run: async () => {
        await openTab("overview");
        await waitForOverviewLoaded();
        await point(
          tid("remote-sync-overview-checkbox-hooks"),
          "One hook was just unchecked, so the overview checkbox shows Partial",
          { ms: LONG_BEAT_MS },
        );
        await caption("Click Push all to push checked items category by category");
        await demoClick(tid("remote-sync-push-all"));
        // Plug-ins are the second push category. It only takes a few seconds to install the marketplace plug-in remotely: switch to it immediately and you will see the "Stop" line.
        await openTab("plugins", "Switch to the Plugins category to watch push progress", 150);
        // Once the plug-in push has ended (the button changes to "Sync Again"), there is no need to wait for the "Stop" button to avoid an empty screen.
        let stoppable = false;
        await browser
          .waitUntil(
            async () => {
              stoppable = await spotlight('[data-testid^="remote-sync-row-stop-"]');
              return stoppable || (await readText(tid("remote-sync-push"))).includes("再次同步");
            },
            { timeout: 20_000, interval: 100 },
          )
          .catch(() => undefined);
        if (stoppable) {
          await say(
            "While a marketplace plugin is being added or installed on the remote, you can Stop it per row",
            LONG_BEAT_MS,
          );
          await clearSpotlight();
        }
        await openTab("overview", "Back to Overview", 300);
        if ((await readText(tid("remote-sync-push-all"))).includes("全部同步中")) {
          await point(
            tid("remote-sync-push-all"),
            "During Push all the button shows Syncing all... and the dialog cannot close",
          );
        }
        await offCamera(() => waitForText(tid("remote-sync-push-all"), "已全部同步", 10 * 60_000));
        await waitForOverviewLoaded();
        await say(
          "After completion it shows All synced: processed categories become In sync, while unchecked difference items remain",
          LONG_BEAT_MS,
        );
        await caption(
          "Back to subagents: all dependencies now exist on the remote, so the missing-dependency hint is gone",
        );
        await openTab("subagents");
        await waitForHint(AGENT.push, null);
        await point(
          rowSelector(AGENT.push),
          "The subagent is synced and has no missing-dependency hint",
        );
      },
    });

    await chapter({
      key: "conflict",
      title: "7. Conflict protection and device sync status",
      bullets: [
        "If the remote changes after the list loads, the push does not overwrite it and reports Remote changed; refresh and retry",
        "When some items fail, each failed row shows the reason and the bottom summarizes the failure count",
        "The device row shows Last sync failed and Retry; after success it shows Synced today at HH:MM",
      ],
      setup: async () => {
        await writeText(
          join(homeDir, ".pixcode", "skills", SKILL.conflict, "SKILL.md"),
          skillMarkdown(SKILL.conflict, "Skill created on this machine", "Local version."),
        );
        await closeDataSyncDialog();
        await demoClick(tid("remote-sync-device-action"));
        await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
        await openTab("skills");
        await waitForRow(SKILL.conflict, "push");
      },
      run: async () => {
        await point(
          rowSelector(SKILL.conflict),
          "A skill named demo-conflict was created locally; the list shows Push",
        );
        await caption(
          "After the list loaded, a same-name skill was also written elsewhere on the remote",
        );
        await writeRemoteContainerFile(
          container,
          `${REMOTE_HOME}/.pixcode/skills/${SKILL.conflict}/SKILL.md`,
          skillMarkdown(SKILL.conflict, "Skill created on the remote", "Remote version."),
        );
        await beat();
        await caption("Push the skill");
        await demoClick(tid("remote-sync-push"));
        await waitForText(tid(`remote-sync-row-error-${SKILL.conflict}`), "远端已变化", 120_000);
        await point(
          rowSelector(SKILL.conflict),
          "The remote baseline is validated before pushing: if the remote changed, nothing is overwritten and the row reports Remote changed; refresh and retry",
          { ms: LONG_BEAT_MS },
        );
        await point(tid("remote-sync-failure-summary"), "The bottom summarizes the failure count");
        await openTab("overview");
        await closeDataSyncDialog();
        await waitForDevice(
          (row) => row.status === "上次同步失败",
          "Device row did not show the sync failure",
        );
        await point(
          tid("remote-sync-device-list"),
          "The device row shows a red dot and Last sync failed, and the button becomes Retry",
          { ms: LONG_BEAT_MS },
        );
        await caption("Click Retry to reopen that device's sync dialog");
        await demoClick(tid("remote-sync-device-action"));
        await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
        await openTab("skills");
        await waitForRow(SKILL.conflict, "difference");
        await point(
          rowSelector(SKILL.conflict),
          "After reloading, it compares against the latest remote: the item becomes yellow Difference and is unchecked by default",
        );
        await caption("Confirm overwriting with local content: check it, then push");
        await setRowChecked(SKILL.conflict, true);
        await pushActiveCategory();
        await waitForRow(SKILL.conflict, "synced");
        await openTab("overview");
        await closeDataSyncDialog();
        await waitForDevice(
          (row) => row.status.includes("已同步"),
          "Device row did not show the sync time",
        );
        await point(
          tid("remote-sync-device-list"),
          "Sync succeeded: the device row shows Synced today at HH:MM",
          {
            ms: LONG_BEAT_MS,
          },
        );
      },
    });

    await chapter({
      key: "providers",
      title: "8. Model providers: read-only, automatic sync failure, and retry",
      bullets: [
        "Lists local model providers and shows only a masked API Key",
        "Shows the time and result of the last automatic sync; on failure it shows the reason and Retry",
        "Not included in selection or Push all; model configuration is always provisioned as a whole from the local machine",
      ],
      setup: async () => {
        // The remote model configuration directory is read-only: automatic delivery fails after a new provider is added to the local machine (the same fault injection as DSYNC-13).
        await chmodRemoteContainerPath(container, "a-w", `${REMOTE_HOME}/.pixcode/v2`);
        providerDirLocked = true;
        await openSettingsSection("modelProvider");
        await createAndConfigurePersonalProvider(SECOND_PROVIDER);
        await openDataSyncPage();
        await parkPointer();
      },
      run: async () => {
        await caption(
          "A model provider was just added locally, but writing it to the remote during automatic provisioning failed",
        );
        await demoClick(tid("remote-sync-device-action"));
        await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
        await point(
          tid("remote-sync-overview-providers"),
          "The Model providers row in the overview shows Sync failed",
        );
        await openTab("providers");
        await browser.waitUntil(
          async () =>
            (await browser.execute(
              () =>
                document.querySelector<HTMLElement>('[data-testid="remote-sync-providers-status"]')
                  ?.dataset.provisioningState ?? null,
            )) === "failed",
          {
            timeout: 120_000,
            interval: 500,
            timeoutMsg: `${MARKER}: Model providers did not show the failure`,
          },
        );
        await point(
          tid("remote-sync-resource-list"),
          "Read-only list: local model providers and addresses, with only a masked API Key",
          { ms: LONG_BEAT_MS },
        );
        await point(
          tid("remote-sync-providers-status"),
          "Shows the last automatic sync time and failure reason, with a Retry action",
          { ms: LONG_BEAT_MS },
        );
        await chmodRemoteContainerPath(container, "u+w", `${REMOTE_HOME}/.pixcode/v2`);
        providerDirLocked = false;
        await caption("After the remote becomes writable again, click Retry");
        await demoClick(tid("remote-sync-providers-retry"));
        await browser.waitUntil(
          async () =>
            (await browser.execute(
              () =>
                document.querySelector<HTMLElement>('[data-testid="remote-sync-providers-status"]')
                  ?.dataset.provisioningState ?? null,
            )) === "success",
          {
            timeout: 120_000,
            interval: 500,
            timeoutMsg: `${MARKER}: Success was not shown after retry`,
          },
        );
        await point(
          tid("remote-sync-providers-status"),
          "Retry succeeded: it shows Auto-synced at HH:MM",
          {
            ms: LONG_BEAT_MS,
          },
        );
      },
      cleanup: async () => {
        if (providerDirLocked) {
          await chmodRemoteContainerPath(container, "u+w", `${REMOTE_HOME}/.pixcode/v2`);
          providerDirLocked = false;
        }
      },
    });

    await chapter({
      key: "runtime",
      title: "9. Pushed content is immediately available in remote projects",
      bullets: [
        "Skills, subagents, commands, MCP, and plugins on the remote refresh automatically after a push",
        "No need to reopen the remote project",
      ],
      setup: async () => {
        await closeDataSyncDialog();
        await leaveSettings();
        await parkPointer();
      },
      run: async () => {
        await caption("Return to the remote project and type / in the input box");
        for (const value of ["/", "/d", "/de", "/dem", "/demo"]) {
          await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, value, { timeout: 30_000 });
          await browser.pause(220);
        }
        await browser.waitUntil(
          async () => (await readText(tid(TID_PROMPT_SUGGESTION_PANEL))).includes(COMMAND.nested),
          {
            timeout: 60_000,
            interval: 500,
            timeoutMsg: `${MARKER}: Slash suggestions did not include the pushed command`,
          },
        );
        await point(
          tid(TID_PROMPT_SUGGESTION_PANEL),
          "The just-pushed commands (including nested /demo/commit and compatible-directory /demo-review) appear immediately in slash suggestions",
          { ms: LONG_BEAT_MS + 600 },
        );
        await caption("Scroll down: the pushed skills ($demo-...) and subagent are there too");
        // The suggestion list is a virtual list, and only visible rows are rendered: text is accumulated while scrolling, and then it is judged whether skills and sub-agents appear.
        let seen = "";
        for (let step = 0; step < 30; step += 1) {
          const result = await browser.execute((panelId) => {
            const list = document.querySelector<HTMLElement>(
              `[data-testid="${panelId}"] [role="listbox"]`,
            );
            if (!list) return null;
            const atEnd = list.scrollTop + list.clientHeight >= list.scrollHeight - 2;
            const text = list.textContent ?? "";
            list.scrollBy({ top: 96, behavior: "smooth" });
            return { atEnd, text };
          }, TID_PROMPT_SUGGESTION_PANEL);
          if (!result) break;
          seen += result.text;
          if (result.atEnd) break;
          await browser.pause(activeRecording ? 650 : 150);
        }
        expect(seen).toContain(SKILL.push);
        expect(seen).toContain(AGENT.push);
        await beat(LONG_BEAT_MS);
        await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "");
      },
    });

    await chapter({
      key: "legacy-entries",
      title: "10. Legacy sync entries all open the data sync dialog",
      bullets: [
        "Sync entries in the sidebar's remote project menu, the skills / MCP / plugins settings pages, and the header more menu",
        "All open the same data sync dialog and jump to the corresponding device and category",
      ],
      run: async () => {
        await caption("The More menu of the remote project in the sidebar");
        await hoverProjectRow(workspacePath);
        await openPointerMenu(
          `${projectSectionSelector(workspacePath)} [data-testid="${TID_VIRTUAL_PROJECT_MENU}"]`,
        );
        await caption("Sync plugins");
        await demoClick(tid(virtualProjectActionTestId("sync-plugins-0")));
        await waitForDialogTab("plugins");
        await parkPointer();
        await point(
          DIALOG,
          "The same data sync dialog opens, directly on that device's Plugins category",
          {
            ms: LONG_BEAT_MS,
          },
        );
        await demoClick(DIALOG_CLOSE);
        await caption("The Sync button on the skills settings page");
        await openSettingsSection("skill");
        await demoClick(tid("data-sync-entry-skills"));
        await waitForDialogTab("skills");
        await point(DIALOG, "It opens the same data sync dialog on the Skills category", {
          ms: LONG_BEAT_MS,
        });
        await demoClick(DIALOG_CLOSE);
      },
    });

    await chapter({
      key: "scope-menu",
      title: "11. Settings-page Scope menu groups by device",
      bullets: [
        "Local machine contains its user and local projects; each online remote device contains its user and that device's projects",
        "The trigger shows Device - User or Device - Project",
        "You can edit the remote ~/.pixcode directly without opening the remote project; plugins, MCP, skills, subagents, commands, and hooks follow the same rule",
      ],
      setup: async () => {
        await openSettingsSection("skill");
      },
      run: async () => {
        const remoteUserKey = `source-user:${sourceServerId}`;
        await browser.waitUntil(async () => (await readScopeKey()) === remoteUserKey, {
          timeout: 60_000,
          timeoutMsg: `${MARKER}: Skills page did not default to the remote device's 'User'`,
        });
        await point(
          SCOPE_TRIGGER,
          "The current workspace is on a remote device: it defaults to that device's User and the trigger shows Device - User",
          { ms: LONG_BEAT_MS },
        );
        await caption(
          "The menu is grouped by device: Local machine contains its user and local projects; a remote device contains its user and that device's projects",
        );
        await openPointerMenu(SCOPE_TRIGGER, '[role="menuitemradio"]');
        await beat(LONG_BEAT_MS + 800);
        await browser.keys("Escape");
        await point(
          "*",
          "This list is the remote ~/.pixcode/skills: the remote-only remote-only-notes is still there, and pushing never deletes remote entries",
          { match: SKILL.remoteOnly, ms: LONG_BEAT_MS },
        );
        await caption("Switch to Local machine - User");
        await selectScopeKey("user");
        await say(
          "Switch the device to edit on the same page: the list now shows local skills",
          LONG_BEAT_MS,
        );
        await caption("The MCP page follows the same rule");
        await openSettingsSection("mcp");
        await point(
          SCOPE_TRIGGER,
          "The MCP page is also grouped by device and defaults to the User of the device hosting the current workspace",
        );
      },
    });

    await chapter({
      key: "theme-locale",
      title: "12. Dark theme and English UI",
      bullets: [
        "All status labels are legible in light and dark themes",
        "All copy has an English translation",
      ],
      setup: async () => {
        await openDataSyncDialog();
        await openTab("plugins");
        await waitForRow(`${PLUGIN.older}@inline`, "difference");
      },
      run: async () => {
        await setLocaleAndTheme("zh-CN", "dark");
        await say(
          "Dark theme: Push, Update, Difference, and Synced labels are all legible",
          LONG_BEAT_MS,
        );
        await openTab("skills");
        await beat();
        await setLocaleAndTheme("en-US", "dark");
        await say("English UI", LONG_BEAT_MS);
        await openTab("overview");
        await beat();
        await setLocaleAndTheme("en-US", "light");
        await say("English · light theme", BEAT_MS);
      },
      cleanup: async () => {
        await setLocaleAndTheme("zh-CN", "light");
        await closeDataSyncDialog();
      },
    });

    await chapter({
      key: "narrow",
      title: "13. Narrow window",
      bullets: ["Category navigation becomes horizontally scrollable tabs at the top"],
      setup: async () => {
        await setWindowWidth(NARROW_WIDTH);
        await demoClick(tid("remote-sync-device-action"));
        await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
      },
      run: async () => {
        await point(
          tid("remote-sync-sidebar-frame"),
          "Narrow window: category navigation becomes top tabs",
          {
            ms: LONG_BEAT_MS,
          },
        );
        await browser.execute(() =>
          document
            .querySelector('[data-testid="remote-sync-sidebar-frame"] nav')
            ?.scrollTo({ left: 600, behavior: "smooth" }),
        );
        await say("It scrolls horizontally");
        await openTab("hooks");
        await beat();
      },
      cleanup: async () => {
        await closeDataSyncDialog();
        await setWindowWidth(WINDOW.width);
      },
    });

    await chapter({
      key: "offline",
      title: "14. Device offline and recovery",
      bullets: [
        "When the device disconnects, the dialog shows offline and disables all actions",
        "After the remote recovers, open remote projects reconnect automatically",
        "When the device comes back online, the dialog reloads the list automatically",
      ],
      setup: async () => {
        await openDataSyncDialog();
        await waitForOverviewLoaded();
      },
      run: async () => {
        await caption(
          "The remote device disconnects while the dialog is open (the remote container is stopped here)",
        );
        offlineTarget = { host: config.host, port: config.port };
        await takeRemoteDeviceOffline(container);
        await offCamera(() =>
          browser.waitUntil(async () => await isPresent(tid("remote-sync-offline")), {
            timeout: 5 * 60_000,
            interval: 500,
            timeoutMsg: `${MARKER}: Dialog did not show offline after the device disconnected`,
          }),
        );
        await point(
          tid("remote-sync-offline"),
          "The dialog shows Device offline; actions disabled, and the top status dot becomes hollow",
          { ms: LONG_BEAT_MS },
        );
        await point(tid("remote-sync-push-all"), "Push all and other actions are all disabled");
        await caption("Remote recovery: open remote projects reconnect automatically");
        await bringRemoteDeviceOnline(container, offlineTarget);
        offlineTarget = null;
        await beat(1_200);
        await offCamera(async () => {
          await browser.waitUntil(async () => !(await isPresent(tid("remote-sync-offline"))), {
            timeout: 5 * 60_000,
            interval: 500,
            timeoutMsg: `${MARKER}: Dialog still showed offline after the device recovered`,
          });
          await waitForOverviewLoaded();
        });
        await point(
          tid("remote-sync-overview-table"),
          "Device back online: the offline notice disappears and the dialog reloads the list from the latest remote state",
          { ms: LONG_BEAT_MS },
        );
        await closeDataSyncDialog();
        await waitForDevice(
          (row) => row.action === "同步配置",
          "Device row did not return to 'Sync config'",
        );
        await point(
          tid("remote-sync-device-list"),
          "The device row returns to a green status dot and Sync config",
          {
            ms: LONG_BEAT_MS,
          },
        );
      },
      cleanup: async () => {
        if (offlineTarget) {
          await bringRemoteDeviceOnline(container, offlineTarget);
          offlineTarget = null;
        }
        await closeDataSyncDialog().catch(() => undefined);
      },
    });

    await chapter({
      key: "outro",
      title: "Demo complete",
      bullets: [
        "Data Sync page: device list, sync status, and migration entry",
        "Sync dialog: overview, six push categories, read-only model providers, conflict protection, and offline protection",
        "Legacy entries all open the same dialog; the Scope menu is grouped by device",
      ],
      run: async () => {
        await beat(1_000);
      },
    });

    const assembled = await assembleDemoVideo();
    await writeFile(
      resolve(artifact, "index.json"),
      JSON.stringify(
        { marker: MARKER, capturedAt: new Date().toISOString(), assembled, clips, failures },
        null,
        2,
      ),
    );
    expect(assembled.error).toBeUndefined();
    expect(clips.filter((clip) => clip.error).map((clip) => clip.file)).toEqual([]);
    // If a chapter fails, you can continue to record subsequent chapters, but unfinished demonstrations cannot be summarized as PASS.
    expect(failures).toEqual([]);
  });
});
