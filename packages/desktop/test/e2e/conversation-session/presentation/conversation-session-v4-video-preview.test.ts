// VI06 + VI07 access control: media card, shared gallery, local path/shard preview, failed restart and edit original index.
// Evidence layer L3:
// 1) Both Composer and sent messages render the image/video grid card in the original order, and the video shared playback icon;
// 2) Pictures and videos enter the same gallery and are cycled through the buttons/direction keys, and the picture tools are isolated from the video controls;
// 3) Desktop sent video will play the artifact/local_ref path first. Non-fast-start MP4 also supports seek. If there is no available path, artifact fragmentation will be used;
// 4) Undecodable videos will remain previewed according to the persisted original sequence number after gallery navigation/reopening, edit and complete process restarts.
import { mkdir, open, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { TID_V4_ATTACHMENT, TID_V4_ROW_ATTACHMENTS } from "@pixcode/shared/test-ids";
import { PROTOCOL_V4_LIMITS } from "@pixcode/shared/pixcode-protocol-v4";
import { DEFAULT_WORKSPACE, clearAppData } from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart";
import { removeV4ComposerAttachmentAt } from "#e2e/helpers/v4-composer-edit";
import {
  beginFirstV4UserQueryEdit,
  clickV4Send,
  pasteV4ComposerFileAttachment,
  pasteV4ComposerImageAttachment,
  pickV4ComposerFiles,
  prepareV4ConversationE2E,
  selectV4TaskById,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_ROOT = join(DEFAULT_WORKSPACE, ".pixcode-e2e", "conversation-session-v4-video-preview");
const PLAYABLE_VIDEO_FILENAME = "e2e-composer-preview.mp4";
const GALLERY_IMAGE_FILENAME = "e2e-gallery-image.png";
const UNSUPPORTED_VIDEO_FILENAME = "e2e-unsupported.mov";
const LARGE_VIDEO_FILENAME = "e2e-sent-large.mp4";
const CHUNK_FALLBACK_VIDEO_FILENAME = "e2e-chunk-fallback.ogg";
const VIDEO_SOURCE_PATH = fileURLToPath(
  new URL("../../fixtures/media/sample-video.mp4", import.meta.url),
);
const MEDIA_KINDS = ["video", "image", "video", "video", "video"] as const;

type MediaKind = "image" | "video";

type MediaCardState = {
  height: number;
  kind: MediaKind;
  role: string | null;
  src: string;
  uploadStatus: string | null;
  width: number;
};

type GalleryState = {
  alertText: string;
  alt: string;
  autoplay: boolean;
  controls: boolean;
  error: boolean;
  hasImageTools: boolean;
  hasNavigation: boolean;
  kind: "image" | "none" | "video";
  playsInline: boolean;
  readyState: number;
  src: string;
  title: string;
};

describe("v4 VI06/VI07: image/video media gallery and edit", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(CASE_ROOT, { recursive: true, force: true });
  });

  it("Mixed media first → sent gallery/reopen → edit index/delete", async () => {
    await prepareV4ConversationE2E();
    // Bug root cause: The old E2E only uses moov's fast-start MP4 before mdat, and cannot trigger customization
    // scheme reads the metadata at the end of the file; instead, the tail moov form of the same playable fixture is used to cover the real regression.
    const sourceVideo = moveMoovBoxBehindMediaData(await readFile(VIDEO_SOURCE_PATH));
    const playableVideoPath = join(CASE_ROOT, PLAYABLE_VIDEO_FILENAME);
    const largeVideoPath = join(CASE_ROOT, LARGE_VIDEO_FILENAME);
    await mkdir(CASE_ROOT, { recursive: true });
    await createSparseLargePlayableMp4(largeVideoPath, sourceVideo);
    await writeFile(playableVideoPath, sourceVideo);

    // Synthesized new File has no disk path, cannot hit share entry error stripping branch of local media preview.
    await browser.execute(() => {
      const input = document.createElement("input");
      input.type = "file";
      input.id = "e2e-local-video-drop";
      // Reason for repair: The default style file input is appended to the end of the body and will fall outside the visual area/be judged to be non-interactive under Windows.
      // setValue reports did not become interactable; fixed to the upper left corner of the viewport and placed on top to ensure interactivity.
      Object.assign(input.style, {
        position: "fixed",
        top: "0",
        left: "0",
        width: "100px",
        height: "24px",
        opacity: "1",
        zIndex: "2147483647",
      });
      document.body.append(input);
    });
    try {
      await $("#e2e-local-video-drop").setValue(playableVideoPath);
      const paths = await browser.execute(() => {
        const input = document.querySelector<HTMLInputElement>("#e2e-local-video-drop");
        const file = input?.files?.[0];
        const target = document.querySelector<HTMLElement>(
          '[data-v4-conversation-drop-target="true"]',
        );
        if (!file || !target)
          throw new Error("Missing local video File or conversation drop surface");
        const bridge = (
          window as Window & { pixcode?: { getPathForFile(file: File): string | null } }
        ).pixcode;
        const data = new DataTransfer();
        data.items.add(file);
        const result = [bridge?.getPathForFile(file), bridge?.getPathForFile(data.files[0]!)];
        target.dispatchEvent(
          new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }),
        );
        return result;
      });
      expect(paths).toEqual([playableVideoPath, playableVideoPath]);
    } finally {
      await browser.execute(() => document.querySelector("#e2e-local-video-drop")?.remove());
    }
    await pasteV4ComposerImageAttachment(GALLERY_IMAGE_FILENAME);
    await pasteV4ComposerFileAttachment(UNSUPPORTED_VIDEO_FILENAME, {
      base64: Buffer.from("not playable", "utf8").toString("base64"),
      mimeType: "video/quicktime",
    });
    // `video/ogg` can enter video semantics, but the existing artifact derived cache does not have a corresponding extension;
    // It is fixed to override the existing shard/Blob preview when local source is unavailable, instead of adding a new test switch.
    await pasteV4ComposerFileAttachment(CHUNK_FALLBACK_VIDEO_FILENAME, {
      base64: Buffer.from("not playable", "utf8").toString("base64"),
      mimeType: "video/ogg",
    });
    await pickV4ComposerFiles([largeVideoPath]);

    const composerCards = await waitForComposerMediaCards(MEDIA_KINDS);
    expect(composerCards.map(({ width }) => width)).toEqual([48, 48, 48, 48, 48]);
    expect(composerCards.map(({ height }) => height)).toEqual([48, 48, 48, 48, 48]);
    expect(composerCards.map(({ role }) => role)).toEqual([
      "button",
      "button",
      "button",
      "button",
      null,
    ]);
    expect(composerCards.slice(0, 4).every(({ src }) => src.startsWith("blob:"))).toBe(true);
    // Root cause of the bug: The video input File still uses the local path for preview; this use case does not change the path video to a Blob card.
    expect(composerCards[4]?.src.startsWith("blob:")).toBe(false);

    await openComposerMedia(0);
    await waitForPlayableVideo(PLAYABLE_VIDEO_FILENAME);
    await browser.keys(["ArrowRight"]);
    await waitForGalleryImage(GALLERY_IMAGE_FILENAME);
    await clickGalleryNavigation("next");
    await waitForUnsupportedVideo(UNSUPPORTED_VIDEO_FILENAME);
    await clickGalleryNavigation("previous");
    await waitForGalleryImage(GALLERY_IMAGE_FILENAME);
    await browser.keys(["ArrowLeft"]);
    await waitForPlayableVideo(PLAYABLE_VIDEO_FILENAME);
    await browser.keys(["ArrowLeft"]);
    await waitForUnsupportedVideo(CHUNK_FALLBACK_VIDEO_FILENAME);
    await closeMediaPreview();

    // Clicking on the middle image must open it from its original gallery location, rather than going back to the first item each time.
    await openComposerMedia(1);
    await waitForGalleryImage(GALLERY_IMAGE_FILENAME);
    await closeMediaPreview();

    await installVideoBlobProbe();
    await clickV4Send();
    await waitForV4TimelineContaining("V4_VIDEO_PREVIEW_SEND_OK", 45_000);
    const sentSession = await waitForV4Pane(
      (state) => !state.canStop && state.sessionId !== "draft" && state.sessionId !== null,
      "Did not return to idle with a bound session after the mixed-media first send",
      45_000,
    );
    const sessionId = sentSession.sessionId;
    if (!sessionId || sessionId === "draft") {
      throw new Error(`Mixed-media first send is missing a real sessionId: ${sessionId ?? "null"}`);
    }

    const sentCards = await waitForSentMediaCards(MEDIA_KINDS);
    expect(sentCards.map(({ width }) => width)).toEqual([80, 80, 80, 80, 80]);
    expect(sentCards.map(({ height }) => height)).toEqual([80, 80, 80, 80, 80]);
    expect(sentCards.every(({ role }) => role === "button")).toBe(true);
    expect(sentCards[0]?.src.startsWith("pixcode-media:")).toBe(true);
    expect(sentCards[1]?.src.startsWith("blob:")).toBe(true);
    expect(sentCards[2]?.src.startsWith("pixcode-media:")).toBe(true);
    expect(sentCards[3]?.src.startsWith("blob:")).toBe(true);
    expect(sentCards[4]?.src.startsWith("pixcode-media:")).toBe(true);
    expect(localMediaPath(sentCards[0]?.src).split(/[\\/]/)).toContain("video-cache");
    // Reason for repair: Windows paths are not case-sensitive, and the case of the directory (Code/code) after the actual path letter may be different from the one spelled out in the test;
    // Ignore case on Windows when comparing to avoid interpreting case differences as path inconsistencies.
    const normalizeWinPath = (value: string) =>
      process.platform === "win32" ? value.toLowerCase() : value;
    expect(normalizeWinPath(localMediaPath(sentCards[4]?.src))).toBe(
      normalizeWinPath(largeVideoPath),
    );
    await expectUnauthorizedLocalMediaPathRejected(VIDEO_SOURCE_PATH);
    await waitForVideoBlob("video/ogg");
    expect(
      (await readVideoBlobCalls()).every(
        ({ size, type }) => !type.startsWith("video/") || size <= sourceVideo.byteLength,
      ),
    ).toBe(true);
    await restoreVideoBlobProbe();

    const largeVideoThumbnailSrc = sentCards[4]?.src;
    expect(largeVideoThumbnailSrc).toBeTruthy();

    await openSentMedia(4);
    await waitForPlayableVideo(LARGE_VIDEO_FILENAME, largeVideoThumbnailSrc);
    await seekPreviewVideo(LARGE_VIDEO_FILENAME);
    await browser.keys(["ArrowRight"]);
    await waitForPlayableVideo(PLAYABLE_VIDEO_FILENAME, sentCards[0]?.src);
    await browser.keys(["ArrowRight"]);
    await waitForGalleryImage(GALLERY_IMAGE_FILENAME);
    await clickGalleryNavigation("next");
    await waitForUnsupportedVideo(UNSUPPORTED_VIDEO_FILENAME);
    await closeMediaPreview();

    // After the shard fallback item is closed, it can still be reopened from the original location and can continue to navigate to the local path item.
    await openSentMedia(3);
    await waitForUnsupportedVideo(CHUNK_FALLBACK_VIDEO_FILENAME);
    await clickGalleryNavigation("next");
    await waitForPlayableVideo(LARGE_VIDEO_FILENAME, largeVideoThumbnailSrc);
    await closeMediaPreview();

    // The composer editing state loads the original ordered refs and reuses the composer 48px media card (AL13).
    await beginFirstV4UserQueryEdit("");
    await waitForEditedComposerMediaCards(MEDIA_KINDS);
    await removeV4ComposerAttachmentAt(0);
    await waitForEditedComposerMediaCards(["image", "video", "video", "video"]);

    // After deleting the original index 0, the big video display index is moved forward, but the preview query must still carry the persistent original index 4.
    await openComposerMedia(3);
    await waitForPlayableVideo(LARGE_VIDEO_FILENAME, largeVideoThumbnailSrc);
    await browser.keys(["ArrowRight"]);
    await waitForGalleryImage(GALLERY_IMAGE_FILENAME);
    await closeMediaPreview();

    await clickV4Send();
    await waitForV4TimelineContaining("V4_VIDEO_PREVIEW_EDIT_OK", 45_000);
    const editedSentCards = await waitForSentMediaCards(["image", "video", "video", "video"]);
    expect(editedSentCards[3]?.src.startsWith("pixcode-media:")).toBe(true);
    await openSentMedia(3);
    await waitForPlayableVideo(LARGE_VIDEO_FILENAME, editedSentCards[3]?.src);
    await closeMediaPreview();

    await restartIntoWorkspacePreservingProfile();
    await selectV4TaskById(sessionId, 60_000);
    await waitForV4Pane(
      (state) =>
        state.sessionId === sessionId && state.timelineText.includes("V4_VIDEO_PREVIEW_EDIT_OK"),
      `Full process restart did not cold-recover video session ${sessionId}`,
      90_000,
    );

    const coldCards = await waitForSentMediaCards(["image", "video", "video", "video"]);
    expect(localMediaPath(coldCards[1]?.src).split(/[\\/]/)).toContain("video-cache");
    expect(coldCards[2]?.src.startsWith("blob:")).toBe(true);
    expect(normalizeWinPath(localMediaPath(coldCards[3]?.src))).toBe(
      normalizeWinPath(largeVideoPath),
    );
    await openSentMedia(3);
    await waitForPlayableVideo(LARGE_VIDEO_FILENAME, coldCards[3]?.src);
    await seekPreviewVideo(LARGE_VIDEO_FILENAME);
    await closeMediaPreview();
    await openSentMedia(2);
    await waitForUnsupportedVideo(CHUNK_FALLBACK_VIDEO_FILENAME);
    await closeMediaPreview();
  }).timeout(360_000);
});

