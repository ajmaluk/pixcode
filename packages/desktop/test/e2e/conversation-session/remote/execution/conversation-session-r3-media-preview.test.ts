import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";
import {
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "#e2e/helpers/remote-project-actions";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_V4_SESSION_PANE, testId } from "@pixcode/shared/test-ids";
import { clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { readRemoteTabSnapshot, runSSHCommand } from "#e2e/helpers/ssh-remote-p0";
import {
  clickV4Send,
  pasteV4ComposerFileAttachment,
  selectV4TaskById,
  setV4ComposerText,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4RowAttachments,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_MEDIA_PREVIEW";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-media-preview",
);
const IMAGE_FILE = "r3-dev05-preview.png";
// 2x2 red PNG (valid, decodable), used to verify that the preview actually loads out the pixel dimensions.
const PNG_2X2_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==";

interface GalleryState {
  open: boolean;
  imageLoaded: boolean;
  naturalWidth: number;
  src: string;
  errorText: string;
  // On-site facts completed after timeout: the same click code can open the gallery when online, but cannot be opened after reconnection.
  // You must know "what status the card is and whether the portal is mounted" to distinguish timing from product behavior.
  diagnostics?: unknown;
}

async function openSentImageAndReadGallery(requireCard = true): Promise<GalleryState> {
  const paneSelector = `[data-testid="${testId(TID_V4_SESSION_PANE, "workspace-main")}"]`;
  const clickCard = async () => {
    // Reconnection may retain exit content; limit the main pane, and use real pointers reachable by the user, without clicking on the global old DOM.
    const card = $(
      `${paneSelector} [data-v4-user-input-media-attachment="true"]:has(img[alt=${JSON.stringify(IMAGE_FILE)}])`,
    );
    if (
      !(await card.isDisplayed()) ||
      (await card.getAttribute("role")) !== "button" ||
      (await card.getAttribute("aria-disabled")) === "true"
    )
      return false;
    await card.scrollIntoView({ block: "center" });
    if (!(await card.isClickable())) return false;
    await card.click();
    return true;
  };
  let opened = false;
  if (requireCard) {
    // Task activation precedes the mounting of history/thumbnails; pictures have appeared subsequently in the failed recording and cannot be read at once to determine failure.
    await browser
      .waitUntil(
        async () => {
          opened = await clickCard();
          return opened;
        },
        {
          timeout: 30_000,
          interval: 200,
          timeoutMsg: `${CASE_MARKER}: Restored task has no clickable ${IMAGE_FILE} thumbnail`,
        },
      )
      .catch(async (error) => {
        const cards = await browser.execute(() =>
          Array.from(
            document.querySelectorAll<HTMLElement>("[data-v4-user-input-media-attachment='true']"),
          ).map((card) => ({
            visible: card.getClientRects().length > 0,
            disabled: card.getAttribute("aria-disabled"),
            role: card.getAttribute("role"),
            title: card.getAttribute("title"),
            images: Array.from(card.querySelectorAll<HTMLImageElement>("img")).map((image) => ({
              alt: image.alt,
              complete: image.complete,
              width: image.naturalWidth,
            })),
          })),
        );
        throw new Error(
          `${CASE_MARKER}: Thumbnail was not restored or the name does not match: ${JSON.stringify(cards)}`,
          {
            cause: error,
          },
        );
      });
  } else {
    opened = await clickCard();
  }
  if (!opened)
    return {
      open: false,
      imageLoaded: false,
      naturalWidth: 0,
      src: "",
      errorText: "thumbnail-not-openable",
    };
  let state: GalleryState = {
    open: false,
    imageLoaded: false,
    naturalWidth: 0,
    src: "",
    errorText: "",
  };
  let diagnostics: unknown;
  await browser
    .waitUntil(
      async () => {
        state = await browser.execute(() => {
          const dialog = document.querySelector<HTMLElement>("[role='dialog']");
          const image = dialog?.querySelector<HTMLImageElement>("img");
          const errorText = Array.from(
            dialog?.querySelectorAll<HTMLElement>("[role='alert'], [data-error], p") ?? [],
          )
            .map((n) => n.innerText.trim())
            .filter((t) => /失败|错误|无法|error|fail/iu.test(t))
            .join(" | ")
            .slice(0, 200);
          return {
            open: Boolean(dialog),
            imageLoaded: Boolean(image && image.complete && image.naturalWidth > 0),
            naturalWidth: image?.naturalWidth ?? 0,
            src: (image?.src ?? "").slice(0, 40),
            errorText,
          };
        });
        return state.open && (state.imageLoaded || state.errorText.length > 0);
      },
      // role=button has proven that thumbnails have the ability to be opened; image galleries only need to submit local display status.
      // The old 45 second margin masked a test bug that hit an empty DIV when onOpen was not yet provided.
      { timeout: 10_000, interval: 200, timeoutMsg: "gallery" },
    )
    .catch(async () => {
      diagnostics = await browser
        .execute((filename) => {
          const cards = Array.from(
            document.querySelectorAll<HTMLElement>("[data-v4-user-input-media-attachment='true']"),
          );
          const target = cards.find((candidate) =>
            candidate.querySelector<HTMLImageElement>(`img[alt="${filename}"]`),
          );
          const image = target?.querySelector<HTMLImageElement>(`img[alt="${filename}"]`);
          return {
            cardCount: cards.length,
            targetFound: Boolean(target),
            targetTag: target?.tagName ?? null,
            targetAriaDisabled: target?.getAttribute("aria-disabled") ?? null,
            targetRole: target?.getAttribute("role") ?? null,
            targetTitle: target?.getAttribute("title") ?? null,
            targetDataset: target ? { ...target.dataset } : null,
            thumbnailComplete: Boolean(image?.complete),
            thumbnailNaturalWidth: image?.naturalWidth ?? 0,
            thumbnailSrcScheme: (image?.src ?? "").split(":")[0] ?? "",
            dialogCount: document.querySelectorAll("[role='dialog']").length,
            portalCount: document.querySelectorAll("[data-radix-portal],[data-portal]").length,
            bodyLastChildTag: document.body.lastElementChild?.tagName ?? null,
          };
        }, IMAGE_FILE)
        .catch((error: unknown) => ({
          error: error instanceof Error ? error.message : String(error),
        }));
    });
  return { ...state, ...(diagnostics === undefined ? {} : { diagnostics }) };
}

// The remote tab will not automatically become the primary pane (the task row is hidden offline, and the main pane stops at the welcome page after reconnecting).
// Both places must explicitly activate the tab store before reading the gallery.
async function activateRemoteTab(identity: string): Promise<void> {
  const activated = await browser.execute((id) => {
    const store = (
      window as Window & {
        __pixcodeTabStoreE2E?: {
          getState?: () => {
            tabs?: Array<{ id: string; workspaceIdentity?: string }>;
            activateTab?: (tabId: string) => void;
          };
        };
      }
    ).__pixcodeTabStoreE2E;
    const state = store?.getState?.();
    const tab = state?.tabs?.find((candidate) => candidate.workspaceIdentity === id);
    if (!tab || !state?.activateTab) return false;
    state.activateTab(tab.id);
    return true;
  }, identity);
  expect(activated).toBe(true);
  await browser.waitUntil(
    async () => (await readRemoteTabSnapshot()).activeWorkspaceIdentity === identity,
    {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Target remote workspace is not active`,
    },
  );
}

async function closeGallery(): Promise<void> {
  await browser.keys(["Escape"]);
  await browser.waitUntil(() => browser.execute(() => !document.querySelector("[role='dialog']")), {
    timeout: 10_000,
    timeoutMsg: `${CASE_MARKER}: Gallery did not close`,
  });
}

describe(`${CASE_MARKER}: preview reads of remote media attachments, access after disconnect, and recovery`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "media-preview.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-DEV-05/10 Real preview of remote pictures, disconnection and reconnection; after reconnection, the bytes downloaded to the local machine will be the same, and the file will not be overwritten if you cancel the save", async function () {
    this.timeout(25 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });

    await setV4ComposerText(`${CASE_MARKER}_IMAGE look at the image`);
    await pasteV4ComposerFileAttachment(IMAGE_FILE, { pngBase64: PNG_2X2_BASE64 });
    await browser.waitUntil(
      () =>
        browser.execute(
          (name) =>
            Boolean(
              Array.from(
                document.querySelectorAll<HTMLImageElement>(
                  '[data-composer-attachment-kind="image"][data-upload-status="ready"] img[alt]',
                ),
              )
                .find((img) => img.alt === name)
                ?.src.startsWith("blob:"),
            ),
          IMAGE_FILE,
        ),
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Image did not finish uploading and creating a thumbnail`,
      },
    );
    const start = await getUpstreamRequestRecordCount();
    await clickV4Send();
    await waitForV4RowAttachments(60_000);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_IMAGE`] },
      `${CASE_MARKER}: Image round did not reach replay`,
      90_000,
      { afterIndex: start - 1 },
    );
    await waitForV4AssistantMessageContaining("R3_MEDIA_PREVIEW_REPLY", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Image round did not complete`,
      90_000,
    );

    // Online preview: gallery is opened and the image is actually decoded (naturalWidth=2).
    const online = await openSentImageAndReadGallery();
    facts.previewOnline = online;
    expect(online.open).toBe(true);
    expect(online.imageLoaded).toBe(true);
    expect(online.naturalWidth).toBe(2);
    const [imageRequest] = await getUpstreamRequestEvidence(
      {
        lastUserMessageIncludes: [`${CASE_MARKER}_IMAGE`],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      { afterIndex: start - 1 },
    );
    const remoteImagePath = JSON.stringify(imageRequest?.requestJson).match(
      /\[Image: source: ([^\]]+)\]/u,
    )?.[1];
    expect(remoteImagePath).toMatch(
      /^\/home\/dev\/\.pixcode\/cli\/image-cache\/[A-Za-z0-9_./-]+$/u,
    );
    const remoteHash = await runSSHCommand(prepared.config, `sha256sum -- '${remoteImagePath}'`);
    expect(remoteHash.code).toBe(0);
    const expectedImageHash = createHash("sha256")
      .update(Buffer.from(PNG_2X2_BASE64, "base64"))
      .digest("hex");
    expect(remoteHash.stdout.split(/\s/u)[0]).toBe(expectedImageHash);
    facts.remoteImageSha256 = expectedImageHash;
    await closeGallery();

    // Disconnect Source: sent row thumbnail/preview performance (must not falsely claim new reads successfully, no crashes; allow local blob cache to be used).
    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId ?? "";
    await selectTaskOrganizeMode(["项目", "Project"]);

    await disconnectRemoteSource(sourceId!, CASE_MARKER, { workspaceIdentities: [taskA.identity] });

    await browser.pause(1_500);
    // The task row is hidden when offline (O-07), and the gallery is read after activating the remote tab through the tab store.
    await activateRemoteTab(taskA.identity);
    const offline = await openSentImageAndReadGallery(false);
    const rendererAlive = await browser.execute(() =>
      Boolean(
        document.querySelector('[data-testid^="v4-session-pane"], [data-testid="task-list"], main'),
      ),
    );
    facts.previewOffline = { ...offline, rendererAlive };
    expect(rendererAlive).toBe(true);
    if (offline.imageLoaded) expect(offline.src).toMatch(/^blob:/u);
    await closeGallery();

    // After reconnecting, the preview will be readable again.
    await reconnectRemoteProject(taskA.identity, CASE_MARKER);
    await browser.waitUntil(
      async () =>
        Boolean((await readRemoteTabSnapshot(taskA.identity).catch(() => null))?.remoteSessionId),
      { timeout: 120_000, interval: 1000, timeoutMsg: `${CASE_MARKER}: Reconnect did not recover` },
    );
    // Reason for repair: In the previous step, you only waited for remoteSessionId to appear, and the recovery link is still pulling up the task list; click the sidebar immediately
    // The task will fall on the empty draft (tested latest.rowCount=0, sessionId="draft", timeline or welcome page).
    // Wait until the workspace is actually hung up before selecting tasks.
    await waitForWorkspaceApp(workspaceA, 60_000);
    // Reason for repair: The remote tab will not automatically become the primary pane after reconnection, and the main pane will stop at the "Select Item" welcome page.
    // Clicking on the sidebar task also fails (actually measured rowCount=0, sessionId="draft"). The step of offline reading has been completed
    // It is acknowledged that you need to manually activate the remote tab, which is also required after reconnecting.
    await activateRemoteTab(taskA.identity);
    await selectV4TaskById(taskA.taskId, 60_000);
    const after = await openSentImageAndReadGallery();
    facts.previewAfterReconnect = after;
    expect(after.open).toBe(true);
    expect(after.imageLoaded).toBe(true);

    // The export of DEV-10 goes through the real gallery → Main Save As; only the OS selection path is controlled, and file writing is not replaced.
    await mkdir(artifactDir, { recursive: true });
    const exportedPath = resolve(artifactDir, "exported-remote-image.png");
    const canceledPath = resolve(artifactDir, "canceled-export-canary.png");
    const cancelCanary = "R3_MEDIA_CANCEL_MUST_PRESERVE";
    await writeFile(canceledPath, cancelCanary);
    const saveDialog = await browser.electron.mock("dialog", "showSaveDialog");
    await saveDialog.mockResolvedValueOnce({ canceled: false, filePath: exportedPath });
    const download = $(
      '[role="dialog"] button[aria-label="下载图片"], [role="dialog"] button[aria-label="Download image"]',
    );
    await download.waitForClickable({ timeout: 15_000 });
    await download.click();
    let exported: Buffer | undefined;
    await browser.waitUntil(
      async () => {
        try {
          exported = await readFile(exportedPath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
          throw error;
        }
        return exported.length > 0;
      },
      { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Download did not save a file locally` },
    );
    expect(exported).toEqual(Buffer.from(PNG_2X2_BASE64, "base64"));
    facts.exportedImageSha256 = createHash("sha256").update(exported!).digest("hex");
    expect(facts.exportedImageSha256).toBe(facts.remoteImageSha256);

    await download.waitForEnabled({ timeout: 15_000 });
    await saveDialog.mockResolvedValueOnce({ canceled: true, filePath: canceledPath });
    await download.click();
    await browser.waitUntil(
      async () => {
        await saveDialog.update();
        return saveDialog.mock.calls.length === 2 && (await download.isEnabled());
      },
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Canceling the save did not finish` },
    );
    expect(await readFile(canceledPath, "utf8")).toBe(cancelCanary);
    facts.cancelPreservedLocalFile = true;
    await closeGallery();
  });
});
