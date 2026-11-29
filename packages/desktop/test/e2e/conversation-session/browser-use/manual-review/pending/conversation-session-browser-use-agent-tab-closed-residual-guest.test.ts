import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname } from "node:path";
import { TID_TASK_ARCHIVE, TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import { getPassiveAgentStartupWorkspacePaths } from "#e2e/helpers/passive-agent-startup-fixture";
import { waitForSuccessfulToolCallByToolCallId } from "#e2e/helpers/conversation-session-tool";
import {
  getUpstreamRequestToolNames,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  openWorkspaceDraftFromSidebar,
  waitForActiveWorkspacePath,
  waitForRestoredProjects,
} from "#e2e/helpers/workspace-agent-warmup";

/**
 * Comply with spec docs/browser-use/2026-08-23-browser-guest-scope-recovery-spec.md §3.4 (BGR-013/BGR-014).
 *
 * The side pane is stored according to the workspace. Removing the workspace will uninstall the <webview> of the Agent tab. After guest is destroyed, main sends
 * BrowserViewReady, renderer puts the tab into the hidden browser-use shell of the current workspace (W2) and restores the page; this
 * Guest is managed by main and is not in the current conversation, so it is muted. When archiving/deleting/closing tabs later, BrowserViewCloseTab only removes the
 * The shell of workspace (W1), the shell of W2 remains. Back to W2, the residual shell remounts and loads the page by itself. The old implementation is in main
 * `closed` refuses to attach but does not close the guest. The auto-play page is out of management and keeps making noise.
 *
 * Criteria: The request count of the fixture server, the list and mute status of the surviving fixture guests, and the new ones created by main after archiving
 * Whether all webview guests are closed.
 * The fixture page uses WebAudio to continuously emit sound, and the guest's isCurrentlyAudible is observable.
 */
const MARKER = "E2E_AGENT_TAB_WS_SWITCH";
const TOOL_NAME = "mcp__node_repl__js";
const OPEN_TOOL_CALL_ID = "toolu_e2e_agent_tab_ws_switch_open";
const CASE_TIMEOUT_MS = 300_000;
const MAX_WARMUP_TURNS = 5;

let fixtureServer: Server | null = null;
let fixtureUrl = "";
let fixtureHits = 0;

interface FixtureGuest {
  muted: boolean;
  audible: boolean;
}

describe("After the Agent tab is closed, the remaining shells of other workspaces do not leave the guest sound", () => {
  before(async () => {
    fixtureServer = createServer((_request, response) => {
      fixtureHits += 1;
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(
        "<!doctype html><html><head><title>Agent tab audio</title></head><body>playing" +
          "<script>const ctx = new AudioContext(); const osc = ctx.createOscillator();" +
          "osc.connect(ctx.destination); osc.start();</script></body></html>",
      );
    });
    await new Promise<void>((resolve, reject) => {
      fixtureServer?.once("error", reject);
      fixtureServer?.listen(0, "127.0.0.1", () => resolve());
    });
    const address = fixtureServer.address() as AddressInfo;
    fixtureUrl = `http://127.0.0.1:${address.port}/agent-tab-audio`;
  });

  after(async () => {
    await new Promise<void>((resolve) =>
      fixtureServer ? fixtureServer.close(() => resolve()) : resolve(),
    );
    fixtureServer = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The background copy is muted when switching away; after archiving, return to the workspace where the remaining shell is located and there is no surviving guest.", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await prepareV4ConversationE2E();
    const workspacePaths = getPassiveAgentStartupWorkspacePaths(dirname(DEFAULT_WORKSPACE), 2);
    await waitForRestoredProjects(workspacePaths, 60_000);
    const workspaceA = DEFAULT_WORKSPACE;
    const workspaceB = workspacePaths[0];
    if (!workspaceB) throw new Error("workspace fixture is incomplete");
    await openWorkspaceDraftFromSidebar(workspaceA);
    await waitForActiveWorkspacePath(workspaceA);

    const taskId = await warmUpUntilBrowserUseToolExposed();

    await sendV4Prompt(`${MARKER}_TURN: open one tab. E2E_BROWSER_FIXTURE_URL:${fixtureUrl}`);
    await waitForV4UserMessageContaining(`${MARKER}_TURN`);
    await approveV4Permission();
    await waitForSuccessfulToolCallByToolCallId(OPEN_TOOL_CALL_ID, [`${MARKER}_OPEN_OK`], 90_000);
    await waitForV4AssistantMessageContaining(`${MARKER}_DONE`);
    await waitForFixtureGuests(
      (guests) => guests.length === 1 && !guests[0]!.muted,
      "Agent tab did not open the fixture page in the current conversation",
    );
    const hitsAfterOpen = fixtureHits;

    // BGR-013: Switch to B, the guest in the Agent tab is uninstalled with the shell of A; Ready is on the hidden shell recovery page of B, this copy
    // Managed by main, not the current conversation, must be muted. It is also the remaining shell needed for the BGR-014 later on.
    await openWorkspaceDraftFromSidebar(workspaceB);
    await waitForActiveWorkspacePath(workspaceB);
    await browser.waitUntil(() => fixtureHits > hitsAfterOpen, {
      timeout: 30_000,
      timeoutMsg:
        "After switching to B, the Agent tab did not restore the page in a hidden shell; the residual-shell premise does not hold",
    });
    await waitForFixtureGuests(
      (guests) => guests.length === 1 && guests[0]!.muted,
      "The Agent tab restored in the background after switching to B was not muted",
    );

    // Return to the workspace and tasks: the shell is remounted and the page is restored, and the current conversation is unmuted.
    await openWorkspaceDraftFromSidebar(workspaceA);
    await waitForActiveWorkspacePath(workspaceA);
    await selectV4TaskById(taskId, 30_000);
    await waitForFixtureGuests(
      (guests) => guests.length === 1 && !guests[0]!.muted,
      "After returning to the owning workspace, the Agent tab did not restore the page or was still muted",
    );

    // BGR-014: After archiving, main closes the tab and only removes the shell of A. Cut to B, remount the remaining shell and create a new guest;
    // main refuses attach with closed and the guest must be closed. Archiving and deletion follow the same main closeSession path.
    await archiveProjectTask(taskId);
    await waitForFixtureGuests(
      (guests) => guests.length === 0,
      "The Agent tab guest is still alive after archiving",
    );
    await startRecordingNewWebviewGuests();
    await openWorkspaceDraftFromSidebar(workspaceB);
    await waitForActiveWorkspacePath(workspaceB);
    // Wait until the residual shell has actually created a guest before the negative assertion makes sense (without relying on a fixed waiting time).
    // Rejected guests may be closed before the fixture page is loaded, so are not judged by URL or server request count.
    await browser.waitUntil(async () => (await readRecordedWebviewGuests()).created > 0, {
      timeout: 30_000,
      timeoutMsg:
        "After switching back to B, the residual shell created no guest, so this case never reached the closed-rejection path",
    });
    await browser.waitUntil(async () => (await readRecordedWebviewGuests()).alive === 0, {
      timeout: 15_000,
      timeoutMsg:
        "The tab was closed but the guest created by the residual shell is still alive (unmanaged by main and will keep playing audio)",
    });
  });
});

/**
 * When the first round of requests is issued, the MCP of the session may not be connected yet, and there is no Browser Use in the tool snapshot.
 * Based on observable facts: until a certain round of warm-up requests has exposed the Node REPL tool, the real command will not be issued in the next round.
 */
async function warmUpUntilBrowserUseToolExposed(): Promise<string> {
  for (let turn = 1; turn <= MAX_WARMUP_TURNS; turn += 1) {
    const marker = `${MARKER}_WARMUP_${turn}`;
    await sendV4Prompt(`${marker}: reply with the warmup marker.`);
    const query = {
      lastUserMessageIncludes: [marker],
      excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
    };
    await waitForUpstreamRequest(query, `Warm-up turn ${turn} sent no request`, 60_000);
    const state = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.taskId) && snapshot.state === "idle",
      `Warm-up turn ${turn} did not finish`,
      90_000,
    );
    if ((await getUpstreamRequestToolNames(query)).includes(TOOL_NAME)) {
      return state.taskId as string;
    }
  }
  throw new Error(
    `After ${MAX_WARMUP_TURNS} warm-up turns the request still did not expose ${TOOL_NAME}`,
  );
}

