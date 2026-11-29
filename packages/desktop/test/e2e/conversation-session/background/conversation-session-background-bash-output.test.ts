import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";
import { countUpstreamRequests } from "#e2e/helpers/conversation-session-network";
import {
  getV4PaneSnapshot,
  getV4ConfigProjection,
  openV4ComposerRunningBackgroundWorks,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  switchV4Mode,
  waitForV4AssistantMessageContaining,
  setV4ElectronWindowSize,
} from "#e2e/helpers/v4-conversation";

import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  activateResourceManagerTab,
  closeResourceManagerWindow,
  isMainRendererUrl,
  isResourceManagerUrl,
  openResourceManager,
  readResourceUsageSnapshot,
  switchToElectronRendererTarget,
  waitForResourceManagerReady,
} from "#e2e/helpers/resource-manager";

// The CJK path and output markers below exercise non-ASCII handling; keep them byte-identical.
const ROOT = resolveE2ERuntimePath("background-bash-output", "中文 空格");
const names: string[] = [];
const outputFiles = new Set<string>();
const details = () =>
  $('[role="tabpanel"][data-state="active"] [data-testid="background-bash-details"]');
const body = () =>
  $('[role="tabpanel"][data-state="active"] [data-testid="background-bash-output"]');
async function release(name: string, phase: number) {
  await writeFile(join(ROOT, `${name}.${phase}.release`), "go");
}
async function text() {
  return body().getText();
}
async function contains(value: string) {
  await browser.waitUntil(async () => (await text()).includes(value), {
    timeout: 15000,
    timeoutMsg: `background details are missing ${value}`,
  });
}
async function openRow() {
  await openV4ComposerRunningBackgroundWorks(30000);
  const row = await $('[data-testid="background-bash-open"]');
  await row.waitForClickable();
  await row.click();
  await details().waitForDisplayed();
}
async function launch(name: string) {
  names.push(name);
  // Merge adaptation: Global new tasks fall into the independent chat directory, and Bash fixtures must be initiated from PixCodeProject.
  await startDraftFromProject(DEFAULT_WORKSPACE);

  // Restore build with new draft of project; explicitly select yolo to avoid treating old copy as selected in mode switching animation.
  await switchV4Mode("yolo");
  await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
    timeout: 15000,
    timeoutMsg: "project draft did not apply yolo mode",
  });
  await sendV4Prompt(`E2E_BGV_${name}: Run the exact background Bash fixture.`);
  await waitForV4AssistantMessageContaining(`E2E_BGV_${name}_DONE`, 60000);
  const sessionId = (await getV4PaneSnapshot()).sessionId!;
  await openRow();
  // The file entry uses the canonical path returned at runtime; the temporary output root is no longer fixed under HOME.
  const file = $('[role="tabpanel"][data-state="active"] [data-testid="background-bash-file"]');
  await file.waitForDisplayed();
  const outputPath = await file.getAttribute("title");
  if (!outputPath) throw new Error("background details did not return the actual output file path");
  outputFiles.add(outputPath);
  await contains(`${name}_STDERR_中文`);
  return { sessionId, outputPath };
}
async function terminal() {
  await browser.waitUntil(async () => (await details().getAttribute("data-status")) !== "running", {
    timeout: 15000,
  });
}
async function expectStatusBarAlignment() {
  const gaps = await browser.execute(() => {
    const pane = document.querySelector('[role="tabpanel"][data-state="active"]')!;
    const bar = pane.querySelector('[data-testid="background-bash-statusbar"]')!;
    const file = pane.querySelector('[data-testid="background-bash-file"]')!;
    const running = pane.querySelector('[data-testid="background-bash-running"]');
    const style = getComputedStyle(bar);
    return {
      right:
        bar.getBoundingClientRect().right -
        Number.parseFloat(style.paddingRight) -
        file.getBoundingClientRect().right,
      left: running
        ? running.getBoundingClientRect().left -
          bar.getBoundingClientRect().left -
          Number.parseFloat(style.paddingLeft)
        : 0,
      sameColor: !running || getComputedStyle(file).color === getComputedStyle(running).color,
    };
  });
  expect(Math.abs(gaps.right)).toBeLessThanOrEqual(1);
  expect(Math.abs(gaps.left)).toBeLessThanOrEqual(1);
  expect(gaps.sameColor).toBe(true);
}
async function alive(name: string) {
  const pid = Number(await readFile(join(ROOT, `${name}.pid`), "utf8"));
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function expectTaskProcessResources(pid: number, running: boolean) {
  await openResourceManager();
  await switchToElectronRendererTarget(isResourceManagerUrl);
  try {
    await waitForResourceManagerReady();
    await browser.waitUntil(
      async () => {
        const snapshot = await readResourceUsageSnapshot();
        if (!snapshot) return false;
        const process = snapshot.processes.find((row) => row.pid === pid);
        return running
          ? process?.category === "task" && process.sampled && process.memoryBytes > 0
          : !process;
      },
      {
        timeout: 30_000,
        interval: 500,
        timeoutMsg: `task process ${pid} category or exit status was not updated`,
      },
    );
    const snapshot = await readResourceUsageSnapshot();
    expect(snapshot).not.toBeNull();
    if (!snapshot) throw new Error("resource manager snapshot is missing");
    const agents = snapshot.processes.filter((row) => row.name.startsWith("pixcode-agent-"));
    expect(agents.length).toBeGreaterThan(0);
    expect(agents.every((row) => row.category === "base")).toBe(true);
    expect(new Set(snapshot.processes.map((row) => row.pid)).size).toBe(snapshot.processes.length);
    expect(snapshot.app.memoryBytes).toBe(
      snapshot.processes.reduce((sum, row) => sum + row.memoryBytes, 0),
    );
    expect(snapshot.app.cpuPercent).toBeCloseTo(
      snapshot.processes.reduce((sum, row) => sum + row.cpuPercent, 0),
      1,
    );
    for (const metric of ["cpu", "memory"] as const) {
      await activateResourceManagerTab(metric);
      const group = $('[data-testid="resource-manager-group-task"]');
      await expect(group).toBeDisplayed();
      await browser.waitUntil(
        async () => (await group.getText()).split(/\s+/).includes(String(pid)) === running,
        {
          timeout: 10_000,
          timeoutMsg: `task process ${pid} ${metric} group display does not match`,
        },
      );
      const toggle = group.$("button");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
    }
    if (running) {
      await $('[data-testid="resource-manager-group-task"]').scrollIntoView({ block: "center" });
      await browser.saveScreenshot(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "task-process-memory.png"),
      );
    }
  } finally {
    await switchToElectronRendererTarget(isMainRendererUrl);
    await closeResourceManagerWindow();
  }
}

