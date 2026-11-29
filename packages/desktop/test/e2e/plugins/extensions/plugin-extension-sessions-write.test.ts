// PLM-EXT-P3C: Extensions write sessions via ctx.sessions.* (docs/plugins/extension-host.md §17.3, §17.8, §17.10 step 3,
// §18.1 H10).
// Isolation HOME:
// - Pure JS fixture extension e2e-ext-writes (test/e2e/fixtures/fs/plugins/plugin-extension-writes/) via plugins.dirs
//   Loading, manifest declaration sessions.write; authorization records are pre-written into grants.json of the isolation HOME (the authorization process is covered by PLM-EXT-P3A).
//   It has a command in the status bar of the input box: each click reads the step file written by the use case, executes the ctx.sessions.* operations in sequence, and writes the results to the log.
// - Model replay (plugin-extension-sessions-write.json): create, send, and change models (only hit when the request body is deepseek-v4-pro)
//   One fixture each with interruption (controlled flow gate).
// - Mobile phone: wdio's remote control fixture acts as a local Web front end and fake relay (web-remote-control-auth-gate-fixture.ts registers this spec).
// Runtime evidence: Main log (E2E_WRITES_* of fixture), Window Host project tree, audit file, DOM of desktop and mobile phone, screenshots.
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { ServiceChannels } from "@pixcode/shared";
import { EXTENSION_SESSION_CONSENT_REVISION } from "@pixcode/shared/extension-host";
import type { ProjectTask, ProjectTree } from "@pixcode/services";
import {
  TID_EXTENSION_PERMISSIONS,
  TID_EXTENSION_PERMISSIONS_ACTION,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_TASK_ITEM,
  TID_V4_SESSION_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
} from "#e2e/helpers/desktop-app";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  clickSlot,
  createExtensionLog,
  waitForSlot,
  writePluginDirsConfig,
} from "#e2e/helpers/extension-host-views";
import { waitForControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  callHandoffHost,
  installHandoffRpcProbe,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";
import {
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_SECONDARY_MODEL,
  ensureUpstreamModelForE2E,
} from "#e2e/helpers/upstream-provider";
import {
  prepareV4ConversationE2E,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  capturePluginManualReview,
  openInstalledPluginSettingsDetail,
  openPluginManagementSettings,
  requirePluginManualReview,
  setPluginPresentation,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-P3C";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(process.cwd(), "test/e2e/fixtures/fs/plugins/plugin-extension-writes");
const PLUGIN = "e2e-ext-writes";
const PLUGIN_ID = `${PLUGIN}@inline`;
const SLOT_ITEM = `${PLUGIN_ID}/run`;
const CREATE_PROMPT = "E2E_P3C_CREATE: reply with the create marker.";
const SEND_PROMPT = "E2E_P3C_SEND: reply with the send marker.";
const MODEL_PROMPT = "E2E_P3C_MODEL: reply with the model marker.";
const INTERRUPT_PROMPT = "E2E_P3C_INTERRUPT: start a long reply.";
const STREAM_PROMPT = "E2E_P3C_STREAM: reply in several parts.";
const STREAM_REPLY =
  "E2E_P3C_STREAM_PART_1 E2E_P3C_STREAM_PART_2 E2E_P3C_STREAM_PART_3 E2E_P3C_STREAM_DONE";
const FAIL_PROMPT = "E2E_P3C_FAIL: this request fails.";
const AFTER_DELETE_PROMPT = "E2E_P3C_AFTER_DELETE: the task is gone.";
const FORGED_TEXT = "E2E_P3C_FORGED";
const RENAMED = "E2E P3C renamed";
const CREATE_REQUEST_ID = "e2e-p3c-create";
const SEND_REQUEST_ID = "e2e-p3c-send";
const LABEL_SELECTOR = '[data-v4-user-input-source-kind="extension"]';
// zh-CN locale copy: localized session labels used for matching the pinned zh-CN locale.
const LABELS = { "zh-CN": `来自插件 ${PLUGIN}`, "en-US": `From plugin ${PLUGIN}` } as const;
const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd();

interface SessionRef {
  kind: "app";
  sourceServerId: string;
  workspacePath: string;
  sessionId: string;
  workspaceIdentity?: string;
  project?: { kind: "app"; sourceServerId: string; projectId: string };
}
interface Op {
  name: string;
  input: Record<string, unknown>;
  subscribeRows?: boolean;
  /** As a result, continue to subscribe to its rows as soon as there is a session, writing one row for each event E2E_WRITES_WATCH. */
  watchRows?: boolean;
}
interface OpResult {
  ok?: Record<string, unknown> & {
    session?: SessionRef;
    operation?: { commandId: string };
    requestId?: string;
  };
  error?: string;
  rows?: string;
}

const evidence: Record<string, unknown> = {};
const screenshots: string[] = [];
const log = createExtensionLog();
let seq = 0;

function fixturesDir(): string {
  return join(getE2EAppDataPaths().homeDir, "fixtures", "extension-writes");
}

function extensionsDataPath(...parts: string[]): string {
  return join(resolveE2EStorageRoot(), "v2", "extensions", ...parts);
}

/** The fixture plug-in is entered into plugins.dirs and enabled; the authorization record is pre-written (the authorization process is covered by PLM-EXT-P3A). */
async function seedPlugin(): Promise<void> {
  const target = fixturesDir();
  await mkdir(target, { recursive: true });
  await cp(join(FIXTURE_ROOT, PLUGIN), join(target, PLUGIN), { recursive: true, force: true });
  await writePluginDirsConfig([join(target, PLUGIN)], [PLUGIN_ID]);
  await mkdir(extensionsDataPath(), { recursive: true });
  await writeFile(
    extensionsDataPath("grants.json"),
    JSON.stringify({
      version: 1,
      plugins: {
        [PLUGIN_ID]: {
          grants: ["sessions.write"],
          consentedVersion: "1.0.0",
          consentedAt: Date.now(),
          // Current session stall meaning (§17.12): Old records without this field are to be revalidated and the migration is overwritten by PLM-EXT-P3E.
          consentRevision: EXTENSION_SESSION_CONSENT_REVISION,
        },
      },
    }),
  );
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
    { timeout, interval: 300, timeoutMsg: message },
  );
  return found;
}

/** Write the step file, click the status bar command, wait for this step to be executed, and return the result (JSON and error code in the log) according to the operation sequence number. */
async function runStep(label: string, ops: Op[]): Promise<OpResult[]> {
  seq += 1;
  const current = seq;
  await writeFile(
    join(fixturesDir(), "e2e-ext-writes-step.json"),
    JSON.stringify({ seq: current, ops }),
  );
  const from = (await log.lines()).length;
  await waitForSlot(SLOT_ITEM, (slot) => slot.text.includes("E2E writes"), "the run slot");
  await clickSlot(SLOT_ITEM);
  await waitForLogAfter(
    from,
    (line) => line.includes(`E2E_WRITES_DONE seq=${current}`),
    `${label}: the extension should finish step ${current}`,
    120000,
  );
  const lines = (await log.lines()).slice(from);
  const results = ops.map((_op, index): OpResult => {
    const marker = `E2E_WRITES_RESULT seq=${current} index=${index} `;
    const line = lines.find((entry) => entry.includes(marker)) ?? "";
    const rows = lines.find((entry) =>
      entry.includes(`E2E_WRITES_ROWS seq=${current} index=${index} `),
    );
    const ok = /\bok=(.*)$/.exec(line)?.[1];
    const error = /\berror=(\S+)/.exec(line)?.[1];
    return {
      ...(ok !== undefined ? { ok: JSON.parse(ok) as OpResult["ok"] } : {}),
      ...(error ? { error } : {}),
      ...(rows ? { rows: rows.slice(rows.indexOf("session=")) } : {}),
    };
  });
  evidence[`step-${current}-${label}`] = results;
  return results;
}

async function readTask(id: string): Promise<ProjectTask> {
  const tree = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [{}]);
  const task = tree.tasks.find((value) => value.taskId === id);
  if (!task) throw new Error(`the product task is absent: ${id}`);
  return task;
}

