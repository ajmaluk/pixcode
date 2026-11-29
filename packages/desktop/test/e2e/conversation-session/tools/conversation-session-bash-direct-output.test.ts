import {
  copyFile,
  mkdir,
  open,
  readFile,
  readdir,
  rm,
  stat,
  statfs,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { findE2EBashOutputPath, resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  getLatestUpstreamToolResultByToolCallId,
  countUpstreamRequests,
} from "#e2e/helpers/conversation-session-network";
import {
  listToolCallBlocks,
  waitForFoldedToolCallBlockByToolCallId,
  waitForToolCallBlockByToolCallId,
} from "#e2e/helpers/conversation-session-tool";
import {
  clickV4Stop,
  getV4PaneSnapshot,
  getV4ConfigProjection,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  selectV4TaskById,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

import {
  expandAssistantHistoriesWithContent,
  expandVisibleSummaryGroups,
} from "#e2e/helpers/conversation-session-tool-diagnostics";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";

// The non-ASCII path and CJK output strings below are functional fixture data shared with writer.cjs.
const ROOT = resolveE2ERuntimePath("bash-direct-output", "中文 空格");
const LIMIT = 5 * 1024 ** 3;
const RELEASES = [
  "A.release",
  "B.release",
  "B.finish",
  "query.grow",
  "query.release",
  "foreground.release",
  "foreground.finish",
  "background.release",
  "background.finish",
  "read-failure.release",
  "realtime.1.release",
  "realtime.2.release",
  "realtime.3.release",
  "realtime.4.release",
  "realtime.5.release",
];
const outputs = new Set<string>();

async function release(name: string) {
  await writeFile(join(ROOT, name), "release");
}
async function waitFile(name: string) {
  // Reason for repair: The producer uses writeFile to first create an empty file and then write the content. On Windows, E2E will read a 0-byte ready file.
  // Causes the timestamp to be parsed to 0; it is not ready until the file is not empty (the content is written).
  await browser.waitUntil(
    async () => ((await stat(join(ROOT, name)).catch(() => null))?.size ?? 0) > 0,
    {
      timeout: 90000,
      timeoutMsg: `producer did not reach ${name}`,
    },
  );
}
async function idle() {
  await waitForV4ConversationState(
    (s) => s.state === "idle",
    "BDO session did not return to idle",
    30000,
  );
}
async function prompt(marker: string, newTask = true) {
  if (newTask) {
    // Merge adaptation: Global new tasks fall into the independent chat directory, and Bash fixtures must be initiated from PixCodeProject.
    await startDraftFromProject(DEFAULT_WORKSPACE);

    // Restore build with new draft of project; explicitly select yolo to avoid treating old copy as selected in mode switching animation.
    await switchV4Mode("yolo");
    await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
      timeout: 15000,
      timeoutMsg: "Project draft did not apply yolo mode",
    });
  }
  await sendV4Prompt(`${marker}: Execute the exact Bash output regression fixture.`);
}
async function done(marker: string) {
  await waitForV4AssistantMessageContaining(`${marker}_DONE`, 90000);
  await idle();
}
async function result(id: string) {
  const value = await getLatestUpstreamToolResultByToolCallId(id);
  expect(value).not.toBeNull();
  return value!;
}
async function outputPath(id: string) {
  const sessionId = (await getV4PaneSnapshot()).sessionId;
  expect(sessionId).not.toBe("draft");
  const path = await findE2EBashOutputPath(sessionId!, id);
  if (!path) throw new Error(`Bash did not preserve the expected output file: ${sessionId}/${id}`);
  outputs.add(path);
  return path;
}
async function snippet(path: string, tail = false) {
  const handle = await open(path, "r");
  try {
    const size = (await handle.stat()).size;
    const buffer = Buffer.alloc(Math.min(size, 128));
    await handle.read(buffer, 0, buffer.length, tail ? size - buffer.length : 0);
    return buffer.toString();
  } finally {
    await handle.close();
  }
}
async function setExpanded(id: string, expanded: boolean) {
  await waitForToolCallBlockByToolCallId(id);
  // Reason for repair: Tools that have completed rounds are included in the "Worked" history, and the tool summary group (abb6b25588) is closed by default.
  // Subitem triggers are mounted only after the history and grouping are expanded; first expand layer by layer and then take the trigger (both of the ongoing rounds are no-op).
  await browser.waitUntil(
    async () => {
      await expandAssistantHistoriesWithContent();
      await expandVisibleSummaryGroups();
      return (await $(`[data-testid="tool-summary-trigger-${id}"]`).isExisting()) as boolean;
    },
    { timeout: 10000, timeoutMsg: `Could not find tool summary trigger: ${id}` },
  );
  const trigger = await $(`[data-testid="tool-summary-trigger-${id}"]`);
  if ((await trigger.getAttribute("aria-expanded")) !== String(expanded)) await trigger.click();
}

