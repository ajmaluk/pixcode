import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";
import { chromium } from "playwright-core";

// SPT04/SPT08: Connect to an existing multi-project Dev App without sending prompts or replacing menu, root, app or tab store.
// CDP keydown on macOS does not go through the system menu accelerator and must send native Cmd+N and confirm menu events.
test(
  "SPT04/SPT08: new-task click and native shortcut preserve sidebar rendering through prewarm",
  { timeout: 180_000 },
  async () => {
    const connection = await chromium.connectOverCDP(
      process.env.PIXCODE_E2E_CDP_URL ?? "http://localhost:9229",
    );
    const page = connection
      .contexts()[0]
      .pages()
      .find((candidate) => /localhost:517/.test(candidate.url()));
    assert.ok(page, "PixCode Dev App must be running");
    const artifacts =
      process.env.PIXCODE_E2E_ARTIFACT_DIR ??
      fileURLToPath(
        new URL("../../../../../desktop/.e2e-artifacts/new-task-shortcut/", import.meta.url),
      );
    await mkdir(artifacts, { recursive: true });
    const originalClass = await page.locator("html").getAttribute("class");
    const row = process.env.PIXCODE_E2E_TASK_ID
      ? page.getByTestId(`task-item-${process.env.PIXCODE_E2E_TASK_ID}`).first()
      : page.locator("[data-project-id] [data-task-item-key]").first();
    const target = await row.evaluate((element) => ({
      key: element.getAttribute("data-task-item-key"),
      name: element.closest("[data-project-id]").getAttribute("data-project-name"),
    }));
    const sessionId = target.key.slice(target.key.lastIndexOf(":") + 1);
    const browserCdp = await connection.newBrowserCDPSession();
    const { processInfo } = await browserCdp.send("SystemInfo.getProcessInfo");
    const pid = processInfo.find((process) => process.type === "browser")?.id;
    const cdp = await page.context().newCDPSession(page);
    const evidence = [];
    let tracing = false;
    try {
      assert.ok(
        (await page.locator("[data-project-id]").count()) >= 40,
        "Requires a live scene with at least 40 projects",
      );
      for (const theme of ["light", "dark"]) {
        await page.locator("html").evaluate((element, value) => {
          element.className = `${value} theme-zai-${value}`;
        }, theme);
        for (let index = 0; index < 2; index++) {
          const entry = index === 0 ? "click" : "shortcut";
          const task = page.locator("[data-task-item-key]").filter({ visible: true });
          await task.evaluateAll(
            (elements, key) =>
              elements
                .find((element) => element.getAttribute("data-task-item-key") === key)
                ?.click(),
            target.key,
          );
          await page.locator(`[data-session-id="${sessionId}"]`).waitFor({ state: "visible" });
          // Let history recovery, hover and directory refresh be closed before sampling; the window length is only used for measurement and does not participate in product status synchronization.
          await page.waitForTimeout(1000);
          await page.bringToFront();
          await page.evaluate(() => {
            const hook = window.__REACT_DEVTOOLS_GLOBAL_HOOK__;
            if (!hook) throw new Error("React Dev runtime is required");
            const original = hook.onCommitFiberRoot;
            const nameOf = (fiber) => {
              const type = fiber.elementType || fiber.type;
              return typeof type === "function" ? type.name : type?.type?.name;
            };
            // Read-only App's existing preview scope ref, record old session → null → submission of warm-up session.
            const pluginSessions = [];
            const recordScope = (fiber) => {
              if (nameOf(fiber) !== "App") return;
              for (let state = fiber.memoizedState; state; state = state.next) {
                const scope = state.memoizedState?.current;
                if (scope && typeof scope === "object" && "pluginUiSessionId" in scope) {
                  const id = scope.pluginUiSessionId;
                  if (!pluginSessions.length || pluginSessions.at(-1) !== id)
                    pluginSessions.push(id);
                }
              }
            };
            const projectNode = document.querySelector("[data-project-id]");
            const fiberKey = Object.keys(projectNode).find((key) =>
              key.startsWith("__reactFiber$"),
            );
            let root = projectNode[fiberKey];
            while (root?.return) root = root.return;
            let trackedProjectInstances = 0;
            const countInstances = (fiber) => {
              if (!fiber) return;
              recordScope(fiber);
              if (nameOf(fiber) === "ProjectNodeContent") trackedProjectInstances++;
              countInstances(fiber.child);
              countInstances(fiber.sibling);
            };
            countInstances(root);
            const sample = {
              trackedProjectInstances,
              pluginSessions,
              menuEvents: 0,
              projectRenders: 0,
              projectRendersById: {},
              sidebarProps: [],
              firstFrameMs: null,
              longTasks: [],
            };
            const nodes = [...document.querySelectorAll("[data-project-id], [data-task-item-key]")];
            let start = null;
            window.__newTaskShortcutBegin = () => {
              start = performance.now();
            };
            const dispose = window.pixcode.onNewTask(() => {
              sample.menuEvents++;
              start = performance.now();
            });
            const observer = new PerformanceObserver((list) => {
              if (start !== null)
                sample.longTasks.push(
                  ...list
                    .getEntries()
                    .filter((entry) => entry.startTime >= start)
                    .map((entry) => entry.duration),
                );
            });
            observer.observe({ type: "longtask" });
            hook.onCommitFiberRoot = function (...args) {
              if (start !== null) {
                const walk = (fiber) => {
                  if (!fiber) return;
                  const name = nameOf(fiber);
                  recordScope(fiber);
                  if (fiber.flags & 1) {
                    if (name === "ProjectNodeContent") {
                      sample.projectRenders++;
                      const id = fiber.memoizedProps.project.id;
                      sample.projectRendersById[id] = (sample.projectRendersById[id] ?? 0) + 1;
                    }
                    if (name === "ProjectSidebar")
                      sample.sidebarProps.push(
                        Object.keys(fiber.memoizedProps || {}).filter(
                          (key) =>
                            !Object.is(
                              fiber.memoizedProps[key],
                              fiber.alternate?.memoizedProps?.[key],
                            ),
                        ),
                      );
                  }
                  // When bailout reuses a subtree, its old flags are still there; only the count is along the new subtree of this commit.
                  if (!fiber.alternate || fiber.child !== fiber.alternate.child) walk(fiber.child);
                  walk(fiber.sibling);
                };
                walk(args[1].current);
                if (
                  sample.firstFrameMs === null &&
                  document.querySelector('[data-session-id="draft"]')
                ) {
                  sample.firstFrameMs = -1;
                  requestAnimationFrame(() =>
                    requestAnimationFrame(() => {
                      sample.firstFrameMs = performance.now() - start;
                    }),
                  );
                }
              }
              return original?.apply(this, args);
            };
            window.__newTaskShortcutSample = () => {
              dispose();
              observer.disconnect();
              hook.onCommitFiberRoot = original;
              delete window.__newTaskShortcutSample;
              delete window.__newTaskShortcutBegin;
              return {
                ...sample,
                retainedNodes: nodes.filter((node) => node.isConnected).length,
                originalNodes: nodes.length,
              };
            };
          });
          if (process.env.PIXCODE_E2E_TRACE === "1" && index === 0) {
            await cdp.send("Tracing.start", {
              categories:
                "devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline,disabled-by-default-devtools.screenshot",
              transferMode: "ReturnAsStream",
            });
            tracing = true;
          }
          // Wait for the existing log of the real createSession ACK. You cannot just wait for the first frame of the empty draft and miss the second submission.
          const prewarmReady = page
            .waitForEvent("console", {
              predicate: (message) =>
                message.text().includes("[v4-draft-prewarm] draft session 预热就绪"),
              timeout: 30_000,
            })
            .catch(() => null);
          if (entry === "click") {
            await page.evaluate(() => window.__newTaskShortcutBegin());
            await page.getByTestId("task-new-button").click();
          } else if (process.platform === "darwin") {
            assert.ok(Number.isInteger(pid), "Electron browser PID is required");
            await promisify(execFile)("osascript", [
              "-e",
              `tell application "System Events" to tell first application process whose unix id is ${pid}\nset frontmost to true\nkey code 45 using command down\nend tell`,
            ]);
          } else {
            await page.keyboard.press("Control+n");
          }
          await page
            .locator('[data-session-id="draft"]')
            .waitFor({ state: "visible", timeout: 15_000 });
          await page
            .getByTestId("composer-workspace-trigger")
            .filter({ hasText: target.name })
            .waitFor({ state: "visible" });
          const prewarm = await prewarmReady;
          await page.waitForTimeout(1000);
          const sample = await page.evaluate(() => window.__newTaskShortcutSample());
          evidence.push({ theme, entry, prewarmReady: Boolean(prewarm), ...sample });
          if (tracing) {
            const completed = new Promise((resolve) =>
              cdp.once("Tracing.tracingComplete", resolve),
            );
            await cdp.send("Tracing.end");
            const { stream } = await completed;
            let trace = "";
            for (;;) {
              const chunk = await cdp.send("IO.read", { handle: stream });
              trace += chunk.base64Encoded
                ? Buffer.from(chunk.data, "base64").toString()
                : chunk.data;
              if (chunk.eof) break;
            }
            await cdp.send("IO.close", { handle: stream });
            await writeFile(`${artifacts}/${theme}-trace.json`, trace);
            tracing = false;
          }
          await page.screenshot({ path: `${artifacts}/${theme}-${index}.png` });
        }
      }
      console.log(JSON.stringify(evidence));
      assert.ok(
        evidence.every((sample) => sample.menuEvents === (sample.entry === "shortcut" ? 1 : 0)),
        "The shortcut must go through one real menu event; the click path uses the actual button",
      );
      assert.ok(
        evidence.every((sample) => sample.trackedProjectInstances >= 40),
        "The counter must recognize live project components; unrecognized ones must not be reported as zero updates",
      );
      assert.ok(
        evidence.every(
          (sample) =>
            sample.pluginSessions.includes(null) &&
            typeof sample.pluginSessions.at(-1) === "string" &&
            sample.pluginSessions.at(-1) !== sessionId,
        ),
        "Must cover clearing the active session and committing the prewarmed session, not just the draft's first frame",
      );
      assert.ok(
        evidence.every((sample) => sample.prewarmReady),
        "Must observe a real draft prewarm completing",
      );
      assert.ok(
        evidence.every((sample) => sample.retainedNodes === sample.originalNodes),
        "List nodes must not remount",
      );
      assert.ok(
        evidence.every((sample) => sample.firstFrameMs > 0),
        "Must observe the draft's first frame",
      );
      assert.equal(
        evidence.reduce((sum, sample) => sum + sample.projectRenders, 0),
        0,
        "New-task clicks and Cmd/Ctrl+N must not re-render unrelated project content before or after prewarm",
      );
    } finally {
      await writeFile(`${artifacts}/samples.json`, JSON.stringify(evidence, null, 2));
      if (tracing) await cdp.send("Tracing.end");
      await page.evaluate(() => window.__newTaskShortcutSample?.());
      await page.locator("html").evaluate((element, value) => {
        element.className = value ?? "";
      }, originalClass);
      await cdp.detach();
      await browserCdp.detach();
      await connection.close();
    }
  },
);
