import { createServer, type Server } from "node:http";
import { dirname } from "node:path";
import { TID_BROWSER_ADDRESS_INPUT } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  SMALL_AGENT_WARMUP_SCENARIO,
  getPassiveAgentStartupWorkspacePaths,
} from "#e2e/helpers/passive-agent-startup-fixture";
import {
  openWorkspaceDraftFromSidebar,
  waitForActiveWorkspacePath,
  waitForRestoredProjects,
} from "#e2e/helpers/workspace-agent-warmup";
import {
  openFirstBrowserTab,
  readBrowserTabIds,
  waitForTabCount,
} from "#e2e/helpers/browser-side-pane";

/**
 * Comply with spec docs/browser-use/2026-08-23-browser-guest-scope-recovery-spec.md §5 (BGR-008 ~ BGR-010):
 * After the human Browser tab navigates to the attachment URL, switching back and forth between workspaces can no longer request the URL.
 *
 * The old implementation has three overlays: the attachment URL is written as the recovery URL before navigation; the human tab in the commit that removes the workspace
 * Use the current workspace attach, main to judge workspace-mismatch; rebind via BrowserViewReady in the current
 * Workspace creates a new hidden browser-use shell and restores the page. Each switch will result in one more download.
 * Here, the request count of the local server is used as the only criterion and does not rely on logs or downloads.
 */
describe("Browser tab attachment URL cross workspace recovery E2E", () => {
  let fixture: AttachmentFixture | undefined;

  before(async () => {
    fixture = await startAttachmentFixture();
    await cancelGuestDownloads();
  });

  after(async () => {
    await fixture?.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("BTA01: The attachment is only downloaded once, switching workspace does not require repeated requests.", async function () {
    this.timeout(300_000);
    if (!fixture) throw new Error("Attachment service did not start");

    const workspacePaths = getPassiveAgentStartupWorkspacePaths(
      dirname(DEFAULT_WORKSPACE),
      SMALL_AGENT_WARMUP_SCENARIO.workspaceCount,
    );
    const workspaceA = workspacePaths[SMALL_AGENT_WARMUP_SCENARIO.activeWorkspaceIndex];
    const workspaceB = workspacePaths.find((path) => path !== workspaceA);
    if (!workspaceA || !workspaceB)
      throw new Error("The cross-workspace case requires two workspace fixtures");

    await waitForWorkspaceApp(workspaceA, 30_000);
    await waitForActiveWorkspacePath(workspaceA);
    await waitForRestoredProjects(workspacePaths);

    await openFirstBrowserTab();
    const [tabId] = await readBrowserTabIds();
    if (!tabId) throw new Error("Workspace A did not open a Browser tab");

    const addressInput = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
    await addressInput.setValue(fixture.attachmentUrl);
    await browser.keys("Enter");
    await browser.waitUntil(async () => fixture?.attachmentHits === 1, {
      timeout: 15_000,
      timeoutMsg: "The attachment service received no request after address-bar navigation",
    });

    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const guest = document.querySelector("webview") as
            | (HTMLElement & { isLoading(): boolean })
            | null;
          return guest !== null && !guest.isLoading();
        }),
      { timeout: 10_000, timeoutMsg: "Attachment navigation did not finish" },
    );
    await browser.waitUntil(
      async () => !(await $("*=This page could not be opened").isExisting()),
      {
        timeout: 10_000,
        timeoutMsg: "Download navigation was misreported as a page load failure",
      },
    );

    for (let round = 0; round < 3; round += 1) {
      await openWorkspaceDraftFromSidebar(workspaceB);
      await waitForTabCount(0);
      // Both rebind and recovery are asynchronous; the old implementation re-requests attachments within ~1 second after switching away.
      await browser.pause(2000);
      await openWorkspaceDraftFromSidebar(workspaceA);
      await waitForTabCount(1);
      await browser.pause(2000);
    }

    expect(await readBrowserTabIds()).toEqual([tabId]);
    expect(fixture.attachmentHits).toBe(1);
  });
});

interface AttachmentFixture {
  attachmentUrl: string;
  readonly attachmentHits: number;
  close(): Promise<void>;
}

async function startAttachmentFixture(): Promise<AttachmentFixture> {
  let attachmentHits = 0;
  const server: Server = createServer((request, response) => {
    if (request.url?.startsWith("/logs.zip")) {
      attachmentHits += 1;
      response.writeHead(200, {
        "content-type": "application/zip",
        "content-disposition": 'attachment; filename="logs.zip"',
      });
      response.end("zip");
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Attachment service did not obtain a port");
  return {
    attachmentUrl: `http://127.0.0.1:${address.port}/logs.zip?response-content-disposition=attachment`,
    get attachmentHits() {
      return attachmentHits;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** Cancel guest download to avoid popping up the native save box; the request has already reached the server, and the count is not affected. */
async function cancelGuestDownloads(): Promise<void> {
  await browser.electron.execute((electron) => {
    const hooked = new WeakSet<object>();
    const hook = (session: Electron.Session) => {
      if (hooked.has(session)) return;
      hooked.add(session);
      session.on("will-download", (event) => event.preventDefault());
    };
    for (const contents of electron.webContents.getAllWebContents()) hook(contents.session);
    electron.app.on("web-contents-created", (_event, contents) => hook(contents.session));
  });
}
