import type {
  CaptureBrowserGuestPageClip,
  CaptureBrowserGuestPageRequest,
  CaptureBrowserGuestPageResult,
} from "@pixcode/shared";
import { PlatformChannels } from "@pixcode/shared";
import { ipcMain, webContents } from "electron";

/**
 * The screenshot requests of the same guest are serialized and are mutually exclusive with the "Exporting" on the renderer side. `late` means that this time it has timed out and returned,
 * The underlying capturePage has not been settled yet (it is late).
 */
const inFlightCaptures = new Map<number, { late: boolean }>();

/** Hidden/occluded windows may never come out of the frame; bounded wait allows the export mutex on the renderer side to be unlocked */
const CAPTURE_DEADLINE_MS = 15_000;

/**
 * A late frame fetch can occupy the guest for at most this long since it was initiated. After timeout, new frames will not be superimposed while the underlying capturePage is still running.
 * But it may never be resolved (the window is always hidden/occluded), and it will be forced to release at some point, otherwise the guest will no longer be able to take screenshots.
 */
const LATE_CAPTURE_RELEASE_MS = 2 * CAPTURE_DEADLINE_MS;

/**
 * Convert guest CSS px clipping area to actual frame pixels. The ratio is "frame width / CSS viewport width" instead of the host DPR:
 * Free size (DPR fixed at 1 but native Retina surface is 2x), Desktop scaling compensation and Windows 125% / 150%
 * At decimal DPR, the frame to CSS ratio may not be equal to screen DPR, only the measured ratio is consistent in all cases.
 * The boundary is rounded outward to avoid missing one pixel of the element under decimal DPR; the part beyond the viewport is cropped, and null is returned when it is completely invisible.
 */
export function resolveGuestCaptureCropRect(
  clip: CaptureBrowserGuestPageClip,
  image: { width: number; height: number },
): { x: number; y: number; width: number; height: number } | null {
  const values = [clip.x, clip.y, clip.width, clip.height, clip.viewportWidth, clip.viewportHeight];
  if (!values.every(Number.isFinite) || clip.viewportWidth <= 0 || clip.viewportHeight <= 0) {
    return null;
  }
  const scaleX = image.width / clip.viewportWidth;
  const scaleY = image.height / clip.viewportHeight;
  const left = Math.max(0, Math.floor(clip.x * scaleX));
  const top = Math.max(0, Math.floor(clip.y * scaleY));
  const right = Math.min(image.width, Math.ceil((clip.x + clip.width) * scaleX));
  const bottom = Math.min(image.height, Math.ceil((clip.y + clip.height) * scaleY));
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * The built-in browser "Export to PNG" and "Select Element Screenshot" take frames in main.
 * Directly calling `<webview>.capturePage()` on the renderer side will cause the renderer to natively crash (V8 FATAL, screenshot with Agent
 * The same pitfall is avoided), so human user exports and Agent screenshots can only be framed by main on guest webContents.
 * Only the window embedded in the guest (hostWebContents === sender) is allowed to initiate, preventing any renderer from cutting off the window.
 */
export function registerDesktopCaptureBrowserGuestPageIpcHandler(logger: {
  warn: (...args: unknown[]) => void;
}) {
  ipcMain.handle(
    PlatformChannels.CaptureBrowserGuestPage,
    async (
      event,
      payload: CaptureBrowserGuestPageRequest,
    ): Promise<CaptureBrowserGuestPageResult> => {
      const guestId = payload?.webContentsId;
      if (typeof guestId !== "number" || !Number.isInteger(guestId) || guestId <= 0) {
        return { success: false, error: "guest_not_found" };
      }
      const guest = webContents.fromId(guestId);
      if (!guest || guest.isDestroyed()) {
        return { success: false, error: "guest_not_found" };
      }
      if (guest.hostWebContents?.id !== event.sender.id) {
        return { success: false, error: "guest_not_owned" };
      }
      const busy = inFlightCaptures.get(guestId);
      if (busy) {
        if (busy.late) {
          logger.warn(
            `[capture-browser-guest-page] Reject new screenshots: The last time has timed out and the underlying frame capture has not yet been settled guest=${guestId}`,
          );
        }
        return { success: false, error: "capture_in_progress" };
      }
      const entry = { late: false };
      inFlightCaptures.set(guestId, entry);
      let deadline: ReturnType<typeof setTimeout> | undefined;
      let lateRelease: ReturnType<typeof setTimeout> | undefined;
      // Timeout only ends this waiting; before the underlying frame is settled (including the time that is late after timeout), the same guest continues to return to capture_in_progress.
      // Do not overlay new capturePage. Choose one of three release sources, first come first served: bottom settlement (including synchronous error throwing), guest destruction,
      // Arriving late beyond the maximum limit will result in mandatory release.
      const release = () => {
        if (lateRelease) clearTimeout(lateRelease);
        guest.removeListener("destroyed", release);
        if (inFlightCaptures.get(guestId) === entry) inFlightCaptures.delete(guestId);
      };
      guest.once("destroyed", release);
      const capture = (async () => guest.capturePage())();
      void capture.then(release, release);
      try {
        const image = await Promise.race([
          capture,
          new Promise<never>((_, reject) => {
            deadline = setTimeout(() => reject(new Error("capture_timeout")), CAPTURE_DEADLINE_MS);
          }),
        ]);
        let frame = image;
        if (payload.clip) {
          // First capture the whole frame and then crop it: the same verified frame capture path as exporting PNG, no additional CDP, no entry into the Agent screenshot critical section.
          const crop = resolveGuestCaptureCropRect(payload.clip, image.getSize());
          if (!crop) return { success: false, error: "clip_out_of_view" };
          frame = image.crop(crop);
        }
        const png = frame.toPNG();
        if (png.byteLength === 0) {
          return { success: false, error: "capture_failed" };
        }
        // Buffer may be a pooled view, cut out an independent ArrayBuffer and then use structured clone
        return { success: true, data: Uint8Array.from(png).buffer };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(
          `[capture-browser-guest-page] Capture failed guest=${guestId} error=${message}`,
        );
        if (message === "capture_timeout" && inFlightCaptures.get(guestId) === entry) {
          entry.late = true;
          lateRelease = setTimeout(() => {
            if (inFlightCaptures.get(guestId) !== entry) return;
            logger.warn(
              `[capture-browser-guest-page] The late fetched frame exceeds ${LATE_CAPTURE_RELEASE_MS}ms and has not yet been settled. Guest=${guestId} is forced to be released.`,
            );
            release();
          }, LATE_CAPTURE_RELEASE_MS - CAPTURE_DEADLINE_MS);
        }
        return {
          success: false,
          error: message === "capture_timeout" ? "capture_timeout" : "capture_failed",
        };
      } finally {
        if (deadline) clearTimeout(deadline);
      }
    },
  );
}