async function createSparseLargePlayableMp4(path: string, source: Buffer): Promise<void> {
  const targetBytes = PROTOCOL_V4_LIMITS.attachmentPreviewMaxBytes + 1024 * 1024;
  const moovBox = findTopLevelMp4Box(source, "moov");
  if (moovBox.offset + moovBox.size !== source.byteLength) {
    throw new Error("The moov box of a non-fast-start E2E video must be at the end of the file");
  }
  const prefix = source.subarray(0, moovBox.offset);
  const moov = source.subarray(moovBox.offset);
  const freeBoxBytes = targetBytes - prefix.byteLength - moov.byteLength;
  if (freeBoxBytes < 8) throw new Error("Large-video E2E fixture has no room to write a free box");
  const freeBoxHeader = Buffer.alloc(8);
  freeBoxHeader.writeUInt32BE(freeBoxBytes, 0);
  freeBoxHeader.write("free", 4, "ascii");
  const file = await open(path, "w");
  try {
    await file.write(prefix, 0, prefix.byteLength, 0);
    await file.write(freeBoxHeader, 0, freeBoxHeader.byteLength, prefix.byteLength);
    await file.write(moov, 0, moov.byteLength, targetBytes - moov.byteLength);
  } finally {
    await file.close();
  }
}

type Mp4Box = { offset: number; size: number; type: string };

