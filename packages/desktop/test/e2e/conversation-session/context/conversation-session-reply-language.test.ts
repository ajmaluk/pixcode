// RL01–RL09 Agent reply language (docs/conversation-session-case-catalog.md "Agent reply language").
// The reply language is a free text setting in "Behavior and Tools" (leaved blank by default), which is held by Main and pushed to the Host of each window;
// Only when the language input attachment reaches the model, value changes are announced; the system prefix remains unchanged.
// All assertions read the upstream request body; cache_control is removed before comparison (the breakpoint moves with the tail of the request and does not belong to historical content).
// Both non-MCS and MCS projections are run once each: the announcements are in the user side <system-reminder> and role: system messages respectively.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  getE2EAppDataPaths,
  setInputValueByTestIdDom,
  setReplyLanguageInSettings,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  resolveSeededReplayBaseUrl,
  seedCustomAnthropicMessagesProvider,
} from "#e2e/helpers/custom-openai-provider-store";
import {
  restartIntoWorkspacePreservingProfile,
  seedTurboAgentStartupModel,
} from "#e2e/helpers/model-provider-restart-runtime";
import { openSubagentHostWindow } from "#e2e/helpers/subagent-host-window";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  ensureUpstreamProviderForE2E,
  selectUpstreamProviderModelById,
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  waitForUpstreamModelSelected,
} from "#e2e/helpers/upstream-provider";
import {
  clickV4Send,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4CompactMarker,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const COMPACT_REQUEST = "CRITICAL: Respond with TEXT ONLY";
const TITLE_REQUEST = "Generate a concise title";
const DEFAULT_TITLE_RULE = "Use the user's primary language.";
const CLEARED = "The language preference was cleared. Match the user's language.";
const PROVIDER_NAME = "Reply Language Fixture";

// Markers are not prefixes to each other: fixture and request query are matched by substring.
const TURNS = {
  default: { marker: "E2E_RL_DEFAULT", reply: "RL_A_DEFAULT" },
  set: { marker: "E2E_RL_SET", reply: "RL_A_SET" },
  same: { marker: "E2E_RL_SAME", reply: "RL_A_SAME" },
  changed: { marker: "E2E_RL_CHANGED", reply: "RL_A_CHANGED" },
  compacted: { marker: "E2E_RL_COMPACTED", reply: "RL_A_COMPACTED" },
  resumed: { marker: "E2E_RL_RESUMED", reply: "RL_A_RESUMED" },
  newTask: { marker: "E2E_RL_NEWTASK", reply: "RL_A_NEWTASK" },
  cleared: { marker: "E2E_RL_CLEARED", reply: "RL_A_CLEARED" },
  afterClear: { marker: "E2E_RL_AFTERCLEAR", reply: "RL_A_AFTERCLEAR" },
  otherWindow: { marker: "E2E_RL_OTHERWINDOW", reply: "RL_A_OTHERWINDOW" },
} as const;

const SCENARIOS = [
  { name: "non-mcs", model: UPSTREAM_MODEL, mcs: false, reminderRole: "user" },
  // Whether to use MCS is determined by supportsMidConversationSystem configured in the model.
  { name: "mcs", model: "claude-opus-4-8", mcs: true, reminderRole: "system" },
] as const;

type Scenario = (typeof SCENARIOS)[number];
type TurnName = keyof typeof TURNS;
type ProviderRequest = { messages: { role?: string }[]; model?: string; system?: unknown };
type Announced = { language: string; role?: string };

const recorded: Record<string, unknown> = {};

describe("RL Agent reply language", () => {
  afterEach(async function () {
    if (this.currentTest?.state === "failed") {
      await browser.saveScreenshot(artifactPath("RL-failure.png"));
    }
  });
  after(async () => {
    await writeFile(artifactPath("RL-requests.json"), JSON.stringify(recorded, null, 2));
    await clearAppData();
  });

  for (const scenario of SCENARIOS) {
    it(`RL01–RL09 (${scenario.name}): announce only on setting change, restate after compact, do not repeat on cold restore, clear once, apply across windows, and follow the announced language for titles`, async function () {
      this.timeout(600_000);
      await setupProvider(scenario.model, scenario.mcs);
      await prepareV4ConversationE2E({ skipProvider: true, resetDraftBeforeProvider: true });
      // The second variant reuses the project draft left by the previous variant, and its model preference points to the replaced model, showing "Choose model".
      // Select models by variant on the final draft without relying on the side effects of draft initialization.
      await selectUpstreamProviderModelById(scenario.model, {
        includePlainModelFallback: false,
        providerId: UPSTREAM_PROVIDER_ID,
        providerName: PROVIDER_NAME,
      });
      await waitForUpstreamModelSelected(scenario.model, {
        includePlainModelFallback: false,
        providerId: UPSTREAM_PROVIDER_ID,
      });
      // The last variant ended up changing the settings to Deutsch; each variant starts with no settings (the first variant is originally a null value and does not write to disk in this step).
      await setReplyLanguageInSettings("");
      const send = (name: TurnName, text: string) => sendTurn(scenario, name, text);
      const expectAnnounced = (request: ProviderRequest, languages: string[], cleared = 0) => {
        const found = announcements(request);
        expect(found.map((item) => item.language)).toEqual(languages);
        expect(countCleared(request)).toBe(cleared);
        // The role in which the announcement is located proves that this variant follows the intended projection.
        expect(found.every((item) => item.role === scenario.reminderRole)).toBe(true);
      };

      // RL01: Leave it blank by default and do not announce; the title follows the default rules.
      const r1 = await send("default", "FIRST: hello.");
      const sessionId = await idleSessionId("RL01 first turn did not complete");
      expect(r1.model).toBe(scenario.model);
      expectAnnounced(r1, []);
      expect(JSON.stringify(r1.system ?? null)).not.toContain("# Language");
      const defaultTitle = await titleRequestOf(scenario, "default");
      expect(defaultTitle).toContain(DEFAULT_TITLE_RULE);
      expect(defaultTitle).not.toContain("Write the title in");

      // RL02: Enter the original text and save it; there will be exactly one announcement in the next round, and the original text will be used directly.
      // The language names below are functional locale values under test.
      await setReplyLanguageInSettings("简体中文");
      await selectV4TaskById(sessionId, 30_000);
      const r2 = await send("set", "SECOND: after setting the language.");
      expectAnnounced(r2, ["简体中文"]);
      expect(JSON.stringify(r2.system ?? null)).not.toContain("# Language");
      expectStrictPrefix(r1, r2, "RL01 → RL02");

      // RL03: The value has not changed and will not be announced again.
      const r3 = await send("same", "THIRD: same language.");
      expectAnnounced(r3, ["简体中文"]);
      expectStrictPrefix(r2, r3, "RL02 → RL03");

      // RL04: Change the value; only add one, the old announcement will not be rewritten.
      await setReplyLanguageInSettings("日本語");
      await selectV4TaskById(sessionId, 30_000);
      const r4 = await send("changed", "FOURTH: after changing the language.");
      expectAnnounced(r4, ["简体中文", "日本語"]);
      expectStrictPrefix(r3, r4, "RL03 → RL04");

      // RL05: After manual compaction, the first request contains exactly one restated announcement.
      const announcedBeforeCompact = languagePartIds(sessionId);
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/compact", {
        timeout: 15_000,
        timeoutMsg: "Composer input did not appear",
      });
      await clickV4Send();
      await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90_000);
      await idleSessionId("Did not return to idle after compact");
      // Before issuing the next round, Curry made an additional language announcement: it comes from the compaction retelling, and is not a reissue for the next round of collection.
      expect(
        languagePartIds(sessionId).filter((id) => !announcedBeforeCompact.includes(id)),
      ).toHaveLength(1);
      const r5 = await send("compacted", "FIFTH: after compact.");
      expectAnnounced(r5, ["日本語"]);
      expect(stripCacheControl(r5.system)).toEqual(stripCacheControl(r1.system));

      // RL06: Restart App, CLI cold recovery. Host gets the settings from InitLocal, and the same value will no longer be announced;
      // If it is not obtained, the Host will answer null, and there will be an additional clearing announcement.
      await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
      await selectV4TaskById(sessionId, 30_000);
      const r6 = await send("resumed", "SIXTH: after restart.");
      expectAnnounced(r6, ["日本語"]);
      expectStrictPrefix(r5, r6, "RL05 → RL06 (cold resume)");

      // RL07: The current setting of the first round of announcements for new tasks; the title is written in the language of the announcement.
      // Create new in the same project: Global New in the sidebar will switch to the draft workspace, and the preparation step requirement for the next variant is currently DEFAULT_WORKSPACE.
      await startDraftFromProject(DEFAULT_WORKSPACE);
      const r7 = await send("newTask", "SEVENTH: new task.");
      const newSessionId = await idleSessionId("RL07 new-task first turn did not complete");
      expectAnnounced(r7, ["日本語"]);
      const languageTitle = await titleRequestOf(scenario, "newTask");
      expect(languageTitle).toContain("Write the title in 日本語.");
      expect(languageTitle).not.toContain(DEFAULT_TITLE_RULE);

      // RL08: Clear settings; only send a clear announcement once.
      await setReplyLanguageInSettings("");
      await selectV4TaskById(newSessionId, 30_000);
      const r8 = await send("cleared", "EIGHTH: after clearing the language.");
      expectAnnounced(r8, ["日本語"], 1);
      expectStrictPrefix(r7, r8, "RL07 → RL08");
      const r9 = await send("afterClear", "NINTH: still cleared.");
      expectAnnounced(r9, ["日本語"], 1);
      expectStrictPrefix(r8, r9, "RL08 → RL08 second turn");

      // RL09: Change the settings in the second window; the Host in the first window also gets the new value (Main is pushed to each Host).
      // The second window will be restored to the draft workspace instead of DEFAULT_WORKSPACE; this example only uses its settings page, not the workspace path.
      const firstHandle = await browser.getWindowHandle();
      // Only borrow its windowing process (product activate path) and do not inject faults.
      const second = await openSubagentHostWindow();
      try {
        await setReplyLanguageInSettings("Deutsch");
      } finally {
        await browser.electron.execute(
          (electron, id) => electron.BrowserWindow.fromId(id)?.destroy(),
          second.windowId,
        );
        await browser.switchToWindow(firstHandle);
      }
      await selectV4TaskById(newSessionId, 30_000);
      const r10 = await send("otherWindow", "TENTH: changed in another window.");
      expectAnnounced(r10, ["日本語", "Deutsch"], 1);
      expectStrictPrefix(r9, r10, "RL08 → RL09");
    });
  }
});