async function assertOutputHidden(id: string) {
  await browser.waitUntil(
    async () =>
      browser.execute((toolId) => {
        const block = document.querySelector(`[data-testid="chat-tool-call-block-${toolId}"]`);
        return (
          Boolean(block) &&
          !block!.querySelector(
            '[data-testid^="bash-output-preview-"], [data-testid="bash-result-output"], [data-testid="bash-output-notice"], [data-testid="bash-output-file"]',
          )
        );
      }, id),
    { timeout: 5000, timeoutMsg: `Collapsed Bash still renders output: ${id}` },
  );
}

describe("Bash direct file output supplement E2E", () => {
  before(async function () {
    this.timeout(120000);
    await mkdir(ROOT, { recursive: true });
    await copyFile(
      new URL(
        "../../fixtures/fs/conversation-session/bash-direct-output/writer.cjs",
        import.meta.url,
      ),
      join(ROOT, "writer.cjs"),
    );
    await prepareV4ConversationE2E();
    await switchV4Mode("yolo");
    await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
      timeout: 15000,
      timeoutMsg: "Project draft did not apply yolo mode",
    });
  });
  beforeEach(async () => {
    for (const name of await readdir(ROOT)) if (name.endsWith(".pid")) await rm(join(ROOT, name));
    for (const name of [
      ...RELEASES,
      "query.ready",
      "query.grown",
      "foreground.ready",
      "background.ready",
      "read-failure.ready",
      "realtime.1.ready",
      "realtime.2.ready",
      "realtime.3.ready",
      "realtime.4.ready",
      "realtime.5.ready",
    ]) {
      await rm(join(ROOT, name), { force: true });
    }
  });
  afterEach(async () => {
    // Failure also releases the child process of this case to prevent the next test or coverage teardown from being affected by legacy tasks.
    await Promise.all(RELEASES.map(release));
    if ((await getV4PaneSnapshot()).canStop) await clickV4Stop();
    const pids = await Promise.all(
      (await readdir(ROOT))
        .filter((name) => name.endsWith(".pid"))
        .map(async (name) => Number(await readFile(join(ROOT, name), "utf8"))),
    );
    await browser.waitUntil(
      async () =>
        pids.every((pid) => {
          try {
            process.kill(pid, 0);
            return false;
          } catch {
            return true;
          }
        }),
      { timeout: 10000, timeoutMsg: "This Bash producer did not finish cleanup" },
    );
    for (const path of outputs) await rm(path, { force: true, recursive: true });
    outputs.clear();
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("BDO01: Chinese space paths, two streams without line breaks and non-zero empty output maintain correct results", async function () {
    this.timeout(120000);
    await prompt("E2E_BDO_SMALL");
    await done("E2E_BDO_SMALL");
    expect((await result("toolu_bdo_small")).content).toBe("BDO_中文_STDOUT|中文_STDERR");
    expect((await result("toolu_bdo_empty_error")).content).toContain("Exit code 7");
    // The small output should clean up actual temporary files; check all candidates for the current session/tool, not the old HOME path.
    expect(
      await findE2EBashOutputPath((await getV4PaneSnapshot()).sessionId!, "toolu_bdo_small"),
    ).toBeNull();
  });

  it("BDO02: Foreground output exceeding 64 MiB retains the complete file, and only the text is displayed for details.", async function () {
    this.timeout(120000);
    await prompt("E2E_BDO_LARGE");
    await done("E2E_BDO_LARGE");
    const path = await outputPath("toolu_bdo_large");
    expect((await stat(path)).size).toBe(
      65 * 1024 ** 2 + Buffer.byteLength("BDO_HEAD\n\nBDO_TAIL\n"),
    );
    expect(await snippet(path)).toContain("BDO_HEAD");
    expect(await snippet(path, true)).toContain("BDO_TAIL");
    expect((await result("toolu_bdo_large")).content).toContain(path);
    // Reason for repair: It takes about 0.3 seconds after the round ends for the tool card to be stored in the work record and re-hung; wait until the collection is completed before operating the card.
    await waitForFoldedToolCallBlockByToolCallId("toolu_bdo_large");
    await setExpanded("toolu_bdo_large", false);
    await assertOutputHidden("toolu_bdo_large");
    await setExpanded("toolu_bdo_large", true);
    const body = await $('[data-testid="bash-result-output"]');
    await body.waitForDisplayed();
    await browser.waitUntil(async () => (await body.getText()).includes("BDO_HEAD"), {
      timeout: 10000,
      timeoutMsg: "Expanded Bash header summary was not shown",
    });
    expect(await body.getText()).toContain("BDO_HEAD");
    expect(await body.getText()).not.toContain("BDO_TAIL");
    expect(Buffer.byteLength(await body.getText())).toBe(30000);
    expect(await $('[data-testid="bash-output-notice"]').isExisting()).toBe(false);
    expect(await $('[data-testid="bash-output-file"]').isExisting()).toBe(false);
    await setExpanded("toolu_bdo_large", false);
    await assertOutputHidden("toolu_bdo_large");
  });

  it("BDO03: Exiting during concurrent front-end Bash shared progress does not affect the other", async function () {
    this.timeout(120000);
    const previews = () =>
      browser.execute(() =>
        Array.from(document.querySelectorAll('[data-testid="bash-output-preview-full"]')).map(
          (el) => el.textContent ?? "",
        ),
      );
    const waitPreview = (text: string) =>
      browser.waitUntil(async () => (await previews()).some((s) => s.includes(text)), {
        timeout: 30000,
        timeoutMsg: `Bash did not update progress: ${text}`,
      });
    // The same batch of mutating Bash will be executed serially; only two independent sessions can form true concurrency.
    await prompt("E2E_BDO_PROGRESS_A");
    await setExpanded("toolu_bdo_progress_a", true);
    await waitPreview("A-STAGE1");
    const fullPreview = await $('[data-testid="bash-output-preview-full"]');
    await fullPreview.waitForDisplayed();
    // During the expansion animation the element already has dimensions but the visible text may still be empty; wait for the actual preview before checking the number of lines and bytes.
    await browser.waitUntil(async () => (await fullPreview.getText()).includes("A-STAGE1"), {
      timeout: 10000,
      timeoutMsg: "Expanded Bash progress preview was not shown",
    });
    const fullText = await fullPreview.getText();
    expect(fullText).toContain("A-STAGE1");
    expect(fullText.split("\n").length).toBeGreaterThan(5);
    expect(fullText.split("\n").length).toBeLessThanOrEqual(100);
    expect(Buffer.byteLength(fullText)).toBeLessThanOrEqual(4096);
    await setExpanded("toolu_bdo_progress_a", false);
    await assertOutputHidden("toolu_bdo_progress_a");
    const sessionA = (await getV4PaneSnapshot()).sessionId!;
    await outputPath("toolu_bdo_progress_a");
    await prompt("E2E_BDO_PROGRESS_B");
    await setExpanded("toolu_bdo_progress_b", true);
    await waitPreview("B-STAGE1");
    const sessionB = (await getV4PaneSnapshot()).sessionId!;
    await outputPath("toolu_bdo_progress_b");
    for (const text of await previews()) expect(text.length).toBeLessThanOrEqual(4096);
    await selectV4TaskById(sessionA);
    // Explicitly expand the card after switching back to the session, and then check the progress; do not implicitly verify the recovery of the card's expanded state.
    await setExpanded("toolu_bdo_progress_a", true);
    await waitPreview("A-STAGE1");
    await release("A.release");
    await done("E2E_BDO_PROGRESS_A");
    await selectV4TaskById(sessionB);
    await setExpanded("toolu_bdo_progress_b", true);
    await release("B.release");
    await browser.waitUntil(async () => (await previews()).some((s) => s.includes("B-STAGE2")), {
      timeout: 10000,
      timeoutMsg: "Progress of the other Bash stopped after the first Bash completed",
    });
    await release("B.finish");
    await done("E2E_BDO_PROGRESS_B");
    expect(await previews()).toEqual([]);
  });

  it("BDO07: Real-time refresh when expanded, no rendering output when collapsed, then expanded to display the latest content", async function () {
    this.timeout(60000);
    const id = "toolu_bdo_realtime";
    const marker = "E2E_BDO_REALTIME";
    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!artifactDir) throw new Error("E2E artifact directory is required for refresh timings");
    const observations: {
      stage: number;
      fileVisibleMs: number;
      previewVisibleMs: number;
      height: number;
      lineHeight: number;
      bottomGap: number;
    }[] = [];
    await prompt(marker);
    await waitFile("realtime.1.ready");
    const path = await outputPath(id);
    const pid = Number(await readFile(join(ROOT, "realtime.pid"), "utf8"));
    await setExpanded(id, true);
    let expectedOutput = "";
    let frozenOutput = "";
    const scrollMetrics = () =>
      browser.execute(() => {
        const el = document.querySelector<HTMLElement>('[data-testid="bash-output-scroll"]')!;
        return {
          height: el.clientHeight,
          lineHeight: Number.parseFloat(getComputedStyle(el.querySelector("pre")!).lineHeight),
          bottomGap: el.scrollHeight - el.scrollTop - el.clientHeight,
        };
      });

    for (const stage of [1, 2, 3, 4, 5]) {
      if (stage > 1) await waitFile(`realtime.${stage}.ready`);
      const writtenAt = Number(await readFile(join(ROOT, `realtime.${stage}.ready`), "utf8"));
      const fragment = `实时-${stage}-stdout|实时-${stage}-stderr`;
      expectedOutput += (stage > 1 ? `line-${stage} abcdefghijklmnop\n`.repeat(80) : "") + fragment;
      // ready is created by the producer after the two streams are written; the original file is read directly before release, and the final result cannot be used to pretend to be full-time output.
      expect(await readFile(path, "utf8")).toBe(expectedOutput);
      const fileVisibleMs = Date.now() - writtenAt;
      if (stage === 3) {
        // A 1-second progress poll is skipped during collapse; new output still does not re-render the body.
        await browser.pause(1200);
        await assertOutputHidden(id);
        await setExpanded(id, true);
      }
      const preview = await $('[data-testid="bash-output-preview-full"]');
      if (stage === 4) {
        // The bounded window being read cannot be replaced after the user scrolls up, even if the CLI has published a new paragraph.
        await browser.pause(1500);
        expect(await preview.getText()).toBe(frozenOutput);
        await browser.execute(() => {
          const el = document.querySelector<HTMLElement>('[data-testid="bash-output-scroll"]')!;
          el.scrollTop = el.scrollHeight;
          el.dispatchEvent(new Event("scroll", { bubbles: true }));
        });
      }
      await browser.waitUntil(
        async () => (await preview.isExisting()) && (await preview.getText()).includes(fragment),
        {
          timeout: stage === 1 ? 8000 : 5000,
          timeoutMsg: `Bash output for stage ${stage} was not flushed before exit`,
        },
      );
      const previewVisibleMs = Date.now() - writtenAt;
      expect(previewVisibleMs).toBeLessThanOrEqual(stage === 1 ? 8000 : 5000);
      expect(process.kill(pid, 0)).toBe(true);
      expect((await listToolCallBlocks()).find((block) => block.toolCallId === id)?.status).toBe(
        "in_progress",
      );
      expect(await getLatestUpstreamToolResultByToolCallId(id)).toBeNull();
      const metrics = await scrollMetrics();
      observations.push({ stage, fileVisibleMs, previewVisibleMs, ...metrics });
      console.log("BASH_REALTIME_VIEWPORT", JSON.stringify(observations.at(-1)));
      await writeFile(
        join(artifactDir, "bash-realtime-refresh.json"),
        JSON.stringify(observations, null, 2),
      );
      expect(metrics.lineHeight).toBeGreaterThan(0);
      expect(metrics.height).toBe(metrics.lineHeight * (stage === 1 ? 1 : 5));
      expect(metrics.bottomGap).toBeLessThanOrEqual(1);
      const scrollViewport = await $('[data-testid="bash-output-scroll"]');
      await browser.waitUntil(
        async () =>
          (await scrollViewport.getAttribute("data-scroll-mask")) ===
          (stage === 1 ? "none" : "top"),
        {
          timeout: 5000,
          timeoutMsg: "Fade direction is incorrect after Bash sticks to the bottom",
        },
      );
      expect(
        await scrollViewport.getCSSProperty("mask-image").then((value) => value.value === "none"),
      ).toBe(stage === 1);
      expect(await $('[data-testid="bash-output-resume"]').isExisting()).toBe(false);
      if (stage === 2) {
        await setExpanded(id, false);
        await assertOutputHidden(id);
      }
      if (stage === 3 || stage === 5) {
        frozenOutput = await preview.getText();
        await browser.execute(() => {
          const el = document.querySelector<HTMLElement>('[data-testid="bash-output-scroll"]')!;
          el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
          el.dispatchEvent(new Event("scroll", { bubbles: true }));
        });
        await browser.waitUntil(
          async () => (await scrollViewport.getAttribute("data-scroll-mask")) === "both",
          {
            timeout: 5000,
            timeoutMsg: "Bash output does not fade at both top and bottom in the middle position",
          },
        );
        await browser.execute(() => {
          const el = document.querySelector<HTMLElement>('[data-testid="bash-output-scroll"]')!;
          el.scrollTop = 0;
          el.dispatchEvent(new Event("scroll", { bubbles: true }));
        });
        await browser.waitUntil(
          async () =>
            (await $('[data-testid="bash-output-scroll"]').getAttribute("data-following")) ===
            "false",
          { timeout: 5000, timeoutMsg: "Follow did not pause after the user scrolled up" },
        );
        expect(await $('[data-testid="bash-output-resume"]').isExisting()).toBe(false);
        expect(await scrollViewport.getAttribute("data-scroll-mask")).toBe("bottom");
      }
      await release(`realtime.${stage}.release`);
    }

    await done(marker);
    // Reason for repair: After the last round, the same component instance is maintained, and the tool card only collects the work record and rehangs after about 0.3 seconds;
    // Wait for the card to drop into the ongoing work record first, otherwise the collapse/expand point will be on the old node being uninstalled.
    await waitForFoldedToolCallBlockByToolCallId(id);
    await setExpanded(id, false);
    await assertOutputHidden(id);
    await setExpanded(id, true);
    // Details include the expansion animation; waiting for the real visible text, the empty getText in the first frame of the animation cannot be regarded as lost output.
    const finalOutput = await $('[data-testid="bash-result-output"]');
    await browser.waitUntil(async () => (await finalOutput.getText()) === expectedOutput, {
      timeout: 10000,
      timeoutMsg: "Final Bash output was not shown after re-expanding",
    });
    const finalMetrics = await scrollMetrics();
    expect(finalMetrics.height).toBe(finalMetrics.lineHeight * 5);
    expect(await $('[data-testid="bash-output-resume"]').isExisting()).toBe(false);
    expect((await result(id)).content).toBe(expectedOutput);
    expect((await waitForToolCallBlockByToolCallId(id)).status).toBe("completed");
    expect(await $('[data-testid="bash-output-preview-short"]').isExisting()).toBe(false);
    expect(await $('[data-testid="bash-output-preview-full"]').isExisting()).toBe(false);
    await setExpanded(id, false);
    await assertOutputHidden(id);
    expect(
      await countUpstreamRequests({ includes: [marker], excludes: ["Generate a concise title"] }),
    ).toBe(2);
  });

  it("BDO04: TaskOutput repeats head reading when running and tail reading after completion", async function () {
    this.timeout(120000);
    await prompt("E2E_BDO_QUERY");
    await done("E2E_BDO_QUERY");
    await waitFile("query.ready");
    const path = await outputPath("toolu_bdo_query");
    await prompt("E2E_BDO_QUERY_FIRST", false);
    await done("E2E_BDO_QUERY_FIRST");
    const first = (await result("toolu_bdo_query_first")).content;
    expect(first).toContain("BDO_QUERY_HEAD");
    expect(first).not.toContain("BDO_QUERY_FIRST_TAIL");
    await release("query.grow");
    await waitFile("query.grown");
    await prompt("E2E_BDO_QUERY_SECOND", false);
    await done("E2E_BDO_QUERY_SECOND");
    const second = (await result("toolu_bdo_query_second")).content;
    const firstOutput = first.match(/<output>([\s\S]*?)<\/output>/)?.[1];
    expect(firstOutput).toBeDefined();
    expect(second.match(/<output>([\s\S]*?)<\/output>/)?.[1]).toBe(firstOutput);
    expect(second).not.toContain("BDO_QUERY_SECOND_TAIL");
    await release("query.release");
    await waitForV4AssistantMessageContaining("E2E_BDO_QUERY_NOTIFIED", 30000);
    await prompt("E2E_BDO_QUERY_FINAL", false);
    await done("E2E_BDO_QUERY_FINAL");
    const final = (await result("toolu_bdo_query_final")).content;
    expect(final).toContain("BDO_QUERY_FINAL_TAIL");
    expect(final).not.toContain("BDO_QUERY_HEAD");
    expect((await stat(path)).size).toBeGreaterThan(600000);
  });

  for (const mode of ["foreground", "background"] as const) {
    it(`BDO05: ${mode} real 5 GiB boundary and 5-second watchdog`, async function () {
      this.timeout(150000);
      const disk = await statfs(ROOT, { bigint: true });
      if (disk.bavail * disk.bsize < BigInt(12 * 1024 ** 3))
        throw new Error(
          "Real 5 GiB write requires at least 12 GiB free space; skipping it does not count as passing",
        );
      const marker = `E2E_BDO_LIMIT_${mode.toUpperCase()}`;
      await prompt(marker);
      await waitFile(`${mode}.ready`);
      const path = await outputPath(`toolu_bdo_limit_${mode}`);
      expect((await stat(path)).size).toBe(LIMIT);
      // Commands equal to the threshold must still be alive after a full check cycle has passed.
      await browser.pause(5500);
      const pid = Number(await readFile(join(ROOT, `${mode}.pid`), "utf8"));
      expect(() => process.kill(pid, 0)).not.toThrow();
      await release(`${mode}.release`);
      await waitFile(`${mode}.exceeded`);
      await waitForV4AssistantMessageContaining(`${marker}_KILLED`, 20000);
      await idle();
      if (mode === "foreground") {
        const output = await result("toolu_bdo_limit_foreground");
        expect(output.isError).toBe(true);
        // Canceling results that exceed model budget still uses the artifact wrapper, and diagnostics are in the full results instead of the 2 KiB preview.
        const persisted = output.content.match(/Full output saved to: ([^\n]+)/)?.[1];
        const full = persisted ? await readFile(persisted, "utf8") : output.content;
        expect(full).toContain("Command killed: output file exceeded 5GB");
        expect(await stat(path).catch(() => null)).toBeNull();
      } else {
        expect((await stat(path)).size).toBe(LIMIT + 1);
        expect(
          await countUpstreamRequests({
            includes: [marker, "<task-notification>", "<status>killed</status>"],
          }),
        ).toBe(1);
      }
      await browser.waitUntil(
        async () => {
          try {
            process.kill(pid, 0);
            return false;
          } catch {
            return true;
          }
        },
        { timeout: 10000, timeoutMsg: "Over-limit producer did not exit" },
      );
    });
  }

  it("BDO06: There is a diagnosis for real output reading/opening failure, but subsequent Bash can still be executed.", async function () {
    this.timeout(120000);
    await prompt("E2E_BDO_READ_FAILURE");
    await waitFile("read-failure.ready");
    const path = await outputPath("toolu_bdo_read_failure");
    await rm(path);
    await release("read-failure.release");
    await done("E2E_BDO_READ_FAILURE");
    expect((await result("toolu_bdo_read_failure")).content).toContain("bash output unavailable");
    // Fault injection must follow the actual output directory published by this session and cannot create obstacles in the retired HOME root.
    const blocked = join(dirname(path), "toolu_bdo_open_failure-stdout.log");
    outputs.add(blocked);
    await mkdir(blocked, { recursive: true });
    await prompt("E2E_BDO_OPEN_FAILURE", false);
    await done("E2E_BDO_OPEN_FAILURE");
    // There is no process exit code for startup failure; verify the actual error diagnosis and do not apply the is_error contract for non-zero exit of the command.
    expect((await result("toolu_bdo_open_failure")).content).toContain("EISDIR");
    expect((await stat(blocked)).isDirectory()).toBe(true);
    await prompt("E2E_BDO_RECOVERY", false);
    await done("E2E_BDO_RECOVERY");
    expect((await result("toolu_bdo_recovery")).content).toBe("BDO_中文_STDOUT|中文_STDERR");
  });
});
