// Standalone CDP E2E for production renderer; uses node:test, cannot be put into WDIO/Docker preset.
// Preface: 8 sess_probe_retention_0..7 are seeded in the isolation HOME. The session has been completed and the app without E2E bridge is started.
// PIXCODE_RETENTION_CDP_URL=http://127.0.0.1:9326 PIXCODE_RETENTION_ARTIFACT_DIR=<dir>
// pnpm --filter @pixcode/desktop test:e2e:retention
import assert from "node:assert/strict";
import { createWriteStream } from "node:fs";
import { mkdir, writeFile, appendFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { test } from "node:test";
import { chromium, type Browser } from "playwright-core";
import { countRetainedHistory } from "#e2e/helpers/session-pane-retention-heap";

const prefix = "sess_probe_retention_";
// The fixture of SPR03 uses 8 independent workspaces, covering the path of a preheated owner left by each transport.
const crossWorkspace = process.env.PIXCODE_RETENTION_CROSS_WORKSPACE === "1";
// SPR04/05 reuses the same workspace fixture and directly checks the historical snapshots that have left the store.
const sameWorkspace = process.env.PIXCODE_RETENTION_SAME_WORKSPACE === "1";
const returnToDraft = crossWorkspace || sameWorkspace;

function rendererPage(browser: Browser) {
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => candidate.url().includes("/renderer/index.html"));
  assert(page, "Missing real production renderer");
  return page;
}

