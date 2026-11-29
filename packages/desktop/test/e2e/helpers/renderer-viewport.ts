/** Use renderer viewport for responsive assertions; not limited by the minimum window on the desktop or the available height of the host screen. */
export async function setRendererViewport(width: number, height: number) {
  await sendViewportCommand("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await browser.waitUntil(
    () =>
      browser.execute((w, h) => window.innerWidth === w && window.innerHeight === h, width, height),
    { timeout: 10000, timeoutMsg: `renderer viewport did not apply ${width}x${height}` },
  );
}

export async function clearRendererViewport() {
  await sendViewportCommand("Emulation.clearDeviceMetricsOverride", {});
}

async function sendViewportCommand(method: string, params: Record<string, unknown>) {
  const url = await browser.getUrl();
  const sent = await browser.electron.execute(
    async (electron, targetUrl, command, args) => {
      const target = electron.BrowserWindow.getAllWindows().find(
        (window) => !window.isDestroyed() && window.webContents.getURL() === targetUrl,
      );
      if (!target) return false;
      // macOS will limit the height of the BrowserWindow to the screen; CSS overlays cannot be disguised as window size.
      const debuggerApi = target.webContents.debugger;
      if (!debuggerApi.isAttached()) debuggerApi.attach("1.3");
      await debuggerApi.sendCommand(command, args);
      return true;
    },
    url,
    method,
    params,
  );
  if (!sent) throw new Error(`Could not find the window that owns the viewport: ${url}`);
}
