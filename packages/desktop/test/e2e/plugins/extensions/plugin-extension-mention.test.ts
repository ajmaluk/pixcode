// PLM-EXT-P2C: Input box `@` panel's plugin grouping composer.mention (docs/plugins/extension-host.md §16.6).
// Isolation HOME: Two pure JS fixture plugins (test/e2e/fixtures/fs/plugins/plugin-extension-mention/) are copied to E2E HOME,
// Loaded via plugins.dirs of ~/.pixcode/cli/config.json:
// - e2e-ext-mention (extension): The entry items points to the extension command search. The shorter the query, the slower the command returns (1.5 seconds more for each less word).
//   When entering quickly, old results arrive late and only the latest is used for verification.
// - e2e-mcp-mention (MCP only): The entry docs points to the app-visible tool mention_search, which is called by CLI plugins/mentionItems.
//   When calling for the first time, the approval popup is displayed in the session: first reject (an error is displayed in the group), and then "always allow" (candidates appear and are not asked again).
// Send replay: Prepare wheel and insert wheel according to independent marker matching plugin-extension-mention.json;
// Assert that the provider request contains the insertText original text of the selected candidate.
// Runtime evidence: Main log (E2E_MENTION_* of [extensions]/[extension-host]/fixture), `@` panel DOM,
// Canonical markdown of the input box (Lexical E2E bridge), MCP server call record, provider request capture.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { TID_PROMPT_SUGGESTION_PANEL, TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { createExtensionLog, writePluginDirsConfig } from "#e2e/helpers/extension-host-views";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import {
  approveV4PermissionAlways,
  clickV4Send,
  clickV4SlashOption,
  denyV4PermissionWithFeedback,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";
import {
  capturePluginManualReview,
  requirePluginManualReview,
  setPluginPresentation,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-P2C";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(
  process.cwd(),
  "test/e2e/fixtures/fs/plugins/plugin-extension-mention",
);
const PLUGINS = ["e2e-ext-mention", "e2e-mcp-mention"];
const EXT_PLUGIN = "e2e-ext-mention@inline";
const MCP_PLUGIN = "e2e-mcp-mention@inline";
const EXT_ITEM = `${EXT_PLUGIN}/items`;
const MCP_ITEM = `${MCP_PLUGIN}/docs`;
const EXT_SECTION = `extension:${EXT_ITEM}`;
const MCP_SECTION = `extension:${MCP_ITEM}`;
// query selects letters that are unlikely to hit files, sessions, and plug-in names. Only plug-in groups are left in the `@` panel.
const SLOW_QUERY = "qx";
const FAST_QUERY = "qxjv";
const CHOSEN = `ext:${EXT_ITEM}:${FAST_QUERY}-2`;
const CHOSEN_INSERT = `E2E_MENTION_INSERT[${FAST_QUERY}#2]`;
// Three queries for the MCP group: deny, always allow, and never ask again after allowing.
const MCP_DENIED_QUERY = "jzq";
const MCP_ALLOWED_QUERY = "jzqk";
const MCP_AGAIN_QUERY = "jzqkw";
const SETUP_PROMPT = `E2E_EXT_MENTION_SETUP: Reply with exactly "upstream-e2e-ok" and no other text.`;
const REPLY_PROMPT = `Reply with exactly "upstream-e2e-ok" and no other text.`;

const evidence: Record<string, unknown> = {};
const log = createExtensionLog();

function fixtureHome(): string {
  return join(getE2EAppDataPaths().homeDir, "fixtures", "extension-mention");
}

async function seedFixtures(): Promise<void> {
  const target = fixtureHome();
  await mkdir(target, { recursive: true });
  for (const name of PLUGINS) {
    await cp(join(FIXTURE_ROOT, name), join(target, name), { recursive: true, force: true });
  }
  await writePluginDirsConfig(
    PLUGINS.map((name) => join(target, name)),
    PLUGINS.map((name) => `${name}@inline`),
  );
}

interface MentionGroupReading {
  panelOpen: boolean;
  header: string | null;
  status: string | null;
  statusText: string;
  options: Array<{ id: string; text: string }>;
}

