import { createRemoteMcpFixture } from "#e2e/fixtures/mcp/remote-mcp-server";
import { selectTaskById } from "#e2e/helpers/conversation-session";
import { toolSearchBlocks } from "#e2e/helpers/toolsearch-provider";
import {
  createPluginLifecycleFixture,
  waitForPluginControl,
  addLifecycleMarketplaceThroughUi,
  openPluginCard,
  installPluginThroughUi,
  setPluginEnabledThroughUi,
  uninstallPluginThroughUi,
  PLUGIN_LIFECYCLE_ID,
  PLUGIN_LIFECYCLE_MCP_TOOL_NAME,
  PLUGIN_LIFECYCLE_RUNTIME_MARKER,
} from "#e2e/helpers/plugin-management-lifecycle";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import {
  TID_CHAT_ASSISTANT_HISTORY_CONTENT,
  TID_TASK_SETTINGS_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  TID_SETTINGS_TOOL_SEARCH_SELECT,
  TID_SETTINGS_TOOL_SEARCH_OPTION,
  TID_SETTINGS_BACK_BUTTON,
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_TASK_ITEM,
  TID_MCP_SERVER_ROW,
  TID_TASK_ARCHIVE,
  TID_VIRTUAL_PROJECT_NEW_TASK,
  TID_V4_SESSION_PANE,
  TID_MCP_OPEN_AUTHORIZATION_BUTTON,
  TID_SETTINGS_PAGE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  getE2EAppDataPaths,
  clickTestIdByDom,
  readSettings,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  E2E_REPLY_TOKEN,
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Model,
  startNewV4Draft,
  V4_MAIN_PANE_ID,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
  getUpstreamRequestToolContract,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  waitForToolCallBlockByToolCallId,
  waitForToolCallBlockByToolName,
} from "#e2e/helpers/conversation-session-tool";
import {
  startMcpOAuthStatusIsolationServer,
  type McpOAuthStatusIsolationServer,
} from "#e2e/helpers/mcp-oauth-status-isolation";
import { openMobilePairingPage } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";
import { WEB_REMOTE_CONTROL_FIXTURE_CREDENTIALS } from "#e2e/helpers/web-remote-control-session-events-fixture";
import {
  seedAccountProviderConnectionSelection,
  seedAccountProviderOAuthCredential,
} from "#e2e/helpers/model-provider-restart";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { TOOLSEARCH_PLAN_PROVIDER } from "#e2e/helpers/toolsearch-desktop";
import { seedPersonalProviderConfig } from "#e2e/helpers/model-provider-restart-config";
import type { ToolSearchRequest } from "#e2e/helpers/toolsearch-provider";
import type { E2ENetworkCaptureArtifact } from "#e2e/helpers/network-capture-proxy";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";

const CASE = "MCPW01";
const CASE_TIMEOUT_MS = 300_000;
const SLOW_MCP_NAME = "slow";
const SEARCH_TOOL_NAME = "ToolSearch";
// The search tool name seen by the model in Local mode is LocalToolSearch, and the execution and tool cards still use the canonical name ToolSearch.
const LOCAL_SEARCH_TOOL_NAME = "LocalToolSearch";
const SLOW_MCP_TOOL_NAME = "mcp__slow__ping";
const PROMPT_MARKER = "E2E_MCP_ASYNC_WAIT";
const HOT_MARKER = "E2E_MCP_HOT_CONFIG";
const HOT_TOOL = "mcp__hot__ping";
const REMOTE_READY_MARKER = "E2E_MCP_REMOTE_READY";
const REMOTE_RECOVERY_MARKER = "E2E_MCP_REMOTE_RECOVERY";
const REMOTE_TOOLS = ["mcp__remotehttp__ping", "mcp__remotesse__ping"];
// The reminder will list all servers in preparation (including official plug-ins). It cannot be assumed that slow is ranked first; only the title and the service name in quotes are asserted.
const MCP_STATUS_HEADER = "The following MCP servers are still connecting —";
const PING_RESULT = `E2E_MCP_ASYNC_WAIT_PONG:${PROMPT_MARKER}`;
const PROVIDER_SIDECAR_EXCLUDES = ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"];
// The packet capture file is queued and written by the launcher process; normally it is downloaded within hundreds of milliseconds. This only prevents infinite waiting.
const NATIVE_CAPTURE_FLUSH_TIMEOUT_MS = 10_000;
// The startup gate is released by the test; the server timeout is much larger than the waiting limit (5s) to avoid the server's own timeout from interfering with the conclusion.
const SLOW_MCP_SERVER_TIMEOUT_MS = 120_000;
// The upper limit of waiting for the slow server process to start (load MCP SDK and zod before writing started); it only prevents infinite waiting.
const SLOW_MCP_START_WAIT_MS = 15_000;
const E2E_PATHS = getE2EAppDataPaths();
const CLI_CONFIG_FILE = join(E2E_PATHS.homeDir, ".pixcode", "cli", "config.json");
const CASE_ROOT = resolveE2ERuntimePath(CASE);
const EVENT_LOG = join(CASE_ROOT, "slow-mcp-events.ndjson");
const RELEASE_FILE = join(CASE_ROOT, "slow-mcp.release");
const SLOW_MCP_SERVER_SCRIPT = resolve(
  process.cwd(),
  "test/e2e/fixtures/mcp/async-startup-wait-server.mjs",
);
// MCPW09: Two sessions in the same process share the same configuration listening.
const MCPW09_ROOT = join(CASE_ROOT, "mcpw09");
const MCPW09_SHARED_SERVER = "shared09";
const MCPW09_LATE_SERVER = "late09";
const MCPW09_SEED_A = "E2E_MCPW09_SEED_A";
const MCPW09_SEED_B = "E2E_MCPW09_SEED_B";
const MCPW09_SHARED_A = "E2E_MCPW09_SHARED_A";
const MCPW09_SHARED_B = "E2E_MCPW09_SHARED_B";
const MCPW09_LATE_B = "E2E_MCPW09_LATE_B";
const ARCHIVE_CONFIRMING_SELECTOR = "[data-archive-confirming-task-id]";
const CONFIRM_DIALOG_CONFIRM = "confirm-dialog-confirm";
const MOBILE_READY_SELECTOR = '[data-testid="sidebar"], [data-mobile-page="chat"]';
const MOBILE_VIEWPORT = { width: 390, height: 844 };
// After creating a new draft for the same project, the warm-up session must be re-established before it can receive and send; during operation, it was observed that it takes about 1.2 s to bind.
// During this period, sending will fail (docs/issues/draft-session-prewarm-legacy/01), and the use case is fixed to wait before sending.
const MCPW09_DRAFT_PREWARM_SETTLE_MS = 2_000;
// The upper limit of waiting for the end of the MCP start connection of two sessions: each server waits up to 15 seconds, and then leaves a margin.
const MCPW09_STARTUP_WAIT_MS = 60_000;
// Configuration changes enter the session at most one debounce window later (CLI `MCP_CONFIG_EVENT_DEBOUNCE_MS`,
// See the Configuration section of docs/mcp-async-tool-catalog-cache.md); margin covers file events and reloads.
const MCP_CONFIG_EVENT_DEBOUNCE_MS = 300;
const MCP_CONFIG_SETTLE_MARGIN_MS = 700;
const MCP_CONFIG_SETTLE_MS = MCP_CONFIG_EVENT_DEBOUNCE_MS + MCP_CONFIG_SETTLE_MARGIN_MS;

// MCPW10: Call-time OAuth authorization.
const MCPW10_CASE = "MCPW10";
const MCPW10_SERVER = "oauthmcp";
const MCPW10_TOOL = `mcp__${MCPW10_SERVER}__oauth_ping`;
const MCPW10_OAUTH_CLIENT_NAME = "PixCode MCPW10 OAuth E2E";
const MCPW10_OAUTH_SCOPE = "mcp:tools";
const MCPW10_SERVER_TIMEOUT_MS = 30_000;
const MCPW10_FIRST = "E2E_MCPW10_FIRST";
const MCPW10_REVOKED = "E2E_MCPW10_REVOKED";
const MCPW10_REAUTHORIZED = "E2E_MCPW10_REAUTHORIZED";
const MCPW10_FIRST_CALL_ID = "toolu_mcpw10_first_call";
const MCPW10_REVOKED_CALL_ID = "toolu_mcpw10_revoked_call";
const MCPW10_REAUTHORIZED_CALL_ID = "toolu_mcpw10_reauthorized_call";
const MCPW10_REVOKED_CALL_FIXTURE = "mcpw10-revoked-call";
const MCPW10_REVOKED_FINAL_FIXTURE = "mcpw10-revoked-final";
// core rewrites the result of call-time authorization into this fixed text; case asserts the original text, not just the fragment.
const MCPW10_NEEDS_AUTH_TEXT = `MCP tool is unavailable in the current session: ${MCPW10_TOOL}. Its MCP server '${MCPW10_SERVER}' needs the user to re-authorize it before its tools work again. Ask the user to authorize it in the PixCode MCP settings. Continue without this tool and tell the user if the task depends on it.`;
// You must wait for the server's 30s timeout to be completed before repairing; the authorization link should end as soon as it is released, leaving half of the margin.
const MCPW10_MAX_AUTH_CALL_MS = 15_000;
// Two paragraphs of text for the revocation announcement; MUST NOT appear in the request while the tool remains in the directory.
const TOOL_RETRACTION_MARKERS = [
  "no longer available in this session",
  "Disregard those definitions",
];
const DEFERRED_TOOL_CALL_NAME = "DeferredToolCall";
// MCPW11: When ToolSearch is off (desktop default), the server in the connection is prompted by WaitForMcpServers.
// Use an independent server name and will not be affected by the slow connection in the previous use case.
const MCPW11_CASE = "MCPW11";
const MCPW11_MARKER = "E2E_MCPW11_WAIT";
const MCPW11_SERVER = "slow11";
const MCPW11_TOOL = `mcp__${MCPW11_SERVER}__ping`;
const MCPW11_WAIT_CALL_ID = "toolu_mcpw11_wait";
const MCPW11_PING_CALL_ID = "toolu_mcpw11_ping";
const MCPW11_REPLY = "mcpw11-ok";
const MCPW11_ROOT = join(CASE_ROOT, "mcpw11");
const MCPW11_LOG = join(MCPW11_ROOT, "events.ndjson");
const MCPW11_RELEASE = join(MCPW11_ROOT, "release");
const WAIT_TOOL_NAME = "WaitForMcpServers";
// The definition is fixed bytes (docs/mcp-async-tool-catalog-cache.md "When ToolSearch is closed"), compared verbatim.
const WAIT_TOOL_INPUT_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  properties: {
    servers: {
      description: "Server names to wait for (default: all pending)",
      type: "array",
      items: { type: "string" },
    },
  },
  additionalProperties: false,
};
const WAIT_TOOL_DESCRIPTION_HEAD =
  "Wait for MCP servers that are still connecting and whose tools are not\nyet in your tool list.";
const MCPW11_READY_RESULT = `ready: true\nConnected (their tools are now available — call them directly): ${MCPW11_SERVER}`;

interface SlowMcpEvent {
  event: "started" | "released" | "ping";
  marker?: string;
  pid: number;
  cwd?: string;
  ts: string;
}

