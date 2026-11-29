// PLM-EXT-P3E: Plug-in answers approval, questions and switches permission modes (docs/plugins/extension-host.md §17.12).
// Isolation HOME:
// - Pure JS fixture extension e2e-ext-approvals (test/e2e/fixtures/fs/plugins/plugin-extension-approvals/) via plugins.dirs
//   Loading, manifest statement sessions.write; pre-written into grants.json is the old format record before this stage (without consentRevision),
//   First, verify that it returns to pending authorization and can be used only after re-authorization through the real authorization dialog box (§17.12 "Already authorized and needs to be re-confirmed"). It's in the input box status bar
//   There is a command: read the step file written by the use case once per click, perform ctx.sessions.* operations in sequence, or subscribe/unsubscribe interaction, and write the results to the log.
// - Model uses replay (plugin-extension-session-approvals.json): Write triggers approval, AskUserQuestion triggers questions; the final text is only in
//   tool_result is hit with the corresponding tool id, so the reply appears to prove that the approval, rejection, or answer came back to the model.
// - In the second half, change the list to apply for sessions.fullAccess, and grant full access through "Reload Extension" and the real authorization dialog.
// Runtime evidence: Main log (E2E_APPROVALS_* of fixture), Window Host project tree, files on disk, audit files, dialog DOM, screenshots.
import { access, cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, normalize, resolve } from "node:path";
import { ServiceChannels } from "@pixcode/shared";
import { EXTENSION_SESSION_CONSENT_REVISION } from "@pixcode/shared/extension-host";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_EXTENSION_GRANT_DIALOG,
  TID_SIDE_PANE_EXTENSION_GRANT,
} from "@pixcode/shared/test-ids";
import type { ProjectTree } from "@pixcode/services";
import { DEFAULT_WORKSPACE, clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimeRoot, resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  clickSlot,
  createExtensionLog,
  openLauncher,
  waitForSlot,
  writePluginDirsConfig,
} from "#e2e/helpers/extension-host-views";
import { callHandoffHost, installHandoffRpcProbe } from "#e2e/helpers/remote-project-handoff-probe";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";
import {
  capturePluginManualReview,
  requirePluginManualReview,
  setPluginPresentation,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_ID = "PLM-EXT-P3E";
// WDIO uses packages/desktop as cwd; parse according to cwd, and the path remains unchanged after upgrading and moving spec.
const FIXTURE_ROOT = resolve(
  process.cwd(),
  "test/e2e/fixtures/fs/plugins/plugin-extension-approvals",
);
const PLUGIN = "e2e-ext-approvals";
const PLUGIN_ID = `${PLUGIN}@inline`;
const SLOT_ITEM = `${PLUGIN_ID}/run`;
const PROMPTS = {
  outside: "E2E_P3E_OUTSIDE: a session the user started outside the plugin project.",
  allow: "E2E_P3E_ALLOW: write the allow file.",
  deny: "E2E_P3E_DENY: write the deny file.",
  ask: "E2E_P3E_ASK: ask me a question.",
  host: "E2E_P3E_HOST: write the host file.",
  mode: "E2E_P3E_MODE: reply with the mode marker.",
  yolo: "E2E_P3E_YOLO: reply with the yolo marker.",
  full: "E2E_P3E_FULL: write the full access file.",
} as const;
const QUESTION = "E2E_P3E_ASK_QUESTION: which answer?";
const ANSWER = "E2E_P3E_ANSWER_B";
const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR ?? process.cwd();

interface Op {
  name: string;
  input?: Record<string, unknown>;
}
interface OpResult {
  ok?: Record<string, unknown> & {
    status?: string;
    creation?: string;
    session?: { sessionId: string; workspacePath: string; project?: { projectId: string } };
  };
  error?: string;
}
interface InteractionLine {
  id: string;
  kind: string;
  options: string[];
}
interface InteractionsEvent {
  session: string;
  mode: string;
  interactions: InteractionLine[];
}

const evidence: Record<string, unknown> = {};
const screenshots: string[] = [];
const log = createExtensionLog();
let seq = 0;

function fixturesDir(): string {
  return join(getE2EAppDataPaths().homeDir, "fixtures", "extension-approvals");
}

function extensionsDataPath(...parts: string[]): string {
  return join(resolveE2EStorageRoot(), "v2", "extensions", ...parts);
}

function outputPath(name: string): string {
  return join(resolveE2ERuntimeRoot(), "plugin-extension-approvals", name);
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

async function writeManifestGrants(grants: string[]): Promise<void> {
  const path = join(fixturesDir(), PLUGIN, ".pixcode-plugin", "plugin.json");
  const manifest = JSON.parse(await readFile(path, "utf8")) as {
    extension: { grants: string[] };
  };
  manifest.extension.grants = grants;
  await writeFile(path, JSON.stringify(manifest, null, 2));
}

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
        // Old format (pre-P3e): no consentRevision, processed as 1, need to reconfirm.
        [PLUGIN_ID]: {
          grants: ["sessions.write"],
          consentedVersion: "1.0.0",
          consentedAt: Date.now(),
        },
      },
    }),
  );
  await mkdir(join(resolveE2ERuntimeRoot(), "plugin-extension-approvals"), { recursive: true });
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