function moveMoovBoxBehindMediaData(source: Buffer): Buffer {
  const moovBox = findTopLevelMp4Box(source, "moov");
  const mdatBox = findTopLevelMp4Box(source, "mdat");
  if (moovBox.offset > mdatBox.offset) return source;

  // Keep the bytes occupied by the original moov to avoid invalidating the chunk offset after moving the mdat.
  const placeholder = Buffer.alloc(moovBox.size);
  placeholder.writeUInt32BE(moovBox.size, 0);
  placeholder.write("free", 4, "ascii");
  const result = Buffer.concat([
    source.subarray(0, moovBox.offset),
    placeholder,
    source.subarray(moovBox.offset + moovBox.size),
    source.subarray(moovBox.offset, moovBox.offset + moovBox.size),
  ]);
  if (findTopLevelMp4Box(result, "moov").offset <= findTopLevelMp4Box(result, "mdat").offset) {
    throw new Error("Did not generate an E2E video with moov after mdat");
  }
  return result;
}

function findTopLevelMp4Box(source: Buffer, expectedType: string): Mp4Box {
  let offset = 0;
  while (offset + 8 <= source.byteLength) {
    const size = source.readUInt32BE(offset);
    const type = source.toString("ascii", offset + 4, offset + 8);
    if (size < 8 || offset + size > source.byteLength) {
      throw new Error(`Invalid MP4 top-level box: type=${type}, offset=${offset}, size=${size}`);
    }
    if (type === expectedType) return { offset, size, type };
    offset += size;
  }
  throw new Error(`MP4 E2E fixture is missing the ${expectedType} box`);
}

