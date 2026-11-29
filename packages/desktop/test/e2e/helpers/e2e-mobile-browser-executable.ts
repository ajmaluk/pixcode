import { existsSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";

/**
 * Resolving the native Chromium-based browser available for the Playwright mobile web use case.
 *
 * Reason for fix: Mobile Web use case defaults to `channel: "chrome"`, Playwright only works for the current user
 * Find Chrome under LOCALAPPDATA and Program Files. Windows CI runner runs as LocalSystem,
 * Chrome is not installed, and the use case directly reports "Chromium distribution 'chrome' is not found".
 * Windows comes with Edge and Chrome, which share the same Chromium core, and can be used as equivalent mobile web hosts;
 * Fallback only on Windows and not explicitly configured, macOS/Linux maintains the original Chrome channel.
 */
export function resolveWindowsE2EMobileBrowserExecutable(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const roots = [env.LOCALAPPDATA, env.PROGRAMFILES, env["PROGRAMFILES(X86)"]].filter(
    (root): root is string => Boolean(root?.trim()),
  );
  const candidates = [
    ...roots.map((root) => join(root, "Google", "Chrome", "Application", "chrome.exe")),
    ...roots.map((root) => join(root, "Microsoft", "Edge", "Application", "msedge.exe")),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

/**
 * The browser source and sub-process environment of the mobile web use case `chromium.launch`.
 *
 * Reason for repair: wdio changed USERPROFILE to isolated HOME; the Windows version of Chrome reports "DevTools remote" after it is started after inheritance
 * debugging requires a non-default data directory" and exit (APD11 local reproduction), while the VP13 mobile use case restores
 * USERPROFILE can be started normally. The browser sub-process restores the system's real user directory, leaving the rest of the environment unchanged.
 */
export function e2eMobileBrowserLaunchOptions(env: NodeJS.ProcessEnv = process.env) {
  const executablePath = env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE?.trim();
  return {
    ...(executablePath ? { executablePath } : { channel: "chrome" }),
    env: {
      ...env,
      ...(process.platform === "win32" ? { USERPROFILE: userInfo().homedir } : {}),
    } as Record<string, string>,
  };
}
