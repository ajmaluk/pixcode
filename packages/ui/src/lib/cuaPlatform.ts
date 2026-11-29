import type { IPlatformService } from "@pixcode/shared";

// Only macOS has TCC permissions, authorized booting and Helper status polling; Windows local desktop can only be reused
// pixcode-cua plug-in master switch, does not read TCC or Helper status. Linux, ordinary Web and mobile phone remote control do not display computer control settings.
// Therefore, permission pop-ups, pre-checks and Helper status polling must first determine that the local computer is macOS desktop.
// Use navigator.userAgent to determine and explicitly exclude iOS (UA for iPhone/iPad contains Macintosh substring).
//
// Changed from module-level constants to lazy functions. The original constant is evaluated when the module is imported, resulting in a single test based on the UA branch.
// Unable to cover multiple platforms within the same process (changing navigator.userAgent has no effect on evaluated constants). Runtime behavioral equivalence -
// In the real environment, UA will not change midway.
function isMacOsDesktopUserAgent(): boolean {
  return (
    typeof navigator !== "undefined" &&
    /Macintosh|Mac OS X/.test(navigator.userAgent) &&
    !/iPhone|iPad|iPod/.test(navigator.userAgent)
  );
}

function isWindowsDesktopUserAgent(): boolean {
  return typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);
}

/**
 * CUA permissions UI's true platform capability gate.
 *
 * Just looking at UA will misjudge macOS Safari/Web as desktop, opening a permission pop-up window that cannot perform any native IPC.
 * desktop preload only injects the onboarding method when the capability is available, so UA + capability must be met at the same time.
 */
export function supportsLocalMacCuaPermissionOnboarding(
  platform: Pick<IPlatformService, "openCuaPermissionOnboarding"> | null | undefined,
): boolean {
  return isMacOsDesktopUserAgent() && typeof platform?.openCuaPermissionOnboarding === "function";
}

/**
 * CUA capability gate for Windows native desktop (symmetrical to the mac gate above).
 *
 * Windows does not have TCC and does not read Helper permissions, so openCuaPermissionOnboarding cannot be used as the capability criterion;
 * Use executeDesktopCommand instead - it is only injected in the desktop preload, which excludes ordinary browsers on Windows.
 */
export function supportsLocalWindowsCuaEntry(
  platform: Pick<IPlatformService, "executeDesktopCommand"> | null | undefined,
): boolean {
  return isWindowsDesktopUserAgent() && typeof platform?.executeDesktopCommand === "function";
}