async function waitForComposerMediaCards(expectedKinds: readonly MediaKind[]) {
  let cards: MediaCardState[] = [];
  await browser.waitUntil(
    async () => {
      cards = await browser.execute(readComposerMediaCardsFromDom, TID_V4_ATTACHMENT as string);
      return mediaCardsMatch(cards, expectedKinds, 48, false);
    },
    {
      timeout: 45_000,
      timeoutMsg: "Composer media cards did not reach ready in their original order",
    },
  );
  return cards;
}

async function waitForSentMediaCards(expectedKinds: readonly MediaKind[]) {
  let cards: MediaCardState[] = [];
  await browser.waitUntil(
    async () => {
      cards = await browser.execute(readSentMediaCardsFromDom, TID_V4_ROW_ATTACHMENTS as string);
      return mediaCardsMatch(cards, expectedKinds, 80, true);
    },
    {
      timeout: 45_000,
      timeoutMsg: "Sent media cards/first frames did not settle in their original order",
    },
  );
  return cards;
}

function mediaCardsMatch(
  cards: MediaCardState[],
  expectedKinds: readonly MediaKind[],
  expectedSize: number,
  requireEveryPreview: boolean,
): boolean {
  return (
    cards.length === expectedKinds.length &&
    cards.every(
      (card, index) =>
        card.kind === expectedKinds[index] &&
        card.width === expectedSize &&
        card.height === expectedSize &&
        (card.uploadStatus === null || card.uploadStatus === "ready") &&
        (!requireEveryPreview || card.src.length > 0) &&
        (card.kind !== "image" || card.src.startsWith("blob:")) &&
        (card.kind !== "video" ||
          requireEveryPreview ||
          index === expectedKinds.length - 1 ||
          card.src.startsWith("blob:")),
    )
  );
}

