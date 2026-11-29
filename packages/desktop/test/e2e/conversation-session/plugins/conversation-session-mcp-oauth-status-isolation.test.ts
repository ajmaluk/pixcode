import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  TID_MCP_OPEN_AUTHORIZATION_BUTTON,
  TID_MCP_SERVER_ROW,
  TID_PLUGIN_MCP_SERVER_ROW,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4Pane,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";
import {
  startMcpOAuthStatusIsolationServer,
  type McpOAuthStatusIsolationServer,
} from "#e2e/helpers/mcp-oauth-status-isolation";

const CASE_TIMEOUT_MS = 180_000;
// At least two OAuth status poll cycles to confirm that polling does not disconnect or re-establish the connection.
const STATUS_POLL_SETTLE_MS = 2_500;
const DIRECT_MCP_NAME = "everything";
const DIRECT_MCP_TOOL_NAME = "mcp__everything__ping";
const PLAIN_HTTP_MCP_NAME = "plain_http";
const PLAIN_HTTP_MCP_TOOL_NAME = "mcp__plain_http__ping";
const PLUGIN_ID = "e2e-plugin-mcp-oauth@e2e-fixture";
const PLUGIN_NAME = "e2e-plugin-mcp-oauth";
const PLUGIN_RUNTIME_MCP_NAME = `plugin:${PLUGIN_NAME}:canva`;
const PROMPT_MARKER = "E2E_MCP_OAUTH_STATUS_ISOLATION";
const DIRECT_RESULT = `E2E_MCP_DIRECT_PONG:${PROMPT_MARKER}`;
const PLAIN_HTTP_RESULT = `E2E_MCP_HTTP_PONG:${PROMPT_MARKER}`;
const E2E_PATHS = getE2EAppDataPaths();
const CLI_CONFIG_FILE = join(E2E_PATHS.homeDir, ".pixcode", "cli", "config.json");
const INSTALLED_PLUGINS_FILE = join(
  E2E_PATHS.homeDir,
  ".pixcode",
  "cli",
  "plugins",
  "installed_plugins.json",
);
const PLUGIN_ROOT = join(E2E_PATHS.homeDir, ".pixcode", "cli", "e2e-fixtures", PLUGIN_NAME);
const PLUGIN_MANIFEST_FILE = join(PLUGIN_ROOT, ".pixcode-plugin", "plugin.json");
const CASE_ROOT = join(E2E_PATHS.workspace, "mcp-oauth-status-isolation-e2e");
const DIRECT_MCP_CALL_LOG = join(CASE_ROOT, "direct-mcp-calls.ndjson");
const DIRECT_MCP_SERVER_SCRIPT = resolve(
  process.cwd(),
  "test/e2e/fixtures/mcp/oauth-status-isolation-direct-server.mjs",
);

