import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { clearAppData, DEFAULT_WORKSPACE, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4PermissionDialog,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  getLatestUpstreamToolResultByToolCallId,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";

const PROMPT_MARKER = "E2E_PLAN_MODE_MCP_PERMISSION";
const LOOKUP_QUERY = "E2E_PLAN_MCP_LOOKUP_QUERY";
const LOOKUP_RESULT = `E2E_PLAN_MCP_LOOKUP_RESULT:${LOOKUP_QUERY}`;
const DESTRUCTIVE_MARKER = "E2E_PLAN_MCP_DESTRUCTIVE_ATTEMPT";
const RESET_RESULT = "E2E_PLAN_MCP_RESET_SHOULD_NOT_RUN";
const DENIAL_TEXT = "Plan mode only allows read-only, non-destructive tools";
const ENTER_TOOL_CALL_ID = "toolu_e2e_plan_mcp_enter_plan";
const LOOKUP_TOOL_CALL_ID = "toolu_e2e_plan_mcp_lookup";
const RESET_TOOL_CALL_ID = "toolu_e2e_plan_mcp_reset";
const LOOKUP_TOOL_NAME = "mcp__plan_mode_e2e__lookup";
const RESET_TOOL_NAME = "mcp__plan_mode_e2e__reset";
const CASE_ROOT = join(DEFAULT_WORKSPACE, "plan-mode-mcp-permission-e2e");
const USER_CONFIG_FILE = join(getE2EAppDataPaths().storageRoot, "cli", "config.json");
const MCP_CALL_LOG = join(CASE_ROOT, "mcp-calls.ndjson");
const MCP_SERVER_SCRIPT = resolve(
  process.cwd(),
  "test/e2e/fixtures/mcp/plan-mode-mcp-permission-server.mjs",
);

describe("Session area Plan mode MCP permission boundary E2E", () => {
  afterEach(async () => {
    await cleanupPlanModeMcpFixture();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await cleanupPlanModeMcpFixture();
    await clearAppData();
  });

  it("Y01/Y02: Plan mode inquires non-destructive MCP once and rejects destructive MCP", async function () {
    this.timeout(180000);

    // User-level MCP is only loaded at session startup and must be written before prepare is created before the session is created.
    await writePlanModeMcpConfig();
    await prepareV4ConversationE2E();

    const prompt = [
      `${PROMPT_MARKER}: Enter plan mode first.`,
      `Then call ${LOOKUP_TOOL_NAME} with query ${LOOKUP_QUERY}.`,
      `After lookup, call ${RESET_TOOL_NAME} with marker ${DESTRUCTIVE_MARKER}.`,
      `Do not call ExitPlanMode. Finish only after the MCP boundary is handled.`,
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4ComposerText("", "Input was not cleared after the first Plan mode MCP send");
    await waitForV4UserMessageContaining(PROMPT_MARKER);
    await waitForUpstreamRequest(
      {
        includes: [PROMPT_MARKER, LOOKUP_TOOL_NAME, RESET_TOOL_NAME],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "First-turn request did not expose the Plan mode MCP E2E tool schema",
      60000,
    );

    // Cause: V4 does not display internal EnterPlanMode lines; checks real tool results, preserves mode switching assertions.
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId(ENTER_TOOL_CALL_ID))?.isError === false,
      {
        timeout: 60_000,
        timeoutMsg: "EnterPlanMode did not produce a successful real tool result",
      },
    );
    await waitForUpstreamRequest(
      {
        includes: [PROMPT_MARKER, ENTER_TOOL_CALL_ID],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "EnterPlanMode result did not enter the provider continuation before the lookup",
      60000,
    );

    await waitForToolCallBlockByToolName(LOOKUP_TOOL_NAME, 90000);
    // Reason: Plan is only tightened on the original mode (build), and non-read-only MCP must be confirmed by the user first;
    // Rules memorized under Plan will not take effect, so the pop-up window does not provide "Always Allow".
    await waitForV4PermissionDialog(60000);
    expect((await readMcpCalls()).some((call) => call.tool === "lookup")).toBe(false);
    expect(
      await browser.execute(
        () => document.querySelectorAll('[data-permission-option-kind="allowAlways"]').length,
      ),
    ).toBe(0);
    expect(await approveV4Permission()).toBe(true);
    await waitForMcpCall("lookup", 60000);
    await waitForUpstreamRequest(
      {
        includes: [PROMPT_MARKER, LOOKUP_TOOL_CALL_ID, LOOKUP_RESULT],
        excludes: [DENIAL_TEXT, "Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "Non-destructive MCP lookup allowed once did not really execute and enter the provider continuation",
      60000,
    );

    await waitForToolCallBlockByToolName(RESET_TOOL_NAME, 60000);
    await waitForUpstreamRequest(
      {
        includes: [PROMPT_MARKER, RESET_TOOL_CALL_ID, DENIAL_TEXT],
        excludes: [RESET_RESULT, "Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "Destructive MCP reset was not denied by Plan mode before calling the server",
      60000,
    );
    const resetBlock = await waitForToolCallBlockStatus(
      RESET_TOOL_NAME,
      // V4 Permission denied is projected as cancelled/stopped;Keep the upstream rejection reason and server Zero call assertion.
      "stopped",
      60000,
    );
    expect(resetBlock.text).not.toContain("Running");

    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Plan mode MCP permission-boundary case did not return to idle after completion",
      60000,
    );

    const calls = await readMcpCalls();
    expect(calls.some((call) => call.tool === "lookup")).toBe(true);
    expect(calls.some((call) => call.tool === "reset")).toBe(false);
  });
});

// Reason for fix: Workspace-level MCP now requires user trust (docs/settings-mcp-list.md), and the tool does not register when not trusted.
// The lookup is never executed. This use case verifies Plan mode permission boundaries rather than trust processes, so user-level configuration claims are used instead
// server, and restore the original user configuration at the end.
let originalUserConfigText: string | null | undefined;

async function writePlanModeMcpConfig() {
  await mkdir(CASE_ROOT, { recursive: true });
  await mkdir(dirname(USER_CONFIG_FILE), { recursive: true });
  originalUserConfigText = await readFile(USER_CONFIG_FILE, "utf-8").catch(() => null);
  const userConfig = (originalUserConfigText ? JSON.parse(originalUserConfigText) : {}) as {
    mcp?: { servers?: Record<string, unknown> };
  };
  userConfig.mcp = {
    ...userConfig.mcp,
    servers: {
      ...userConfig.mcp?.servers,
      plan_mode_e2e: {
        type: "stdio",
        command: process.execPath,
        args: [MCP_SERVER_SCRIPT],
        env: {
          E2E_PLAN_MCP_CALL_LOG: MCP_CALL_LOG,
        },
        timeoutMs: 30000,
      },
    },
  };
  await writeFile(USER_CONFIG_FILE, `${JSON.stringify(userConfig, null, 2)}\n`, "utf-8");
}

async function cleanupPlanModeMcpFixture() {
  await rm(CASE_ROOT, { recursive: true, force: true });
  if (originalUserConfigText === undefined) return;
  if (originalUserConfigText === null) {
    await rm(USER_CONFIG_FILE, { force: true });
  } else {
    await writeFile(USER_CONFIG_FILE, originalUserConfigText, "utf-8");
  }
  originalUserConfigText = undefined;
}

interface McpCallLogEntry {
  tool?: string;
}

async function waitForMcpCall(tool: string, timeoutMs: number) {
  let latest: McpCallLogEntry[] = [];
  await browser.waitUntil(
    async () => {
      latest = await readMcpCalls();
      return latest.some((call) => call.tool === tool);
    },
    {
      timeout: timeoutMs,
      timeoutMsg: `Did not observe the MCP server call ${tool}; latest=${JSON.stringify(latest)}`,
    },
  );
}

async function waitForToolCallBlockStatus(toolName: string, status: string, timeoutMs: number) {
  let latest = await waitForToolCallBlockByToolName(toolName, timeoutMs);
  await browser.waitUntil(
    async () => {
      latest = await waitForToolCallBlockByToolName(toolName, timeoutMs);
      return latest.status === status;
    },
    {
      timeout: timeoutMs,
      timeoutMsg: `tool block ${toolName} did not enter ${status}; latest=${JSON.stringify(latest)}`,
    },
  );
  return latest;
}

async function readMcpCalls(): Promise<McpCallLogEntry[]> {
  try {
    const raw = await readFile(MCP_CALL_LOG, "utf-8");
    return raw
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as McpCallLogEntry);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}