/** Read a group in the `@` panel: group name, status lines (loading/error) and candidate lines (by data-section-id). */
async function readMentionGroup(sectionId: string): Promise<MentionGroupReading> {
  return browser.execute(
    (panelTestId, id) => {
      const panel = document.querySelector<HTMLElement>(`[data-testid="${panelTestId}"]`);
      const rows = Array.from(
        panel?.querySelectorAll<HTMLElement>("[data-section-id]") ?? [],
      ).filter((element) => element.dataset.sectionId === id);
      const header = rows.find((element) =>
        element.dataset.testid?.startsWith("prompt-suggestion-section"),
      );
      const status = rows.find((element) => element.dataset.status);
      return {
        panelOpen: Boolean(panel),
        header: header?.textContent ?? null,
        status: status?.dataset.status ?? null,
        statusText: status?.textContent ?? "",
        options: rows
          .filter((element) => element.dataset.optionId)
          .map((element) => ({
            id: element.dataset.optionId ?? "",
            text: element.textContent ?? "",
          })),
      };
    },
    TID_PROMPT_SUGGESTION_PANEL,
    sectionId,
  );
}

async function waitForMentionGroup(
  sectionId: string,
  predicate: (group: MentionGroupReading) => boolean,
  message: string,
  timeout = 30000,
): Promise<MentionGroupReading> {
  let latest: MentionGroupReading | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await readMentionGroup(sectionId);
        return predicate(latest);
      },
      { timeout, interval: 200, timeoutMsg: message },
    );
  } catch (error) {
    const sections = await browser.execute(
      (panelTestId) => [
        ...new Set(
          Array.from(
            document
              .querySelector(`[data-testid="${panelTestId}"]`)
              ?.querySelectorAll<HTMLElement>("[data-section-id]") ?? [],
          ).map((element) => element.dataset.sectionId ?? ""),
        ),
      ],
      TID_PROMPT_SUGGESTION_PANEL,
    );
    await capturePluginManualReview(CASE_ID, `group-missing-${sectionId.split("/").pop()}`).catch(
      () => undefined,
    );
    throw new Error(`${message}: ${JSON.stringify({ latest, sections })}`, { cause: error });
  }
  return latest!;
}

/** Canonical markdown of the input box (that's what is sent) and plugin mention block. */
async function readComposer(): Promise<{ markdown: string; chips: string[] }> {
  return browser.execute((inputTestId) => {
    const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
    const bridge = (input as HTMLElement & { __pixcodeLexicalInputE2E?: { getText: () => string } })
      ?.__pixcodeLexicalInputE2E;
    return {
      markdown: bridge?.getText() ?? "",
      chips: Array.from(
        input?.querySelectorAll<HTMLElement>('[data-mention-category="extensions"]') ?? [],
      ).map((element) => element.textContent ?? ""),
    };
  }, TID_V4_COMPOSER_INPUT);
}

/** Move the cursor to the end of the input box and enter (the editor has regained focus in rAF after selecting the candidate). */
async function typeAtComposerEnd(text: string): Promise<void> {
  await focusAppWindow();
  await browser.execute((inputTestId) => {
    const input = document.querySelector<
      HTMLElement & { __pixcodeLexicalInputE2E?: { focus: () => void } }
    >(`[data-testid="${inputTestId}"]`);
    input?.__pixcodeLexicalInputE2E?.focus();
  }, TID_V4_COMPOSER_INPUT);
  await browser.keys(text.split(""));
}

async function readMcpCalls(): Promise<Array<{ event: string; query?: string }>> {
  const raw = await readFile(join(fixtureHome(), "e2e-mcp-mention-calls.jsonl"), "utf8").catch(
    () => "",
  );
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { event: string; query?: string });
}

/**
 * Let the page always be processed as "focused" (CDP Emulation.setFocusEmulationEnabled) and wait for the document to get focus.
 * The `@` panel is only opened when the editor has a selection, and the keyboard selection of the approval card also requires focus.
 * Reason for repair: Other E2Es (other worktrees) running in parallel on the same machine will take away the front desk, the editor focus will be lost, and the panel will not open.
 * (Runtime evidence: document.hasFocus() === false, activeElement is body; it was snatched away immediately after switching to the foreground).
 * Focus simulation does not rely on the front window of the operating system and does not compete with other operations.
 */