test(
  sameWorkspace
    ? "SPR04/05: same-workspace history and draft roundtrips release snapshots and callbacks"
    : crossWorkspace
      ? "SPR03: cross-workspace switches and return to draft release prewarm owners and history"
      : "SPR01: 136 session switches release inactive snapshots and closed stores",
  { timeout: 1_200_000 },
  async () => {
    const endpoint = process.env.PIXCODE_RETENTION_CDP_URL;
    const artifactDir = process.env.PIXCODE_RETENTION_ARTIFACT_DIR;
    const sourceMapPath = process.env.PIXCODE_RETENTION_RENDERER_SOURCEMAP;
    assert(
      !sameWorkspace || sourceMapPath,
      "SPR04/05 requires exact production renderer sourcemap to verify callback families",
    );
    assert(
      endpoint && artifactDir,
      "Requires explicitly specifying isolated App CDP endpoint and artifact directory",
    );
    const output = resolve(artifactDir);
    await mkdir(output, { recursive: true });
    let browser = await chromium.connectOverCDP(endpoint);
    // The prefixed bridge assertion may also fail; the connection is finally cleaned up from the time it is established to avoid the process hanging after failure.
    try {
      let page = rendererPage(browser);
      // The test bridge will hold an additional store; misconnecting the ordinary E2E build will contaminate the production recycling evidence and must be rejected first.
      assert.deepEqual(
        await page.evaluate((allowEmptyTrajectoryBridge) => {
          return Object.keys(window).filter((key) => {
            if (!/^__pixcode.*StoreE2E$/u.test(key)) return false;
            // Existing production builds unconditionally expose this historyless entry. Leave it alone and only accept empty requests; you cannot delete the root to fake recycling.
            if (allowEmptyTrajectoryBridge && key === "__pixcodeModelTrajectoryStoreE2E") {
              const bridge = (
                window as Window & {
                  __pixcodeModelTrajectoryStoreE2E?: { getState(): { pendingRequest: unknown } };
                }
              ).__pixcodeModelTrajectoryStoreE2E;
              return bridge?.getState().pendingRequest !== null;
            }
            return true;
          });
        }, returnToDraft),
        [],
        "SPR01 must use production renderer without exposed E2E store bridge",
      );
      let cdp = await page.context().newCDPSession(page);
      const measurements: Array<
        { name: string; switches: number; heapMiB: number } & Awaited<
          ReturnType<typeof countRetainedHistory>
        >
      > = [];
      let switches = 0;
      await cdp.send("HeapProfiler.enable");
      try {
        // The baseline starts from session 0; then it cycles through 1..7,0.
        await page.getByTestId(`task-item-${prefix}7`).waitFor({ state: "visible" });
        const more = page.locator("[data-task-list-show-more]");
        for (const button of await more.all()) {
          if (await button.isVisible()) await button.click();
        }
        const select = async (index: number) => {
          await page.locator(`[data-testid="task-item-${prefix}${index}"]`).click();
          await page.waitForFunction(
            ({ prefix, index }) => {
              const pane = document.querySelector('[data-testid="v4-session-pane-workspace-main"]');
              return (
                pane?.getAttribute("data-session-id") === `${prefix}${index}` &&
                pane.textContent?.includes(`RETENTION_REPLY_${index}`)
              );
            },
            { prefix, index },
            // The runtime may be cold-started across workspaces for the first time; acceptance waits for content to be ready and does not treat machine load as a leak failure.
            { timeout: 60_000 },
          );
          if (sameWorkspace) {
            const editor = page
              .locator('[data-testid="v4-session-pane-workspace-main"] [contenteditable="true"]')
              .first();
            await editor.click();
            await editor.fill("/");
            const panel = page.locator('[data-testid="prompt-suggestion-panel"][data-trigger="/"]');
            await panel.waitFor({ state: "visible" });
            assert(
              (await panel.locator('[role="option"]').count()) > 0,
              "slash options must actually appear",
            );
            await editor.press("Escape");
            await panel.waitFor({ state: "hidden" });
            await editor.fill("");
          }
          await pause(150);
        };
        const showDraft = async () => {
          await page.getByTestId("task-new-button").click();
          await page.waitForFunction(
            () =>
              document
                .querySelector('[data-testid="v4-session-pane-workspace-main"]')
                ?.getAttribute("data-session-id") === "draft",
          );
        };
        await select(0);
        const checkpoints: Array<[string, number]> = sameWorkspace
          ? [
              ["draft-008", 8],
              ["draft-032", 32],
              ["draft-064", 64],
              ["draft-128", 128],
              ["idle-control", 128],
              ["single-connection-roundtrips", 128],
            ]
          : crossWorkspace
            ? [
                ["draft-008", 8],
                ["draft-016", 16],
                ["draft-032", 32],
                ["idle-control", 32],
              ]
            : [
                ["warmup-008", 8],
                ["switch-040", 40],
                ["switch-072", 72],
                ["switch-136", 136],
                ["idle-control", 136],
              ];
        for (const [name, target] of checkpoints) {
          while (switches < target) {
            await select((switches + 1) % 8);
            switches++;
            await appendFile(
              join(output, "switches.jsonl"),
              JSON.stringify({ switches, loaded: true }) + "\n",
            );
          }
          if (name === "single-connection-roundtrips") {
            // Four round trips share one operating connection; there is no heap mining, GC or reconnection in the middle, eliminating checkpoints and promoting accumulation.
            for (const index of [1, 2, 3, 4]) {
              await select(index);
              await showDraft();
              await appendFile(
                join(output, "roundtrips.jsonl"),
                JSON.stringify({ index, returnedToDraft: true }) + "\n",
              );
            }
          } else if (returnToDraft && name !== "idle-control") {
            await showDraft();
          }
          // Automated InjectedScript/UtilityScript will hold the DOM. Release the operational connection before sampling,
          // After reconnection, the heap will be collected first, and the page script will not be executed; any product references will not be cleared or modified.
          if (returnToDraft) {
            await cdp.detach();
            await browser.close();
          }
          // Only testing is waiting for the existing 30s keep-warm to expire; the product recycling policy is not changed.
          await pause(35_000);
          if (returnToDraft) {
            browser = await chromium.connectOverCDP(endpoint);
            page = rendererPage(browser);
            cdp = await page.context().newCDPSession(page);
            await cdp.send("HeapProfiler.enable");
          }
          await cdp.send("Runtime.discardConsoleEntries");
          await cdp.send("HeapProfiler.collectGarbage");
          await pause(300);
          await cdp.send("HeapProfiler.collectGarbage");
          const usage = await cdp.send("Runtime.getHeapUsage");
          const path = join(output, `${name}.heapsnapshot`);
          const stream = createWriteStream(path);
          const chunk = ({ chunk }: { chunk: string }) => {
            stream.write(chunk);
          };
          cdp.on("HeapProfiler.addHeapSnapshotChunk", chunk);
          try {
            await cdp.send("HeapProfiler.takeHeapSnapshot", {
              reportProgress: false,
              captureNumericValue: true,
            });
          } finally {
            cdp.off("HeapProfiler.addHeapSnapshotChunk", chunk);
            await new Promise<void>((resolve, reject) => {
              stream.on("error", reject);
              stream.end(resolve);
            });
          }
          const counts = await countRetainedHistory(
            path,
            returnToDraft ? "draft" : `${prefix}0`,
            sourceMapPath,
          );
          const sample = { name, switches, heapMiB: usage.usedSize / 1048576, ...counts };
          measurements.push(sample);
          await writeFile(join(output, "measurements.json"), JSON.stringify(measurements, null, 2));
          await page.screenshot({ path: join(output, `${name}.png`) });
          console.log(JSON.stringify(sample));
        }
        if (sameWorkspace) {
          const idle = measurements.find((sample) => sample.name === "idle-control")!.callbacks!;
          const roundtrips = measurements.at(-1)!.callbacks!;
          for (const sample of measurements) {
            assert.equal(
              sample.callbacks!.onFocus,
              1,
              `${sample.name}: onFocus callback accumulated`,
            );
            assert.deepEqual(
              sample.callbacks!.lexicalUpdateListeners,
              measurements[0]!.callbacks!.lexicalUpdateListeners,
              `${sample.name}: Lexical listener accumulated`,
            );
          }
          // React alternates are allowed to hold multiple copies of the same draft surface, and cannot retain the old render chain per round trip.
          assert(
            roundtrips.prewarmWaiter <= idle.prewarmWaiter + 1,
            "Prewarm wait callback accumulated with roundtrips",
          );
          assert(
            roundtrips.fileLink <= idle.fileLink + 1,
            "Old page file link callback accumulated with roundtrips",
          );
        }
        // First collect all checkpoints and idle controls, and also keep the complete curve and heap snapshot when the light is red.
        for (const sample of measurements) {
          // SPR03 When returning to the draft in the middle, the slash callback of the current editor may still hold the previous page closure;
          // It does not belong to the warm-up registry. Preserving intermediate evidence, both final and idle comparisons must truly release history.
          if (sameWorkspace || !crossWorkspace || sample.switches === 32) {
            assert.equal(
              sample.inactiveSnapshots,
              0,
              `${sample.name}: Inactive session snapshot not released`,
            );
            assert.equal(sample.closedStores, 0, `${sample.name}: Closed store not released`);
          }
          assert.equal(
            sample.liveStores,
            returnToDraft ? 0 : 1,
            `${sample.name}: History store count incorrect`,
          );
          if (returnToDraft) {
            assert.equal(
              sample.inactivePrewarmCoordinators,
              0,
              `${sample.name}: Idle prewarm owner not released`,
            );
          }
        }
      } finally {
        if (browser.isConnected()) {
          await cdp.send("HeapProfiler.disable");
          await cdp.detach();
        }
      }
    } finally {
      await browser.close();
    }
  },
);
