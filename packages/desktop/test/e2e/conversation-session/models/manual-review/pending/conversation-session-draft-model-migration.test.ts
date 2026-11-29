// DMM: Server-side rule-driven draft model migration, see docs/chat/draft-model-migration.md for specifications.
// The rules are issued through the local client/configs fixture; the Provider uses case-local replay to assert the model field of the upstream request.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_CHAT_MODEL_GUIDE,
  TID_CHAT_MODEL_GUIDE_DISMISS,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_V4_COMPOSER,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  pinE2ELocale,
  seedSettings,
} from "#e2e/helpers/desktop-app";
import { startHelpConfigFixture } from "#e2e/helpers/help-client-config-fixture";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import { seedReplayProvider } from "#e2e/helpers/model-provider-restart";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  clickV4Send,
  getV4ComposerText,
  getV4ModelConfig,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4PromptAndWaitAccepted,
  setV4ComposerText,
  switchV4Model,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";

const CASE_NAME = "conversation-session-draft-model-migration";
// The same as the default ID when the user is created from the official template; Provider ownership is determined by templateId, not guessed by ID.
const OFFICIAL_PROVIDER_ID = "account-provider-standard-api";
const CUSTOM_PROVIDER_ID = "e2e-dmm-custom";
// Use a neutral name for the model: the test will be exported with the open source, and no real pending release or migration plan can appear.
const SOURCE_MODEL = "e2e-dmm-model-a";
const TARGET_MODEL = "e2e-dmm-model-b";
const REASONING = "disabled";
const TASK_SCOPE_KEY = JSON.stringify(["desktop", "local", null]);
const NOTICE_KEY = "pixcode-draft-model-migration-notice:v1";
// The server issues a refresh interval of 60 seconds; wait slightly longer than this to allow the ClientConfigService snapshot to expire.
const REFRESH_INTERVAL_SECONDS = 60;
const REFRESH_WAIT_MS = (REFRESH_INTERVAL_SECONDS + 2) * 1000;
const EVIDENCE_DIR = join(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? join(process.cwd(), ".e2e-artifacts"),
  CASE_NAME,
);

type ReplayServer = Awaited<ReturnType<typeof startConversationModelProviderReplayServer>>;
type ConfigFixture = Awaited<ReturnType<typeof startHelpConfigFixture>>;

let replay: ReplayServer | null = null;
let control: ConfigFixture | null = null;

// The bubble copy only comes from the server-side notice; the curly braces are used to confirm that the copy is displayed as the original text without placeholder replacement.
// The CJK notice copy below matches the zh-CN locale resource; keep it byte-identical.
const NOTICE_ZH_CN = "E2E 草稿模型已切换为 e2e-dmm-model-b {toModel}";
const NOTICE_ZH = "E2E 同语种文案：草稿模型已切换";
const NOTICE_EN = "E2E draft model switched to e2e-dmm-model-b";
const NOTICE_EN_LONG =
  `E2E long notice: ${"the draft model now follows the latest server rule. ".repeat(4)}`.trim();

type Notice = Record<string, string>;

function clientConfigs(revision?: number, notice?: Notice) {
  return {
    clientConfigRefreshIntervalSeconds: REFRESH_INTERVAL_SECONDS,
    ...(revision
      ? {
          draftModelMigration: {
            revision,
            targetModelId: TARGET_MODEL,
            sourceModelIds: [SOURCE_MODEL],
            ...(notice ? { notice } : {}),
          },
        }
      : {}),
  };
}

const recentKey = (scopeKey: string) => `pixcode-composer-recent:v2:${scopeKey}`;
const markerKey = (scopeKey: string) => `pixcode-draft-model-migration:v1:${scopeKey}`;
const rootDraftKey = (scopeKey: string) => `pixcode-v4-composer-project-drafts:v1:${scopeKey}`;
const guide = () => $(`[data-testid="${TID_CHAT_MODEL_GUIDE}"]`);
const INFLIGHT_PROMPT = "E2E_DMM_INFLIGHT_SEND reply with fixed content.";

type StoredRootDraft = { text?: string; modelSelection?: { modelId?: string } };

function readStorage(key: string): Promise<unknown> {
  return browser.execute((storageKey) => {
    const raw = window.localStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as unknown) : null;
  }, key);
}