async function focusAppWindow(): Promise<void> {
  await browser.electron.execute(async (electron) => {
    const window = electron.BrowserWindow.getAllWindows().find(
      (candidate) => !candidate.isDestroyed() && candidate.isVisible(),
    );
    if (!window) throw new Error("no visible app window");
    if (!window.webContents.debugger.isAttached()) window.webContents.debugger.attach("1.3");
    await window.webContents.debugger.sendCommand("Emulation.setFocusEmulationEnabled", {
      enabled: true,
    });
  });
  await browser.waitUntil(() => browser.execute(() => document.hasFocus()), {
    timeout: 15000,
    interval: 300,
    timeoutMsg: "the page should have focus under focus emulation",
  });
}

/**
 * Write the `@` query with the cursor at the end. First clear, then focus, then write, each occupying one frame:
 * Reason for fix: When focusing with old text, the browser will put the cursor back to the old position, and the trigger will calculate the half query based on the text before the cursor.
 * (Runtime log: When `@jzq` is reopened after approval, the extension first receives q="jz"), so the tool entry will be subject to approval one more time.
 * After clearing, there is no `@` in the focus and no query will be performed; finally, setText uses Lexical to put the selection at the end.
 */
async function writeMentionQuery(query: string): Promise<void> {
  await focusAppWindow();
  const written = await browser.executeAsync(
    (inputTestId, text, done: (result?: string) => void) => {
      const input = document.querySelector<
        HTMLElement & {
          __pixcodeLexicalInputE2E?: { focus: () => void; setText: (value: string) => void };
        }
      >(`[data-testid="${inputTestId}"]`);
      const bridge = input?.__pixcodeLexicalInputE2E;
      if (!input?.isContentEditable || !bridge) {
        done("not-editable");
        return;
      }
      bridge.setText("");
      requestAnimationFrame(() => {
        bridge.focus();
        requestAnimationFrame(() => {
          bridge.setText(text);
          done("ok");
        });
      });
    },
    TID_V4_COMPOSER_INPUT,
    `@${query}`,
  );
  if (written !== "ok") {
    throw new Error(`the composer should accept the @ query ${query}: ${written}`);
  }
}

/** Write `@` after querying and wait for the panel to open; if it cannot be opened, it will bring the focus and input box status and take a screenshot for easy positioning. */
async function setMentionQuery(query: string): Promise<void> {
  await writeMentionQuery(query);
  try {
    await browser.waitUntil(
      () =>
        browser.execute(
          (panelTestId) => Boolean(document.querySelector(`[data-testid="${panelTestId}"]`)),
          TID_PROMPT_SUGGESTION_PANEL,
        ),
      { timeout: 15000, interval: 200, timeoutMsg: `the @ panel should open for ${query}` },
    );
  } catch (error) {
    const state = await browser.execute((inputTestId) => {
      const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
      return {
        hasFocus: document.hasFocus(),
        active: (document.activeElement as HTMLElement | null)?.dataset.testid ?? null,
        inComposer: Boolean(input?.contains(document.activeElement)),
        editable: input?.isContentEditable ?? null,
        anchor: window.getSelection()?.anchorNode?.textContent ?? null,
        anchorOffset: window.getSelection()?.anchorOffset ?? null,
        composers: document.querySelectorAll(`[data-testid="${inputTestId}"]`).length,
      };
    }, TID_V4_COMPOSER_INPUT);
    await capturePluginManualReview(CASE_ID, `panel-missing-${query}`).catch(() => undefined);
    throw new Error(`@ panel did not open: ${JSON.stringify(state)}`, { cause: error });
  }
}

/**
 * The panel will close when the approval card replaces the input box, switches language or theme; reopen it with the same query. The key has not changed, no resending is required, and the existing results are directly displayed.
 */
const reopenMentionQuery = setMentionQuery;