async function setupProvider(modelId: string, supportsMidConversationSystem: boolean) {
  await waitForDefaultWorkspaceReady();
  await ensureUpstreamProviderForE2E({ skipToolbarSelection: true });
  // The general fixture's 240 token window triggers automatic compaction; this example only compacts when manually /compacting.
  await seedCustomAnthropicMessagesProvider({
    baseURL: await resolveSeededReplayBaseUrl(),
    modelId,
    providerId: UPSTREAM_PROVIDER_ID,
    providerName: PROVIDER_NAME,
    supportsMidConversationSystem,
  });
  await seedTurboAgentStartupModel(UPSTREAM_PROVIDER_ID, modelId);
  await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE);
}

/** The two variants share a set of fixtures (matched by marker substring), and the request query is distinguished by marker with variant name. */
function markerOf(scenario: Scenario, name: TurnName): string {
  return `${TURNS[name].marker}_${scenario.name}`;
}

/** Title request after the first round of the task (serialized request body). */
async function titleRequestOf(scenario: Scenario, firstTurn: TurnName): Promise<string> {
  const query = { includeTitle: true, includes: [TITLE_REQUEST, markerOf(scenario, firstTurn)] };
  await waitForUpstreamRequest(query, `No title request after ${firstTurn}`, 60_000);
  const title = JSON.stringify((await getUpstreamRequestEvidence(query)).at(-1)?.requestJson);
  recorded[`${scenario.name}.title.${firstTurn}`] = title;
  return title;
}