// The editing state loads session-owned ref, and the image does not necessarily have a local blob URL (see chat-message-queue spec).
// Therefore, the blob/src assertion of waitForComposerMediaCards is not reused, and only the order, type, ready and 48px size are checked.
async function waitForEditedComposerMediaCards(expectedKinds: readonly MediaKind[]) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (attachmentPrefix, kinds) => {
          const cards = Array.from(
            document.querySelectorAll<HTMLElement>(
              `[data-testid^="${attachmentPrefix}-"][data-upload-status]`,
            ),
          );
          return (
            cards.length === kinds.length &&
            cards.every((card, index) => {
              const rect = card.getBoundingClientRect();
              return (
                card.getAttribute("data-composer-attachment-kind") === kinds[index] &&
                card.getAttribute("data-upload-status") === "ready" &&
                Math.round(rect.width) === 48 &&
                Math.round(rect.height) === 48
              );
            })
          );
        },
        TID_V4_ATTACHMENT,
        [...expectedKinds],
      ),
    { timeout: 15_000, timeoutMsg: "v4 composer edit-mode media card state did not settle" },
  );
}

async function openComposerMedia(index: number) {
  const cards = await $$(`[data-testid^="${TID_V4_ATTACHMENT}-"][data-upload-status]`);
  const target = cards[index];
  if (!target) throw new Error(`Composer media card does not exist: index=${index}`);
  expect(await target.getAttribute("role")).toBe("button");
  await target.waitForClickable({
    timeout: 15_000,
    timeoutMsg: `Composer media card is not clickable: index=${index}`,
  });
  await target.click();
}