async function writeRecent(scopeKey: string, providerId: string, modelId: string, mode: string) {
  await browser.execute(
    (key, value) => window.localStorage.setItem(key, JSON.stringify(value)),
    recentKey(scopeKey),
    {
      modelSelection: { providerId, modelId, options: { reasoningLevel: REASONING } },
      mode,
      order: 1,
    },
  );
}

async function readProjectScopeKey(): Promise<string> {
  const projectId = await browser.execute((workspacePath) => {
    const state = (
      window as Window & {
        __pixcodeSessionStoreE2E?: {
          getState(): { workspaces: Record<string, { draftProjectId?: string | null }> };
        };
      }
    ).__pixcodeSessionStoreE2E?.getState().workspaces[workspacePath];
    return state?.draftProjectId ?? null;
  }, DEFAULT_WORKSPACE);
  if (!projectId)
    throw new Error(
      "default project draft has no project ownership; cannot compute the Recent scope",
    );
  return JSON.stringify(["desktop", "local", projectId]);
}

async function startTaskDraft() {
  const button = $('[data-testid="virtual-project-new-task"]');
  await $('[data-testid="conversation-section"]').moveTo();
  await button.waitForDisplayed();
  await button.click();
  await browser.waitUntil(
    async () =>
      (await getV4PaneSnapshot()).sessionId === "draft" &&
      (await browser.execute((pendingKey) => {
        const w = window as unknown as {
          __pixcodeTabStoreE2E: { getState(): { activeWorkspacePath: string } };
        };
        const pending = JSON.parse(localStorage.getItem(pendingKey) ?? "null");
        return Boolean(
          pending?.workspacePath &&
          pending.workspacePath === w.__pixcodeTabStoreE2E.getState().activeWorkspacePath,
        );
      }, `pixcode-pending-task-draft:v1:${TASK_SCOPE_KEY}`)),
    { timeout: 30_000, timeoutMsg: "task-section draft is not ready" },
  );
}

async function waitForComposerModel(providerId: string, modelId: string, message: string) {
  let latest = await getV4ModelConfig();
  await browser
    .waitUntil(
      async () => {
        latest = await getV4ModelConfig();
        return latest.provider === providerId && latest.model === modelId;
      },
      { timeout: 30_000 },
    )
    .catch((error: unknown) => {
      throw new Error(`${message}: ${JSON.stringify(latest)}`, { cause: error });
    });
}

async function waitForStorage(
  key: string,
  predicate: (value: unknown) => boolean,
  message: string,
) {
  let latest: unknown = null;
  await browser
    .waitUntil(
      async () => {
        latest = await readStorage(key);
        return predicate(latest);
      },
      { timeout: 15_000 },
    )
    .catch((error: unknown) => {
      throw new Error(`${message}: ${JSON.stringify(latest)}`, { cause: error });
    });
}

function waitForMarker(scopeKey: string, source: "recent" | "rootDraft", revision: number) {
  return waitForStorage(
    markerKey(scopeKey),
    (value) => (value as Record<string, unknown> | null)?.[source] === revision,
    `${scopeKey} ${source} migration marker did not become ${revision}`,
  );
}

async function readRootDraftMarker(scopeKey: string) {
  return ((await readStorage(markerKey(scopeKey))) as { rootDraft?: unknown } | null)?.rootDraft;
}

async function expectNoGuide(noticeRevision: number) {
  // The prompt mark is written only when the bubble is displayed; the mark remains unchanged and the bubble does not exist, indicating that there will be no further prompts this time.
  expect(await readStorage(NOTICE_KEY)).toEqual({ revision: noticeRevision });
  expect(await guide().isExisting()).toBe(false);
}

async function expectGuide(noticeRevision: number, expectedText: string) {
  await guide().waitForDisplayed({ timeout: 15_000 });
  expect((await guide().getText()).trim()).toBe(expectedText);
  await waitForStorage(
    NOTICE_KEY,
    (value) => (value as { revision?: unknown } | null)?.revision === noticeRevision,
    "notice marker was not written after the bubble appeared",
  );
  await capture(`guide-r${noticeRevision}`);
}

async function expectGuideAndDismiss(noticeRevision: number, text: string) {
  await expectGuide(noticeRevision, text);
  await $(`[data-testid="${TID_CHAT_MODEL_GUIDE_DISMISS}"]`).click();
  await guide().waitForDisplayed({ reverse: true, timeout: 10_000 });
}

