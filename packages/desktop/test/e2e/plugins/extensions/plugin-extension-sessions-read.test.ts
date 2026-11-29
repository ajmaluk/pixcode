// PLM-EXT-P3B: Extended session read connection and activation confirmation after store installation (docs/plugins/extension-host.md §17.3, §17.5, §17.7,
// §17.10 Step 2).
// Isolation HOME:
// - Pure JS fixture extension e2e-ext-reads (test/e2e/fixtures/fs/plugins/plugin-extension-reads/) via plugins.dirs
//   Loading, manifest declaration sessions.read; authorization records are pre-written into grants.json of the isolation HOME (the authorization process is covered by PLM-EXT-P3A).
//   It subscribes to the session list; does a cap probe when there are 9 seeded sessions; observes the rows and session status of the most recent non-seeded session, and the view shows the mirrored rows.
// - 9 seed sessions written to CLI DB and tasks-index using seedProviderReadinessHistoryFixture (only written after App exits).
// - Local plug-in market store-market (two plug-ins with extension codes and skills), installed through the plug-in store on the settings page.
// Use replay for the model: prompt word with upstream-e2e-ok, hit plugin-extension-sessions-read.json (reply to deepseek-e2e-ok).
// Runtime evidence: Main log (session read connection / session mirror / activation lines of [extensions] and fixture's
// E2E_READS_* / E2E_STORE_*), grants.json of isolation HOME, view page DOM, screenshots.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_EXTENSION_ACTIVATION_DIALOG,
  TID_SIDE_PANE_EXTENSION_ACTIVATION,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
} from "#e2e/helpers/desktop-app";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { seedProviderReadinessHistoryFixture } from "#e2e/helpers/provider-readiness-history-fixture";
import { ServiceChannels } from "@pixcode/shared";
import {
  callHandoffHost,
  installHandoffRpcProbe,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import {
  createExtensionLog,
  openLauncher,
  openLauncherView,
  reloadExtensionsFromCommandCenter,
  waitForViewPage,
  waitForViewPane,
} from "#e2e/helpers/extension-host-views";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  addMarketplaceSourceThroughAgent,
  capturePluginManualReview,
  clickPluginControl,
  getPluginList,
  getPluginReferenceCatalog,
  installPluginThroughUi,
  openPluginCard,
  openPluginSettings,
  requirePluginManualReview,
  setPluginPresentation,
  waitUntilPluginOverview,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-P3B";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(process.cwd(), "test/e2e/fixtures/fs/plugins/plugin-extension-reads");
const CLI_ENTRY = resolve(process.cwd(), "../../apps/pixcode-cli/packages/cli/dist/pixcode.cjs");
const PLUGIN = "e2e-ext-reads";
const PLUGIN_ID = `${PLUGIN}@inline`;
/** The number of rounds of long history: the row mirror window cannot fit, and pages must be turned forward (same as the original PLM-JARVIS-1). */
const HISTORY_ROUNDS = 40;
const VIEW_ID = `${PLUGIN_ID}/rows`;
const LAUNCHER_ITEM = `${PLUGIN_ID}/open-rows`;
const MARKET = "e2e-ext-store-market";
const STORE_A = `e2e-ext-store-a@${MARKET}`;
const STORE_B = `e2e-ext-store-b@${MARKET}`;
const SEED_COUNT = 9;
const MARKER = "E2E_EXT_READS";
const PROMPT = `${MARKER}: Reply with exactly "upstream-e2e-ok" and no other text.`;
// Recorded reply (plugin-extension-sessions-read-1 of plugin-extension-sessions-read.json).
const REPLY = "deepseek-e2e-ok";

const evidence: Record<string, unknown> = {};
const screenshots: string[] = [];
const log = createExtensionLog();

function fixturesDir(): string {
  return join(getE2EAppDataPaths().homeDir, "fixtures", "extension-reads");
}

function grantsPath(): string {
  return join(resolveE2EStorageRoot(), "v2", "extensions", "grants.json");
}

async function readGrantsFile(): Promise<Record<string, unknown> | null> {
  const text = await readFile(grantsPath(), "utf8").catch(() => null);
  return text ? (JSON.parse(text) as Record<string, unknown>) : null;
}

async function activationOf(pluginId: string): Promise<string | null> {
  const activations = ((await readGrantsFile())?.activations ?? {}) as Record<
    string,
    { state?: string }
  >;
  return activations[pluginId]?.state ?? null;
}

/** The fixture plug-in is entered into plugins.dirs and enabled; the authorization record is pre-written (the authorization process is covered by PLM-EXT-P3A). */
async function seedPlugin(): Promise<void> {
  const target = fixturesDir();
  await mkdir(target, { recursive: true });
  await cp(join(FIXTURE_ROOT, PLUGIN), join(target, PLUGIN), { recursive: true, force: true });
  const configPath = join(getE2EAppDataPaths().homeDir, ".pixcode", "cli", "config.json");
  const config = JSON.parse(await readFile(configPath, "utf8").catch(() => "{}")) as Record<
    string,
    unknown
  >;
  const plugins = (config.plugins ?? {}) as Record<string, unknown>;
  await mkdir(join(getE2EAppDataPaths().homeDir, ".pixcode", "cli"), { recursive: true });
  await writeFile(
    configPath,
    JSON.stringify(
      {
        ...config,
        plugins: {
          ...plugins,
          enabled: true,
          dirs: [join(target, PLUGIN)],
          enabledPlugins: {
            ...((plugins.enabledPlugins ?? {}) as Record<string, boolean>),
            [PLUGIN_ID]: true,
          },
        },
      },
      null,
      2,
    ),
  );
  await mkdir(join(resolveE2EStorageRoot(), "v2", "extensions"), { recursive: true });
  await writeFile(
    grantsPath(),
    JSON.stringify({
      version: 1,
      plugins: {
        // Intentionally not writing consentRevision (old format): the meaning of the read-only position has not changed, and the old record is still valid (§17.12).
        [PLUGIN_ID]: {
          grants: ["sessions.read"],
          consentedVersion: "1.0.0",
          consentedAt: Date.now(),
        },
      },
    }),
  );
}

/** 9 seed sessions (titles starting with E2E_READS_SEED_), written only after the app exits. */
async function seedSessions(): Promise<void> {
  const home = getE2EAppDataPaths().homeDir;
  for (let index = 0; index < SEED_COUNT; index += 1) {
    await seedProviderReadinessHistoryFixture({
      cliEntryPoint: CLI_ENTRY,
      e2eHomeDir: home,
      workspacePath: DEFAULT_WORKSPACE,
      history: {
        sessionId: `sess_e2e_reads_seed_${index}`,
        title: `E2E_READS_SEED_${index}`,
        userText: `E2E_READS_SEED_USER_${index}`,
        assistantText: `E2E_READS_SEED_REPLY_${index}`,
        modelId: "missing-model",
        runtimeProviderId: "missing-provider",
        taskProviderId: "glm",
        assistantInputTokens: 0,
        assistantOutputTokens: 0,
      },
    });
  }
}

async function readFixtureState(): Promise<{ pid: number; activatedAt: number } | null> {
  const text = await readFile(join(fixturesDir(), "e2e-ext-reads-state.json"), "utf8").catch(
    () => null,
  );
  return text ? (JSON.parse(text) as { pid: number; activatedAt: number }) : null;
}

async function waitForLogAfter(
  from: number,
  predicate: (line: string) => boolean,
  message: string,
  timeout = 60000,
): Promise<string> {
  let found = "";
  await browser.waitUntil(
    async () => {
      found = (await log.lines()).slice(from).find(predicate) ?? "";
      return Boolean(found);
    },
    { timeout, interval: 500, timeoutMsg: message },
  );
  return found;
}

async function capture(label: string): Promise<void> {
  screenshots.push(await capturePluginManualReview(CASE_ID, label));
}

/** Open the splash page of the right panel and make sure it is actually visible (same as PLM-EXT-P3A). */
async function openVisibleLauncher(): Promise<void> {
  await openLauncher();
  await browser.waitUntil(
    async () => {
      if (await $('[data-side-pane-open-tab-item="browser"]').isDisplayed()) return true;
      await browser.execute(() => {
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "b",
            code: "KeyB",
            altKey: true,
            metaKey: true,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      return false;
    },
    { timeout: 15000, interval: 1000, timeoutMsg: "side pane launcher should be visible" },
  );
}

function activationRowSelector(pluginId: string): string {
  return `[data-testid="${TID_SIDE_PANE_EXTENSION_ACTIVATION}"][data-side-pane-open-tab-item="extension-activation:${pluginId}"]`;
}

async function readActivationRow(pluginId: string): Promise<string | null> {
  return browser.execute((selector) => {
    const row = document.querySelector<HTMLElement>(selector);
    return row ? (row.textContent ?? "") : null;
  }, activationRowSelector(pluginId));
}

async function waitForVisibleActivationRow(pluginId: string, message: string): Promise<void> {
  await openVisibleLauncher();
  await browser.waitUntil(async () => $(activationRowSelector(pluginId)).isDisplayed(), {
    timeout: 30000,
    interval: 300,
    timeoutMsg: message,
  });
  await browser.execute((selector) => {
    document.querySelector(selector)?.scrollIntoView({ block: "center" });
  }, activationRowSelector(pluginId));
}

async function clickActivationRow(pluginId: string): Promise<void> {
  const clicked = await browser.execute((selector) => {
    const row = document.querySelector<HTMLElement>(selector);
    row?.scrollIntoView({ block: "center" });
    row?.click();
    return Boolean(row);
  }, activationRowSelector(pluginId));
  if (!clicked) throw new Error(`the launcher has no activation row for ${pluginId}`);
}

async function readDialog(): Promise<string | null> {
  return browser.execute((id) => {
    const dialog = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return dialog ? (dialog.innerText ?? "") : null;
  }, TID_EXTENSION_ACTIVATION_DIALOG);
}

async function waitForDialog(message: string): Promise<string> {
  let text: string | null = null;
  await browser.waitUntil(
    async () => {
      text = await readDialog();
      return Boolean(text);
    },
    { timeout: 15000, interval: 200, timeoutMsg: message },
  );
  return text!;
}

async function waitForDialogClosed(message: string): Promise<void> {
  await browser.waitUntil(async () => (await readDialog()) === null, {
    timeout: 15000,
    timeoutMsg: message,
  });
}

/** Click the button with the text label in the dialog box (the cancel button does not have a testid, search it by the text). */
async function clickDialogButton(label: string): Promise<void> {
  const clicked = await browser.execute(
    (id, text) => {
      const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>(`[data-testid="${id}"] button`),
      ).find((element) => (element.textContent ?? "").trim() === text);
      button?.click();
      return Boolean(button);
    },
    TID_EXTENSION_ACTIVATION_DIALOG,
    label,
  );
  if (!clicked) throw new Error(`the activation dialog has no button "${label}"`);
}

async function confirmDialog(): Promise<void> {
  await browser.execute(
    (id, confirmTestId) => {
      document
        .querySelector<HTMLElement>(`[data-testid="${id}"] [data-testid="${confirmTestId}"]`)
        ?.click();
    },
    TID_EXTENSION_ACTIVATION_DIALOG,
    TID_CONFIRM_DIALOG_CONFIRM,
  );
  await waitForDialogClosed("the activation dialog should close after confirming");
}

/** Enter the plug-in store through the settings page, open the card and install it (enabled after installation, user level). */
async function installFromStore(pluginId: string): Promise<void> {
  await openPluginSettings();
  await clickPluginControl("plugin-store-segment-personal");
  await openPluginCard(pluginId);
  await installPluginThroughUi(pluginId);
  await clickPluginControl("plugin-store-detail-back");
  await clickTestIdByDom("desktop-top-nav-back");
}

describe("PLM-EXT-P3B extended session read connection and activation confirmation after store installation", () => {
  after(async () => {
    evidence.screenshots = screenshots;
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd(), "plm-ext-p3b-evidence.json"),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await restoreHandoffProbes().catch(() => undefined);
    await clearAppData();
  });

  it("List, upper limit, real-time row, readRows and reset after replacement", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    expect(process.env.E2E_PROVIDER_CAPTURE_MODE).toBe("replay");
    await seedPlugin();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        await seedSessions();
        await log.mark();
      },
    });
    await prepareV4ConversationE2E();
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (a) List: The first event after subscription is snapshot, and the seed sessions are in it.
    evidence.listSnapshot = await log.waitFor(
      (line) =>
        line.includes("E2E_READS_LIST kind=snapshot") && line.includes(`seeds=${SEED_COUNT}`),
      "the list snapshot should contain the seeded sessions",
      90000,
    );
    evidence.listPumpStarted = await log.waitFor(
      (line) => line.includes("[extensions]") && line.includes("session list pump started"),
      "the Window Host should start the session list pump",
    );

    // (b) Upper limit: 9 different sessions of the same plug-in, the first 8 received reset, the 9th was limit-exceeded; after that, all unsubscribes.
    const limitLine = await log.waitFor(
      (line) => line.includes("E2E_READS_LIMIT results="),
      "the limit probe should finish",
      180000,
    );
    evidence.limit = limitLine;
    const results = limitLine.split("results=")[1]!.trim().split(",");
    expect(results).toHaveLength(SEED_COUNT);
    expect(results.slice(0, 8).every((result) => result === "event:reset")).toBe(true);
    expect(results[8]).toBe("error:limit-exceeded");
    const connectionLine = await log.waitFor(
      (line) => line.includes("session read connection open connectionId=extension-host:"),
      "the Window Host should open the extension read connection",
    );
    evidence.readConnection = connectionLine;
    const gen = Number(/connectionId=extension-host:(\d+)/.exec(connectionLine)?.[1]);
    expect(gen).toBeGreaterThan(0);
    await log.waitFor(
      (line) => line.includes("E2E_READS_LIMIT released"),
      "the limit probe should release its subscriptions",
    );
    await browser.waitUntil(
      async () =>
        (await log.lines()).filter((line) => line.includes("session mirror released")).length >= 8,
      { timeout: 30000, timeoutMsg: "the Window Host should release the 8 probe mirrors" },
    );
    evidence.mirrorsSubscribed = (await log.lines()).filter((line) =>
      line.includes("session mirror subscribed"),
    ).length;

    // (c) Open the view; send a message on the interface: user rows and assistant replies appear in the view in real time, and the plug-in receives the rows increment.
    await openLauncherView(LAUNCHER_ITEM);
    await waitForViewPane(
      VIEW_ID,
      (item) => item.phase === "running" && item.displayed,
      "the rows view should be running",
    );
    const beforeSend = (await log.lines()).length;
    await sendV4Prompt(PROMPT);
    const pane = await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "the draft should become a session after the first send",
      60000,
    );
    const sessionId = pane.sessionId ?? "";
    evidence.sessionId = sessionId;
    await waitForV4AssistantMessageContaining(REPLY);
    const page = await waitForViewPage(
      VIEW_ID,
      (view) => view.text.includes(MARKER) && view.text.includes(REPLY),
      "the rows view should show the user row and the reply",
      60000,
    );
    evidence.viewPage = page;
    expect(page.dataset.sessionId).toBe(sessionId);
    evidence.watch = await waitForLogAfter(
      beforeSend,
      (line) => line.includes(`E2E_READS_WATCH session=${sessionId}`),
      "the extension should watch the new session",
    );
    evidence.reset = await waitForLogAfter(
      beforeSend,
      (line) => line.includes(`E2E_READS_ROWS session=${sessionId} kind=reset`),
      "the first rows event should be reset",
    );
    evidence.liveRows = await waitForLogAfter(
      beforeSend,
      (line) =>
        line.includes(`E2E_READS_ROWS session=${sessionId} kind=rows`) &&
        line.includes("reply=true"),
      "the reply should arrive as a live rows event",
    );
    evidence.readRows = await waitForLogAfter(
      beforeSend,
      (line) => line.includes(`E2E_READS_READROWS session=${sessionId}`),
      "readRows should return the session rows",
    );
    expect(String(evidence.readRows)).toContain("marker=true");
    evidence.conversation = await waitForLogAfter(
      beforeSend,
      (line) => line.includes(`E2E_READS_CONV session=${sessionId} phase=`),
      "the extension should receive the conversation state",
    );
    // Neither the line nor the session status is recorded: the original text of the prompt word cannot be included in the log.
    const readLines = (await log.lines()).filter((line) => line.includes("E2E_READS_"));
    expect(JSON.stringify(readLines)).not.toContain("Reply with exactly");
    await capture("reads-view-zh-CN-pixcode-light");
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await waitForViewPage(
      VIEW_ID,
      (view) => view.text.includes(REPLY),
      "the rows view should stay after switching presentation",
    );
    await capture("reads-view-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (d) Kill the extension process: the new generation is reactivated and resubscribed. The first event is reset, and there are complete rows in the image.
    const before = await readFixtureState();
    expect(before?.pid).toBeGreaterThan(0);
    const beforeKill = (await log.lines()).length;
    process.kill(before!.pid, "SIGKILL");
    await browser.waitUntil(async () => (await readFixtureState())?.pid !== before!.pid, {
      timeout: 60000,
      timeoutMsg: "the extension host should restart and re-activate the fixture",
    });
    evidence.resetAfterKill = await waitForLogAfter(
      beforeKill,
      (line) =>
        line.includes(`E2E_READS_ROWS session=${sessionId} kind=reset`) &&
        line.includes("marker=true") &&
        line.includes("reply=true"),
      "the new generation should start with a reset carrying the rows",
    );
    const reconnected = await waitForLogAfter(
      beforeKill,
      (line) => line.includes("session read connection open connectionId=extension-host:"),
      "the new generation should open its own read connection",
    );
    evidence.reconnected = reconnected;
    expect(Number(/connectionId=extension-host:(\d+)/.exec(reconnected)?.[1])).toBeGreaterThan(gen);
    evidence.closedOld = await waitForLogAfter(
      beforeKill,
      (line) => line.includes(`session read connection closed connectionId=extension-host:${gen}`),
      "the old generation's read connection should be released",
    );

    // (h) "Reload extension": The extension is reactivated and resubscribed. The first row event of this session is reset, with a complete row.
    // Host behavior, previously only asserted by the sample plugin use case PLM-JARVIS-1.
    const beforeReload = (await log.lines()).length;
    await reloadExtensionsFromCommandCenter();
    const firstAfterReload = await waitForLogAfter(
      beforeReload,
      (line) => line.includes(`E2E_READS_ROWS session=${sessionId} `),
      "the reloaded extension should subscribe to the session rows again",
      90000,
    );
    evidence.firstRowsAfterReload = firstAfterReload;
    expect(firstAfterReload).toContain("kind=reset");
    expect(firstAfterReload).toContain("marker=true");
    expect(firstAfterReload).toContain("reply=true");

    // (i) Long history: Import 40 rounds of sessions. Row mirroring leaves only the tail window (there is no first round in the window); extended use
    // readRows({ beforeRowId }) pages forward, hasMore does not become false until the first round.
    // Host behavior, previously only asserted by the sample plugin use case PLM-JARVIS-1.
    await installHandoffRpcProbe();
    const history = Array.from({ length: HISTORY_ROUNDS }, (_, index) => {
      const n = String(index + 1).padStart(3, "0");
      return [
        { role: "user", content: `E2E_READS_HISTORY_ASK_${n}` },
        { role: "assistant", content: `E2E_READS_HISTORY_REPLY_${n}` },
      ];
    }).flat();
    const beforeImport = (await log.lines()).length;
    const imported = await callHandoffHost<{ session: { sessionId: string } }>(
      ServiceChannels.PixCodeAgent,
      "createSession",
      [
        {
          workspacePath: DEFAULT_WORKSPACE,
          persistence: "immediate",
          importedHistory: { source: "claudeCode", title: "E2E_READS_HISTORY", messages: history },
        },
      ],
    );
    const historyId = imported.session.sessionId;
    const paged = await waitForLogAfter(
      beforeImport,
      (line) => line.includes(`E2E_READS_HISTORY session=${historyId} `),
      "the extension should page through the imported history",
      90000,
    );
    evidence.historyPaging = paged;
    const field = (name: string) => new RegExp(`\\b${name}=(\\S+)`).exec(paged)?.[1];
    expect(field("windowHasFirst")).toBe("false");
    expect(field("hasFirst")).toBe("true");
    expect(field("hasMore")).toBe("false");
    expect(Number(field("pages"))).toBeGreaterThanOrEqual(2);
    expect(Number(field("total"))).toBeGreaterThan(Number(field("window")));
    expect(Number(field("total"))).toBeGreaterThanOrEqual(HISTORY_ROUNDS * 2);
  });

  it("Extensions with codes installed in the store are not activated first: they remain deactivated if not activated, and activated after confirmation.", async function () {
    this.timeout(600000);
    requirePluginManualReview();
    // The e2e-ext-reads of the previous use case holds sessions.read: before installing the plug-in with code from the store, you must confirm it first.
    const market = join(fixturesDir(), "store-market");
    await cp(join(FIXTURE_ROOT, "store-market"), market, { recursive: true, force: true });
    await addMarketplaceSourceThroughAgent(market);
    await waitUntilPluginOverview(
      (overview) =>
        [STORE_A, STORE_B].every((id) =>
          overview.availablePlugins.some((plugin) => plugin.id === id),
        ),
      "the store fixture market should list both plugins",
      60000,
    );

    // (a) Installation A: Window Host is marked as pending, and the extension process does not activate it; the startup page displays "Confirmation Required".
    const beforeA = (await log.lines()).length;
    await installFromStore(STORE_A);
    evidence.heldA = await waitForLogAfter(
      beforeA,
      (line) => line.includes(`extension activation held plugin=${STORE_A}`),
      "the Window Host should hold the newly installed extension",
    );
    await browser.waitUntil(async () => (await activationOf(STORE_A)) === "pending", {
      timeout: 15000,
      timeoutMsg: "grants.json should record the pending activation",
    });
    await waitForVisibleActivationRow(
      STORE_A,
      "the launcher should show the needs-confirmation row",
    );
    evidence.rowA = await readActivationRow(STORE_A);
    // zh-CN locale copy: activation copy is asserted against the pinned zh-CN locale.
    expect(String(evidence.rowA)).toContain("需要确认");
    await capture("activation-row-zh-CN-pixcode-light");

    // (b) The dialog box lists the holders; "Inactive" → declined, the line disappears, the extension code does not run, and the skill remains as usual.
    await clickActivationRow(STORE_A);
    evidence.dialogA = await waitForDialog("the activation row should open the dialog");
    expect(String(evidence.dialogA)).toContain("的扩展代码？");
    expect(String(evidence.dialogA)).toContain(PLUGIN);
    expect(String(evidence.dialogA)).toContain("不激活时，插件的技能与 MCP 照常可用。");
    await capture("activation-dialog-zh-CN-pixcode-light");
    await clickDialogButton("不激活");
    await waitForDialogClosed("the activation dialog should close after declining");
    await browser.waitUntil(async () => (await activationOf(STORE_A)) === "declined", {
      timeout: 15000,
      timeoutMsg: "grants.json should record the declined activation",
    });
    await browser.waitUntil(async () => (await readActivationRow(STORE_A)) === null, {
      timeout: 15000,
      timeoutMsg: "the needs-confirmation row should disappear after declining",
    });
    const pluginA = (await getPluginList()).plugins.find((plugin) => plugin.id === STORE_A);
    evidence.pluginA = pluginA ? { id: pluginA.id, enabled: pluginA.enabled } : null;
    expect(pluginA?.enabled).toBe(true);
    const catalogA = (await getPluginReferenceCatalog()).plugins.find(
      (plugin) => plugin.pluginId === STORE_A,
    );
    evidence.catalogA = catalogA
      ? { enabled: catalogA.enabled, skills: catalogA.skillQualifiedNames }
      : null;
    expect(catalogA?.skillQualifiedNames.join(",")).toContain("e2e-store-skill-a");

    // (c) Installation B: Closing the dialog box (Esc) does not count as a decision, the line is still there; after confirmation, the extension process activates it.
    const beforeB = (await log.lines()).length;
    await installFromStore(STORE_B);
    await waitForLogAfter(
      beforeB,
      (line) => line.includes(`extension activation held plugin=${STORE_B}`),
      "the Window Host should hold the second extension",
    );
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await waitForVisibleActivationRow(STORE_B, "the launcher should show the row for B");
    evidence.rowB = await readActivationRow(STORE_B);
    expect(String(evidence.rowB)).toContain("Needs confirmation");
    await capture("activation-row-en-US-pixcode-dark");
    await clickActivationRow(STORE_B);
    evidence.dialogB = await waitForDialog("the activation row for B should open the dialog");
    expect(String(evidence.dialogB)).toContain("Activate the extension code of");
    await capture("activation-dialog-en-US-pixcode-dark");
    await browser.keys("Escape");
    await waitForDialogClosed("the activation dialog should close on Escape");
    expect(await activationOf(STORE_B)).toBe("pending");
    await waitForVisibleActivationRow(STORE_B, "the row should stay after dismissing the dialog");
    await clickActivationRow(STORE_B);
    await waitForDialog("the activation dialog should open again");
    const beforeAllow = (await log.lines()).length;
    await confirmDialog();
    evidence.activatedB = await waitForLogAfter(
      beforeAllow,
      (line) => line.includes(`E2E_STORE_ACTIVATED plugin=${STORE_B}`),
      "the extension host should activate B after confirming",
    );
    await browser.waitUntil(async () => (await activationOf(STORE_B)) === null, {
      timeout: 15000,
      timeoutMsg: "grants.json should drop the activation record after confirming",
    });
    await browser.waitUntil(async () => (await readActivationRow(STORE_B)) === null, {
      timeout: 15000,
      timeoutMsg: "the needs-confirmation row should disappear after confirming",
    });
    // A has not been activated.
    const activatedA = (await log.lines()).filter((line) =>
      line.includes(`E2E_STORE_ACTIVATED plugin=${STORE_A}`),
    );
    evidence.activatedA = activatedA;
    expect(activatedA).toEqual([]);
    evidence.grantsFile = await readGrantsFile();
  });
});