async function openSentMedia(index: number) {
  const groups = await $$(
    `[data-testid^="${TID_V4_ROW_ATTACHMENTS}-"] [data-v4-user-input-media-attachments="true"]`,
  );
  const group = groups[0];
  if (!group) throw new Error("sent media attachment group does not exist");
  const cards = await group.$$('[data-v4-user-input-media-attachment="true"]');
  const target = cards[index];
  if (!target) throw new Error(`sent media card does not exist: index=${index}`);
  expect(await target.getAttribute("role")).toBe("button");
  await target.waitForClickable({
    timeout: 15_000,
    timeoutMsg: `sent media card is not clickable: index=${index}`,
  });
  await target.click();
}

async function waitForPlayableVideo(filename: string, expectedSrc?: string) {
  await browser.waitUntil(
    async () => {
      const state = await browser.execute(readGalleryStateFromDom);
      return (
        state.title === filename &&
        state.kind === "video" &&
        (expectedSrc ? state.src === expectedSrc : state.src.startsWith("blob:")) &&
        state.readyState >= 1 &&
        !state.error &&
        state.controls &&
        state.playsInline &&
        !state.autoplay &&
        state.hasNavigation &&
        !state.hasImageTools
      );
    },
    {
      timeout: 30_000,
      timeoutMsg: `${filename} did not enter the shared gallery as a playable video`,
    },
  );
}

async function waitForGalleryImage(filename: string) {
  await browser.waitUntil(
    async () => {
      const state = await browser.execute(readGalleryStateFromDom);
      return (
        state.title === filename &&
        state.kind === "image" &&
        state.alt === filename &&
        state.src.startsWith("blob:") &&
        state.hasNavigation &&
        state.hasImageTools
      );
    },
    {
      timeout: 15_000,
      timeoutMsg: `${filename} did not enter the shared gallery as an image item`,
    },
  );
}

async function waitForUnsupportedVideo(filename: string) {
  await browser.waitUntil(
    async () => {
      const state = await browser.execute(readGalleryStateFromDom);
      return (
        state.title === filename &&
        (state.alertText.includes("can still be sent") ||
          state.alertText.includes("可以正常发送")) &&
        state.hasNavigation &&
        !state.hasImageTools
      );
    },
    {
      timeout: 15_000,
      timeoutMsg: `${filename} did not show a navigable, non-blocking preview error`,
    },
  );
}

async function installVideoBlobProbe() {
  await browser.execute(() => {
    const probeWindow = window as Window & {
      __pixcodeVideoBlobProbe?: {
        calls: Array<{ size: number; type: string }>;
        original: typeof URL.createObjectURL;
      };
    };
    const original = URL.createObjectURL.bind(URL);
    const calls: Array<{ size: number; type: string }> = [];
    probeWindow.__pixcodeVideoBlobProbe = { calls, original };
    URL.createObjectURL = (object: Blob | MediaSource) => {
      if (object instanceof Blob) calls.push({ size: object.size, type: object.type });
      return original(object);
    };
  });
}

async function waitForVideoBlob(mediaType: string) {
  await browser.waitUntil(
    () =>
      browser.execute((expectedMediaType) => {
        const probeWindow = window as Window & {
          __pixcodeVideoBlobProbe?: { calls: Array<{ size: number; type: string }> };
        };
        return (
          probeWindow.__pixcodeVideoBlobProbe?.calls.some(
            (call) => call.type === expectedMediaType && call.size > 0,
          ) === true
        );
      }, mediaType),
    {
      timeout: 30_000,
      timeoutMsg: `${mediaType} did not create a Blob URL from the chunked bytes`,
    },
  );
}