async function readAgentLogs() {
  const logDir = process.env.PIXCODE_LOG_DIR!;
  const files = (await readdir(logDir)).filter((file) => file.endsWith(".jsonl"));
  return (await Promise.all(files.map((file) => readFile(join(logDir, file), "utf8")))).join("\n");
}

describe("Background Bash real-time output details", () => {
  before(async function () {
    this.timeout(120000);
    await rm(ROOT, { recursive: true, force: true });
    await mkdir(ROOT, { recursive: true });
    await copyFile(
      new URL(
        "../../fixtures/fs/conversation-session/background-bash-output/writer.cjs",
        import.meta.url,
      ),
      join(ROOT, "writer.cjs"),
    );
    await prepareV4ConversationE2E();
    await switchV4Mode("yolo");
    await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
      timeout: 15000,
      timeoutMsg: "project draft did not apply yolo mode",
    });
    // The host monitor will truncate the 1000px tall window; 800px still overrides the original output scrolling and tab assertions.
    await setV4ElectronWindowSize(1440, 800);
  });
  afterEach(async () => {
    // All barriers are owned by use cases; assertion failures also release producers, avoiding legacy background tasks.
    for (const name of names.splice(0)) {
      for (let phase = 1; phase <= 3; phase++) await release(name, phase);
      await browser.waitUntil(async () => !(await alive(name)), { timeout: 15000 });
    }
  });
  after(async () => {
    for (const file of outputFiles) await rm(file, { force: true });
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  for (const [caseId, name] of [
    ["BGV01", "EXPLICIT"],
    ["BGV02", "AUTO"],
  ]) {
    it(`${caseId}: two updates before exit, two CJK streams without newlines, 8 KiB eviction, and tab reuse (${name})`, async function () {
      this.timeout(120000);
      const { outputPath } = await launch(name!);
      const taskPid = Number(await readFile(join(ROOT, `${name}.pid`), "utf8"));
      if (name === "EXPLICIT") await expectTaskProcessResources(taskPid, true);
      expect(await details().$('button[data-testid="background-bash-stop"]').isExisting()).toBe(
        false,
      );
      expect(await details().$("header").isExisting()).toBe(false);
      expect(await details().$('[data-testid="background-bash-running"]').isDisplayed()).toBe(true);
      await expectStatusBarAlignment();
      const requests = await countUpstreamRequests({ includes: [`E2E_BGV_${name}`] });
      const id = await details().getAttribute("data-work-id");
      await openRow();
      expect(await $$(`[data-testid="background-bash-details"][data-work-id="${id}"]`).length).toBe(
        1,
      );
      await release(name!, 1);
      await contains(`${name}_SECOND_中文`);
      expect(await text()).not.toContain(`${name}_FIRST`);
      expect(Buffer.byteLength(await text())).toBeLessThanOrEqual(8192);
      expect(await details().$('[data-testid="background-bash-truncated"]').isExisting()).toBe(
        false,
      );
      expect(
        await browser.execute(() => {
          const pane = document.querySelector('[role="tabpanel"][data-state="active"]');
          const running = pane?.querySelector('[data-testid="background-bash-running"]');
          const output = pane?.querySelector('[data-testid="background-bash-scroll"]');
          return Boolean(
            running &&
            output &&
            running.getBoundingClientRect().bottom <= output.getBoundingClientRect().top + 1,
          );
        }),
      ).toBe(true);
      await expectStatusBarAlignment();
      expect((await stat(outputPath)).size).toBeGreaterThan(8192);
      await release(name!, 2);
      await contains(`${name}_THIRD_no_newline`);
      if (name === "EXPLICIT")
        await browser.saveScreenshot(
          join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-bash-live.png"),
        );
      expect(await alive(name!)).toBe(true);
      expect(await details().getAttribute("data-status")).toBe("running");
      expect(await countUpstreamRequests({ includes: [`E2E_BGV_${name}`] })).toBe(requests);
      await release(name!, 3);
      await terminal();
      if (name === "EXPLICIT") await expectTaskProcessResources(taskPid, false);
      await contains(`${name}_FINAL`);
      expect(await details().getAttribute("data-status")).toBe("completed");
      expect(await details().$('[data-testid="background-bash-running"]').isExisting()).toBe(false);
      await expectStatusBarAlignment();
      if (name === "EXPLICIT") {
        const logDir = process.env.PIXCODE_E2E_RUNTIME_LOG_DIR;
        expect(logDir).toBeTruthy();
        const files = (await readdir(logDir!)).filter((file) => file.endsWith(".log"));
        const logs = (
          await Promise.all(files.map((file) => readFile(join(logDir!, file), "utf8")))
        ).join("\n");
        // Successful logs have been continuously logged with every second polling; first confirm that the real RPC log exists, and then verify that the query is debug gated.
        expect(logs).toContain("[rpc:call]");
        expect(logs).not.toContain("[rpc:call] pixcode-agent.backgroundBashOutputV4 OK");
      }
    });
  }

  it("BGV03: Scroll up to freeze, end in the background to retain the reading position, return to the latest display of the final window", async function () {
    this.timeout(120000);
    await launch("PAUSE");
    const firstWindow = await text();
    const hiddenDetails = await details();
    await $('[role="tabpanel"][data-state="active"] [data-testid="background-bash-file"]').click();
    await browser.waitUntil(async () => !(await hiddenDetails.isDisplayed()), { timeout: 5000 });
    // Wait until the old query that has been issued is completed before creating new content; hidden tabs cannot read this change.
    await browser.pause(1200);
    await release("PAUSE", 1);
    await browser.pause(1500);
    expect(await hiddenDetails.$('[data-testid="background-bash-output"]').getHTML()).toContain(
      "PAUSE_FIRST",
    );
    expect(await hiddenDetails.$('[data-testid="background-bash-output"]').getHTML()).not.toContain(
      "PAUSE_SECOND",
    );
    expect(firstWindow).toContain("PAUSE_FIRST");
    await openRow();
    await contains("PAUSE_SECOND");
    const viewport = await $(
      '[role="tabpanel"][data-state="active"] [data-testid="background-bash-scroll"]',
    );
    await browser.waitUntil(
      async () => (await viewport.getAttribute("data-scroll-mask")) === "top",
      {
        timeout: 5000,
        timeoutMsg: "background Bash did not fade out at the top after sticking to the bottom",
      },
    );
    expect((await viewport.getCSSProperty("mask-image")).value).toContain("linear-gradient");
    // When manually scrolling to the bottom, you must resume following; previously, only the button called resume, and the arrow was still there after the actual bottom.
    await browser.execute(() => {
      const el = document.querySelector<HTMLElement>(
        '[role="tabpanel"][data-state="active"] [data-testid="background-bash-scroll"]',
      )!;
      el.scrollTop = 0;
      el.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
    await details().$('[data-testid="background-bash-resume"]').waitForDisplayed();
    await browser.execute(() => {
      const el = document.querySelector<HTMLElement>(
        '[role="tabpanel"][data-state="active"] [data-testid="background-bash-scroll"]',
      )!;
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
    const bottomState = await browser.execute(() => {
      const pane = document.querySelector(
        '[role="tabpanel"][data-state="active"] [data-testid="background-bash-details"]',
      )!;
      const el = pane.querySelector('[data-testid="background-bash-scroll"]')!;
      return {
        following: pane.getAttribute("data-following"),
        bottomGap: el.scrollHeight - el.clientHeight - el.scrollTop,
      };
    });
    expect(bottomState.bottomGap).toBeLessThanOrEqual(8);
    await browser.waitUntil(
      async () => (await details().getAttribute("data-following")) === "true",
      {
        timeout: 5000,
        timeoutMsg: `follow mode was not restored after manually scrolling to the bottom: ${JSON.stringify(bottomState)}`,
      },
    );
    expect(await details().$('[data-testid="background-bash-resume"]').isExisting()).toBe(false);
    await release("PAUSE", 2);
    await contains("PAUSE_THIRD_no_newline");
    expect(await details().getAttribute("data-following")).toBe("true");
    await browser.execute(() => {
      const el = document.querySelector<HTMLElement>(
        '[role="tabpanel"][data-state="active"] [data-testid="background-bash-scroll"]',
      )!;
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
      el.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
    await browser.waitUntil(
      async () => (await viewport.getAttribute("data-scroll-mask")) === "both",
      {
        timeout: 5000,
        timeoutMsg: "background Bash did not fade at the top and bottom at the middle position",
      },
    );
    await browser.execute(() => {
      const el = document.querySelector<HTMLElement>(
        '[role="tabpanel"][data-state="active"] [data-testid="background-bash-scroll"]',
      )!;
      el.scrollTop = 0;
      el.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
    await $(
      '[role="tabpanel"][data-state="active"] [data-testid="background-bash-resume"]',
    ).waitForDisplayed();
    const resume = await $(
      '[role="tabpanel"][data-state="active"] [data-testid="background-bash-resume"]',
    );
    expect(await resume.getText()).toBe("");
    expect(await resume.getAttribute("aria-label")).toMatch(/Scroll to bottom|滚动到底部/i);
    expect(
      await browser.execute(() => {
        const pane = document.querySelector('[role="tabpanel"][data-state="active"]')!;
        const button = pane.querySelector<HTMLElement>('[data-testid="background-bash-resume"]')!;
        const output = pane.querySelector<HTMLElement>('[data-testid="background-bash-scroll"]')!;
        const bar = pane.querySelector('[data-testid="background-bash-statusbar"]');
        const rect = button.getBoundingClientRect();
        const viewport = output.getBoundingClientRect();
        const style = getComputedStyle(button);
        return (
          !output.contains(button) &&
          !bar?.contains(button) &&
          style.position === "absolute" &&
          Math.abs(rect.width - rect.height) < 1 &&
          Number.parseFloat(style.borderRadius) >= rect.width / 2 &&
          Math.abs(rect.left + rect.width / 2 - viewport.left - viewport.width / 2) < 1 &&
          rect.bottom < viewport.bottom &&
          rect.bottom > viewport.bottom - 24 &&
          getComputedStyle(button.parentElement!).maskImage === "none"
        );
      }),
    ).toBe(true);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-bash-paused.png"),
    );
    expect(await viewport.getAttribute("data-scroll-mask")).toBe("bottom");
    const frozen = await text();
    await release("PAUSE", 3);
    await terminal();
    expect(await text()).toBe(frozen);
    await $(
      '[role="tabpanel"][data-state="active"] [data-testid="background-bash-resume"]',
    ).click();
    await contains("PAUSE_FINAL");
    await browser.waitUntil(
      async () => (await viewport.getAttribute("data-scroll-mask")) === "top",
      {
        timeout: 5000,
        timeoutMsg: "background Bash fade state did not update after restoring bottom stick",
      },
    );
  });

  it("BGV04: Switch the session isolation tab and return to the original task that is still running to read immediately", async function () {
    this.timeout(120000);
    const first = await launch("SCOPE_A");
    const second = await launch("SCOPE_B");
    expect(first.sessionId).not.toBe(second.sessionId);
    expect(await text()).not.toContain("SCOPE_A");
    await release("SCOPE_A", 1);
    await selectV4TaskById(first.sessionId);
    await openRow();
    await contains("SCOPE_A_SECOND");
    expect(await text()).not.toContain("SCOPE_B");
    expect(await alive("SCOPE_A")).toBe(true);
    expect(await alive("SCOPE_B")).toBe(true);
  });

  it("BGV04: The original background Bash can still be read after cold recovery of the child session, and the final output is retained after completion.", async function () {
    this.timeout(360000);
    names.push("CHILD");
    // Merge adaptation: Global new tasks fall into the independent chat directory, and Bash fixtures must be initiated from PixCodeProject.
    await startDraftFromProject(DEFAULT_WORKSPACE);

    await switchV4Mode("yolo");
    await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
      timeout: 15000,
      timeoutMsg: "project draft did not apply yolo mode",
    });
    await sendV4Prompt("E2E_BGV_PARENT: Launch the exact background child fixture.");
    await waitForV4AssistantMessageContaining("E2E_BGV_PARENT_DONE", 60000);
    const rootSessionId = (await getV4PaneSnapshot()).sessionId;
    await openV4ComposerRunningBackgroundWorks(30000);
    const entry = await $('[data-running-subagent-session-trigger="true"]');
    await entry.waitForClickable({ timeout: 15000 });
    const childSessionId = await entry.getAttribute("data-child-session-id");
    expect(childSessionId).toBeTruthy();
    await entry.click();
    const openChildOutput = () =>
      browser.waitUntil(
        async () =>
          browser.execute(() => {
            const pane = document.querySelector('[role="tabpanel"][data-state="active"]');
            // The floating layer is displayed through the Portal; it is first triggered from the current sub-session, and then the output is opened in the floating layer.
            const button = document.querySelector<HTMLButtonElement>(
              '[data-status-capsule-content="activity"] [data-testid="background-bash-open"]',
            );
            if (button) {
              button.click();
              return true;
            }
            const trigger = pane?.querySelector<HTMLButtonElement>(
              '[data-status-capsule="activity"]',
            );
            if (trigger?.dataset.state !== "open") trigger?.click();
            return false;
          }),
        { timeout: 15000, timeoutMsg: "child session did not show the background Bash entry" },
      );
    await openChildOutput();
    await details().waitForDisplayed();
    // The subpage will not be unloaded when forceMount is hidden; the navigation must actively close the Portal to prevent the floating layer from jumping to the upper left corner.
    await browser.waitUntil(
      async () => !(await $('[data-status-capsule-content="activity"]').isDisplayed()),
      {
        timeout: 5000,
        timeoutMsg:
          "background output is open but the child session Activity overlay is still present",
      },
    );
    await contains("CHILD_STDERR_中文");
    const workId = await details().getAttribute("data-work-id");
    const outputTabId = await $(
      '[data-side-pane-tab-id^="bash-output:"][data-state="active"]',
    ).getAttribute("data-side-pane-tab-id");
    expect(workId).toBeTruthy();
    expect(await details().getAttribute("data-status")).toBe("running");

    // The old task is held by the ancestor adapter; the child publisher must actually be released and a new record created via a normal subscription.
    // Keep the output tab, but close the child conversation subscription and let the existing 120s grace / 60s tick be phased out naturally.
    await browser.execute((sessionId) => {
      document
        .querySelector<HTMLButtonElement>(
          `[data-side-pane-tab-id^="subagent-session:"][data-side-pane-tab-id$=":${sessionId}"] button`,
        )!
        .click();
    }, childSessionId);
    const releasedMessage = `release detached live child publisher session=${childSessionId}`;
    await browser.waitUntil(async () => (await readAgentLogs()).includes(releasedMessage), {
      timeout: 260000,
      interval: 1000,
      timeoutMsg: "child session publisher was not actually released",
    });
    expect(await alive("CHILD")).toBe(true);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-bash-child-released.png"),
    );
    // Agent summaries are in the collapsed execution history; expand the history first, then resubscribe the child from the real summary entry.
    const history = await $(
      `[data-session-id="${rootSessionId}"] [data-testid^="chat-assistant-history-trigger-"]`,
    );
    if ((await history.getAttribute("aria-expanded")) === "false") await history.click();
    const childSummary = await $(`[data-testid="v4-subagent-open-side-pane-${childSessionId}"]`);
    await childSummary.scrollIntoView();
    await childSummary.waitForClickable();
    await childSummary.click();
    const resumedMessage = `cold resume completed session=${childSessionId}`;
    await browser.waitUntil(async () => (await readAgentLogs()).includes(resumedMessage), {
      timeout: 15000,
      timeoutMsg: "reopening the child session did not finish cold recovery",
    });
    // Cold recovery does not add a new historical background task directory; return to the previously retained output tab and verify that it can still query the original task.
    await $(`[data-side-pane-tab-id="${outputTabId}"]`).click();
    await details().waitForDisplayed();
    expect(await details().getAttribute("data-work-id")).toBe(workId);
    const requests = await countUpstreamRequests({ includes: ["E2E_BGV_CHILD_WORK:"] });
    await release("CHILD", 1);
    await contains("CHILD_SECOND");
    await release("CHILD", 2);
    await contains("CHILD_THIRD_no_newline");
    expect(await alive("CHILD")).toBe(true);
    expect(await countUpstreamRequests({ includes: ["E2E_BGV_CHILD_WORK:"] })).toBe(requests);
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "background-bash-cold-resume.json"),
      JSON.stringify(
        {
          childSessionId,
          rootSessionId,
          workId,
          releasedMessage,
          resumedMessage,
          requests,
          output: await text(),
        },
        null,
        2,
      ),
    );
    await release("CHILD", 3);
    await terminal();
    await contains("CHILD_FINAL");
    expect(await details().getAttribute("data-status")).toBe("completed");
    expect((await getV4PaneSnapshot()).sessionId).toBe(rootSessionId);
  });

  it("BGV05: File deletion clearly reports an error, retains the previous output, and fails and closes the details without stopping the process.", async function () {
    this.timeout(120000);
    const { outputPath } = await launch("ERROR");
    const previous = await text();
    await rm(outputPath);
    const error = await $(
      '[role="tabpanel"][data-state="active"] [data-testid="background-bash-details"] [role="alert"]',
    );
    await error.waitForDisplayed({ timeout: 15000 });
    expect(await error.getText()).toMatch(/无法读取|Could not read/);
    expect(await text()).toBe(previous);
    expect(await alive("ERROR")).toBe(true);
    await $('[data-side-pane-tab-id^="bash-output:"][data-state="active"] button').click();
    expect(await alive("ERROR")).toBe(true);
  });

  it("BGV06: After the original background entry Stop, the details retain the final output, and the details themselves have no stop button.", async function () {
    this.timeout(120000);
    await launch("STOP");
    await openV4ComposerRunningBackgroundWorks(30000);
    const id = await details().getAttribute("data-work-id");
    await $(`[data-testid="v4-background-work-cancel-${id}"]`).click();
    await terminal();
    expect(await details().getAttribute("data-status")).toBe("cancelled");
    await browser.waitUntil(async () => !(await alive("STOP")), { timeout: 15000 });
    await contains("STOP_STDERR_中文");
    await $(
      '[role="tabpanel"][data-state="active"] [data-testid="background-bash-file"]',
    ).waitForDisplayed();
  });
});