async function capture(label: string): Promise<string> {
  await browser.pause(300);
  return capturePluginManualReview(CASE_ID, label);
}

describe("PLM-EXT-P2C input box @ plug-in grouping of the panel", () => {
  after(async () => {
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd(), "plm-ext-p2c-evidence.json"),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await clearAppData();
  });

  it("MCP tool grouping (run first: subsequent queries will no longer prompt approval): the first call will prompt approval in the session, refuse to display errors in the group, and always allow the candidate items to be displayed later.", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    expect(process.env.E2E_PROVIDER_CAPTURE_MODE).toBe("replay");
    await seedFixtures();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: () => log.mark(),
    });
    await prepareV4ConversationE2E();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await log.waitFor(
      (line) => line.includes(`[${EXT_PLUGIN}] activated in`),
      "the mention extension should activate",
      60000,
    );
    evidence.staticTable = await log.waitFor(
      (line) => line.includes("[extensions]") && /static table rev=\d+ .*items=/.test(line),
      "the window host should read the static table",
    );
    // Send a message first to make the draft a formal conversation: "Always allow this project" only writes project rules in persistent conversations.
    // Runtime evidence: CLI log after selecting "Always allow this project" in draft (warmup session)
    // `Project permission update skipped without persisted session`, the next call of the same session still asks.
    await sendV4Prompt(SETUP_PROMPT);
    const session = await waitForV4Pane(
      (snapshot) =>
        Boolean(snapshot.sessionId && snapshot.sessionId !== "draft") &&
        snapshot.timelineText.includes("upstream-e2e-ok"),
      "the setup message should create a session",
      60000,
    );
    evidence.sessionId = session.sessionId;
    // The MCP server is started with the session: wait until the session lists its tools before checking, otherwise the first query will fail because the tools are not listed yet.
    await browser.waitUntil(
      async () => (await readMcpCalls()).some((call) => call.event === "listed"),
      {
        timeout: 60000,
        interval: 500,
        timeoutMsg: "the session should list the mention MCP tools",
      },
    );

    // (b1) Reject: "Rejected to call the plug-in tool" is displayed in the group, which does not affect the extension group.
    await writeMentionQuery(MCP_DENIED_QUERY);
    await waitForV4PermissionDialog();
    await capture("mcp-mention-approval-zh-CN-pixcode-light");
    await focusAppWindow();
    expect(await denyV4PermissionWithFeedback("")).toBe(true);
    evidence.deniedLog = await log.waitFor(
      (line) =>
        line.includes("mention items error") &&
        line.includes(`entry=${MCP_ITEM}`) &&
        line.includes("code=plugin_mention_tool_denied"),
      "the window host should report the denied tool call",
    );
    // The panel is closed when the approval card replaces the input box; the panel is reopened for the same query without resending, and the rejection result is directly displayed.
    await reopenMentionQuery(MCP_DENIED_QUERY);
    const denied = await waitForMentionGroup(
      MCP_SECTION,
      (group) => group.status === "notice",
      "the MCP group should show the denied state",
    );
    evidence.deniedGroup = denied;
    // zh-CN locale copy: plugin-provided labels are asserted against the pinned zh-CN locale.
    expect(denied.header).toContain("E2E 文档");
    expect(denied.statusText).toContain("已拒绝调用插件工具");
    const extensionBesideDenied = await waitForMentionGroup(
      EXT_SECTION,
      (group) => group.options.length === 3,
      "the extension group should still show its candidates",
    );
    evidence.extensionBesideDenied = extensionBesideDenied.options.map((option) => option.id);
    expect(
      await waitForV4PermissionDialog(2000)
        .then(() => true)
        .catch(() => false),
    ).toBe(false);
    await capture("mcp-mention-denied-zh-CN-pixcode-light");
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await reopenMentionQuery(MCP_DENIED_QUERY);
    await waitForMentionGroup(
      MCP_SECTION,
      (group) => group.statusText.includes("denied"),
      "the denied state should follow en-US",
    );
    await capture("mcp-mention-denied-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (b2) Always allow: candidates to appear; subsequent queries will not ask.
    await writeMentionQuery(MCP_ALLOWED_QUERY);
    await waitForV4PermissionDialog();
    await focusAppWindow();
    await approveV4PermissionAlways();
    await reopenMentionQuery(MCP_ALLOWED_QUERY);
    const allowed = await waitForMentionGroup(
      MCP_SECTION,
      (group) =>
        group.options.some((option) => option.id === `ext:${MCP_ITEM}:${MCP_ALLOWED_QUERY}-1`),
      "the MCP group should show the tool's candidates after approval",
    );
    evidence.allowedGroup = allowed;
    await setMentionQuery(MCP_AGAIN_QUERY);
    const again = await waitForMentionGroup(
      MCP_SECTION,
      (group) =>
        group.options.some((option) => option.id === `ext:${MCP_ITEM}:${MCP_AGAIN_QUERY}-1`),
      "the next query should not ask again",
    );
    evidence.againGroup = again;
    expect(
      await waitForV4PermissionDialog(1000)
        .then(() => true)
        .catch(() => false),
    ).toBe(false);
    for (const [locale, theme] of [
      ["zh-CN", "pixcode-light"],
      ["en-US", "pixcode-dark"],
    ] as const) {
      await setPluginPresentation({ locale, theme, width: 1400, height: 900 });
      await reopenMentionQuery(MCP_AGAIN_QUERY);
      await waitForMentionGroup(
        MCP_SECTION,
        (group) => (group.header ?? "").includes(locale === "en-US" ? "E2E docs" : "E2E 文档"),
        `the MCP group title should follow ${locale}`,
      );
      await capture(`mcp-mention-items-${locale}-${theme}`);
    }
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    const calls = await readMcpCalls();
    evidence.mcpCalls = calls;
    // The rejected call did not reach the server; the two approved calls did.
    expect(calls.filter((call) => call.event === "call").map((call) => call.query)).toEqual([
      MCP_ALLOWED_QUERY,
      MCP_AGAIN_QUERY,
    ]);
    evidence.lifecycle = (await log.lines()).filter((line) =>
      /static table|mention items|E2E_MENTION|activated in/.test(line),
    );
  });

  it("Extended command grouping: Quick input only uses the latest results, select insertText, and the original text will be included in the request after sending.", async function () {
    this.timeout(600000);

    // (a1) Slow query: The command receives { query: "qx" }, and the result is returned after 3 seconds. There will be no candidates for qx in the group before the results come back.
    // (The previous use case has been checked, and the group is the result of the last use; if there is no result, it will be loaded).
    const linesBeforeSlow = (await log.lines()).length;
    await setMentionQuery(SLOW_QUERY);
    evidence.slowQueryLog = await log.waitFor(
      (line) => line.includes(`E2E_MENTION_QUERY q="${SLOW_QUERY}"`),
      "the extension command should receive the slow query",
    );
    expect(String(evidence.slowQueryLog)).toContain("scope=session");
    const pending = await readMentionGroup(EXT_SECTION);
    evidence.pendingGroup = pending;
    expect(pending.header).toContain("E2E 条目");
    expect(pending.options.some((option) => option.id.includes(`:${SLOW_QUERY}-`))).toBe(false);
    await capture("mention-pending-zh-CN-pixcode-light");

    // (a2) Fast input: The new query is returned immediately and the group displays its candidates.
    await setMentionQuery(FAST_QUERY);
    const fast = await waitForMentionGroup(
      EXT_SECTION,
      (group) => group.options.some((option) => option.id === CHOSEN),
      "the extension group should show the latest query's candidates",
    );
    evidence.fastGroup = fast;
    expect(fast.options.map((option) => option.id)).toEqual(
      [1, 2, 3].map((n) => `ext:${EXT_ITEM}:${FAST_QUERY}-${n}`),
    );

    // (a3) The result of the old query arrives late: discarded, the group is still a candidate for the latest query.
    evidence.slowDoneLog = await log.waitFor(
      (line) => line.includes(`E2E_MENTION_DONE q="${SLOW_QUERY}"`),
      "the slow query should finish after the fast one",
    );
    const queryOrder = (await log.lines())
      .slice(linesBeforeSlow)
      .filter((line) => line.includes("E2E_MENTION_"));
    evidence.queryOrder = queryOrder;
    const fastDone = queryOrder.findIndex((line) =>
      line.includes(`E2E_MENTION_DONE q="${FAST_QUERY}"`),
    );
    const slowDone = queryOrder.findIndex((line) =>
      line.includes(`E2E_MENTION_DONE q="${SLOW_QUERY}"`),
    );
    expect(fastDone).toBeGreaterThanOrEqual(0);
    expect(slowDone).toBeGreaterThan(fastDone);
    // Only one query is sent for each input (there is no empty string query when the panel is first opened).
    expect(
      queryOrder
        .filter((line) => line.includes("E2E_MENTION_QUERY"))
        .map((line) => /q="([^"]*)"/.exec(line)?.[1]),
    ).toEqual([SLOW_QUERY, FAST_QUERY]);
    // Late-arriving results have to go through the Window Host and back to the Renderer: wait a short period of time before reading again to make sure they are not overwritten by it.
    await browser.pause(1500);
    const afterStale = await readMentionGroup(EXT_SECTION);
    evidence.afterStaleGroup = afterStale;
    expect(afterStale.options.map((option) => option.id)).toEqual(fast.options.map((o) => o.id));
    for (const [locale, theme] of [
      ["zh-CN", "pixcode-light"],
      ["zh-CN", "pixcode-dark"],
      ["en-US", "pixcode-light"],
      ["en-US", "pixcode-dark"],
    ] as const) {
      await setPluginPresentation({ locale, theme, width: 1400, height: 900 });
      await reopenMentionQuery(FAST_QUERY);
      await waitForMentionGroup(
        EXT_SECTION,
        (group) =>
          (group.header ?? "").includes(locale === "en-US" ? "E2E items" : "E2E 条目") &&
          group.options.length === 3,
        `the extension group title should follow ${locale}`,
      );
      await capture(`mention-items-${locale}-${theme}`);
    }
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await reopenMentionQuery(FAST_QUERY);
    await waitForMentionGroup(
      EXT_SECTION,
      (group) => group.options.some((option) => option.id === CHOSEN),
      "the extension group should still be open",
    );

    // (a4) Selected: Insert the mention block, and the markdown of the input box is the original text of insertText (followed by a space).
    await focusAppWindow();
    expect(await clickV4SlashOption(CHOSEN)).toBe(true);
    await browser.waitUntil(async () => (await readComposer()).markdown === `${CHOSEN_INSERT} `, {
      timeout: 10000,
      timeoutMsg: `the composer markdown should be the insertText: ${JSON.stringify(await readComposer())}`,
    });
    const composer = await readComposer();
    evidence.composerAfterChoose = composer;
    expect(composer.chips).toEqual([`E2E ${FAST_QUERY} #2`]);
    await capture("mention-chip-zh-CN-pixcode-light");

    // (a5) Send (replay): The provider request contains the original text of insertText.
    await typeAtComposerEnd(REPLY_PROMPT);
    await browser.waitUntil(
      async () => (await readComposer()).markdown === `${CHOSEN_INSERT} ${REPLY_PROMPT}`,
      {
        timeout: 10000,
        timeoutMsg: `the composer should hold the chip and the prompt: ${JSON.stringify(await readComposer())}`,
      },
    );
    await clickV4Send();
    const request = await waitForUpstreamNetworkCapture(CHOSEN_INSERT);
    evidence.requestPath = request.path;
    // The request body is JSON: the quotation marks in the prompt word are escaped and compared according to the same escape.
    expect(JSON.stringify(request.requestJson)).toContain(
      JSON.stringify(`${CHOSEN_INSERT} ${REPLY_PROMPT}`).slice(1, -1),
    );
    await waitForV4Pane(
      (snapshot) =>
        snapshot.timelineText.includes(`E2E ${FAST_QUERY} #2`) ||
        snapshot.timelineText.includes(CHOSEN_INSERT),
      "the sent message with the mention should appear in the timeline",
      60000,
    );
    await capture("mention-sent-zh-CN-pixcode-light");
  });
});