async function readVideoBlobCalls(): Promise<Array<{ size: number; type: string }>> {
  return browser.execute(() => {
    const probeWindow = window as Window & {
      __pixcodeVideoBlobProbe?: { calls: Array<{ size: number; type: string }> };
    };
    return probeWindow.__pixcodeVideoBlobProbe?.calls ?? [];
  });
}

async function restoreVideoBlobProbe() {
  await browser.execute(() => {
    const probeWindow = window as Window & {
      __pixcodeVideoBlobProbe?: { original: typeof URL.createObjectURL };
    };
    const probe = probeWindow.__pixcodeVideoBlobProbe;
    if (probe) URL.createObjectURL = probe.original;
    delete probeWindow.__pixcodeVideoBlobProbe;
  });
}

async function clickGalleryNavigation(direction: "next" | "previous") {
  const labels =
    direction === "next" ? ["Next image", "下一张图片"] : ["Previous image", "上一张图片"];
  for (const label of labels) {
    const button = await $(`[role="dialog"] button[aria-label="${label}"]`);
    if (!(await button.isExisting())) continue;
    await button.waitForClickable({
      timeout: 15_000,
      timeoutMsg: `media gallery ${direction} button is not clickable`,
    });
    await button.click();
    return;
  }
  throw new Error(`media gallery ${direction} button does not exist`);
}

async function closeMediaPreview() {
  await browser.keys(["Escape"]);
  await browser.waitUntil(() => browser.execute(() => !document.querySelector('[role="dialog"]')), {
    timeout: 10_000,
    timeoutMsg: "media gallery dialog did not close",
  });
}

function localMediaPath(src: string | undefined): string {
  if (!src) throw new Error("Local media URL does not exist");
  const url = new URL(src);
  expect(url.protocol).toBe("pixcode-media:");
  const path = url.searchParams.get("path");
  if (!path) throw new Error(`Local media URL is missing a path: ${src}`);
  return path;
}

async function expectUnauthorizedLocalMediaPathRejected(path: string) {
  const result = await browser.executeAsync((candidatePath, done) => {
    const url = new URL("pixcode-media://local/preview");
    url.searchParams.set("path", candidatePath);
    // The old protocol will be bypassed by the renderer's self-reported MIME; the new protocol only recognizes Main's exact path authorization set.
    url.searchParams.set("mediaType", "video/mp4");
    const video = document.createElement("video");
    const timer = window.setTimeout(() => done("timeout"), 10_000);
    video.addEventListener(
      "loadedmetadata",
      () => {
        window.clearTimeout(timer);
        done("loaded");
      },
      { once: true },
    );
    video.addEventListener(
      "error",
      () => {
        window.clearTimeout(timer);
        done("error");
      },
      { once: true },
    );
    video.src = url.toString();
    video.load();
  }, path);
  expect(result).toBe("error");
}

async function seekPreviewVideo(filename: string) {
  const targetTime = await browser.execute((expectedTitle) => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const title = dialog?.querySelector("h2")?.textContent?.trim();
    const video = dialog?.querySelector<HTMLVideoElement>("video");
    if (
      title !== expectedTitle ||
      !video ||
      !Number.isFinite(video.duration) ||
      video.duration <= 0
    ) {
      return null;
    }
    const target = Math.min(Math.max(video.duration / 2, 0.1), video.duration - 0.05);
    video.currentTime = target;
    return target;
  }, filename);
  if (targetTime === null) throw new Error(`${filename} has no seekable media metadata`);
  let lastState: Record<string, unknown> | null = null;
  await browser
    .waitUntil(
      async () => {
        const state = await browser.execute(
          (expectedTitle, expectedTime) => {
            const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
            const title = dialog?.querySelector("h2")?.textContent?.trim();
            const video = dialog?.querySelector<HTMLVideoElement>("video");
            return {
              currentTime: video?.currentTime ?? null,
              duration: video?.duration ?? null,
              errorCode: video?.error?.code ?? null,
              networkState: video?.networkState ?? null,
              readyState: video?.readyState ?? null,
              seekable: video
                ? Array.from({ length: video.seekable.length }, (_, index) => [
                    video.seekable.start(index),
                    video.seekable.end(index),
                  ])
                : [],
              seeking: video?.seeking ?? null,
              success:
                title === expectedTitle &&
                Boolean(video) &&
                !video?.seeking &&
                Math.abs((video?.currentTime ?? 0) - expectedTime) < 0.25,
              title,
            };
          },
          filename,
          targetTime,
        );
        lastState = state;
        return state.success;
      },
      {
        timeout: 15_000,
        timeoutMsg: `${filename} did not complete the seek through the local media protocol`,
      },
    )
    .catch((error) => {
      throw new Error(`${filename} seek state is invalid: ${JSON.stringify(lastState)}`, {
        cause: error,
      });
    });
}