async function readLabels(): Promise<string[]> {
  return browser.execute(
    (selector) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)).map(
        (element) => element.innerText ?? "",
      ),
    LABEL_SELECTOR,
  );
}

async function waitForLabels(count: number, message: string): Promise<string[]> {
  let labels: string[] = [];
  await browser.waitUntil(
    async () => {
      labels = await readLabels();
      return labels.length === count;
    },
    { timeout: 30000, interval: 300, timeoutMsg: message },
  );
  return labels;
}

async function capture(label: string): Promise<void> {
  screenshots.push(await capturePluginManualReview(CASE_ID, label));
}

interface PermissionsUi {
  text: string;
  actions: Array<{ capability: string; outcome: string }>;
}

async function readPermissions(): Promise<PermissionsUi | null> {
  return browser.execute(
    (sectionTestId, actionTestId, id) => {
      const section = document.querySelector<HTMLElement>(
        `[data-testid="${sectionTestId}"][data-plugin-id="${id}"]`,
      );
      if (!section) return null;
      return {
        text: section.innerText ?? "",
        actions: Array.from(
          section.querySelectorAll<HTMLElement>(`[data-testid="${actionTestId}"]`),
        ).map((row) => ({
          capability: row.dataset.capability ?? "",
          outcome: row.dataset.outcome ?? "",
        })),
      };
    },
    TID_EXTENSION_PERMISSIONS,
    TID_EXTENSION_PERMISSIONS_ACTION,
    PLUGIN_ID,
  );
}