async function expectGuideLayout(options: { wrapped: boolean }) {
  const layout = await browser.execute(
    (guideTestId, triggerTestId, composerTestId) => {
      // Radix Tooltip also renders a hidden copy of role=tooltip, only the one that is actually displayed.
      const guide = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid="${guideTestId}"]`),
      ).find((element) => !element.closest('[role="tooltip"]'));
      const bubble = guide?.closest<HTMLElement>('[data-slot="tooltip-content"]');
      const trigger = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid="${triggerTestId}"]`),
      ).find((element) => element.getClientRects().length > 0);
      const composer = trigger?.closest<HTMLElement>(`[data-testid="${composerTestId}"]`);
      const text = guide?.firstElementChild as HTMLElement | null | undefined;
      if (!bubble || !trigger || !composer || !text) return null;
      const box = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, height: rect.height };
      };
      return {
        bubble: box(bubble),
        trigger: box(trigger),
        composer: box(composer),
        textHeight: text.getBoundingClientRect().height,
        // When line-height is normal, the height of a single line is estimated to be 1.2 times the font size.
        lineHeight:
          Number.parseFloat(getComputedStyle(text).lineHeight) ||
          Number.parseFloat(getComputedStyle(text).fontSize) * 1.2,
        viewport: window.innerWidth,
      };
    },
    TID_CHAT_MODEL_GUIDE,
    TID_CHAT_MODEL_SELECT_TRIGGER,
    TID_V4_COMPOSER,
  );
  if (!layout) throw new Error("bubble, model button, or input not found");
  const detail = JSON.stringify(layout);
  // The desktop input box is wide enough: the right edge is aligned with the model button, and expands toward the inside of the input area without crossing the input box.
  expect(Math.abs(layout.bubble.right - layout.trigger.right)).toBeLessThanOrEqual(1);
  expect(layout.bubble.right).toBeLessThanOrEqual(layout.composer.right + 0.5);
  expect(layout.bubble.left).toBeGreaterThanOrEqual(layout.composer.left - 0.5);
  expect(layout.bubble.left).toBeGreaterThanOrEqual(8 - 0.5);
  expect(layout.bubble.right).toBeLessThanOrEqual(layout.viewport - 8 + 0.5);
  if (options.wrapped && layout.textHeight < layout.lineHeight * 2 - 1)
    throw new Error(`long copy did not wrap: ${detail}`);
}

async function sendAndExpectModel(marker: string, modelId: string) {
  const prompt = `${marker} reply with fixed content.`;
  await sendV4PromptAndWaitAccepted(prompt, marker, `${marker} was not accepted`);
  const record = await waitForUpstreamNetworkCapture(marker);
  assertUpstreamRequestCapture(record, { expectedText: marker, model: modelId });
}

async function capture(step: string) {
  await mkdir(EVIDENCE_DIR, { recursive: true });
  // The draft text, the directory of tasks to be sent, and the migration mark are saved together. In case of failure, the judgment and persistence results can be compared.
  const storage = await browser.execute(() =>
    Object.fromEntries(
      Object.entries(window.localStorage).filter(
        ([key]) =>
          key.startsWith("pixcode-composer-recent:") ||
          key.startsWith("pixcode-draft-model") ||
          key.startsWith("pixcode-v4-composer-") ||
          key.startsWith("pixcode-pending-task-draft:"),
      ),
    ),
  );
  await writeFile(
    join(EVIDENCE_DIR, `${step}.json`),
    JSON.stringify(
      {
        composer: await getV4ModelConfig(),
        composerText: await getV4ComposerText(),
        pane: await getV4PaneSnapshot(),
        storage,
      },
      null,
      2,
    ),
  );
  await browser.saveScreenshot(join(EVIDENCE_DIR, `${step}.png`));
}

async function restartWithConfigs(configs: Record<string, unknown>) {
  control!.setClientConfigs(configs);
  // The snapshot of ClientConfigService is only within the process; after restarting, the first read directly gets the current configuration of the fixture.
  await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
}