describe("Session area MCP OAuth state refresh isolation E2E", () => {
  let oauthServer: McpOAuthStatusIsolationServer | null = null;

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await oauthServer?.close();
  });

  it("MO01/MO03: Plug-in OAuth status refresh does not disconnect stdio from normal HTTP MCP", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    oauthServer = await startMcpOAuthStatusIsolationServer();
    await writeMcpFixtures(oauthServer.mcpUrl, oauthServer.plainHttpMcpUrl);
    const openExternalMock = await browser.electron.mock("shell", "openExternal");
    await openExternalMock.mockResolvedValue(undefined);

    await openMcpSettings();
    await waitForMcpRow({
      status: "connected",
      testIdValue: testId(TID_MCP_SERVER_ROW, DIRECT_MCP_NAME),
      toolCount: 1,
    });
    await waitForMcpRow({
      status: "connected",
      testIdValue: testId(TID_MCP_SERVER_ROW, PLAIN_HTTP_MCP_NAME),
      toolCount: 1,
    });
    await waitForMcpRow({
      status: "connecting",
      testIdValue: testId(TID_PLUGIN_MCP_SERVER_ROW, PLUGIN_RUNTIME_MCP_NAME),
      toolCount: 0,
    });
    const directMcpPid = await waitForDirectMcpProcessStarted(30_000);
    await waitForTestIdByDom(testId(TID_MCP_OPEN_AUTHORIZATION_BUTTON, PLUGIN_RUNTIME_MCP_NAME), {
      timeout: 30_000,
      timeoutMsg: "Plugin MCP did not show the OAuth authorization entry",
    });

    const pendingSnapshot = oauthServer.snapshot();
    expect(pendingSnapshot.unauthorizedMcpRequestCount).toBeGreaterThan(0);

    // Reason for fix: The old implementation of 1s OAuth poll would send an empty user MCP subset into the replace path.
    // Wait at least two cycles and check that the user stdio process and the normal HTTP connection have not been disconnected and reestablished.
    await browser.pause(STATUS_POLL_SETTLE_MS);
    expect(oauthServer.snapshot()).toMatchObject({
      plainHttpInitializeCount: pendingSnapshot.plainHttpInitializeCount,
      unauthorizedMcpRequestCount: pendingSnapshot.unauthorizedMcpRequestCount,
    });
    await expectMcpRow({
      status: "connected",
      testIdValue: testId(TID_MCP_SERVER_ROW, DIRECT_MCP_NAME),
      toolCount: 1,
    });
    expectProcessAlive(directMcpPid, "User-level MCP was disconnected during the status-only poll");
    await expectMcpRow({
      status: "connected",
      testIdValue: testId(TID_MCP_SERVER_ROW, PLAIN_HTTP_MCP_NAME),
      toolCount: 1,
    });

    await clickTestIdByDom(testId(TID_MCP_OPEN_AUTHORIZATION_BUTTON, PLUGIN_RUNTIME_MCP_NAME), {
      timeout: 15_000,
      timeoutMsg: "Plugin MCP OAuth authorize button is not clickable",
    });
    const authorizationUrl = await waitForOpenedAuthorizationUrl(openExternalMock);
    await oauthServer.completeAuthorization(authorizationUrl);

    await waitForMcpRow({
      status: "connected",
      testIdValue: testId(TID_PLUGIN_MCP_SERVER_ROW, PLUGIN_RUNTIME_MCP_NAME),
      toolCount: 1,
    });
    await expectMcpRow({
      status: "connected",
      testIdValue: testId(TID_MCP_SERVER_ROW, DIRECT_MCP_NAME),
      toolCount: 1,
    });
    await expectMcpRow({
      status: "connected",
      testIdValue: testId(TID_MCP_SERVER_ROW, PLAIN_HTTP_MCP_NAME),
      toolCount: 1,
    });
    // Reason for repair: The preheated draft session connects to the plug-in OAuth server during session/create and participates in the same round of authorization.
    // After the authorization is completed, it also initializes itself once, so it cannot be asserted that the entire process only occurs once.
    // (docs/issues/mcp-settings-legacy/08). Authorization still only occurs once; subsequent polling cannot trigger initialize again.
    await browser.pause(STATUS_POLL_SETTLE_MS);
    const authorizedSnapshot = oauthServer.snapshot();
    expect(authorizedSnapshot).toMatchObject({
      authorizationRequestCount: 1,
      // The running log confirms that the workspace management connection and the warm-up session each hold an MCP client;
      // The OAuth process is still only once. After the credentials are released, the two existing clients each complete the initialize once.
      authorizedInitializeCount: pendingSnapshot.plainHttpInitializeCount,
      plainHttpInitializeCount: pendingSnapshot.plainHttpInitializeCount,
      registrationRequestCount: 1,
      tokenRequestCount: 1,
    });
    await browser.pause(STATUS_POLL_SETTLE_MS);
    expect(oauthServer.snapshot().authorizedInitializeCount).toBe(
      authorizedSnapshot.authorizedInitializeCount,
    );

    await verifyConfigLoadFailureKeepsMcpRuntime(directMcpPid, oauthServer);

    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15_000,
      timeoutMsg: "MCP settings page back button did not appear",
    });
    await waitForV4Pane(
      () => true,
      "Did not return to the workspace after completing MCP OAuth",
      15_000,
    );
    await startNewV4Draft();
    // The permission mode belongs to the current draft; setting the mode first and then creating a new one will restore the default mode, and the real MCP call will stop at approval.
    await ensureToolCrossProductFullAccessMode();

    const prompt = `${PROMPT_MARKER}: Call ${DIRECT_MCP_TOOL_NAME} exactly once with marker "${PROMPT_MARKER}", then call ${PLAIN_HTTP_MCP_TOOL_NAME} exactly once with the same marker, then reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first MCP OAuth isolation case send",
    );
    await waitForV4UserMessageContaining(PROMPT_MARKER);
    await waitForUpstreamRequest(
      {
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
        includes: [PROMPT_MARKER, DIRECT_MCP_TOOL_NAME, PLAIN_HTTP_MCP_TOOL_NAME],
      },
      "First-turn provider request did not expose both stdio and plain HTTP MCP tools",
      60_000,
    );
    await waitForToolCallBlockByToolName(DIRECT_MCP_TOOL_NAME, 60_000);
    await waitForDirectMcpCall(PROMPT_MARKER, 60_000);
    await waitForUpstreamRequest(
      {
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
        includes: [PROMPT_MARKER, DIRECT_MCP_TOOL_NAME, DIRECT_RESULT],
      },
      "User-level MCP tool_result did not enter the provider continuation",
      60_000,
    );
    await waitForToolCallBlockByToolName(PLAIN_HTTP_MCP_TOOL_NAME, 60_000);
    await waitForPlainHttpMcpCall(oauthServer, PROMPT_MARKER, 60_000);
    await waitForUpstreamRequest(
      {
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
        includes: [PROMPT_MARKER, DIRECT_RESULT, PLAIN_HTTP_MCP_TOOL_NAME, PLAIN_HTTP_RESULT],
      },
      "Plain HTTP MCP tool_result did not enter the provider continuation",
      60_000,
    );
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "MCP OAuth isolation case did not return to idle after completion",
      60_000,
    );
  });
});

async function openMcpSettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Could not find the settings entry button",
  });
  await waitForTestIdByDom(TID_SETTINGS_PAGE, {
    timeout: 15_000,
    timeoutMsg: "Settings page did not render",
  });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "mcp"), {
    timeout: 15_000,
    timeoutMsg: "Settings page did not show the MCP section entry",
  });
}

interface McpRowExpectation {
  status: string;
  testIdValue: string;
  toolCount: number;
}

interface McpRowSnapshot {
  exists: boolean;
  status: string | null;
  text: string;
  toolCount: number | null;
}

async function waitForMcpRow(expectation: McpRowExpectation): Promise<void> {
  let latest: McpRowSnapshot = {
    exists: false,
    status: null,
    text: "",
    toolCount: null,
  };
  await browser.waitUntil(
    async () => {
      latest = await readMcpRow(expectation.testIdValue);
      return matchesMcpRow(latest, expectation);
    },
    {
      timeout: 45_000,
      timeoutMsg: `MCP row state did not settle: expected=${JSON.stringify(expectation)} latest=${JSON.stringify(latest)}`,
    },
  );
}

async function expectMcpRow(expectation: McpRowExpectation): Promise<void> {
  expect(await readMcpRow(expectation.testIdValue)).toMatchObject({
    exists: true,
    status: expectation.status,
    toolCount: expectation.toolCount,
  });
}

function matchesMcpRow(snapshot: McpRowSnapshot, expectation: McpRowExpectation): boolean {
  return (
    snapshot.exists &&
    snapshot.status === expectation.status &&
    snapshot.toolCount === expectation.toolCount
  );
}

async function readMcpRow(testIdValue: string): Promise<McpRowSnapshot> {
  return (await browser.execute((targetTestId) => {
    const element = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
      (item) => item.dataset.testid === targetTestId,
    );
    if (!element) {
      return { exists: false, status: null, text: "", toolCount: null };
    }
    const rawToolCount = element.dataset.mcpToolCount;
    return {
      exists: true,
      status: element.dataset.mcpStatus ?? null,
      text: element.innerText,
      toolCount: rawToolCount === undefined || rawToolCount === "" ? null : Number(rawToolCount),
    };
  }, testIdValue)) as McpRowSnapshot;
}

async function waitForOpenedAuthorizationUrl(
  openExternalMock: Awaited<ReturnType<typeof browser.electron.mock>>,
): Promise<string> {
  let authorizationUrl = "";
  await browser.waitUntil(
    async () => {
      await openExternalMock.update();
      authorizationUrl =
        openExternalMock.mock.calls
          .map((call) => call[0])
          .find(
            (value): value is string => typeof value === "string" && value.includes("/authorize?"),
          ) ?? "";
      return Boolean(authorizationUrl);
    },
    {
      timeout: 15_000,
      timeoutMsg: "Did not capture the MCP OAuth URL from platform openExternal",
    },
  );
  return authorizationUrl;
}

async function writeMcpFixtures(mcpUrl: string, plainHttpMcpUrl: string): Promise<void> {
  await mkdir(CASE_ROOT, { recursive: true });
  await rm(DIRECT_MCP_CALL_LOG, { force: true });
  await mkdir(join(PLUGIN_ROOT, ".pixcode-plugin"), { recursive: true });
  await mkdir(join(E2E_PATHS.homeDir, ".pixcode", "cli", "plugins"), {
    recursive: true,
  });

  await writeFile(
    PLUGIN_MANIFEST_FILE,
    `${JSON.stringify(
      {
        author: { name: "PixCode E2E" },
        description: "E2E fixture plugin with an OAuth-protected MCP server.",
        license: "MIT",
        mcpServers: {
          canva: {
            // This fixture implements legacy only; declared explicitly to exclude interference from the dual-era probe handshake on OAuth connection counts.
            protocolVersion: "legacy",
            oauth: {
              clientName: "PixCode MCP OAuth E2E",
              scope: "mcp:tools",
              type: "authorization_code",
            },
            timeoutMs: 30_000,
            type: "http",
            url: mcpUrl,
          },
        },
        name: PLUGIN_NAME,
        version: "0.0.0",
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  await writeFile(
    INSTALLED_PLUGINS_FILE,
    `${JSON.stringify(
      {
        plugins: [
          {
            id: PLUGIN_ID,
            installPath: PLUGIN_ROOT,
            installedAt: "2026-07-10T00:00:00.000Z",
            marketplace: "e2e-fixture",
            name: PLUGIN_NAME,
            scope: "user",
            updatedAt: "2026-07-10T00:00:00.000Z",
            version: "0.0.0",
          },
        ],
        version: 1,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  const config = await readJsonRecord(CLI_CONFIG_FILE);
  const mcp = asRecord(config.mcp);
  const servers = asRecord(mcp.servers);
  const plugins = asRecord(config.plugins);
  const enabledPlugins = asRecord(plugins.enabledPlugins);
  enabledPlugins[PLUGIN_ID] = true;
  plugins.enabledPlugins = enabledPlugins;
  servers[DIRECT_MCP_NAME] = {
    args: [DIRECT_MCP_SERVER_SCRIPT],
    command: process.execPath,
    env: {
      E2E_MCP_DIRECT_CALL_LOG: DIRECT_MCP_CALL_LOG,
    },
    timeoutMs: 30_000,
    type: "stdio",
  };
  servers[PLAIN_HTTP_MCP_NAME] = {
    timeoutMs: 30_000,
    type: "http",
    url: plainHttpMcpUrl,
  };
  mcp.servers = servers;
  config.mcp = mcp;
  config.plugins = plugins;
  await writeFile(CLI_CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

async function waitForDirectMcpCall(marker: string, timeoutMs: number): Promise<void> {
  let latest: DirectMcpLogEntry[] = [];
  await browser.waitUntil(
    async () => {
      latest = await readDirectMcpCalls();
      return latest.some((call) => call.tool === "ping" && call.marker === marker);
    },
    {
      timeout: timeoutMs,
      timeoutMsg: `User-level MCP ping did not really execute: ${JSON.stringify(latest)}`,
    },
  );
}

async function waitForPlainHttpMcpCall(
  server: McpOAuthStatusIsolationServer,
  marker: string,
  timeoutMs: number,
): Promise<void> {
  let latest: string[] = [];
  await browser.waitUntil(
    async () => {
      latest = server.snapshot().plainHttpToolCallMarkers;
      return latest.includes(marker);
    },
    {
      timeout: timeoutMs,
      timeoutMsg: `Plain HTTP MCP ping did not really execute: ${JSON.stringify(latest)}`,
    },
  );
}

interface DirectMcpLogEntry {
  event?: "started";
  marker?: string;
  pid?: number;
  tool?: string;
}

async function waitForDirectMcpProcessStarted(timeoutMs: number): Promise<number> {
  let latest: DirectMcpLogEntry[] = [];
  let pid = 0;
  await browser.waitUntil(
    async () => {
      latest = await readDirectMcpCalls();
      pid = [...latest].reverse().find((entry) => entry.event === "started")?.pid ?? 0;
      return pid > 0;
    },
    {
      timeout: timeoutMs,
      timeoutMsg: `User-level MCP did not record its startup PID: ${JSON.stringify(latest)}`,
    },
  );
  return pid;
}

function expectProcessAlive(pid: number, message: string): void {
  try {
    process.kill(pid, 0);
  } catch (error) {
    throw new Error(`${message}: pid=${pid}`, { cause: error });
  }
}

async function verifyConfigLoadFailureKeepsMcpRuntime(
  directMcpPid: number,
  server: McpOAuthStatusIsolationServer,
): Promise<void> {
  const validConfig = await readFile(CLI_CONFIG_FILE, "utf8");
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Could not return to the workspace before forcing the MCP config read failure",
  });
  await waitForV4Pane(
    () => true,
    "Workspace was not restored before forcing the MCP config read failure",
    15_000,
  );
  await writeFile(CLI_CONFIG_FILE, "{ invalid e2e mcp config", "utf8");
  const plainHttpInitializeCount = server.snapshot().plainHttpInitializeCount;

  try {
    await openMcpSettings();
    // Reason for repair: The wrong implementation treats parsing failure as an empty list and executes replace asynchronously; wait for it to cross the loading and connect windows,
    // Check the same PID again to avoid false positives only when the old UI snapshot has not been updated yet.
    await browser.pause(2_500);
    await expectMcpRow({
      status: "connected",
      testIdValue: testId(TID_MCP_SERVER_ROW, DIRECT_MCP_NAME),
      toolCount: 1,
    });
    expectProcessAlive(
      directMcpPid,
      "After the config read failure, user-level MCP was disconnected by an empty-list replace",
    );
    await expectMcpRow({
      status: "connected",
      testIdValue: testId(TID_MCP_SERVER_ROW, PLAIN_HTTP_MCP_NAME),
      toolCount: 1,
    });
    expect(server.snapshot().plainHttpInitializeCount).toBe(plainHttpInitializeCount);
  } finally {
    await writeFile(CLI_CONFIG_FILE, validConfig, "utf8");
  }

  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Could not return to the workspace before restoring the MCP config",
  });
  await waitForV4Pane(
    () => true,
    "Workspace did not appear before the MCP config was restored",
    15_000,
  );
  await openMcpSettings();
  await waitForMcpRow({
    status: "connected",
    testIdValue: testId(TID_MCP_SERVER_ROW, DIRECT_MCP_NAME),
    toolCount: 1,
  });
  await waitForMcpRow({
    status: "connected",
    testIdValue: testId(TID_PLUGIN_MCP_SERVER_ROW, PLUGIN_RUNTIME_MCP_NAME),
    toolCount: 1,
  });
  await waitForMcpRow({
    status: "connected",
    testIdValue: testId(TID_MCP_SERVER_ROW, PLAIN_HTTP_MCP_NAME),
    toolCount: 1,
  });
  // After restoring the valid configuration, it will return to the existing connect replace convergence path; this case only proves the read failure window
  // No empty configuration will be accidentally sent and the original process will be disconnected. There are no additional constraints on the need to reuse PID during the recovery phase.
}

async function readDirectMcpCalls(): Promise<DirectMcpLogEntry[]> {
  try {
    const raw = await readFile(DIRECT_MCP_CALL_LOG, "utf8");
    return raw
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as DirectMcpLogEntry);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function readJsonRecord(path: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return {};
    }
    throw error;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}