/** Write the step file, click the status bar command, and wait for this step to be executed; the results are returned by serial number. */
async function runStep(label: string, ops: Op[]): Promise<OpResult[]> {
  seq += 1;
  const current = seq;
  await writeFile(
    join(fixturesDir(), "e2e-ext-approvals-step.json"),
    JSON.stringify({ seq: current, ops }),
  );
  const from = (await log.lines()).length;
  await waitForSlot(SLOT_ITEM, (slot) => slot.text.includes("E2E approvals"), "the run slot");
  await clickSlot(SLOT_ITEM);
  await waitForLogAfter(
    from,
    (line) => line.includes(`E2E_APPROVALS_DONE seq=${current}`),
    `${label}: the extension should finish step ${current}`,
    120000,
  );
  const results: OpResult[] = [];
  for (const line of (await log.lines()).slice(from)) {
    const match = new RegExp(`E2E_APPROVALS_RESULT seq=${current} index=(\\d+) `).exec(line);
    if (!match) continue;
    const ok = /\bok=(.*)$/.exec(line)?.[1];
    const error = /\berror=(\S+)/.exec(line)?.[1];
    results[Number(match[1])] = {
      ...(ok !== undefined ? { ok: JSON.parse(ok) as OpResult["ok"] } : {}),
      ...(error ? { error } : {}),
    };
  }
  evidence[`step-${current}-${label}`] = results;
  return results;
}

function parseEvent(line: string): InteractionsEvent | null {
  const match = /E2E_APPROVALS_EVENT session=(\S+) mode=(\S+) interactions=(.*)$/.exec(line);
  if (!match) return null;
  return {
    session: match[1]!,
    mode: match[2]!,
    interactions: JSON.parse(match[3]!) as InteractionLine[],
  };
}

/** Wait for the interaction event that meets the conditions for this session after the from line. */
async function waitForEvent(
  from: number,
  sessionId: string,
  predicate: (event: InteractionsEvent) => boolean,
  message: string,
  timeout = 60000,
): Promise<InteractionsEvent> {
  let event: InteractionsEvent | null = null;
  await browser.waitUntil(
    async () => {
      for (const line of (await log.lines()).slice(from)) {
        const parsed = parseEvent(line);
        if (parsed?.session === sessionId && predicate(parsed)) {
          event = parsed;
          return true;
        }
      }
      return false;
    },
    { timeout, interval: 300, timeoutMsg: message },
  );
  return event!;
}

function optionId(interaction: InteractionLine, kind: string): string {
  const option = interaction.options.find((entry) => entry.startsWith(`${kind}:`));
  if (!option) throw new Error(`the interaction has no ${kind} option: ${interaction.options}`);
  return option.slice(kind.length + 1);
}