/*
 * Run locally:
 *   PIXCODE_E2E_HOME_DIR=<New empty directory outside the warehouse>/.e2e-home-mcpw PIXCODE_E2E_MANUAL_REVIEW=1 \
 *     pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/plugins/manual-review/pending/conversation-session-mcp-async-startup-wait.test.ts'
 * E2E home should be placed outside the warehouse and use a new empty directory each time (beforeSession will clear it). The default home is in the warehouse, and the E2E workspace will be regarded as
 * Part of this warehouse: Host's Git automatically refreshes and synchronously monitors the .git of the main warehouse. It was once stuck for 73 seconds, and MCPW08 one step timed out; model requests will also bring
 * The developer's Git status and the AGENTS.md of the repository root directory. See docs/issues/desktop-e2e-isolation/01-e2e-home-inside-repository.md
 * with docs/issues/host-file-watcher-legacy/01-sync-fs-watch-blocks-host-rpc.md.
 * MCPW06 and Native depend on the session left by MCPW01. Use PIXCODE_E2E_MOCHA_GREP='MCPW0[16]' when running them separately.
 */
describe("Session area MCP asynchronous start and real-time search E2E", () => {
  let webBrowser: Browser | undefined;
  let context: BrowserContext | undefined;
  let page: Page | undefined;
  const evidence: Record<string, unknown> = {};
  const remotes: Awaited<ReturnType<typeof createRemoteMcpFixture>>[] = [];
  let oauthServer: McpOAuthStatusIsolationServer | undefined;

  /**
   * Pair the mobile phone and open the specified task. Pair when calling for the first time; reuse the same phone page later to avoid repeated pairing.
   * Only the external account/relay is changed; Main, Host, mobile renderer and application RPC still use real links.
   */
  const openMobileTaskPage = async (
    taskId: string,
    caseMarker: string,
    phase: string,
  ): Promise<Page> => {
    if (!page) {
      const pairingUrl = await obtainUnreadPairingUrl();
      webBrowser = await chromium.launch({
        ...(process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE || process.env.R3_MOBILE_CHROME
          ? {
              executablePath:
                process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE || process.env.R3_MOBILE_CHROME,
            }
          : { channel: "chrome" }),
        headless: true,
      });
      context = await webBrowser.newContext({
        viewport: MOBILE_VIEWPORT,
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      await context.addInitScript((credentials) => {
        if (sessionStorage.getItem("mcpw01-seeded")) return;
        sessionStorage.setItem("mcpw01-seeded", "1");
        for (const [key, value] of Object.entries(credentials)) localStorage.setItem(key, value);
      }, WEB_REMOTE_CONTROL_FIXTURE_CREDENTIALS);
      page = await context.newPage();
      await openMobilePairingPage(page, pairingUrl, {
        artifactDir: process.env.PIXCODE_E2E_ARTIFACT_DIR ?? CASE_ROOT,
        caseMarker,
        phase,
        readySelector: MOBILE_READY_SELECTOR,
      });
    }
    await openMobileTask(page, taskId);
    return page;
  };

  after(async () => {
    const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (artifacts) {
      await mkdir(artifacts, { recursive: true });
      await page
        ?.screenshot({ path: join(artifacts, `${CASE}-mobile.png`) })
        .catch(() => undefined);
      evidence.slowMcpEvents = await readSlowMcpEvents().catch(() => []);
      await writeFile(join(artifacts, `${CASE}-evidence.json`), JSON.stringify(evidence, null, 2));
    }
    await context?.close();
    await webBrowser?.close();
    // Release the gate to prevent the remaining server process from being stuck at startup.
    await writeFile(RELEASE_FILE, "", "utf8").catch(() => undefined);
    await browser.electron.restoreAllMocks();
    await clearAppData();
    for (const remote of remotes) await remote.close();
    await oauthServer?.close();
  });

  it("MCPW01: The first request has been sent when the slow server is not ready. After the model waits, the ready tool is called. It is visible on the desktop and mobile phone.", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"));
    const searchSelect = await browser.$(`[data-testid="${TID_SETTINGS_TOOL_SEARCH_SELECT}"]`);
    await searchSelect.scrollIntoView();
    await searchSelect.click();
    await clickTestIdByDom(testId(TID_SETTINGS_TOOL_SEARCH_OPTION, "local"));
    await browser.waitUntil(async () => (await readSettings()).toolSearchMode === "local", {
      timeout: 15_000,
    });
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    await writeSlowMcpFixture();
    await startNewV4Draft();
    // The permission mode belongs to the current draft; set it after creating a new draft so that the real MCP call will not stop at approval.
    await ensureToolCrossProductFullAccessMode();

    const prompt = `${PROMPT_MARKER}: [@Example](plugin://example@test) Use ToolSearch to find the ping tool on ${SLOW_MCP_NAME}, then call the loaded ping tool exactly once with marker "${PROMPT_MARKER}", then reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first MCP async-startup case send",
    );
    await waitForV4UserMessageContaining(PROMPT_MARKER);

    // The first request is only waiting for the memory snapshot: slow. When the gate control is started, the request has been sent with status reminder and ToolSearch.
    const firstRequest = {
      excludes: PROVIDER_SIDECAR_EXCLUDES,
      includes: [PROMPT_MARKER, "plugin://example@test", MCP_STATUS_HEADER, SLOW_MCP_NAME],
    };
    await waitForUpstreamRequest(
      firstRequest,
      "The first provider request was not sent while slow was not ready, or the status hint was missing",
      60_000,
    );
    // The text of the reminder also contains the search tool name; the tools definition itself must be checked, not the full text of the search request.
    const waitContract = await getUpstreamRequestToolContract(firstRequest, LOCAL_SEARCH_TOOL_NAME);
    expect(JSON.stringify(waitContract)).toMatch(/"required":\[[^\]]*"query"/);
    expect(await getUpstreamRequestToolContract(firstRequest, SLOW_MCP_TOOL_NAME)).toBeNull();
    expect(await getUpstreamRequestToolContract(firstRequest, "WaitForMcpServers")).toBeNull();
    const firstRequestObservedAt = new Date().toISOString();
    // Reason for repair: The first request does not wait for MCP (product behavior), and the slow process must first load MCP SDK and zod before writing started. Process under high load
    // The startup is later than the first request (actually measured on 2026-11-05, 163 ms, 683 ms late, 3 failures out of 8 times), and the started event will be missed when the request is read.
    // Here there is a bounded wait for started, and then slow is still stopped at the gate before asserting to release the file writing.
    await browser.waitUntil(
      async () => (await readSlowMcpEvents()).some((entry) => entry.event === "started"),
      { timeout: SLOW_MCP_START_WAIT_MS, timeoutMsg: "slow server process did not start" },
    );
    const beforeRelease = await readSlowMcpEvents();
    expect(beforeRelease.some((entry) => entry.event === "released")).toBe(false);

    await waitForToolCallBlockByToolName(SEARCH_TOOL_NAME, 60_000);
    // The upper limit of waiting is 5 seconds; release immediately after seeing the search tool card, and it must fall within the upper limit.
    await writeFile(RELEASE_FILE, "", "utf8");
    const releaseWrittenAt = new Date().toISOString();

    const readyRequest = {
      excludes: PROVIDER_SIDECAR_EXCLUDES,
      includes: [PROMPT_MARKER, "<function>", SLOW_MCP_TOOL_NAME],
    };
    await waitForUpstreamRequest(
      readyRequest,
      "After the search returned tool definitions, the continuation request did not include the wait result",
      60_000,
    );
    // The new definition of Local is expanded via search results; calls still use the DeferredToolCall protocol.
    expect(await getUpstreamRequestToolContract(readyRequest, "DeferredToolCall")).not.toBeNull();
    await waitForToolCallBlockByToolName(SLOW_MCP_TOOL_NAME, 60_000);
    const events = await waitForSlowMcpPing(60_000);
    await waitForUpstreamRequest(
      { excludes: PROVIDER_SIDECAR_EXCLUDES, includes: [PROMPT_MARKER, PING_RESULT] },
      "slow ping tool_result did not enter the provider continuation",
      60_000,
    );
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "MCP async-startup case did not return to idle after completion",
      60_000,
    );
    const released = events.find((entry) => entry.event === "released");
    const ping = events.find((entry) => entry.event === "ping");
    // Three time points: first request observed ≤ server release ≤ tool call.
    expect(Date.parse(firstRequestObservedAt)).toBeLessThanOrEqual(Date.parse(released!.ts));
    expect(Date.parse(released!.ts)).toBeLessThanOrEqual(Date.parse(ping!.ts));
    evidence.timeline = {
      firstRequestObservedAt,
      releaseWrittenAt,
      serverReleasedAt: released!.ts,
      pingAt: ping!.ts,
    };

    const { taskId } = await getV4ConversationState();
    if (!taskId) throw new Error("MCP async-startup case did not generate a taskId");
    evidence.taskId = taskId;

    // Existing sessions must consume disk hot updates; new sessions are not created to obtain new directories.
    const hotLog = join(CASE_ROOT, "hot-mcp-events.ndjson");
    await rm(hotLog, { force: true });
    const pluginRoot = join(CASE_ROOT, "data-plugin");
    const pluginLog = join(CASE_ROOT, "plugin-events.ndjson");
    await rm(pluginLog, { force: true });
    await mkdir(join(pluginRoot, ".pixcode-plugin"), { recursive: true });
    await writeFile(
      join(pluginRoot, ".pixcode-plugin", "plugin.json"),
      JSON.stringify({
        name: "mcp-data-fixture",
        mcpServers: {
          data: {
            command: process.execPath,
            args: [SLOW_MCP_SERVER_SCRIPT],
            cwd: "${PIXCODE_PLUGIN_DATA}",
            env: { E2E_MCP_ASYNC_WAIT_LOG: pluginLog, E2E_MCP_RELEASE_FILE: RELEASE_FILE },
          },
        },
      }),
    );
    const hotConfig = await readJsonRecord(CLI_CONFIG_FILE);
    hotConfig.plugins = {
      ...asRecord(hotConfig.plugins),
      enabled: true,
      dirs: [pluginRoot],
    };
    const hotMcp = asRecord(hotConfig.mcp);
    hotMcp.servers = {
      ...asRecord(hotMcp.servers),
      hot: {
        type: "stdio",
        command: process.execPath,
        args: [SLOW_MCP_SERVER_SCRIPT],
        env: { E2E_MCP_ASYNC_WAIT_LOG: hotLog, E2E_MCP_RELEASE_FILE: RELEASE_FILE },
      },
    };
    await writeFile(CLI_CONFIG_FILE, JSON.stringify({ ...hotConfig, mcp: hotMcp }));
    await browser.waitUntil(
      async () => (await readSlowMcpEvents(hotLog)).some((entry) => entry.event === "released"),
      {
        timeout: 60_000,
        timeoutMsg: "The current session did not discover and start the newly added MCP",
      },
    );
    await browser.waitUntil(
      async () => (await readSlowMcpEvents(pluginLog)).some((event) => event.event === "released"),
      {
        timeout: 60_000,
        timeoutMsg: "Hot-enabled plugin did not start from the prepared data cwd",
      },
    );
    const pluginEvents = await readSlowMcpEvents(pluginLog);
    expect(pluginEvents.find((event) => event.event === "started")?.cwd).toContain(
      "mcp-data-fixture",
    );
    expect(pluginEvents.find((event) => event.event === "started")?.cwd).toContain("data");
    evidence.pluginPreparation = pluginEvents;
    await sendV4Prompt(
      `${HOT_MARKER}: Use ToolSearch to find ping on hot, call it with marker "${HOT_MARKER}", then reply "hot-config-ok".`,
    );
    await waitForToolCallBlockByToolName(HOT_TOOL, 60_000);
    await waitForV4AssistantMessageContaining("hot-config-ok");
    expect((await getV4ConversationState()).taskId).toBe(taskId);
    const hotEvents = await readSlowMcpEvents(hotLog);
    expect(hotEvents.some((entry) => entry.event === "ping" && entry.marker === HOT_MARKER)).toBe(
      true,
    );
    evidence.hotConfig = { taskId, events: hotEvents };

    // HTTP only reopens the GET stream; SSE only gates the next initialize when disconnected.
    remotes.push(await createRemoteMcpFixture("http"), await createRemoteMcpFixture("sse"));
    const remoteConfig = await readJsonRecord(CLI_CONFIG_FILE);
    const remoteMcp = asRecord(remoteConfig.mcp);
    remoteMcp.servers = {
      ...asRecord(remoteMcp.servers),
      ...Object.fromEntries(remotes.map((remote) => [remote.name, remote.config])),
    };
    await writeFile(CLI_CONFIG_FILE, JSON.stringify({ ...remoteConfig, mcp: remoteMcp }));
    await browser.waitUntil(() => remotes.every((remote) => remote.ready()), {
      timeout: 60_000,
      timeoutMsg: "Hot-added remote MCP did not finish its first discovery",
    });
    await sendV4Prompt(
      `${REMOTE_READY_MARKER}: Search for both remotehttp and remotesse ping tools, then reply remote-ready.`,
    );
    await waitForV4AssistantMessageContaining("remote-ready");
    for (const remote of remotes) remote.disconnect();
    await browser.waitUntil(
      () => remotes.every((remote) => remote.recoveredStreamOrReconnecting()),
      {
        timeout: 30_000,
        timeoutMsg: "Remote stream interruption did not trigger background recovery",
      },
    );
    await sendV4Prompt(
      `${REMOTE_RECOVERY_MARKER}: Search for both remotehttp and remotesse ping tools and call both, then reply remote-recovery-ok.`,
    );
    await waitForUpstreamRequest(
      {
        includes: [REMOTE_RECOVERY_MARKER, MCP_STATUS_HEADER],
        excludes: PROVIDER_SIDECAR_EXCLUDES,
      },
      "Recovery state did not enter the provider request",
      60_000,
    );
    // SSE initialize execution stuck before release; HTTP is still available and should not be interrupted by reestablishing the connection.
    for (const name of REMOTE_TOOLS) await waitForToolCallBlockByToolName(name, 60_000);
    expect(remotes.find((remote) => remote.name === "remotesse")!.calls()).toBe(0);
    const executionWaitingAt = new Date().toISOString();
    for (const remote of remotes) remote.release();
    await waitForV4AssistantMessageContaining("remote-recovery-ok");
    for (const remote of remotes) expect(remote.calls()).toBe(1);
    const recoveredSse = remotes.find((remote) => remote.name === "remotesse")!;
    const refreshComplete = recoveredSse.refreshWithTransientFailure();
    await browser.waitUntil(refreshComplete, {
      timeout: 30_000,
      timeoutMsg: "The recovered SSE did not retry the failed catalog refresh",
    });
    expect(remotes.find((remote) => remote.name === "remotehttp")!.initializations()).toBe(1);
    expect((await getV4ConversationState()).taskId).toBe(taskId);
    evidence.remoteRecovery = {
      executionWaitingAt,
      servers: remotes.map((remote) => ({ name: remote.name, events: remote.events })),
    };

    // Mobile version: After pairing and opening the same task, the events of the search tool and readiness tool can be seen.
    const mobilePage = await openMobileTaskPage(taskId, CASE, "mobile-tool-events");
    await expandMobileHistory(mobilePage);
    for (const toolName of [SEARCH_TOOL_NAME, SLOW_MCP_TOOL_NAME, HOT_TOOL, ...REMOTE_TOOLS]) {
      await mobilePage
        .locator(`[data-tool-name=${JSON.stringify(toolName)}]`)
        .first()
        .waitFor({ state: "visible", timeout: 60_000 });
    }
    // The screenshot was taken immediately after the assertion as evidence that both tool blocks were visible.
    const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR ?? CASE_ROOT;
    await mkdir(artifacts, { recursive: true });
    await mobilePage.screenshot({ path: join(artifacts, `${CASE}-mobile-tools-visible.png`) });
    evidence.mobile = {
      taskId,
      toolBlocks: [SEARCH_TOOL_NAME, SLOW_MCP_TOOL_NAME, HOT_TOOL, ...REMOTE_TOOLS],
    };
  });

  it("MCPW06: The conversation consumption UI plug-in has been installed, disabled, enabled and uninstalled", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    const taskId = (await getV4ConversationState()).taskId!;
    const workspacePath = await browser.execute(readActiveWorkspaceInBrowser);
    const initialStarts = (await readSlowMcpEvents()).filter(
      (event) => event.event === "started",
    ).length;
    const fixture = await createPluginLifecycleFixture();
    for (const stage of ["INSTALLED", "DISABLED", "ENABLED", "UNINSTALLED"] as const) {
      await clickTestIdByDom("plugin-store-sidebar-open");
      await waitForPluginControl("plugin-store-root");
      if (stage === "INSTALLED") await addLifecycleMarketplaceThroughUi(fixture);
      await clickTestIdByDom("plugin-store-segment-personal");
      await openPluginCard(PLUGIN_LIFECYCLE_ID);
      if (stage === "INSTALLED") await installPluginThroughUi(PLUGIN_LIFECYCLE_ID);
      else if (stage === "UNINSTALLED") await uninstallPluginThroughUi(PLUGIN_LIFECYCLE_ID, true);
      else
        await setPluginEnabledThroughUi(
          PLUGIN_LIFECYCLE_ID,
          stage === "ENABLED",
          "detail",
          workspacePath,
        );
      // Reason for repair: The plug-in list has reflected changes only indicating that the configuration has been written; the session is adopted after 300 ms of tail debounce.
      // Send Now races with debounce, and ToolSearch may still see the old tool after being disabled or uninstalled.
      await browser.pause(MCP_CONFIG_SETTLE_MS);
      await selectTaskById(taskId);
      const marker = `E2E_MCP_PLUGIN_${stage}`;
      await sendV4Prompt(
        `${marker}: Search for ${PLUGIN_LIFECYCLE_MCP_TOOL_NAME}. Call it only if found, then reply plugin-${stage.toLowerCase()}-ok.`,
      );
      await waitForV4AssistantMessageContaining(`plugin-${stage.toLowerCase()}-ok`);
      const requests = await getUpstreamRequestEvidence({
        includes: [marker],
        excludes: PROVIDER_SIDECAR_EXCLUDES,
      });
      const blocks = toolSearchBlocks(requests.at(-1)!.requestJson as ToolSearchRequest);
      const search = blocks.find(
        (block) => block.tool_use_id === `toolu_plugin_${stage.toLowerCase()}_search`,
      );
      expect(search).toBeDefined();
      if (stage === "INSTALLED" || stage === "ENABLED") {
        const call = blocks.find(
          (block) => block.tool_use_id === `toolu_plugin_${stage.toLowerCase()}_call`,
        );
        expect(call).toBeDefined();
        expect(call?.is_error).not.toBe(true);
        expect(JSON.stringify(call?.content)).toContain(`${PLUGIN_LIFECYCLE_RUNTIME_MARKER}_1.0.0`);
      } else {
        expect(JSON.stringify(search?.content)).toContain("No matching deferred tools found");
        expect(
          blocks.some((block) => block.tool_use_id === `toolu_plugin_${stage.toLowerCase()}_call`),
        ).toBe(false);
      }
      expect((await getV4ConversationState()).taskId).toBe(taskId);
    }
    expect((await readSlowMcpEvents()).filter((event) => event.event === "started")).toHaveLength(
      initialStarts,
    );
    evidence.pluginLifecycle = {
      taskId,
      requests: await getUpstreamRequestEvidence({
        includes: ["E2E_MCP_PLUGIN_INSTALLED"],
        excludes: PROVIDER_SIDECAR_EXCLUDES,
      }),
    };
  });

  it("MCPW09: Two sessions in the same workspace share the same configuration monitoring. After deleting one of them, the other one can still be hot updated.", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await chooseToolSearchMode("local");
    await rm(MCPW09_ROOT, { recursive: true, force: true });
    await mkdir(MCPW09_ROOT, { recursive: true });
    const release = join(MCPW09_ROOT, "release");
    await writeFile(release, "", "utf8");
    const sharedLog = join(MCPW09_ROOT, "shared-events.ndjson");
    const lateLog = join(MCPW09_ROOT, "late-events.ndjson");
    const fixtureServer = (log: string) => ({
      type: "stdio",
      command: process.execPath,
      args: [SLOW_MCP_SERVER_SCRIPT],
      env: { E2E_MCP_ASYNC_WAIT_LOG: log, E2E_MCP_RELEASE_FILE: release },
    });
    const writeServers = async (servers: Record<string, unknown>) => {
      const config = await readJsonRecord(CLI_CONFIG_FILE);
      config.mcp = { ...asRecord(config.mcp), servers };
      await writeFile(CLI_CONFIG_FILE, JSON.stringify(config));
    };
    // The server left in the previous case has nothing to do with this case; clear it first, and the two sessions will start from the same configuration.
    await writeServers({});

    // Both sessions are first established and kept alive, and hot updates can only arrive via the respective subscribed configuration sources.
    const waitForIdle = (message: string) =>
      waitForV4ConversationState(
        (state) => state.state === "idle" && state.queueCount === 0,
        message,
        60_000,
      );
    const sendAndConfirm = async (marker: string, prompt: string) => {
      await sendV4Prompt(prompt);
      await waitForV4ComposerText("", `Input was not cleared after sending MCPW09 ${marker}`);
      await waitForV4UserMessageContaining(marker);
    };
    // Both sessions must belong to the same workspace. The global new directory is determined based on the current context: when running this case alone,
    // It creates an independent chat directory for A and B. The two sessions do not share the configuration source, and the case premise is not true.
    // So both A and B are created from the project line and the directory is asserted before sending.
    // Reason for fix: The session's ToolSearch schema is read once on creation. A once reused the empty draft left in the preparation stage, it switched to local
    // It had been built before, and A had no search tool throughout the process (failed 3 times in a row on 2026-11-04); both sessions were created after switching modes.
    const startTask = async (marker: string, reply: string) => {
      await startDraftFromProject(DEFAULT_WORKSPACE);
      await browser.pause(MCPW09_DRAFT_PREWARM_SETTLE_MS);
      expect(await browser.execute(readActiveWorkspaceInBrowser)).toBe(DEFAULT_WORKSPACE);
      await ensureToolCrossProductFullAccessMode();
      await sendAndConfirm(marker, `${marker}: reply "${reply}".`);
      await waitForV4AssistantMessageContaining(reply);
      await waitForIdle(`Session did not return to idle after MCPW09 ${marker} completed`);
      const { taskId } = await getV4ConversationState();
      if (!taskId) throw new Error(`MCPW09 ${marker} did not generate a taskId`);
      return taskId;
    };
    const taskA = await startTask(MCPW09_SEED_A, "mcpw09-seed-a");
    const taskB = await startTask(MCPW09_SEED_B, "mcpw09-seed-b");
    expect(taskB).not.toBe(taskA);
    // Reason for fix: When the MCP startup connection of the session is not ended, the configuration changes have to be queued and wait for it to end, during which the new server is not visible to the model.
    // (docs/issues/mcp-hot-reload/01-config-change-waits-for-startup-batch.md). The official plug-in connection is slow under high load.
    // No new server can be found in the next round of the session (the entire group failed 3 times on 2026-11-05). This case tests shared configuration monitoring. If the configuration is changed during startup,
    // So wait until the startup connections of both sessions are completed before changing the configuration.
    await browser.waitUntil(
      async () => {
        const completed = await readMcpStartupCompletedSessions();
        return completed.has(taskA) && completed.has(taskB);
      },
      {
        timeout: MCPW09_STARTUP_WAIT_MS,
        timeoutMsg: "MCP startup connections for both MCPW09 sessions did not finish",
      },
    );

    const callPing = async (marker: string, server: string, reply: string) => {
      await sendAndConfirm(
        marker,
        `${marker}: Use ToolSearch to find ping on ${server}, call it with marker "${marker}", then reply "${reply}".`,
      );
      await waitForToolCallBlockByToolName(`mcp__${server}__ping`, 60_000);
      await waitForV4AssistantMessageContaining(reply);
      await waitForIdle(`Session did not return to idle after MCPW09 ${marker} completed`);
    };
    const waitForPing = async (log: string, marker: string) =>
      browser.waitUntil(
        async () =>
          (await readSlowMcpEvents(log)).some(
            (entry) => entry.event === "ping" && entry.marker === marker,
          ),
        { timeout: 30_000, timeoutMsg: `MCPW09 ${marker} did not really call the MCP server` },
      );

    // Write once, and the new tool can be found and actually called in the next round of both sessions.
    await writeServers({ [MCPW09_SHARED_SERVER]: fixtureServer(sharedLog) });
    await browser.waitUntil(
      async () => (await readSlowMcpEvents(sharedLog)).some((entry) => entry.event === "released"),
      { timeout: 60_000, timeoutMsg: "Neither MCPW09 session started the newly added MCP" },
    );
    await callPing(MCPW09_SHARED_B, MCPW09_SHARED_SERVER, "mcpw09-shared-b-ok");
    await waitForPing(sharedLog, MCPW09_SHARED_B);
    await selectTaskById(taskA);
    await waitForV4ConversationState(
      (state) => state.taskId === taskA && state.state === "idle",
      "MCPW09 did not switch back to session A",
      30_000,
    );
    await callPing(MCPW09_SHARED_A, MCPW09_SHARED_SERVER, "mcpw09-shared-a-ok");
    await waitForPing(sharedLog, MCPW09_SHARED_A);

    // Deleting session A closes its running instance and releases the configuration view; the shared listener must still be working for B.
    await archiveAndDeleteTask(taskA);
    await writeServers({
      [MCPW09_SHARED_SERVER]: fixtureServer(sharedLog),
      [MCPW09_LATE_SERVER]: fixtureServer(lateLog),
    });
    await browser.waitUntil(
      async () => (await readSlowMcpEvents(lateLog)).some((entry) => entry.event === "released"),
      {
        timeout: 60_000,
        timeoutMsg:
          "After deleting session A, session B did not discover the newly added MCP in MCPW09",
      },
    );
    await selectTaskById(taskB);
    await waitForV4ConversationState(
      (state) => state.taskId === taskB && state.state === "idle",
      "MCPW09 did not switch back to session B",
      30_000,
    );
    await callPing(MCPW09_LATE_B, MCPW09_LATE_SERVER, "mcpw09-late-b-ok");
    await waitForPing(lateLog, MCPW09_LATE_B);
    evidence.mcpw09 = {
      taskA,
      taskB,
      shared: await readSlowMcpEvents(sharedLog),
      late: await readSlowMcpEvents(lateLog),
    };
  });

  it("MCPW10: Immediately prompt for re-authorization after OAuth expires during the calling period. After authorization on the settings page, the same task is restored and visible on both desktop and mobile phones.", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await chooseToolSearchMode("local");
    oauthServer = await startMcpOAuthStatusIsolationServer();
    const server = oauthServer;
    const openExternalMock = await browser.electron.mock("shell", "openExternal");
    await openExternalMock.mockResolvedValue(undefined);
    try {
      // The server left in the previous case has nothing to do with this case; only the HTTP server that requires the authorization code OAuth is retained.
      const config = await readJsonRecord(CLI_CONFIG_FILE);
      config.mcp = {
        ...asRecord(config.mcp),
        servers: {
          [MCPW10_SERVER]: {
            oauth: {
              clientName: MCPW10_OAUTH_CLIENT_NAME,
              scope: MCPW10_OAUTH_SCOPE,
              type: "authorization_code",
            },
            timeoutMs: MCPW10_SERVER_TIMEOUT_MS,
            type: "http",
            url: server.mcpUrl,
          },
        },
      };
      await writeFile(CLI_CONFIG_FILE, JSON.stringify(config));

      // The first authorization is done on the settings page; the session is then connected using the saved credentials.
      const firstAuthorizationUrl = await authorizeMcpFromSettings(
        server,
        openExternalMock,
        MCPW10_SERVER,
      );
      expect(server.snapshot().tokenGeneration).toBe(0);

      const waitForIdle = (message: string) =>
        waitForV4ConversationState(
          (state) => state.state === "idle" && state.queueCount === 0,
          message,
          60_000,
        );
      const runRound = async (marker: string, prompt: string, callId: string, reply: string) => {
        await sendV4Prompt(prompt);
        await waitForV4ComposerText("", `Input was not cleared after sending MCPW10 ${marker}`);
        await waitForV4UserMessageContaining(marker);
        await waitForToolCallBlockByToolCallId(callId, 60_000);
        await waitForV4AssistantMessageContaining(reply);
        await waitForIdle(`Session did not return to idle after MCPW10 ${marker} completed`);
        // Read it again after the round to get the final state of the tool block.
        return waitForToolCallBlockByToolCallId(callId, 30_000);
      };

      // The first round: already have the credentials, execute it once.
      await ensureToolCrossProductFullAccessMode();
      const firstBlock = await runRound(
        MCPW10_FIRST,
        `${MCPW10_FIRST}: Use ToolSearch to load ${MCPW10_TOOL}, call it once with marker "${MCPW10_FIRST}", then reply "mcpw10-first-ok".`,
        MCPW10_FIRST_CALL_ID,
        "mcpw10-first-ok",
      );
      expect(firstBlock.status).toBe("completed");
      const { taskId } = await getV4ConversationState();
      if (!taskId) throw new Error("MCPW10 first turn did not generate a taskId");
      expect(
        server.snapshot().oauthToolCalls.filter((call) => call.marker === MCPW10_FIRST),
      ).toHaveLength(1);

      // Second round: the token is revoked and the silent refresh also fails; the call must end immediately after the authorization link is released.
      server.revokeTokens();
      const revokedBlock = await runRound(
        MCPW10_REVOKED,
        `${MCPW10_REVOKED}: Call ${MCPW10_TOOL} again with marker "${MCPW10_REVOKED}", then reply "mcpw10-revoked-ok".`,
        MCPW10_REVOKED_CALL_ID,
        "mcpw10-revoked-ok",
      );
      const revokedRequests = await getUpstreamRequestEvidence({
        includes: [MCPW10_REVOKED],
        excludes: PROVIDER_SIDECAR_EXCLUDES,
      });
      const callRequest = revokedRequests.find(
        (request) => request.fixtureId === MCPW10_REVOKED_CALL_FIXTURE,
      );
      const resultRequest = revokedRequests.find(
        (request) => request.fixtureId === MCPW10_REVOKED_FINAL_FIXTURE,
      );
      if (!callRequest || !resultRequest) {
        throw new Error(
          `MCPW10 second turn is missing a provider request: ${JSON.stringify(revokedRequests.map((request) => request.fixtureId))}`,
        );
      }
      const resultJson = resultRequest.requestJson as ToolSearchRequest;
      const needsAuthResult = toolSearchBlocks(resultJson).find(
        (block) => block.tool_use_id === MCPW10_REVOKED_CALL_ID,
      );
      expect(JSON.stringify(needsAuthResult?.content)).toContain(MCPW10_NEEDS_AUTH_TEXT);
      // Starting from the request to get the calling instruction to the continuation request with the tool result, the entire tool call is covered.
      const authCallMs = Date.parse(resultRequest.startedAt) - Date.parse(callRequest.startedAt);
      expect(authCallMs).toBeLessThan(MCPW10_MAX_AUTH_CALL_MS);
      // The tool has not been revoked: there is no cancellation announcement for the renewal request, and the call entry is still there.
      const resultBody = JSON.stringify(resultJson);
      for (const marker of TOOL_RETRACTION_MARKERS) expect(resultBody).not.toContain(marker);
      expect(resultJson.tools?.some((tool) => tool.name === DEFERRED_TOOL_CALL_NAME)).toBe(true);
      const revokedSnapshot = server.snapshot();
      expect(revokedSnapshot.unauthorizedToolCallAt.length).toBeGreaterThan(0);
      expect(revokedSnapshot.rejectedRefreshCount).toBeGreaterThan(0);
      expect(revokedSnapshot.oauthToolCalls.some((call) => call.marker === MCPW10_REVOKED)).toBe(
        false,
      );

      // The settings page displays the same authorization link; after completion, the session is reconnected with a new generation token.
      const reauthorizationUrl = await authorizeMcpFromSettings(
        server,
        openExternalMock,
        MCPW10_SERVER,
      );
      await browser.waitUntil(
        () =>
          server.snapshot().authorizedInitializes.some((record) => record.tokenGeneration === 1),
        {
          timeout: 60_000,
          timeoutMsg: "MCPW10 did not reconnect with the new token after reauthorization",
        },
      );
      expect((await getV4ConversationState()).taskId).toBe(taskId);

      // Round 3: The same task is called successfully again, using a new token.
      const reauthorizedBlock = await runRound(
        MCPW10_REAUTHORIZED,
        `${MCPW10_REAUTHORIZED}: Call ${MCPW10_TOOL} again with marker "${MCPW10_REAUTHORIZED}", then reply "mcpw10-reauthorized-ok".`,
        MCPW10_REAUTHORIZED_CALL_ID,
        "mcpw10-reauthorized-ok",
      );
      expect(reauthorizedBlock.status).toBe("completed");
      const finalSnapshot = server.snapshot();
      expect(
        finalSnapshot.oauthToolCalls.filter((call) => call.marker === MCPW10_REAUTHORIZED),
      ).toEqual([expect.objectContaining({ tokenGeneration: 1 })]);
      expect((await getV4ConversationState()).taskId).toBe(taskId);

      // When the same task is opened on the mobile phone, the tool blocks called three times are visible, including the one that requires authorization.
      const callIds = [MCPW10_FIRST_CALL_ID, MCPW10_REVOKED_CALL_ID, MCPW10_REAUTHORIZED_CALL_ID];
      const mobilePage = await openMobileTaskPage(taskId, MCPW10_CASE, "mcpw10-tool-events");
      await expandMobileHistory(mobilePage);
      const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR ?? CASE_ROOT;
      await mkdir(artifacts, { recursive: true });
      const mobileScreenshots: string[] = [];
      for (const callId of callIds) {
        const block = mobilePage.locator(`[data-tool-call-id=${JSON.stringify(callId)}]`).first();
        await block.waitFor({ state: "visible", timeout: 60_000 });
        // Each time it is called, scroll to the middle of the viewport and then take a screenshot of the entire screen: three wheels cannot fit on one screen, and the bottom input bar will also cover the tool block attached to the bottom.
        await block.evaluate((element) => element.scrollIntoView({ block: "center" }));
        const path = join(artifacts, `${MCPW10_CASE}-mobile-${callId}.png`);
        await mobilePage.screenshot({ path });
        mobileScreenshots.push(path);
      }
      evidence.mcpw10 = {
        authCallMs,
        authorizationUrls: [firstAuthorizationUrl, reauthorizationUrl].map(
          (url) => new URL(url).pathname,
        ),
        desktopBlocks: [firstBlock, revokedBlock, reauthorizedBlock],
        mobileScreenshots,
        needsAuthResult: needsAuthResult?.content,
        server: finalSnapshot,
        taskId,
        timeline: {
          callRequestStartedAt: callRequest.startedAt,
          resultRequestStartedAt: resultRequest.startedAt,
          unauthorizedToolCallAt: revokedSnapshot.unauthorizedToolCallAt.map((at) =>
            new Date(at).toISOString(),
          ),
        },
      };
    } finally {
      await openExternalMock.mockRestore();
    }
  });

  it("MCPW11: ToolSearch is slow when shutting down. The server is prompted by WaitForMcpServers. After waiting for it to be ready, the tool is called directly. It is visible on both desktop and mobile phones.", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await chooseToolSearchMode("off");
    await rm(MCPW11_ROOT, { recursive: true, force: true });
    await mkdir(MCPW11_ROOT, { recursive: true });
    const config = await readJsonRecord(CLI_CONFIG_FILE);
    const mcp = asRecord(config.mcp);
    mcp.servers = {
      ...asRecord(mcp.servers),
      [MCPW11_SERVER]: {
        type: "stdio",
        command: process.execPath,
        args: [SLOW_MCP_SERVER_SCRIPT],
        env: { E2E_MCP_ASYNC_WAIT_LOG: MCPW11_LOG, E2E_MCP_RELEASE_FILE: MCPW11_RELEASE },
        timeoutMs: SLOW_MCP_SERVER_TIMEOUT_MS,
      },
    };
    await mkdir(join(E2E_PATHS.homeDir, ".pixcode", "cli"), { recursive: true });
    await writeFile(CLI_CONFIG_FILE, `${JSON.stringify({ ...config, mcp }, null, 2)}\n`, "utf8");
    await browser.waitUntil(
      async () => (await readSlowMcpEvents(MCPW11_LOG)).some((entry) => entry.event === "started"),
      { timeout: 60_000, timeoutMsg: "MCPW11 slow server did not start" },
    );
    await startNewV4Draft();
    await ensureToolCrossProductFullAccessMode();
    await sendV4Prompt(
      `${MCPW11_MARKER}: Wait for the ${MCPW11_SERVER} MCP server, call its ping tool once with marker "${MCPW11_MARKER}", then reply "${MCPW11_REPLY}".`,
    );
    await waitForV4ComposerText("", "Input was not cleared after the MCPW11 send");

    // First request: There is no ToolSearch and connection announcement; WaitForMcpServers appears with a fixed definition, and the slow server tool is not yet available.
    const firstRequest = {
      excludes: [...PROVIDER_SIDECAR_EXCLUDES, MCPW11_WAIT_CALL_ID],
      includes: [MCPW11_MARKER, WAIT_TOOL_NAME],
    };
    await waitForUpstreamRequest(
      firstRequest,
      "MCPW11 first request did not include WaitForMcpServers",
      60_000,
    );
    const waitTool = (await getUpstreamRequestToolContract(firstRequest, WAIT_TOOL_NAME)) as {
      description?: string;
      input_schema?: unknown;
    } | null;
    expect(waitTool?.input_schema).toEqual(WAIT_TOOL_INPUT_SCHEMA);
    expect(waitTool?.description?.startsWith(WAIT_TOOL_DESCRIPTION_HEAD)).toBe(true);
    expect(await getUpstreamRequestToolContract(firstRequest, SEARCH_TOOL_NAME)).toBeNull();
    expect(await getUpstreamRequestToolContract(firstRequest, MCPW11_TOOL)).toBeNull();
    const [first] = await getUpstreamRequestEvidence(firstRequest);
    expect(JSON.stringify(first?.requestJson)).not.toContain(MCP_STATUS_HEADER);
    expect((await readSlowMcpEvents(MCPW11_LOG)).some((entry) => entry.event === "released")).toBe(
      false,
    );

    await waitForToolCallBlockByToolCallId(MCPW11_WAIT_CALL_ID, 60_000);
    // The upper limit of waiting is 5 seconds; release immediately after seeing the waiting tool card, and must fall within the upper limit.
    await writeFile(MCPW11_RELEASE, "", "utf8");

    const readyRequest = {
      excludes: [...PROVIDER_SIDECAR_EXCLUDES, MCPW11_PING_CALL_ID],
      includes: [MCPW11_MARKER, MCPW11_WAIT_CALL_ID],
    };
    await waitForUpstreamRequest(
      readyRequest,
      "MCPW11 wait result did not enter the continuation request",
      60_000,
    );
    const waitResult = await getLatestUpstreamToolResultByToolCallId(MCPW11_WAIT_CALL_ID);
    expect(waitResult).toMatchObject({ content: MCPW11_READY_RESULT, isError: false });
    // It is retained (latched) after being sent once, and the definition bytes remain unchanged; the tools of the connected server appear directly in the tools section.
    expect(await getUpstreamRequestToolContract(readyRequest, WAIT_TOOL_NAME)).toEqual(waitTool);
    expect(await getUpstreamRequestToolContract(readyRequest, MCPW11_TOOL)).not.toBeNull();

    await waitForToolCallBlockByToolCallId(MCPW11_PING_CALL_ID, 60_000);
    await waitForUpstreamRequest(
      {
        excludes: PROVIDER_SIDECAR_EXCLUDES,
        includes: [MCPW11_PING_CALL_ID, `E2E_MCP_ASYNC_WAIT_PONG:${MCPW11_MARKER}`],
      },
      "MCPW11 ping tool_result did not enter the continuation request",
      60_000,
    );
    await waitForV4AssistantMessageContaining(MCPW11_REPLY);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "MCPW11 did not return to idle after completion",
      60_000,
    );
    const events = await readSlowMcpEvents(MCPW11_LOG);
    expect(
      events.filter((entry) => entry.event === "ping" && entry.marker === MCPW11_MARKER),
    ).toHaveLength(1);

    const { taskId } = await getV4ConversationState();
    if (!taskId) throw new Error("MCPW11 did not generate a taskId");
    const mobilePage = await openMobileTaskPage(taskId, MCPW11_CASE, "mobile-wait-tool");
    await expandMobileHistory(mobilePage);
    for (const toolName of [WAIT_TOOL_NAME, MCPW11_TOOL]) {
      await mobilePage
        .locator(`[data-tool-name=${JSON.stringify(toolName)}]`)
        .first()
        .waitFor({ state: "visible", timeout: 60_000 });
    }
    const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR ?? CASE_ROOT;
    await mkdir(artifacts, { recursive: true });
    await mobilePage.screenshot({
      path: join(artifacts, `${MCPW11_CASE}-mobile-tools-visible.png`),
    });
    evidence.mcpw11 = { taskId, waitResult, events };
  });

  it("MCPW01–05, 07–08 Native: definition, undo, cold recovery, call non-replay and detection isolation", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await prepareV4ConversationE2E({ skipProvider: true });
    const native = await createRemoteMcpFixture("http", "native");
    // The settings page detection and dialogue connection may be initialized separately; the first load is released, and the recovery gate is closed again in the failure scenario.
    native.release();
    remotes.push(native);
    const providerId = TOOLSEARCH_PLAN_PROVIDER;
    // Use formal models to configure fixed protocols and capabilities; you cannot demonstrate the reminder role with models that enable midway systems.
    const modelId = "claude-opus-5-5";
    // The draft directory does not belong to the cold recovery contract; the previous task may be restored to a different cwd, and Native will create another independent task.
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({ kind: "individual-coding-plan" });
        await seedAccountProviderOAuthCredential();
        await seedPersonalProviderConfig(E2E_PATHS.configFile, {
          id: providerId,
          label: "Native MCP fixture",
          apiFormat: "anthropic-messages",
          apiKey: "e2e-native.test-secret",
          baseURL: "https://api.anthropic.com/api/anthropic",
          models: [{ id: modelId, supportsMidConversationSystem: false }],
        });
      },
    });
    // The new button in the sidebar only appears when hovering; it is waiting to be mounted here, and the existing DOM interactive assistant can be reused later.
    await browser.$(`[data-testid="${TID_VIRTUAL_PROJECT_NEW_TASK}"]`).waitForExist({
      timeout: 60_000,
    });
    await prepareV4ConversationE2E({ skipProvider: true, skipShellReady: true });
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"));
    const select = await browser.$(`[data-testid="${TID_SETTINGS_TOOL_SEARCH_SELECT}"]`);
    await select.scrollIntoView();
    await select.click();
    await clickTestIdByDom(testId(TID_SETTINGS_TOOL_SEARCH_OPTION, "auto"));
    await browser.waitUntil(async () => (await readSettings()).toolSearchMode === "auto", {
      timeout: 15_000,
    });
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    const config = await readJsonRecord(CLI_CONFIG_FILE);
    config.plugins = { ...asRecord(config.plugins), enabled: false };
    config.mcp = { ...asRecord(config.mcp), servers: { native: native.config } };
    await writeFile(CLI_CONFIG_FILE, JSON.stringify(config));
    // The new one at the top will inherit the current project, and the single run and the entire group will generate different Git contexts; explicitly use the uncategorized task entry.
    await clickTestIdByDom(TID_VIRTUAL_PROJECT_NEW_TASK);
    await browser.waitUntil(
      async () =>
        (await browser.execute(readActiveWorkspaceInBrowser)).startsWith(
          join(E2E_PATHS.homeDir, ".pixcode", "workspace"),
        ),
      {
        timeout: 15_000,
        timeoutMsg: "Native task has not entered the isolated execution directory yet",
      },
    );
    await switchV4Model(providerId, modelId, "");
    await ensureToolCrossProductFullAccessMode();
    await sendV4Prompt("E2E_MCP_NATIVE_LOAD Find and call the native ping tool.");
    await waitForV4AssistantMessageContaining("native-loaded");
    await waitForV4ConversationState(
      (state) => state.state === "idle",
      "Native turn did not finish",
      60_000,
    );
    expect(native.calls()).toBe(1);
    const records = await readNativeRequests("E2E_MCP_NATIVE_LOAD", "native-loaded");
    const loaded = records
      .map((record) => record.requestJson as ToolSearchRequest)
      .find((body) => body.tools?.some((tool) => tool.name === "mcp__native__ping"))!;
    const definition = loaded.tools?.find((tool) => tool.name === "mcp__native__ping");
    expect(definition).toEqual({
      name: "mcp__native__ping",
      input_schema: { type: "object", properties: {} },
      defer_loading: true,
    });
    expect(
      loaded.tools?.some(
        (tool) => tool.name === "WaitForMcpServers" || tool.name === "DeferredToolCall",
      ),
    ).toBe(false);
    const result = loaded.messages
      .flatMap((message) => (Array.isArray(message.content) ? message.content : []))
      .find((block) => block.type === "tool_result" && block.tool_use_id === "toolu_native_search");
    expect(result).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_native_search",
      content: [{ type: "tool_reference", tool_name: "mcp__native__ping" }],
    });
    // After execution, the server returns a JSON-RPC error with the same text as the SDK local error and cannot be automatically replayed.
    const beforeProtocolError = {
      calls: native.calls(),
      initializations: native.initializations(),
    };
    native.failCallAfterExecution();
    await sendV4Prompt(
      "E2E_MCP_NATIVE_PROTOCOL_ERROR Call native ping once and report the result.",
    );
    await waitForV4AssistantMessageContaining("native-protocol-error-observed");
    const protocolErrorRequests = (
      await readNativeRequests("E2E_MCP_NATIVE_PROTOCOL_ERROR", "native-protocol-error-observed")
    ).map((record) => record.requestJson as ToolSearchRequest);
    expect(
      toolSearchBlocks(protocolErrorRequests.at(-1)!).find(
        (block) => block.tool_use_id === "toolu_native_protocol_error_call",
      ),
    ).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_native_protocol_error_call",
      is_error: true,
      content: "Not connected",
      cache_control: { type: "ephemeral" },
    });
    expect(native.calls()).toBe(beforeProtocolError.calls + 1);
    expect(native.initializations()).toBe(beforeProtocolError.initializations);

    // There is a separate CLI for the Desktop settings probe; only the probed session ID is invalidated, the session connection continues to be available.
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "mcp"));
    const nativeRow = await browser.$(`[data-testid="${testId(TID_MCP_SERVER_ROW, "native")}"]`);
    // The Chinese selector label below matches the zh-CN locale resource.
    const refreshButton = await browser.$(
      '[data-mcp-plugin-installed-actions] button[aria-label="刷新"], [data-mcp-plugin-installed-actions] button[aria-label="Refresh"]',
    );
    const beforeProbe = native.probes();
    await refreshButton.click();
    await browser.waitUntil(() => native.probes() > beforeProbe, { timeout: 15_000 });
    await browser.waitUntil(() => refreshButton.isEnabled(), { timeout: 15_000 });
    await browser
      .waitUntil(async () => (await nativeRow.getAttribute("data-mcp-status")) === "connected", {
        timeout: 15_000,
      })
      .catch(async (error) => {
        throw new Error(
          `MCP explicit refresh did not show connected: ${await nativeRow.getHTML()}`,
          {
            cause: error,
          },
        );
      });
    const beforeProbeRecovery = native.initializations();
    native.expireProbedSession();
    await refreshButton.click();
    await browser.waitUntil(() => native.initializations() === beforeProbeRecovery + 1, {
      timeout: 15_000,
    });
    await browser.waitUntil(() => refreshButton.isEnabled(), { timeout: 15_000 });
    expect(await nativeRow.getAttribute("data-mcp-status")).toBe("connecting");
    await refreshButton.click();
    await browser.waitUntil(() => refreshButton.isEnabled(), { timeout: 15_000 });
    expect(native.initializations()).toBe(beforeProbeRecovery + 1);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    const beforeSettingsCall = native.calls();
    await sendV4Prompt(
      "E2E_MCP_NATIVE_SETTINGS Search and call native ping while settings recovery is pending.",
    );
    await waitForV4AssistantMessageContaining("native-settings-isolated");
    const settingsRequests = (
      await readNativeRequests("E2E_MCP_NATIVE_SETTINGS", "native-settings-isolated")
    ).map((record) => record.requestJson as ToolSearchRequest);
    expect(
      toolSearchBlocks(settingsRequests.at(-1)!).find(
        (block) => block.tool_use_id === "toolu_native_settings_search",
      )?.content,
    ).toEqual([{ type: "tool_reference", tool_name: "mcp__native__ping" }]);
    expect(
      toolSearchBlocks(settingsRequests.at(-1)!).find(
        (block) => block.tool_use_id === "toolu_native_settings_call",
      )?.is_error,
    ).not.toBe(true);
    expect(native.calls()).toBe(beforeSettingsCall + 1);
    expect(native.initializations()).toBe(beforeProbeRecovery + 1);
    expect(
      settingsRequests.at(-1)!.tools?.find((tool) => tool.name === "mcp__native__ping"),
    ).toEqual(definition);
    for (const [requests, marker] of [
      [protocolErrorRequests, "E2E_MCP_NATIVE_PROTOCOL_ERROR"],
      [settingsRequests, "E2E_MCP_NATIVE_SETTINGS"],
    ] as const) {
      for (const request of requests) {
        const start = request.messages.findIndex((message) =>
          JSON.stringify(message.content).includes(marker),
        );
        expect(start).toBeGreaterThanOrEqual(0);
        expect(JSON.stringify(request.messages.slice(start))).not.toMatch(
          // The revocation text is "Disregard those definitions"; before the repair, the match here was the old text that did not exist, and the assertion always holds.
          /still connecting|no longer available|Disregard those definitions/,
        );
      }
    }
    native.release();
    // Hot reloading of resident tools: the actual schema delivery must also be logged, not just the ToolSearch reference.
    const resident = await createRemoteMcpFixture("http", "resident");
    resident.release();
    remotes.push(resident);
    config.mcp = {
      ...asRecord(config.mcp),
      servers: { native: native.config, resident: { ...resident.config, alwaysLoad: true } },
    };
    await writeFile(CLI_CONFIG_FILE, JSON.stringify(config));
    await browser.waitUntil(() => resident.ready(), {
      timeout: 30_000,
      timeoutMsg: "Resident MCP did not finish discovery",
    });
    await sendV4Prompt("E2E_MCP_NATIVE_RESIDENT Continue with the resident tool available.");
    await waitForV4AssistantMessageContaining("native-resident");
    const residentRecords = await readNativeRequests("E2E_MCP_NATIVE_RESIDENT", "native-resident");
    const residentRequest = residentRecords[0]!.requestJson as ToolSearchRequest;
    expect(residentRequest.tools?.find((tool) => tool.name === "mcp__resident__ping")).toEqual({
      name: "mcp__resident__ping",
      input_schema: { type: "object", properties: {} },
    });
    expect(JSON.stringify(residentRequest.messages.at(-1))).not.toContain("still connecting");
    // The settings page detects that the connection may have been closed; just wait for new events generated by this removal.
    const closedBeforeRemoval = native.events.filter(
      (event) => event.event === "stream-closed",
    ).length;
    config.mcp = { ...asRecord(config.mcp), servers: {} };
    await writeFile(CLI_CONFIG_FILE, JSON.stringify(config));
    await browser.waitUntil(
      () =>
        native.events.filter((event) => event.event === "stream-closed").length >
        closedBeforeRemoval,
      {
        timeout: 30_000,
        timeoutMsg: "Native MCP connection was not closed after the config removal",
      },
    );
    await sendV4Prompt("E2E_MCP_NATIVE_REMOVED Continue after removal.");
    await waitForV4AssistantMessageContaining("native-removed");
    const removedRecords = await readNativeRequests("E2E_MCP_NATIVE_REMOVED", "native-removed");
    const removed = removedRecords[0]!.requestJson as ToolSearchRequest;
    expect(removed.tools?.find((tool) => tool.name === "mcp__native__ping")).toEqual(definition);
    const withdrawal = removed.messages
      .flatMap((message) =>
        Array.isArray(message.content)
          ? message.content.map((block) => ({ role: message.role, ...block }))
          : [],
      )
      .find((block) => block.text?.includes("Disregard those definitions"));
    expect(withdrawal?.role).toBe("user");
    // This use case has no additional Git context and checks the final wire verbatim. The undo text is placed next to the user input and ends with a newline when merging adjacent user content.
    const expected = await readFile(
      resolve("test/e2e/fixtures/fs/conversation-session/mcp-native-retraction.txt"),
      "utf8",
    );
    expect(withdrawal?.text).toBe(`${expected}\n`);
    // The departing resident tool is redeclared in situ, and the definition is the same as the bytes sent before leaving; the revocation body separately tells not to call.
    expect(removed.tools?.find((tool) => tool.name === "mcp__resident__ping")).toEqual(
      residentRequest.tools?.find((tool) => tool.name === "mcp__resident__ping"),
    );

    const taskId = (await getV4ConversationState()).taskId!;
    const oldPid = await browser.electron.execute(() => process.pid);
    const callsBeforeRestart = native.calls();
    await reloadElectronSessionPreservingBrowserProfile(browser);
    expect(await browser.electron.execute(() => process.pid)).not.toBe(oldPid);
    await selectTaskById(taskId, { timeout: 60_000 });
    await waitForV4ConversationState(
      (state) => state.taskId === taskId && state.state === "idle",
      "Cold restore did not return to the original task",
      60_000,
    );
    await sendV4Prompt("E2E_MCP_NATIVE_COLD Run the built-in Bash check and continue.");
    await waitForV4AssistantMessageContaining("native-cold-ok");
    const cold = (await readNativeRequests("E2E_MCP_NATIVE_COLD", "native-cold-ok")).map(
      (record) => record.requestJson as ToolSearchRequest,
    );
    expect(cold[0]!.tools?.find((tool) => tool.name === "mcp__native__ping")).toEqual(definition);
    expect(JSON.stringify(cold[0]!.messages)).toContain("Disregard those definitions");
    const coldCheck = toolSearchBlocks(cold.at(-1)!).find(
      (block) => block.tool_use_id === "toolu_native_cold_check",
    );
    expect(coldCheck).toBeDefined();
    expect(coldCheck?.is_error).not.toBe(true);
    expect(JSON.stringify(coldCheck?.content)).toContain("E2E_MCP_ALIVE");
    expect(native.calls()).toBe(callsBeforeRestart);

    const beforeRestore = native.events.filter((event) => event.event === "tools/list").length;
    config.mcp = { ...asRecord(config.mcp), servers: { native: native.config } };
    await writeFile(CLI_CONFIG_FILE, JSON.stringify(config));
    await browser.waitUntil(
      () => native.events.filter((event) => event.event === "tools/list").length > beforeRestore,
      { timeout: 60_000 },
    );
    await sendV4Prompt("E2E_MCP_NATIVE_RESTORED Search and call the restored native ping tool.");
    await waitForV4AssistantMessageContaining("native-restored-ok");
    const restored = (
      await readNativeRequests("E2E_MCP_NATIVE_RESTORED", "native-restored-ok")
    ).map((record) => record.requestJson as ToolSearchRequest);
    // Restore announcements next to user input and end with a newline when merging adjacent user content.
    const restoration =
      "<system-reminder>\n1 deferred tool is available again (MCP server reconnected — names announced earlier in this conversation): mcp__native__*. Load via ToolSearch as before.\n</system-reminder>\n";
    expect(
      restored.some((request) =>
        request.messages.some(
          (message) =>
            message.role === "user" &&
            Array.isArray(message.content) &&
            message.content.some((block) => block.text === restoration),
        ),
      ),
    ).toBe(true);
    expect(native.calls()).toBe(callsBeforeRestart + 1);
    // After restoration, the historical reference still corresponds to the previously delivered definition and will not be overwritten by a new definition with the same name.
    for (const request of restored)
      expect(request.tools?.find((tool) => tool.name === "mcp__native__ping")).toEqual(definition);

    const beforeExpiry = native.initializations();
    const callsBeforeExpiry = native.calls();
    // Reason for fix: Recovery of list_changed in discovery triggers background refresh, refreshed tools/list and retried tools/call
    // At the same time, on the road, whoever returns first decides whether the new announcement will be delivered with the continuation request or with the next round of delivery; the use case used to only recognize the former one.
    // Refresh fails if it is a few milliseconds late. Here, let the fixture suspend the refresh until the continuation request is issued, in a fixed order of cause and effect.
    // Then check the only correct result in this sequence word by word.
    native.changeDuringDiscovery({ holdRefresh: true });
    native.expire();
    await sendV4Prompt(
      "E2E_MCP_NATIVE_EXPIRED Call native ping; it retries once after reconnecting.",
    );
    // Session expired calls are waiting for reconnection: the reconnection initialize is gated, and the server has not yet executed any calls at this time.
    await browser.waitUntil(() => native.initializations() > beforeExpiry, {
      timeout: 60_000,
      timeoutMsg: "No reconnect was attempted after the session expired",
    });
    expect(native.calls()).toBe(callsBeforeExpiry);
    native.release();
    await waitForV4AssistantMessageContaining("native-recovered-ok");
    const expiredRequests = (
      await readNativeRequests("E2E_MCP_NATIVE_EXPIRED", "native-recovered-ok")
    ).map((record) => record.requestJson as ToolSearchRequest);
    const retriedCall = expiredRequests
      .flatMap(toolSearchBlocks)
      .find((block) => block.tool_use_id === "toolu_native_expired_call");
    // The original call is retried after reconnection and succeeds; the server only executes it once and re-initializes it only once.
    expect(retriedCall?.is_error).not.toBe(true);
    expect(native.initializations()).toBe(beforeExpiry + 1);
    expect(native.calls()).toBe(callsBeforeExpiry + 1);
    // list_changed is only marked as dirty during discovery. After ready is submitted, the same refresh entry will pull the list again.
    await browser.waitUntil(
      () => native.events.some((event) => event.event === "refresh-list-held"),
      {
        timeout: 15_000,
        timeoutMsg: "list_changed during discovery recovery did not trigger a refresh",
      },
    );
    // When the renewal request is issued, the refresh is still hung on the server: tool_result is the original text of the tool, and there are no new tools or new announcements in the request.
    expect(native.events.map((event) => event.event)).not.toContain("refresh-list-served");
    expect(retriedCall?.content).toBe("E2E_MCP_REMOTE_RECOVERY:native:pong");
    expect(JSON.stringify(expiredRequests)).not.toContain("mcp__native__fresh");

    // The server only sends the next round of input after writing the refresh response; the client only needs to process this received response to submit the new directory.
    native.releaseRefresh();
    await browser.waitUntil(
      () => native.events.some((event) => event.event === "refresh-list-served"),
      { timeout: 15_000, timeoutMsg: "tools/list refresh did not return after release" },
    );
    const discoveryPrompt = "E2E_MCP_NATIVE_DISCOVERY Search and call native fresh after recovery.";
    await sendV4Prompt(discoveryPrompt);
    await waitForV4AssistantMessageContaining("native-discovery-ok");
    const discoveryRecords = await readNativeRequests(
      "E2E_MCP_NATIVE_DISCOVERY",
      "native-discovery-ok",
    );
    const discovery = discoveryRecords.map((record) => record.requestJson as ToolSearchRequest);
    const addedNotice =
      '<system-reminder>\nThe following deferred tools are now available via ToolSearch. Their schemas are NOT loaded — calling them directly will fail with InputValidationError. Use ToolSearch with query "select:<name>[,<name>...]" to load tool schemas before calling them:\nmcp__native__fresh\n</system-reminder>';
    // The directory change enters the next round: the announcement and the user input of this round are adjacent user messages, and the announcement block comes first after merging.
    // The announcement block is placed next to the user input and ends with a newline when merging adjacent user content.
    const firstDiscoveryRequest = discoveryRecords.find((record) =>
      record.responseTextPreview?.includes("native-discovery-search"),
    )?.requestJson as ToolSearchRequest | undefined;
    const turnInput = firstDiscoveryRequest?.messages.at(-1);
    expect(turnInput?.role).toBe("user");
    expect(
      Array.isArray(turnInput?.content) &&
        turnInput.content.map(({ type, text }) => ({ type, text })),
    ).toEqual([
      { type: "text", text: `${addedNotice}\n` },
      { type: "text", text: discoveryPrompt },
    ]);
    // New announcements are only delivered once for the entire conversation.
    expect(
      toolSearchBlocks(discovery.at(-1)!).filter((block) => {
        const text = block.type === "tool_result" ? block.content : block.text;
        return typeof text === "string" && text.includes(addedNotice);
      }),
    ).toHaveLength(1);
    const delivered = discovery.find((body) =>
      body.tools?.some((tool) => tool.name === "mcp__native__fresh"),
    )!;
    expect(delivered.tools?.find((tool) => tool.name === "mcp__native__fresh")).toEqual({
      name: "mcp__native__fresh",
      input_schema: { type: "object", properties: {} },
      defer_loading: true,
    });
    expect(
      toolSearchBlocks(delivered).find(
        (block) => block.tool_use_id === "toolu_native_discovery_search",
      ),
    ).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_native_discovery_search",
      content: [{ type: "tool_reference", tool_name: "mcp__native__fresh" }],
    });
    expect(native.events.filter((event) => event.event === "discovery-list-changed")).toHaveLength(
      1,
    );
    expect(native.events.filter((event) => event.event === "fresh")).toHaveLength(1);
    expect(native.calls()).toBe(callsBeforeExpiry + 2);

    const beforeExhaustion = native.initializations();
    native.expire({ failRecovery: true });
    await sendV4Prompt("E2E_MCP_NATIVE_EXHAUST Call native ping once and report the error.");
    await waitForV4AssistantMessageContaining("native-exhaust-started");
    await browser.waitUntil(
      () => native.events.filter((event) => event.event === "initialize-rejected").length === 5,
      { timeout: 45_000, timeoutMsg: "HTTP recovery did not end within the five-attempt budget" },
    );
    expect(native.initializations()).toBe(beforeExhaustion + 5);
    const exhaustCall = (
      await readNativeRequests("E2E_MCP_NATIVE_EXHAUST", "native-exhaust-started")
    )
      .map((record) => record.requestJson as ToolSearchRequest)
      .flatMap(toolSearchBlocks)
      .find((block) => block.tool_use_id === "toolu_native_exhaust_call");
    // Recovery exhausted: The delivered definition is retained, but the call returns an error and is not executed by the server.
    expect(exhaustCall?.is_error).toBe(true);
    const failedReminder = await readFile(
      resolve("test/e2e/fixtures/fs/conversation-session/mcp-native-failed-reminder.txt"),
      "utf8",
    );
    // The original call waits for reconnection until 5 attempts of recovery have failed before returning; the status changes to failed during the execution of this batch of tools.
    // Undo and failure reminders are delivered with this batch of tool_results, check them verbatim.
    expect(exhaustCall?.content).toBe(`Connection closed\n\n${failedReminder.trimEnd()}`);
    await sendV4Prompt(
      "E2E_MCP_NATIVE_FAILED Search native ping, run the built-in Bash check, then finish.",
    );
    await waitForV4AssistantMessageContaining("native-failed-alive");
    const exhausted = (
      await readNativeRequests("E2E_MCP_NATIVE_FAILED", "native-failed-alive")
    ).map((record) => record.requestJson as ToolSearchRequest);
    // Announcements are not repeated in the next round: the failure reminder appears only once in the entire history.
    expect(
      JSON.stringify(exhausted[0]!.messages).split("configured but failed to connect").length - 1,
    ).toBe(1);
    const noMatch = toolSearchBlocks(exhausted.at(-1)!).find(
      (block) => block.tool_use_id === "toolu_native_failed_search",
    );
    const diagnostic = await readFile(
      resolve("test/e2e/fixtures/fs/conversation-session/mcp-native-failed-search.txt"),
      "utf8",
    );
    expect(noMatch?.content).toBe(diagnostic.trimEnd());
    const alive = toolSearchBlocks(exhausted.at(-1)!).find(
      (block) => block.tool_use_id === "toolu_native_failed_check",
    );
    expect(alive).toBeDefined();
    expect(alive?.is_error).not.toBe(true);
    expect(JSON.stringify(alive?.content)).toContain("E2E_MCP_ALIVE");
    expect(exhausted.at(-1)!.tools?.find((tool) => tool.name === "mcp__native__ping")).toEqual(
      definition,
    );
    expect(native.calls()).toBe(callsBeforeExpiry + 2);
    expect((await getV4ConversationState()).taskId).toBe(taskId);
    await waitForV4ConversationState(
      (state) => state.state === "idle",
      "Task did not return to idle after the MCP failure",
      60_000,
    );
    evidence.native = {
      requests: await readNativeRequests("E2E_MCP_NATIVE_LOAD"),
      coldRestart: { oldPid, newPid: await browser.electron.execute(() => process.pid), taskId },
      events: [...native.events, ...resident.events],
    };
  });
});

async function chooseToolSearchMode(mode: "auto" | "local" | "off"): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"));
  const select = await browser.$(`[data-testid="${TID_SETTINGS_TOOL_SEARCH_SELECT}"]`);
  await select.scrollIntoView();
  await select.click();
  await clickTestIdByDom(testId(TID_SETTINGS_TOOL_SEARCH_OPTION, mode));
  await browser.waitUntil(async () => (await readSettings()).toolSearchMode === mode, {
    timeout: 15_000,
  });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
}

type OpenExternalMock = Awaited<ReturnType<typeof browser.electron.mock>>;

/**
 * Complete an authorization in the MCP partition of the settings page: wait for the authorization button to appear, click the button, and use the link opened by the platform to complete the authorization.
 * Wait for the server to return to connected before returning to the session. Return to the authorization link opened this time.
 */
async function authorizeMcpFromSettings(
  server: McpOAuthStatusIsolationServer,
  openExternalMock: OpenExternalMock,
  serverName: string,
): Promise<string> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  await waitForTestIdByDom(TID_SETTINGS_PAGE, {
    timeout: 15_000,
    timeoutMsg: "Settings page did not render",
  });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "mcp"));
  const button = testId(TID_MCP_OPEN_AUTHORIZATION_BUTTON, serverName);
  try {
    await waitForTestIdByDom(button, { timeout: 45_000 });
  } catch (error) {
    // In case of failure, read the row status again to distinguish between "no authorization initiated" and "row not rendered".
    throw new Error(
      `Settings page did not show the authorize button for ${serverName}: ${JSON.stringify(await readMcpServerRow(serverName))}`,
      { cause: error },
    );
  }
  await openExternalMock.update();
  const openedBefore = openExternalMock.mock.calls.length;
  await clickTestIdByDom(button);
  let authorizationUrl = "";
  await browser.waitUntil(
    async () => {
      await openExternalMock.update();
      authorizationUrl =
        openExternalMock.mock.calls
          .slice(openedBefore)
          .map((call) => call[0])
          .find(
            (value): value is string => typeof value === "string" && value.includes("/authorize?"),
          ) ?? "";
      return Boolean(authorizationUrl);
    },
    {
      timeout: 15_000,
      timeoutMsg: `Clicking the authorize button did not open the authorization URL for ${serverName}`,
    },
  );
  await server.completeAuthorization(authorizationUrl);
  let latest = await readMcpServerRow(serverName);
  await browser.waitUntil(
    async () => {
      latest = await readMcpServerRow(serverName);
      return latest.status === "connected" && latest.toolCount === 1;
    },
    {
      timeout: 45_000,
      timeoutMsg: `Settings page did not show ${serverName} as connected after authorization: ${JSON.stringify(latest)}`,
    },
  );
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
  return authorizationUrl;
}

async function readMcpServerRow(serverName: string) {
  return browser.execute(
    (rowTestId) => {
      const row = document.querySelector<HTMLElement>(`[data-testid="${rowTestId}"]`);
      if (!row) return { exists: false, status: null, toolCount: null, text: "" };
      const rawToolCount = row.dataset.mcpToolCount;
      return {
        exists: true,
        status: row.dataset.mcpStatus ?? null,
        toolCount: rawToolCount ? Number(rawToolCount) : null,
        text: row.innerText.slice(0, 300),
      };
    },
    testId(TID_MCP_SERVER_ROW, serverName),
  );
}

/** Archiving only changes the task index and does not close the Agent session; the running instance of the session is closed only after deleting it in the archive management. */
async function archiveAndDeleteTask(taskId: string): Promise<void> {
  const archive = testId(TID_TASK_ARCHIVE, taskId);
  // The archive button is only mounted on task line hover/focus. The pointer may have stopped at this line (remaining from the previous step),
  // In-situ moveTo does not generate mouseenter and the button will not be mounted; move it to the session area first and then move it back to the task line.
  await browser
    .$(`[data-testid="${testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID)}"]`)
    .moveTo({ xOffset: 20, yOffset: 20 });
  await browser.$(`[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`).moveTo();
  await clickTestIdByDom(archive, {
    timeout: 15_000,
    timeoutMsg: `Archive button did not appear after hovering the task row: ${taskId}`,
  });
  await browser.waitUntil(
    () =>
      browser.execute(
        (id, confirming) =>
          Boolean(document.querySelector(`[data-testid="${id}"]`)?.closest(confirming)),
        archive,
        ARCHIVE_CONFIRMING_SELECTOR,
      ),
    {
      timeout: 10_000,
      timeoutMsg: `Archive button did not enter the confirmation state: ${taskId}`,
    },
  );
  await clickTestIdByDom(archive);
  await browser.$(`[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`).waitForExist({
    reverse: true,
    timeout: 15_000,
    timeoutMsg: `Task is still in the list after archiving: ${taskId}`,
  });
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "archives"));
  // Archive groups are collapsed by default, and task rows are not mounted when collapsed; they are expanded group by group, and the target row is found after the expansion status takes effect.
  // The height animation of the previous group will move the position of the next group, so DOM clicks are used, not coordinate clicks.
  await browser
    .$('[data-testid="archive-group-toggle"]')
    .waitForExist({ timeout: 15_000, timeoutMsg: "Archive management did not show any groups" });
  for (const toggle of await browser.$$('[data-testid="archive-group-toggle"]')) {
    if ((await toggle.getAttribute("aria-expanded")) === "true") continue;
    await browser.execute((element) => (element as unknown as HTMLElement).click(), toggle);
    await browser.waitUntil(async () => (await toggle.getAttribute("aria-expanded")) === "true", {
      timeout: 10_000,
      timeoutMsg: "Archive group did not expand",
    });
  }
  const row = `[data-testid="archive-task"][data-task-id="${taskId}"]`;
  await browser
    .$(row)
    .waitForExist({ timeout: 15_000, timeoutMsg: `Archive management has no task: ${taskId}` });
  // Clicking on the DOM does not depend on whether the height animation of group expansion ends.
  await browser.execute(
    (selector) =>
      document.querySelector<HTMLElement>(`${selector} [data-testid="archive-delete"]`)!.click(),
    row,
  );
  await clickTestIdByDom(CONFIRM_DIALOG_CONFIRM);
  await browser.$(row).waitForExist({
    reverse: true,
    timeout: 15_000,
    timeoutMsg: `Task is still in archive management after confirming deletion: ${taskId}`,
  });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
}

function readActiveWorkspaceInBrowser() {
  return (
    window as unknown as Window & {
      __pixcodeTabStoreE2E: { getState(): { activeWorkspacePath: string } };
    }
  ).__pixcodeTabStoreE2E.getState().activeWorkspacePath;
}

/**
 * Read Native request with marker. When a reply is passed in, wait until the request to return the reply has been completely placed before reading.
 * Reason for repair: Capture packets are queued to write files asynchronously in the launcher process. When the interface displays a reply, the file may not have been written yet.
 * This request; reading it immediately will miss the last request of this round (undefined was read at the retry assertion).
 */
async function readNativeRequests(marker: string, reply?: string) {
  if (reply === undefined) return readNativeCapture(marker);
  let records: Awaited<ReturnType<typeof readNativeCapture>> = [];
  await browser.waitUntil(
    async () => {
      records = await readNativeCapture(marker);
      return records.some(
        (record) => record.status === "complete" && record.responseTextPreview?.includes(reply),
      );
    },
    {
      timeout: NATIVE_CAPTURE_FLUSH_TIMEOUT_MS,
      timeoutMsg: `The capture file did not record the request for reply ${reply}`,
    },
  );
  return records;
}

async function readNativeCapture(marker: string) {
  const artifact = JSON.parse(
    await readFile(
      resolve(
        process.env.PIXCODE_E2E_NETWORK_CAPTURE_DIR || ".e2e-network-capture",
        "coding-plan-data-plane.json",
      ),
      "utf8",
    ),
  ) as E2ENetworkCaptureArtifact;
  return artifact.records.filter((record) => {
    const text = JSON.stringify(record.requestJson);
    return (
      record.path.endsWith("/messages") &&
      text?.includes(marker) &&
      !PROVIDER_SIDECAR_EXCLUDES.some((exclude) => text.includes(exclude))
    );
  });
}

async function writeSlowMcpFixture(): Promise<void> {
  await mkdir(CASE_ROOT, { recursive: true });
  await rm(EVENT_LOG, { force: true });
  await rm(RELEASE_FILE, { force: true });
  const config = await readJsonRecord(CLI_CONFIG_FILE);
  const mcp = asRecord(config.mcp);
  const servers = asRecord(mcp.servers);
  servers[SLOW_MCP_NAME] = {
    args: [SLOW_MCP_SERVER_SCRIPT],
    command: process.execPath,
    env: { E2E_MCP_ASYNC_WAIT_LOG: EVENT_LOG, E2E_MCP_RELEASE_FILE: RELEASE_FILE },
    timeoutMs: SLOW_MCP_SERVER_TIMEOUT_MS,
    type: "stdio",
  };
  mcp.servers = servers;
  config.mcp = mcp;
  await mkdir(join(E2E_PATHS.homeDir, ".pixcode", "cli"), { recursive: true });
  await writeFile(CLI_CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

async function openMobileTask(page: Page, taskId: string): Promise<void> {
  await showMobileTaskHome(page);
  const toggles = page.getByTestId("virtual-project-toggle");
  for (const toggle of await toggles.all()) {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  }
  await page.getByTestId(testId(TID_TASK_ITEM, taskId)).first().click();
  await page.locator(`[data-session-id=${JSON.stringify(taskId)}]`).waitFor();
}

async function expandMobileHistory(page: Page): Promise<void> {
  // The completed round will collapse the tool calls into the "Worked" history area; you must wait for the trigger to render before expanding, otherwise the list will still be empty when traversing.
  // Expand only once and wait for each trigger to confirm that it is opened to avoid clicking and collapsing again when the expansion is not completed.
  const triggers = page.locator(`[data-testid^="${TID_CHAT_ASSISTANT_HISTORY_TRIGGER}-"]`);
  await triggers.first().waitFor({ state: "visible", timeout: 60_000 });
  for (const trigger of await triggers.all()) {
    if ((await trigger.getAttribute("data-history-open")) === "false") await trigger.click();
    await browser.waitUntil(
      async () => (await trigger.getAttribute("data-history-open")) === "true",
      {
        timeout: 10_000,
        timeoutMsg: 'The mobile "Worked" history section did not expand',
      },
    );
  }
  // The expansion has 300ms height animation and the content area is overflow-hidden; visible only looks at the size and not the ancestor cropping.
  // The tool block in the screenshot is still cropped before the animation ends. When the animation ends, the assertions and screenshots will be truly visible.
  await page.waitForFunction(
    (prefix) =>
      Array.from(document.querySelectorAll(`[data-testid^="${prefix}-"]`)).every((content) =>
        content
          .getAnimations({ subtree: true })
          .every((animation) => animation.playState !== "running"),
      ),
    TID_CHAT_ASSISTANT_HISTORY_CONTENT,
    { timeout: 10_000 },
  );
}

async function waitForSlowMcpPing(timeoutMs: number): Promise<SlowMcpEvent[]> {
  let latest: SlowMcpEvent[] = [];
  await browser.waitUntil(
    async () => {
      latest = await readSlowMcpEvents();
      return latest.some((entry) => entry.event === "ping" && entry.marker === PROMPT_MARKER);
    },
    {
      timeout: timeoutMs,
      timeoutMsg: `slow MCP ping did not really execute: ${JSON.stringify(latest)}`,
    },
  );
  return latest;
}

/** The MCP startup batch session has ended in the agent log (`mcp.startup.completed`); the log is read-only and no test entry is added to the product code. */
async function readMcpStartupCompletedSessions(): Promise<Set<string>> {
  const logDir = process.env.PIXCODE_LOG_DIR;
  if (!logDir) throw new Error("Missing worker log directory PIXCODE_LOG_DIR");
  const sessions = new Set<string>();
  for (const file of (await readdir(logDir)).filter((name) => name.endsWith(".jsonl"))) {
    const content = await readFile(join(logDir, file), "utf8");
    // Logs are appended line by line; only lines that have been completely written are parsed.
    for (const line of content.split("\n").slice(0, -1)) {
      if (!line.includes('"mcp.startup.completed"')) continue;
      const record = JSON.parse(line) as { event?: string; sessionId?: string };
      if (record.event === "mcp.startup.completed" && record.sessionId)
        sessions.add(record.sessionId);
    }
  }
  return sessions;
}

async function readSlowMcpEvents(path = EVENT_LOG): Promise<SlowMcpEvent[]> {
  try {
    const raw = await readFile(path, "utf8");
    return raw
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as SlowMcpEvent);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
}

async function readJsonRecord(path: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return {};
    throw error;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}