function readComposerMediaCardsFromDom(attachmentPrefix: string): MediaCardState[] {
  const elements = Array.from(
    document.querySelectorAll<HTMLElement>(
      `[data-testid^="${attachmentPrefix}-"][data-upload-status]`,
    ),
  );
  return elements.map((element) => {
    const overlay = element.querySelector('[data-attachment-video-play-overlay="true"]');
    const media = element.querySelector<HTMLImageElement | HTMLVideoElement>("img, video");
    const rect = element.getBoundingClientRect();
    return {
      height: Math.round(rect.height),
      kind: overlay ? "video" : "image",
      role: element.getAttribute("role"),
      src: media?.src ?? "",
      uploadStatus: element.getAttribute("data-upload-status"),
      width: Math.round(rect.width),
    };
  });
}

function readSentMediaCardsFromDom(attachmentsPrefix: string): MediaCardState[] {
  const group = document.querySelector<HTMLElement>(
    `[data-testid^="${attachmentsPrefix}-"] [data-v4-user-input-media-attachments="true"]`,
  );
  const elements = Array.from(
    group?.querySelectorAll<HTMLElement>(':scope > [data-v4-user-input-media-attachment="true"]') ??
      [],
  );
  return elements.map((element) => {
    const overlay = element.querySelector('[data-attachment-video-play-overlay="true"]');
    const media = element.querySelector<HTMLImageElement | HTMLVideoElement>("img, video");
    const rect = element.getBoundingClientRect();
    return {
      height: Math.round(rect.height),
      kind: overlay ? "video" : "image",
      role: element.getAttribute("role"),
      src: media?.src ?? "",
      uploadStatus: element.getAttribute("data-upload-status"),
      width: Math.round(rect.width),
    };
  });
}

function readGalleryStateFromDom(): GalleryState {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  const image = dialog?.querySelector<HTMLImageElement>("img");
  const video = dialog?.querySelector<HTMLVideoElement>("video");
  const labels = Array.from(
    dialog?.querySelectorAll<HTMLButtonElement>("button[aria-label]") ?? [],
  ).map((button) => button.getAttribute("aria-label"));
  const hasLabel = (...candidates: string[]) =>
    labels.some((label) => label !== null && candidates.includes(label));
  return {
    alertText: dialog?.querySelector<HTMLElement>('[role="alert"]')?.innerText ?? "",
    alt: image?.alt ?? "",
    autoplay: video?.autoplay ?? false,
    controls: video?.controls ?? false,
    error: Boolean(video?.error),
    hasImageTools:
      hasLabel("Download image", "下载图片") &&
      hasLabel("Zoom in", "放大") &&
      hasLabel("Zoom out", "缩小"),
    hasNavigation: hasLabel("Previous image", "上一张图片") && hasLabel("Next image", "下一张图片"),
    kind: video ? "video" : image ? "image" : "none",
    playsInline: video?.playsInline ?? false,
    readyState: video?.readyState ?? 0,
    src: video?.src ?? image?.src ?? "",
    title: dialog?.querySelector("h2")?.textContent?.trim() ?? "",
  };
}