/** Return to the workspace from the plug-in details page: When returning to the details page, first return to the plug-in list, and then return to the settings page. */
async function leaveSettings(): Promise<void> {
  await browser.waitUntil(
    async () => {
      if (!(await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isExisting())) return true;
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 5000 }).catch(() => undefined);
      return false;
    },
    { timeout: 30000, interval: 500, timeoutMsg: "the settings page should close" },
  );
}

async function readAudit(): Promise<{ text: string; lines: Array<Record<string, unknown>> }> {
  const dir = extensionsDataPath("audit");
  const names = (await readdir(dir).catch(() => [] as string[])).filter((name) =>
    name.endsWith(".jsonl"),
  );
  let text = "";
  for (const name of names.sort()) text += await readFile(join(dir, name), "utf8");
  return {
    text,
    lines: text
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe("PLM-EXT-P3C extension via ctx.sessions.* Write sessions", () => {
  let sessionId = "";
  let mobile: Browser | undefined;
  let page: Page | undefined;

  after(async () => {
    evidence.screenshots = screenshots;
    await writeFile(
      join(artifacts, "plm-ext-p3c-evidence.json"),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await page
      ?.screenshot({ path: join(artifacts, "plm-ext-p3c-mobile-last.png") })
      .catch(() => {});
    await mobile?.close();
    await restoreHandoffProbes().catch(() => undefined);
    await clearAppData();
  });

  it("Create new, subscribe immediately, idempotent retry, change model, interrupt, organize and open; source identification, audit and reject forged sources", async function () {
    this.timeout(900000);
    requirePluginManualReview();
    expect(process.env.E2E_PROVIDER_CAPTURE_MODE).toBe("replay");
    await seedPlugin();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        await log.mark();
      },
    });
    await prepareV4ConversationE2E();
    // The target model of H10: the same provider as the default model, and the playback fixtures are distinguished by the model name in the request body.
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    evidence.activated = await log.waitFor(
      (line) => line.includes(`E2E_WRITES_ACTIVATED plugin=${PLUGIN_ID}`),
      "the write fixture should activate",
      90000,
    );

    // (a) Projects in the default workspace.
    const [projects] = await runStep("projects", [
      { name: "listProjects", input: { query: "PixCodeProject" } },
    ]);
    const project = (
      projects!.ok as { projects: Array<{ project: NonNullable<SessionRef["project"]> }> }
    ).projects[0]!.project;
    expect(project.projectId).toBeTruthy();

    // (b) Create a new session and subscribe to the row as soon as the result arrives (the timing of the subscription immediately after creation); create the same requestId again and get the same session.
    const [created, createdAgain] = await runStep("create", [
      {
        name: "createSession",
        input: { project, prompt: CREATE_PROMPT, requestId: CREATE_REQUEST_ID },
        subscribeRows: true,
      },
      {
        name: "createSession",
        input: { project, prompt: CREATE_PROMPT, requestId: CREATE_REQUEST_ID },
      },
    ]);
    expect(created!.ok).toMatchObject({
      requestId: CREATE_REQUEST_ID,
      creation: "created",
      firstInput: "accepted",
    });
    sessionId = created!.ok!.session!.sessionId;
    expect(created!.ok!.session!.project?.projectId).toBe(project.projectId);
    expect(createdAgain!.ok?.session?.sessionId).toBe(sessionId);
    // Subscribe immediately after creation: the first event must be reset and cannot be unavailable.
    expect(created!.rows).toMatch(/kind=reset/);

    // (c) Open the session: Switch to it on the desktop; the user line shows "From plugin e2e-ext-writes" and the reply comes from the playback fixture.
    const [opened] = await runStep("open", [{ name: "openSession", input: { sessionId } }]);
    expect(opened!.ok).toMatchObject({ status: "opened" });
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === sessionId,
      "the desktop should open the plugin session",
      30000,
    );
    await waitForV4AssistantMessageContaining("E2E_P3C_CREATE_DONE", 90000);
    expect(await waitForLabels(1, "the first user row should carry the plugin label")).toEqual([
      LABELS["zh-CN"],
    ]);
    await installHandoffRpcProbe();
    const createdTask = await readTask(sessionId);
    evidence.createdTask = { projectId: createdTask.projectId, title: createdTask.title };
    expect(createdTask.projectId).toBe(project.projectId);

    // (d) The same requestId is sent twice: the same command, only one message appears.
    const [sent, sentAgain] = await runStep("send", [
      {
        name: "sendToSession",
        input: { sessionId, prompt: SEND_PROMPT, requestId: SEND_REQUEST_ID },
      },
      {
        name: "sendToSession",
        input: { sessionId, prompt: SEND_PROMPT, requestId: SEND_REQUEST_ID },
      },
    ]);
    expect(sent!.ok).toMatchObject({ requestId: SEND_REQUEST_ID, admission: "accepted" });
    expect(sentAgain!.ok?.operation?.commandId).toBe(sent!.ok?.operation?.commandId);
    await waitForV4AssistantMessageContaining("E2E_P3C_SEND_DONE", 90000);
    await waitForLabels(2, "a retried send should add exactly one user row");

    // (e) H10: Send with model; the playback fixture will hit only when the model in the request body is deepseek-v4-pro. requestId is filled in by the extension process.
    const [modeled] = await runStep("model", [
      {
        name: "sendToSession",
        // Use providerId/modelId: In the first run, only modelId will be reported as invalid-input (the only match failed). Bringing provider is the only one.
        input: {
          sessionId,
          prompt: MODEL_PROMPT,
          model: `${UPSTREAM_PROVIDER_ID}/${UPSTREAM_SECONDARY_MODEL}`,
        },
      },
    ]);
    expect(modeled!.ok).toMatchObject({ admission: "accepted" });
    expect(modeled!.ok?.requestId).toMatch(/^[0-9a-f-]{36}$/);
    await waitForV4AssistantMessageContaining("E2E_P3C_MODEL_DONE", 90000);
    await waitForLabels(3, "the model send should add one user row");

    // (f) Interruption: The controlled flow stops at the gate, reads the executionId, and then interrupts.
    const [running] = await runStep("interrupt-send", [
      { name: "sendToSession", input: { sessionId, prompt: INTERRUPT_PROMPT } },
    ]);
    expect(running!.ok).toMatchObject({ admission: "accepted" });
    await waitForControlledReplay("p3c-interrupt-target");
    const [summary] = await runStep("summary", [
      { name: "readSession", input: { sessionId, view: "summary" } },
    ]);
    const executionId = (summary!.ok as { summary: { executionId?: string; status: string } })
      .summary.executionId;
    expect(executionId).toBeTruthy();
    const [interrupted] = await runStep("interrupt", [
      { name: "interruptSession", input: { sessionId, expectedExecutionId: executionId } },
    ]);
    expect(interrupted!.ok).toMatchObject({ status: "applied" });
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === sessionId && !snapshot.canStop,
      "the interrupted turn should stop",
      60000,
    );

    // (g) Organize: rename, pin to top, archive, unarchive, and open.
    const organized = await runStep("organize", [
      { name: "renameSession", input: { sessionId, title: RENAMED } },
      { name: "setSessionPinned", input: { sessionId, pinned: true } },
      { name: "setSessionArchived", input: { sessionId, archived: true } },
      { name: "setSessionArchived", input: { sessionId, archived: false } },
      { name: "openSession", input: { sessionId } },
    ]);
    expect(organized.slice(0, 4).map((result) => result.ok?.status)).toEqual([
      "applied",
      "applied",
      "applied",
      "applied",
    ]);
    expect(organized[4]!.ok).toMatchObject({ status: "opened" });
    await browser.waitUntil(
      async () => {
        const task = await readTask(sessionId);
        return task.title === RENAMED && task.pinned === true && task.archived === false;
      },
      { timeout: 30000, timeoutMsg: "rename, pin and unarchive should be durable" },
    );
    evidence.organizedTask = await readTask(sessionId).then(({ title, pinned, archived }) => ({
      title,
      pinned,
      archived,
    }));

    // (h) Rendering process forges extension source: Host's connection scope is rejected, and no more messages are sent in the session.
    evidence.forged = await callHandoffHost(
      ServiceChannels.PixCodeAgent,
      "sendConversationCommandV4",
      [
        {
          workspacePath: DEFAULT_WORKSPACE,
          envelope: {
            commandId: `e2e-p3c-forged-${Date.now()}`,
            clientId: "e2e-p3c-forged",
            sessionId,
            type: "sendText",
            payload: { text: FORGED_TEXT, source: { kind: "extension", pluginId: PLUGIN_ID } },
            issuedAt: Date.now(),
          },
        },
      ],
    ).then(
      () => "accepted",
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    expect(String(evidence.forged)).toContain("fault.command.extensionSourceUntrusted");
    // (g) First archive, then unarchive, and then open. The archive cleanup in the sidebar may remove the session from the pane before "opening".
    // After the pane is opened and reloaded, there are no rows until the loading is complete, so wait until exactly 4 rows are reached, not just read once.
    // If the fake messages are accepted, the number will be 5 and it will still fail.
    // The cleanup falls after "Open" and the pane stops on the new draft. This is a product problem caused by the sidebar cleaning with expired snapshots. It has been fixed in useProjectTree
    // (Open tasks during reading skip cleaning), Can’t Wait 4 here is a regression.
    await waitForLabels(4, "the forged send should not add a user row");

    // (i) Desktop screenshot: The four user lines are all marked (light in Chinese, dark in English).
    await capture("labels-zh-CN-pixcode-light");
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await browser.waitUntil(
      async () => (await readLabels()).every((label) => label === LABELS["en-US"]),
      { timeout: 15000, timeoutMsg: "the labels should switch to English" },
    );
    await capture("labels-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (j) "Recent Operations" on the plug-in details page: the last 10 lines include sorting, opening and interrupting; all successful.
    await openPluginManagementSettings();
    await openInstalledPluginSettingsDetail(PLUGIN_ID);
    let permissions: PermissionsUi | null = null;
    await browser.waitUntil(
      async () => {
        permissions = await readPermissions();
        const capabilities = permissions?.actions.map((action) => action.capability) ?? [];
        return [
          "sessions.openSession",
          "sessions.setSessionArchived",
          "sessions.setSessionPinned",
          "sessions.renameSession",
          "sessions.interruptSession",
        ].every((capability) => capabilities.includes(capability));
      },
      { timeout: 30000, interval: 300, timeoutMsg: "recent actions should list the writes" },
    );
    evidence.permissions = permissions;
    const permissionsUi = permissions as PermissionsUi | null;
    expect(permissionsUi!.actions.every((action) => action.outcome === "ok")).toBe(true);
    expect(permissionsUi!.text).toContain("重命名会话");
    await capture("recent-actions-zh-CN-pixcode-light");
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    await browser.waitUntil(
      async () => ((await readPermissions())?.text ?? "").includes("Renamed a session"),
      { timeout: 15000, timeoutMsg: "recent actions should switch to English" },
    );
    await capture("recent-actions-en-US-pixcode-dark");
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });
    await leaveSettings();

    // (k) Audit: One line for each writing action, with requestId, target and prompt word length; no prompt word text is included.
    const audit = await readAudit();
    const writes = audit.lines.filter((line) => String(line.capability).startsWith("sessions."));
    evidence.audit = writes;
    expect(writes.length).toBeGreaterThanOrEqual(13);
    const createRow = writes.find(
      (line) =>
        line.capability === "sessions.createSession" && line.requestId === CREATE_REQUEST_ID,
    );
    expect(createRow).toMatchObject({
      grant: "sessions.write",
      outcome: "ok",
      promptChars: CREATE_PROMPT.length,
      target: { sessionId, projectId: project.projectId },
    });
    expect(
      writes.find(
        (line) =>
          line.capability === "sessions.sendToSession" && line.requestId === SEND_REQUEST_ID,
      ),
    ).toMatchObject({ commandId: sent!.ok?.operation?.commandId, promptChars: SEND_PROMPT.length });
    for (const marker of ["E2E_P3C_CREATE", "E2E_P3C_SEND", "E2E_P3C_MODEL", RENAMED])
      expect(audit.text).not.toContain(marker);

    // (m)–(o) Increment of row mirroring, signals after failure and deletion of this round. Host behavior, previously only asserted by the sample plug-in use case PLM-JARVIS-1, 2.
    // (m) During streaming: Replies arrive in four segments (fixture p3c-stream, 1.5 seconds apart), with extended row subscriptions running this round
    // Rows are received in increments paragraph by paragraph, and the word count of the assistant text is incremented; it ends with completedSuccess and a complete reply.
    const streamFrom = (await log.lines()).length;
    const [streamed] = await runStep("stream", [
      { name: "createSession", input: { project, prompt: STREAM_PROMPT }, watchRows: true },
    ]);
    const streamId = streamed!.ok!.session!.sessionId;
    const streamDone = await waitForLogAfter(
      streamFrom,
      (line) =>
        line.includes(`E2E_WRITES_WATCH session=${streamId} `) &&
        line.includes("turns=completedSuccess"),
      "the streamed turn should complete in the rows mirror",
      90000,
    );
    const watchLines = (await log.lines())
      .slice(streamFrom)
      .filter((line) => line.includes(`E2E_WRITES_WATCH session=${streamId} `));
    evidence.streamWatch = watchLines;
    expect(Number(/replyChars=(\d+)/.exec(streamDone)?.[1])).toBe(STREAM_REPLY.length);
    const runningChars = watchLines
      .filter((line) => line.includes(" kind=rows ") && line.includes("turns=running "))
      .map((line) => Number(/replyChars=(\d+)/.exec(line)?.[1]))
      .filter((chars) => chars > 0);
    const distinctChars = [...new Set(runningChars)];
    evidence.streamRunningChars = distinctChars;
    expect(distinctChars.length).toBeGreaterThanOrEqual(2);
    expect(distinctChars).toEqual([...distinctChars].sort((a, b) => a - b));
    expect(distinctChars.at(-1)!).toBeLessThan(STREAM_REPLY.length);

    // (n) Failure of this round: The service provider returns 400 (fixture p3c-fail), and the extended image shows that the turnHeader of this round is failed.
    const failFrom = (await log.lines()).length;
    const [failedCreate] = await runStep("fail", [
      { name: "createSession", input: { project, prompt: FAIL_PROMPT }, watchRows: true },
    ]);
    const failId = failedCreate!.ok!.session!.sessionId;
    evidence.failedTurn = await waitForLogAfter(
      failFrom,
      (line) =>
        line.includes(`E2E_WRITES_WATCH session=${failId} `) && line.includes("turns=failed "),
      "the extension should see the failed turn in the rows mirror",
      90000,
    );

    // (o) Host deletion task (same path as "Delete" in the sidebar): then sendToSession reports forbidden (it cannot be found in the project tree);
    // Already open row subscriptions are not closed (the session is still in the CLI). §18.3 "Signals deleted from the brain" describes this behavior.
    const failTask = await readTask(failId);
    await callHandoffHost(ServiceChannels.PixCodeTask, "deleteTask", [
      {
        taskId: failId,
        workspacePath: failTask.workspacePath,
        ...(failTask.workspaceIdentity ? { workspaceIdentity: failTask.workspaceIdentity } : {}),
      },
    ]);
    const [sentAfterDelete] = await runStep("send-after-delete", [
      { name: "sendToSession", input: { sessionId: failId, prompt: AFTER_DELETE_PROMPT } },
    ]);
    evidence.sendAfterDelete = sentAfterDelete;
    expect(sentAfterDelete!.error).toBe("forbidden");
    const endedAfterDelete = (await log.lines())
      .slice(failFrom)
      .filter((line) => line.includes(`E2E_WRITES_WATCH session=${failId} ended=`));
    evidence.watchEndedAfterDelete = endedAfterDelete;
    expect(endedAfterDelete).toEqual([]);
    await runStep("unwatch", [
      { name: "unwatchRows", input: { sessionId: streamId } },
      { name: "unwatchRows", input: { sessionId: failId } },
    ]);
  });

  it('The mobile phone remote control displays the same "from plug-in" logo', async function () {
    this.timeout(300000);
    requirePluginManualReview();
    expect(sessionId).toBeTruthy();
    const endpoint = process.env.PIXCODE_WEB_REMOTE_CONTROL_URL;
    if (!endpoint) throw new Error("the mobile Web fixture is not configured for this spec");
    const pairingUrl = await obtainUnreadPairingUrl(new URL(endpoint).origin);
    mobile = await chromium.launch({
      ...(process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE
        ? { executablePath: process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE }
        : { channel: "chrome" }),
      headless: true,
    });
    const context = await mobile.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    await seedMobileFixtureLogin(context);
    page = await context.newPage();
    await openMobilePairingPage(page, pairingUrl, {
      artifactDir: artifacts,
      caseMarker: "P3C",
      phase: "pairing",
      readySelector: '[data-testid="sidebar"], [data-mobile-page="chat"]',
    });
    await showMobileTaskHome(page);
    for (const toggle of await page.getByTestId("virtual-project-toggle").all()) {
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    }
    await page.getByTestId(testId(TID_TASK_ITEM, sessionId)).first().click();
    await page
      .locator(`[data-testid^="${TID_V4_SESSION_PANE}-"][data-session-id="${sessionId}"]`)
      .waitFor();
    await page.locator(LABEL_SELECTOR).first().waitFor();
    const mobileLabels = await page.locator(LABEL_SELECTOR).allTextContents();
    evidence.mobileLabels = mobileLabels;
    expect(mobileLabels).toEqual([
      LABELS["zh-CN"],
      LABELS["zh-CN"],
      LABELS["zh-CN"],
      LABELS["zh-CN"],
    ]);
    const layout = await page.evaluate(() => ({
      width: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    }));
    expect(layout).toEqual({ width: 390, overflow: false });
    const shot = join(artifacts, "plm-ext-p3c-mobile-labels-zh-CN-light.png");
    await page.screenshot({ path: shot });
    screenshots.push(shot);
  });
});