async function sendTurn(
  scenario: Scenario,
  name: TurnName,
  text: string,
): Promise<ProviderRequest> {
  const marker = markerOf(scenario, name);
  const { reply } = TURNS[name];
  await sendV4Prompt(`${marker} ${text} Reply with exactly "${reply}".`);
  await waitForV4AssistantMessageContaining(reply, 60_000);
  await idleSessionId(`${marker} did not complete`);
  const query = { lastUserMessageIncludes: [marker], excludes: [COMPACT_REQUEST] };
  await waitForUpstreamRequest(query, `${marker} had no upstream request`, 30_000);
  const request = (await getUpstreamRequestEvidence(query)).at(-1)?.requestJson;
  if (!isProviderRequest(request))
    throw new Error(`${marker} upstream request is not a Messages request`);
  recorded[`${scenario.name}.${name}`] = request;
  return request;
}

async function idleSessionId(timeoutMsg: string): Promise<string> {
  const snapshot = await waitForV4Pane(
    (current) => Boolean(current.sessionId && current.sessionId !== "draft") && !current.canStop,
    timeoutMsg,
    90_000,
  );
  return snapshot.sessionId!;
}

function isProviderRequest(value: unknown): value is ProviderRequest {
  return Boolean(
    value && typeof value === "object" && Array.isArray((value as ProviderRequest).messages),
  );
}