describe("Draft model migration (server-side rules)", () => {
  before(async () => {
    replay = await startConversationModelProviderReplayServer(CASE_NAME);
    control = await startHelpConfigFixture({});
    control.setClientConfigs(clientConfigs(1, { "zh-CN": NOTICE_ZH_CN }));
  });

  after(async () => {
    await clearAppData();
    await replay?.stop();
    await control?.close();
    replay = null;
    control = null;
  });

  it("DMM-01~08, DMM-11~13: Official Provider drafts and default values ​​are migrated once according to rules, bubbles only use server-side copywriting, and each version only pops up once", async function () {
    this.timeout(900_000);
    await prepareV4ConversationE2E({ skipProvider: true });
    await startDraftFromProject(DEFAULT_WORKSPACE);
    const projectScopeKey = await readProjectScopeKey();
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        await seedReplayProvider({
          id: OFFICIAL_PROVIDER_ID,
          templateId: OFFICIAL_PROVIDER_ID,
          name: "account provider API",
          models: [TARGET_MODEL, SOURCE_MODEL],
        });
        await seedReplayProvider({
          id: CUSTOM_PROVIDER_ID,
          name: "Custom Provider",
          models: [TARGET_MODEL, SOURCE_MODEL],
        });
        await seedSettings({ pixcodeEndpointOrigin: control!.origin });
      },
    });
    // The rules only have Chinese copy; if the migration is successful under the English system, no bubble will pop up. You must first fix the application language and then trigger the migration.
    await pinE2ELocale("zh-CN");
    // Recent only exists in renderer localStorage; write the seed first, and then open the scope that needs to be determined.
    await writeRecent(projectScopeKey, OFFICIAL_PROVIDER_ID, SOURCE_MODEL, "edit");
    await writeRecent(TASK_SCOPE_KEY, CUSTOM_PROVIDER_ID, SOURCE_MODEL, "build");

    // DMM-03: The model with the same name of a fully customized Provider is not migrated, but the record is determined.
    await startTaskDraft();
    await waitForComposerModel(
      CUSTOM_PROVIDER_ID,
      SOURCE_MODEL,
      "DMM-03 custom Provider was migrated",
    );
    await waitForMarker(TASK_SCOPE_KEY, "recent", 1);
    expect(await readStorage(NOTICE_KEY)).toBeNull();
    expect(await guide().isExisting()).toBe(false);
    await capture("dmm-03-custom-settled");

    // DMM-01: The Recent of the official template Provider is migrated to the target model, bubbles are popped, and the target model is used for the first time.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(OFFICIAL_PROVIDER_ID, TARGET_MODEL, "DMM-01 draft was not migrated");
    await expectGuide(1, NOTICE_ZH_CN);
    await expectGuideLayout({ wrapped: false });
    expect(await readStorage(recentKey(projectScopeKey))).toEqual({
      modelSelection: {
        providerId: OFFICIAL_PROVIDER_ID,
        modelId: TARGET_MODEL,
        options: { reasoningLevel: REASONING },
      },
      mode: "edit",
      order: 1,
    });
    await waitForMarker(projectScopeKey, "recent", 1);
    // Send directly without closing the bubble (without passing the pointer): The bubble has already been displayed and cannot be played again when returning to the same project to create a new draft.
    await sendAndExpectModel("E2E_DMM_FIRST_SEND", TARGET_MODEL);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      TARGET_MODEL,
      "project Recent should be the first-send model",
    );
    await expectNoGuide(1);

    // DMM-04 + DMM-02: The text draft of the task partition is also migrated, and the text is retained; the bubble has been popped and will no longer prompt.
    await startTaskDraft();
    await waitForComposerModel(
      CUSTOM_PROVIDER_ID,
      SOURCE_MODEL,
      "task-section Recent should not change",
    );
    await switchV4Model(OFFICIAL_PROVIDER_ID, SOURCE_MODEL, "");
    await setV4ComposerText("DMM04 text draft body");
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      TARGET_MODEL,
      "project Recent should be the first-send model",
    );
    await startTaskDraft();
    await waitForV4ComposerText("DMM04 text draft body", "DMM-04 text draft was not restored");
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      TARGET_MODEL,
      "DMM-04 text draft was not migrated",
    );
    await waitForMarker(TASK_SCOPE_KEY, "rootDraft", 1);
    await expectNoGuide(1);
    await capture("dmm-04-root-draft-migrated");

    // DMM-05: After migration, the user changes back to the source model and sends it, and the same rule version is no longer migrated.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      TARGET_MODEL,
      "project draft should be the target model",
    );
    await capture("dmm-05-left-task-draft");
    await switchV4Model(OFFICIAL_PROVIDER_ID, SOURCE_MODEL, "");
    await sendAndExpectModel("E2E_DMM_SOURCE_SEND", SOURCE_MODEL);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      SOURCE_MODEL,
      "DMM-05 user selection was migrated again",
    );
    await waitForMarker(projectScopeKey, "recent", 1);
    await expectNoGuide(1);

    // DMM-06: The rule is upgraded to r2. After the server-side interval expires, it will be migrated the next time it is opened and the bubble will pop up again.
    // The Chinese interface only has zh copywriting: choose according to the same language.
    control!.setClientConfigs(clientConfigs(2, { zh: NOTICE_ZH }));
    await browser.pause(REFRESH_WAIT_MS);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      TARGET_MODEL,
      "DMM-06 new rule did not take effect",
    );
    await waitForMarker(projectScopeKey, "recent", 2);
    await expectGuideAndDismiss(2, NOTICE_ZH);

    // DMM-07: When the snapshot expires and the interface hangs, the old snapshot will be used to complete the determination within 3 seconds, and the interface will not be stuck.
    await browser.pause(REFRESH_WAIT_MS);
    const releaseResponses = control!.holdResponses();
    try {
      const openedAt = Date.now();
      await startTaskDraft();
      await waitForMarker(TASK_SCOPE_KEY, "rootDraft", 2);
      // Wait up to 3 seconds for old snapshots; the 10-second upper limit, after deducting navigation and polling, can still distinguish it from the 15-second request timeout.
      const elapsedMs = Date.now() - openedAt;
      console.log(`[DMM-07] decision took ${elapsedMs}ms while the API was hanging`);
      expect(elapsedMs).toBeLessThan(10_000);
      await capture("dmm-07-opened");
      await waitForComposerModel(
        OFFICIAL_PROVIDER_ID,
        TARGET_MODEL,
        "DMM-07 draft model is in an unexpected state",
      );
      await waitForV4ComposerText("DMM04 text draft body", "DMM-07 text draft was lost");
      await capture("dmm-07-stale-snapshot");
    } finally {
      releaseResponses();
    }

    // DMM-08: Deleting rules or making revisions smaller will no longer be migrated, and migrated results will not be rolled back.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      TARGET_MODEL,
      "project draft should be the target model",
    );
    await switchV4Model(OFFICIAL_PROVIDER_ID, SOURCE_MODEL, "");
    await sendAndExpectModel("E2E_DMM_RULE_REMOVED", SOURCE_MODEL);
    await restartWithConfigs(clientConfigs());
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      SOURCE_MODEL,
      "DMM-08 still migrates after the rule was deleted",
    );
    await waitForMarker(projectScopeKey, "recent", 2);
    await expectNoGuide(2);
    await restartWithConfigs(clientConfigs(1));
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      SOURCE_MODEL,
      "DMM-08 still migrates with an older rule version",
    );
    await waitForMarker(projectScopeKey, "recent", 2);
    await expectNoGuide(2);
    await capture("dmm-08-rule-removed-and-downgraded");

    // Visual: The same process is migrated again (r3) under the light theme and English, and bubble screenshots are retained for manual inspection.
    await restartWithConfigs(clientConfigs(3, { "zh-CN": NOTICE_ZH_CN, "en-US": NOTICE_EN }));
    await pinE2ELocale("en-US");
    await browser.execute((theme) => {
      const actions = (
        window as typeof window & { __testActions?: { setTheme?: (value: string) => void } }
      ).__testActions;
      if (!actions?.setTheme) throw new Error("theme test entry point is missing");
      actions.setTheme(theme);
    }, "pixcode-light");
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(OFFICIAL_PROVIDER_ID, TARGET_MODEL, "r3 rule did not take effect");
    await expectGuideAndDismiss(3, NOTICE_EN);

    // DMM-11: The rules arrive midway through the debut. The draft has been submitted for sending. This time it will be opened and will not be migrated or tagged;
    // The new session will keep the source model when it was sent. The next time you create a new draft, it will be migrated according to the rules and the bubbles will pop up again.
    await switchV4Model(OFFICIAL_PROVIDER_ID, SOURCE_MODEL, "");
    await setV4ComposerText(INFLIGHT_PROMPT);
    // Restarting will end the renderer; wait for the text draft (source model) to be downloaded, and then open and restore it this time after restarting.
    await waitForStorage(
      rootDraftKey(projectScopeKey),
      (value) => {
        const draft = (value as { scopes?: Record<string, StoredRootDraft> } | null)?.scopes
          ?.__draft__;
        return draft?.text === INFLIGHT_PROMPT && draft.modelSelection?.modelId === SOURCE_MODEL;
      },
      "DMM-11 text draft was not persisted",
    );
    control!.setClientConfigs(clientConfigs(4, { "en-US": NOTICE_EN }));
    // After restarting, the cache is empty, and the pending response prevents the current opening from getting the rules until the first launch has started.
    const releaseRule = control!.holdResponses();
    try {
      await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
      await startDraftFromProject(DEFAULT_WORKSPACE);
      await waitForV4ComposerText(INFLIGHT_PROMPT, "DMM-11 text draft was not restored", 30_000);
      await waitForComposerModel(
        OFFICIAL_PROVIDER_ID,
        SOURCE_MODEL,
        "DMM-11 was migrated before the rule arrived",
      );
      await clickV4Send();
      releaseRule();
      const record = await waitForUpstreamNetworkCapture("E2E_DMM_INFLIGHT_SEND");
      assertUpstreamRequestCapture(record, {
        expectedText: "E2E_DMM_INFLIGHT_SEND",
        model: SOURCE_MODEL,
      });
      // The initial migration in transit can only occur before the pane is switched to the official session; it can be determined by reading again after switching.
      await browser.waitUntil(async () => (await getV4PaneSnapshot()).sessionId !== "draft", {
        timeout: 30_000,
        timeoutMsg: "DMM-11 first send did not switch to the formal session",
      });
      await waitForComposerModel(
        OFFICIAL_PROVIDER_ID,
        SOURCE_MODEL,
        "DMM-11 new session was switched to the target model",
      );
      await capture("dmm-11-inflight-send");
    } finally {
      releaseRule();
    }
    expect(await readRootDraftMarker(projectScopeKey)).not.toBe(4);
    await waitForStorage(
      recentKey(projectScopeKey),
      (value) =>
        (value as { modelSelection?: { modelId?: string } } | null)?.modelSelection?.modelId ===
        SOURCE_MODEL,
      "DMM-11 first-send receipt did not write Recent as the source model",
    );
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      TARGET_MODEL,
      "DMM-11 did not migrate on the next open",
    );
    await waitForMarker(projectScopeKey, "recent", 4);
    await expectGuideAndDismiss(4, NOTICE_EN);
    expect(await readRootDraftMarker(projectScopeKey)).not.toBe(4);

    // DMM-12: The copywriting only has entries that are not available in the current language, the same language, and English: migrate as usual, without popping bubbles or writing bubble marks.
    // Recent writes back the source model before restarting. After restarting, regardless of whether the restored draft or the reopened draft is migrated according to r5.
    await writeRecent(projectScopeKey, OFFICIAL_PROVIDER_ID, SOURCE_MODEL, "build");
    await restartWithConfigs(clientConfigs(5, { "ja-JP": "E2E 下書きモデルを切り替えました" }));
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(
      OFFICIAL_PROVIDER_ID,
      TARGET_MODEL,
      "DMM-12 should also migrate when no notice copy is present",
    );
    await waitForMarker(projectScopeKey, "recent", 5);
    // The judgment and bubble suspension are completed in the same round; wait a moment and confirm that the bubble does not appear.
    await browser.pause(1500);
    await expectNoGuide(4);
    await capture("dmm-12-no-notice");

    // DMM-13: Chinese interface, zh-CN containing line breaks, ko-KR exceeding 256 characters are discarded, and fallback to English long copy;
    // Long copy is automatically wrapped, and the right edge of the bubble is aligned with the button, does not exceed the input box, and is no less than 8px from the viewport.
    await pinE2ELocale("zh-CN");
    await writeRecent(projectScopeKey, OFFICIAL_PROVIDER_ID, SOURCE_MODEL, "build");
    await restartWithConfigs(
      clientConfigs(6, {
        "zh-CN": "E2E 含\n换行的文案",
        "ko-KR": "가".repeat(257),
        "en-US": NOTICE_EN_LONG,
      }),
    );
    await pinE2ELocale("zh-CN");
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForComposerModel(OFFICIAL_PROVIDER_ID, TARGET_MODEL, "DMM-13 did not migrate");
    await waitForMarker(projectScopeKey, "recent", 6);
    await expectGuide(6, NOTICE_EN_LONG);
    await expectGuideLayout({ wrapped: true });
    await $(`[data-testid="${TID_CHAT_MODEL_GUIDE_DISMISS}"]`).click();
    await guide().waitForDisplayed({ reverse: true, timeout: 10_000 });
  });
});