function createdSession(result: OpResult | undefined, label: string) {
  if (!result?.ok) throw new Error(`${label} failed: ${result?.error ?? "no result"}`);
  expect(result.ok).toMatchObject({ creation: "created" });
  return result.ok.session!;
}

async function hasHostPermissionDialog(): Promise<boolean> {
  return waitForV4PermissionDialog(500)
    .then(() => true)
    .catch(() => false);
}

/** The plug-in creates a session, subscribes to its interaction, opens it on the desktop, and returns the session id and log position when the subscription started. */
async function createWatchedSession(label: string, prompt: string, mode?: string) {
  const created = await runStep(`${label}-create`, [
    { name: "createSession", input: { prompt, ...(mode ? { mode } : {}) } },
  ]);
  const session = createdSession(created[0], `${label}: createSession`);
  const from = (await log.lines()).length;
  const watched = await runStep(`${label}-watch`, [
    { name: "watch", input: { sessionId: session.sessionId } },
    { name: "openSession", input: { sessionId: session.sessionId } },
  ]);
  expect(watched[1]?.ok).toMatchObject({ status: "opened" });
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === session.sessionId,
    `${label}: the desktop should open the plugin session`,
    30000,
  );
  return { session, from };
}

async function readAudit(): Promise<Array<Record<string, unknown>>> {
  const dir = extensionsDataPath("audit");
  const names = (await readdir(dir).catch(() => [] as string[])).filter((name) =>
    name.endsWith(".jsonl"),
  );
  let text = "";
  for (const name of names.sort()) text += await readFile(join(dir, name), "utf8");
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

async function runReloadFromCommandCenter(): Promise<void> {
  await $('[data-testid="sidebar-search-open"]').click();
  const input = $('[role="dialog"] [cmdk-input]');
  await input.waitForDisplayed({ timeout: 10000 });
  // zh-CN locale copy: the command query and approval-dialog matchers assert against the pinned zh-CN locale.
  await input.setValue(">重新加载扩展");
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const item = Array.from(
          document.querySelectorAll<HTMLElement>('[role="dialog"] [cmdk-item]'),
        ).find((element) => /重新加载扩展|Reload extensions/.test(element.textContent ?? ""));
        if (!item) return false;
        item.click();
        return true;
      }),
    { timeout: 10000, timeoutMsg: "command center should list Reload extensions" },
  );
}

function grantRowSelector(): string {
  return `[data-testid="${TID_SIDE_PANE_EXTENSION_GRANT}"][data-side-pane-open-tab-item="extension-grant:${PLUGIN_ID}"]`;
}

async function readDialog(): Promise<string | null> {
  return browser.execute((id) => {
    const dialog = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return dialog ? (dialog.innerText ?? "") : null;
  }, TID_EXTENSION_GRANT_DIALOG);
}

/** "Authorization required" line on the startup page → Authorization dialog box; return to the dialog box text. */
async function openGrantDialog(): Promise<string> {
  await openLauncher();
  await browser.waitUntil(async () => $(grantRowSelector()).isDisplayed(), {
    timeout: 60000,
    interval: 300,
    timeoutMsg: "the launcher should show the needs-consent row",
  });
  await browser.execute((selector) => {
    const row = document.querySelector<HTMLElement>(selector);
    row?.scrollIntoView({ block: "center" });
    row?.click();
  }, grantRowSelector());
  let text: string | null = null;
  await browser.waitUntil(
    async () => {
      text = await readDialog();
      return Boolean(text);
    },
    { timeout: 15000, interval: 200, timeoutMsg: "the grant row should open the consent dialog" },
  );
  return text!;
}