/** From now on, record the <webview> guest newly created by the main process to observe whether the residual shell has created a guest. */
async function startRecordingNewWebviewGuests(): Promise<void> {
  await browser.electron.execute((electron) => {
    const store = globalThis as typeof globalThis & {
      __e2eResidualWebviewGuests?: Electron.WebContents[];
    };
    if (store.__e2eResidualWebviewGuests) return;
    const created: Electron.WebContents[] = [];
    store.__e2eResidualWebviewGuests = created;
    electron.app.on("web-contents-created", (_event, contents) => {
      if (contents.getType() === "webview") created.push(contents);
    });
  });
}

async function readRecordedWebviewGuests(): Promise<{ created: number; alive: number }> {
  return (await browser.electron.execute(() => {
    const created =
      (
        globalThis as typeof globalThis & {
          __e2eResidualWebviewGuests?: Electron.WebContents[];
        }
      ).__e2eResidualWebviewGuests ?? [];
    return {
      created: created.length,
      alive: created.filter((contents) => !contents.isDestroyed()).length,
    };
  })) as unknown as { created: number; alive: number };
}

async function readFixtureGuests(): Promise<FixtureGuest[]> {
  return (await browser.electron.execute(
    (electron, url) =>
      electron.webContents
        .getAllWebContents()
        .filter(
          (contents) =>
            !contents.isDestroyed() &&
            contents.getType() === "webview" &&
            contents.getURL() === url,
        )
        .map((contents) => ({
          muted: contents.isAudioMuted(),
          audible: contents.isCurrentlyAudible(),
        })),
    fixtureUrl,
  )) as unknown as FixtureGuest[];
}

async function waitForFixtureGuests(
  predicate: (guests: FixtureGuest[]) => boolean,
  timeoutMsg: string,
): Promise<void> {
  await browser.waitUntil(async () => predicate(await readFixtureGuests()), {
    timeout: 30_000,
    timeoutMsg,
  });
}

async function archiveProjectTask(taskId: string): Promise<void> {
  const row = await $(`[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`);
  await row.waitForDisplayed({ timeout: 15_000 });
  await row.moveTo();
  await clickTestIdByDom(testId(TID_TASK_ARCHIVE, taskId), {
    timeout: 15_000,
    timeoutMsg: "Archive button did not appear",
  });
  await browser.waitUntil(
    () =>
      browser.execute(
        (id) =>
          Boolean(
            document
              .querySelector(`[data-testid="${id}"]`)
              ?.closest("[data-archive-confirming-task-id]"),
          ),
        testId(TID_TASK_ARCHIVE, taskId),
      ),
    { timeout: 10_000, timeoutMsg: "Archive did not enter the confirmation state" },
  );
  await clickTestIdByDom(testId(TID_TASK_ARCHIVE, taskId), {
    timeout: 10_000,
    timeoutMsg: "Archive confirm button did not appear",
  });
  await row.waitForExist({ reverse: true, timeout: 15_000 });
}