/** Traverse all strings in each message. */
function visitStrings(request: ProviderRequest, onString: (value: string, role?: string) => void) {
  for (const message of request.messages) {
    const visit = (value: unknown) => {
      if (typeof value === "string") onString(value, message.role);
      else if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") Object.values(value).forEach(visit);
    };
    visit(message);
  }
}

/**
 * List the language and role of the message for each language announcement in order of appearance.
 * The language is free text and may contain periods; the value is obtained using a back reference according to the text template and is not truncated at the first period.
 */
function announcements(request: ProviderRequest): Announced[] {
  const found: Announced[] = [];
  const pattern = /# Language\nAlways respond in (.+?)\. Use \1 for all explanations/g;
  visitStrings(request, (value, role) => {
    for (const match of value.matchAll(pattern)) found.push({ language: match[1]!, role });
  });
  return found;
}

function countCleared(request: ProviderRequest): number {
  let count = 0;
  visitStrings(request, (value) => {
    count += value.split(CLEARED).length - 1;
  });
  return count;
}

function expectStrictPrefix(previous: ProviderRequest, next: ProviderRequest, label: string) {
  expect(stripCacheControl(next.system)).toEqual(stripCacheControl(previous.system));
  const before = stripCacheControl(previous.messages);
  const after = stripCacheControl(next.messages);
  if (after.length <= before.length) {
    throw new Error(
      `${label} was not appended at the tail: previous=${before.length}, next=${after.length}`,
    );
  }
  // The last user message from the previous request may be merged with subsequent user content in the next request; only the message before it is compared with the block prefix.
  const head = before.slice(0, -1);
  expect(after.slice(0, head.length)).toEqual(head);
  const lastBefore = blocksOf(before.at(-1));
  expect(blocksOf(after[head.length]).slice(0, lastBefore.length)).toEqual(lastBefore);
}

function blocksOf(message: unknown): unknown[] {
  const content = (message as { content?: unknown } | undefined)?.content;
  return typeof content === "string"
    ? [{ type: "text", text: content }]
    : ((content as unknown[]) ?? []);
}

function stripCacheControl<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value ?? null, (key, inner) => (key === "cache_control" ? undefined : inner)),
  ) as T;
}

/** The part id of the language announcement in the session (persistent reminder part with metadata.source). */
function languagePartIds(sessionId: string): string[] {
  // Node SQLite only provides synchronization API; it only reads the isolated E2E DB and does not modify the running session.
  const db = new DatabaseSync(
    join(getE2EAppDataPaths().homeDir, ".pixcode", "cli", "db", "db.sqlite"),
    { readOnly: true },
  );
  try {
    return db
      .prepare("select id, data from part where session_id = ?")
      .all(sessionId)
      .filter((part) => JSON.parse(String(part.data)).metadata?.source === "language")
      .map((part) => String(part.id));
  } finally {
    db.close();
  }
}

function artifactPath(name: string): string {
  return join(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? join(process.cwd(), ".e2e-artifacts"), name);
}