/** Click OK on the authorization dialog box and wait for it to close. */
async function confirmGrantDialog(): Promise<void> {
  await browser.execute(
    (id, confirmTestId) => {
      document
        .querySelector<HTMLElement>(`[data-testid="${id}"] [data-testid="${confirmTestId}"]`)
        ?.click();
    },
    TID_EXTENSION_GRANT_DIALOG,
    TID_CONFIRM_DIALOG_CONFIRM,
  );
  await browser.waitUntil(async () => (await readDialog()) === null, {
    timeout: 15000,
    timeoutMsg: "the consent dialog should close after granting",
  });
}

async function readGrantRecord(): Promise<Record<string, unknown> | undefined> {
  const text = await readFile(extensionsDataPath("grants.json"), "utf8").catch(() => null);
  if (!text) return undefined;
  const file = JSON.parse(text) as { plugins?: Record<string, Record<string, unknown>> };
  return file.plugins?.[PLUGIN_ID];
}

describe("PLM-EXT-P3E plug-in answers approval, questions and switches permission modes", () => {
  after(async () => {
    evidence.screenshots = screenshots;
    await writeFile(
      join(artifacts, "plm-ext-p3e-evidence.json"),
      JSON.stringify(evidence, null, 2),
    ).catch(() => undefined);
    await clearAppData();
  });

  it("Sessions in the plug-in project: approve, reject, answer questions, switch modes; apply for and authorize full access; sessions outside the project are forbidden", async function () {
    this.timeout(1200000);
    requirePluginManualReview();
    expect(process.env.E2E_PROVIDER_CAPTURE_MODE).toBe("replay");
    await seedPlugin();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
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
    const activated = await log.waitFor(
      (line) => line.includes(`E2E_APPROVALS_ACTIVATED plugin=${PLUGIN_ID}`),
      "the approvals fixture should activate",
      90000,
    );
    const dataPath = JSON.parse(/dataPath=(".*")$/.exec(activated)![1]!) as string;
    evidence.dataPath = dataPath;
    await installHandoffRpcProbe();

    // (0) Old authorization record (without consentRevision): The session capability is reported as not-granted, and the startup page displays "Authorization Required"; the dialog box states the three new capabilities.
    //     After re-authorization, the record is written to the current revision, and subsequent steps (forbidden, approved, rejected outside the project...) prove that the authorization has taken effect.
    const stale = await runStep("stale-grant", [
      { name: "setPermissionMode", input: { sessionId: "missing", mode: "guarded" } },
    ]);
    expect(stale[0]?.error).toBe("not-granted");
    const reconsent = await openGrantDialog();
    evidence.reconsentDialog = reconsent;
    expect(reconsent).toContain(`允许「${PLUGIN}」读取和操作会话？`);
    expect(reconsent).toContain(
      "插件项目里的会话：插件还能替你批准或拒绝工具调用、回答 Agent 的提问、切换权限模式。",
    );
    expect(reconsent).not.toContain("完全访问：");
    screenshots.push(
      await capturePluginManualReview(CASE_ID, "reconsent-dialog-zh-CN-pixcode-light"),
    );
    await confirmGrantDialog();
    await browser.waitUntil(
      async () => (await readGrantRecord())?.consentRevision === EXTENSION_SESSION_CONSENT_REVISION,
      { timeout: 15000, timeoutMsg: "re-granting should write the current consent revision" },
    );
    evidence.reconsentRecord = await readGrantRecord();
    await browser.waitUntil(async () => !(await $(grantRowSelector()).isExisting()), {
      timeout: 15000,
      timeoutMsg: "the needs-consent row should disappear after re-granting",
    });

    // (a) Sessions created by users in the main interface (not in plug-in projects): subscription, reply, and switching are forbidden.
    await sendV4Prompt(PROMPTS.outside);
    const outside = await waitForV4Pane(
      (snapshot) =>
        Boolean(snapshot.sessionId && snapshot.sessionId !== "draft") &&
        snapshot.timelineText.includes("E2E_P3E_OUTSIDE_DONE"),
      "the user's own session should reply",
      60000,
    );
    const outsideId = outside.sessionId!;
    const outsideFrom = (await log.lines()).length;
    const outsideStep = await runStep("outside", [
      { name: "watch", input: { sessionId: outsideId } },
      {
        name: "resolveInteraction",
        input: { sessionId: outsideId, interactionId: "missing", answer: { optionId: "allow" } },
      },
      { name: "setPermissionMode", input: { sessionId: outsideId, mode: "guarded" } },
    ]);
    expect(outsideStep[1]?.error).toBe("forbidden");
    expect(outsideStep[2]?.error).toBe("forbidden");
    evidence.outsideWatchError = await waitForLogAfter(
      outsideFrom,
      (line) => line.includes(`E2E_APPROVALS_WATCH_ERROR session=${outsideId}`),
      "watching a session outside the plugin project should end with an error",
    );
    expect(String(evidence.outsideWatchError)).toContain("error=forbidden");

    // (b) Approval once: The host approval panel and the plug-in see the same interaction; after the plug-in answers, the panel disappears and the tool is executed (the file is written).
    const allow = await createWatchedSession("allow", PROMPTS.allow);
    const allowEvent = await waitForEvent(
      allow.from,
      allow.session.sessionId,
      (event) => event.interactions.some((entry) => entry.kind === "permission"),
      "the plugin should see the Write approval",
    );
    expect(allowEvent.mode).toBe("build");
    const allowInteraction = allowEvent.interactions[0]!;
    evidence.allowInteraction = allowInteraction;
    await waitForV4PermissionDialog();
    // Tool row status in the row image (host behavior, previously only asserted by PLM-JARVIS-2): pendingApproval.
    const allowRowsFrom = (await log.lines()).length;
    await runStep("allow-rows", [
      { name: "watchRows", input: { sessionId: allow.session.sessionId } },
    ]);
    const pendingRows = await waitForLogAfter(
      allowRowsFrom,
      (line) =>
        line.includes(`E2E_APPROVALS_ROWS session=${allow.session.sessionId} `) &&
        /tools=(\S*,)?Write:pendingApproval\b/.test(line),
      "the rows mirror should show the Write tool row waiting for approval",
    );
    evidence.allowRowsPending = pendingRows;
    screenshots.push(
      await capturePluginManualReview(CASE_ID, "host-panel-before-zh-CN-pixcode-light"),
    );
    const allowAnswer = await runStep("allow-answer", [
      {
        name: "resolveInteraction",
        input: {
          sessionId: allow.session.sessionId,
          interactionId: allowInteraction.id,
          answer: { optionId: optionId(allowInteraction, "allowOnce") },
        },
      },
    ]);
    expect(allowAnswer[0]?.ok).toEqual({ status: "accepted" });
    await waitForEvent(
      allow.from,
      allow.session.sessionId,
      (event) => event.interactions.length === 0,
      "the approval should disappear after the plugin answered",
    );
    await browser.waitUntil(async () => !(await hasHostPermissionDialog()), {
      timeout: 30000,
      interval: 300,
      timeoutMsg: "the host permission panel should disappear after the plugin answered",
    });
    await waitForV4AssistantMessageContaining("E2E_P3E_ALLOW_DONE", 90000);
    expect(await exists(outputPath("allow.txt"))).toBe(true);
    // After approval the tool is executed: the same tool row changes to success.
    evidence.allowRowsDone = await waitForLogAfter(
      allowRowsFrom,
      (line) =>
        line.includes(`E2E_APPROVALS_ROWS session=${allow.session.sessionId} `) &&
        /tools=(\S*,)?Write:success\b/.test(line),
      "the rows mirror should show the Write tool row succeeded",
    );
    await runStep("allow-unwatch-rows", [
      { name: "unwatchRows", input: { sessionId: allow.session.sessionId } },
    ]);

    // (c) Rejection: The tool is not executed (the file is not written) and the model receives a rejection result.
    const deny = await createWatchedSession("deny", PROMPTS.deny);
    const denyEvent = await waitForEvent(
      deny.from,
      deny.session.sessionId,
      (event) => event.interactions.some((entry) => entry.kind === "permission"),
      "the plugin should see the second Write approval",
    );
    const denyInteraction = denyEvent.interactions[0]!;
    const denied = await runStep("deny-answer", [
      {
        name: "resolveInteraction",
        input: {
          sessionId: deny.session.sessionId,
          interactionId: denyInteraction.id,
          answer: { optionId: optionId(denyInteraction, "deny") },
        },
      },
    ]);
    expect(denied[0]?.ok).toEqual({ status: "accepted" });
    await waitForV4AssistantMessageContaining("E2E_P3E_DENY_DONE", 90000);
    expect(await exists(outputPath("deny.txt"))).toBe(false);

    // (d) Answer AskUserQuestion: The answer is entered into the next request (the final fixture requires the answer in the request body).
    const ask = await createWatchedSession("ask", PROMPTS.ask);
    const askEvent = await waitForEvent(
      ask.from,
      ask.session.sessionId,
      (event) => event.interactions.some((entry) => entry.kind === "userInput"),
      "the plugin should see the AskUserQuestion interaction",
    );
    const askInteraction = askEvent.interactions[0]!;
    // Originally caused by PLM-JARVIS-2 assertion: the question seen by the plug-in has options given by the model.
    expect(askInteraction.options).toEqual([
      `question:${QUESTION}`,
      "choice:E2E_P3E_ANSWER_A",
      `choice:${ANSWER}`,
    ]);
    const answered = await runStep("ask-answer", [
      {
        name: "resolveInteraction",
        input: {
          sessionId: ask.session.sessionId,
          interactionId: askInteraction.id,
          // The same shape as the host's answer (the content of ElicitationDialog: answers is based on the original text of the question, answer_<serial number>, answer for a single question).
          answer: {
            action: "accept",
            content: { answers: { [QUESTION]: ANSWER }, answer_0: ANSWER, answer: ANSWER },
          },
        },
      },
    ]);
    expect(answered[0]?.ok).toEqual({ status: "accepted" });
    await waitForV4AssistantMessageContaining("E2E_P3E_ASK_GOT_B", 90000);

    // (e) The host answers first: the plug-in then uses the same interactive answer to get stale without issuing a command.
    const host = await createWatchedSession("host", PROMPTS.host);
    const hostEvent = await waitForEvent(
      host.from,
      host.session.sessionId,
      (event) => event.interactions.some((entry) => entry.kind === "permission"),
      "the plugin should see the host-answered approval",
    );
    await approveV4Permission();
    await waitForEvent(
      host.from,
      host.session.sessionId,
      (event) => event.interactions.length === 0,
      "the approval should disappear after the host answered",
    );
    const late = await runStep("host-late-answer", [
      {
        name: "resolveInteraction",
        input: {
          sessionId: host.session.sessionId,
          interactionId: hostEvent.interactions[0]!.id,
          answer: { optionId: optionId(hostEvent.interactions[0]!, "allowOnce") },
        },
      },
    ]);
    expect(late[0]?.ok).toEqual({ status: "stale" });
    await waitForV4AssistantMessageContaining("E2E_P3E_HOST_DONE", 90000);

    // (f) Switch permission mode; yolo is always not-declared when full access is not requested.
    const mode = await createWatchedSession("mode", PROMPTS.mode);
    // Reason for repair (PLM-EXT-P3E occasionally "cannot see guarded" in the first run): The submitted input is run in the mode when submitted, and the CLI is applied again when the round starts.
    // (turn.ts "session_persistence" → applySubmissionExecutionState). The first input of createSession is submitted by build,
    // Switching to guarded before the first round starts, it is changed back to build as soon as the round starts; when the two changes fall on the same frame, the plug-in only sees the final build.
    // This is the existing semantics of the CLI (the host interface is the same), so wait until the first round is completed before switching; in the first round, use createSession.mode in another mode.
    await waitForV4AssistantMessageContaining("E2E_P3E_MODE_DONE", 90000);
    await waitForEvent(
      mode.from,
      mode.session.sessionId,
      (event) => event.mode === "build",
      "the plugin should see the initial mode",
    );
    const switched = await runStep("mode-switch", [
      { name: "setPermissionMode", input: { sessionId: mode.session.sessionId, mode: "guarded" } },
    ]);
    expect(switched[0]?.ok).toEqual({ status: "accepted" });
    await waitForEvent(
      mode.from,
      mode.session.sessionId,
      (event) => event.mode === "guarded",
      "the plugin should see the guarded mode",
    );
    const refused = await runStep("mode-refused", [
      { name: "setPermissionMode", input: { sessionId: mode.session.sessionId, mode: "guarded" } },
      { name: "setPermissionMode", input: { sessionId: mode.session.sessionId, mode: "yolo" } },
      { name: "createSession", input: { prompt: PROMPTS.yolo, mode: "yolo" } },
    ]);
    expect(refused[0]?.ok).toEqual({ status: "unchanged" });
    expect(refused[1]?.error).toBe("not-declared");
    expect(refused[2]?.error).toBe("not-declared");

    // (g) List application sessions.fullAccess: After reloading, return to "Authorization Required", write a separate line for full access in the authorization dialog box; yolo is available after authorization.
    await writeManifestGrants(["sessions.fullAccess"]);
    const reloadFrom = (await log.lines()).length;
    await runReloadFromCommandCenter();
    await waitForLogAfter(
      reloadFrom,
      (line) => line.includes(`E2E_APPROVALS_ACTIVATED plugin=${PLUGIN_ID}`),
      "the extension should activate again after reloading",
      90000,
    );
    const notGranted = await runStep("full-not-granted", [
      { name: "setPermissionMode", input: { sessionId: mode.session.sessionId, mode: "yolo" } },
    ]);
    expect(notGranted[0]?.error).toBe("not-granted");
    const dialog = await openGrantDialog();
    evidence.fullAccessDialog = dialog;
    expect(dialog).toContain(`允许「${PLUGIN}」读取和操作会话？`);
    expect(dialog).toContain("插件项目里的会话：插件还能替你批准或拒绝工具调用");
    expect(dialog).toContain("完全访问：插件可以把它项目里的会话切到完全访问");
    screenshots.push(
      await capturePluginManualReview(CASE_ID, "full-access-dialog-zh-CN-pixcode-light"),
    );
    await confirmGrantDialog();
    const grantedFrom = (await log.lines()).length;
    const granted = await runStep("full-granted", [
      { name: "watch", input: { sessionId: mode.session.sessionId } },
      { name: "setPermissionMode", input: { sessionId: mode.session.sessionId, mode: "yolo" } },
      { name: "createSession", input: { prompt: PROMPTS.yolo, mode: "yolo" } },
    ]);
    expect(granted[1]?.ok).toEqual({ status: "accepted" });
    await waitForEvent(
      grantedFrom,
      mode.session.sessionId,
      (event) => event.mode === "yolo",
      "the plugin should see full access after the grant",
    );
    const yoloSession = createdSession(granted[2], "createSession with mode yolo");
    const yoloFrom = (await log.lines()).length;
    await runStep("yolo-watch", [{ name: "watch", input: { sessionId: yoloSession.sessionId } }]);
    await waitForEvent(
      yoloFrom,
      yoloSession.sessionId,
      (event) => event.mode === "yolo",
      "a session created with mode yolo should start in full access",
    );
    // The original reason is PLM-JARVIS-2 assertion: you can switch back to build after full access, and the plug-in sees build.
    const backFrom = (await log.lines()).length;
    const back = await runStep("mode-back", [
      { name: "setPermissionMode", input: { sessionId: mode.session.sessionId, mode: "build" } },
    ]);
    expect(back[0]?.ok).toEqual({ status: "accepted" });
    await waitForEvent(
      backFrom,
      mode.session.sessionId,
      (event) => event.mode === "build",
      "the plugin should see build again after leaving full access",
    );

    // (h) Select "Allow and switch to full access": the mode changes to yolo and the tool is executed.
    const full = await createWatchedSession("full", PROMPTS.full);
    const fullEvent = await waitForEvent(
      full.from,
      full.session.sessionId,
      (event) =>
        event.interactions.some((entry) =>
          entry.options.some((option) => option.startsWith("fullAccess:")),
        ),
      "the approval should offer full access",
    );
    const fullInteraction = fullEvent.interactions[0]!;
    const fullAnswer = await runStep("full-answer", [
      {
        name: "resolveInteraction",
        input: {
          sessionId: full.session.sessionId,
          interactionId: fullInteraction.id,
          answer: { optionId: optionId(fullInteraction, "fullAccess") },
        },
      },
    ]);
    expect(fullAnswer[0]?.ok).toEqual({ status: "accepted" });
    await waitForEvent(
      full.from,
      full.session.sessionId,
      (event) => event.mode === "yolo" && event.interactions.length === 0,
      "answering with full access should switch the session to yolo",
    );
    await waitForV4AssistantMessageContaining("E2E_P3E_FULL_DONE", 90000);
    expect(await exists(outputPath("full.txt"))).toBe(true);
    await setPluginPresentation({
      locale: "en-US",
      theme: "pixcode-dark",
      width: 1400,
      height: 900,
    });
    screenshots.push(
      await capturePluginManualReview(CASE_ID, "after-full-access-en-US-pixcode-dark"),
    );
    await setPluginPresentation({
      locale: "zh-CN",
      theme: "pixcode-light",
      width: 1400,
      height: 900,
    });

    // (i) Plug-in sessions are all in the plug-in project; plug-ins only see permission and userInput interactions.
    const tree = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [{}]);
    const workspace = normalize(join(dataPath, "workspace"));
    const projectIds = new Set(
      tree.projects
        .filter((project) => project.roots.some((root) => normalize(root.rootPath) === workspace))
        .map((project) => project.id),
    );
    for (const session of [allow, deny, ask, host, mode, full].map((entry) => entry.session))
      expect(projectIds.has(session.project!.projectId)).toBe(true);
    const kinds = new Set(
      (await log.lines())
        .map(parseEvent)
        .flatMap((event) => event?.interactions.map((entry) => entry.kind) ?? []),
    );
    evidence.interactionKinds = [...kinds];
    expect([...kinds].every((kind) => kind === "permission" || kind === "userInput")).toBe(true);

    // (j) Audit: answer each time, switch one line, have categories and choices, no questions, answers and prompt words.
    const audit = (await readAudit()).filter((row) => row.pluginId === PLUGIN_ID);
    const answers = audit.filter((row) => row.capability === "sessions.resolveInteraction");
    const switches = audit.filter((row) => row.capability === "sessions.setPermissionMode");
    evidence.auditAnswers = answers;
    evidence.auditSwitches = switches;
    expect(answers.map((row) => row.choice)).toEqual(
      expect.arrayContaining(["allowOnce", "deny", "answer", "fullAccess"]),
    );
    expect(answers.find((row) => row.choice === "answer")?.interactionKind).toBe("userInput");
    expect(answers.some((row) => row.errorCode === "result.stale")).toBe(true);
    expect(switches.some((row) => row.mode === "guarded" && row.outcome === "ok")).toBe(true);
    expect(switches.some((row) => row.errorCode === "not-declared")).toBe(true);
    expect(switches.some((row) => row.mode === "yolo" && row.outcome === "ok")).toBe(true);
    const auditText = JSON.stringify(audit);
    for (const secret of [QUESTION, ANSWER, PROMPTS.allow, PROMPTS.ask])
      expect(auditText).not.toContain(secret);
  });
});
