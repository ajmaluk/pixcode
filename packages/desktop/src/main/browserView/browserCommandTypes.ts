/**
 * Minimal abstraction for controlled views: executors rely only on these methods, making it easy to single-test with stubs (no need for real Electron webContents).
 * The real implementation is provided by browserGuestManager using `<webview>` guest's webContents + webContents.debugger.
 */
export interface ControlledViewWebContents {
  loadURL(url: string): Promise<void>;
  getURL(): string;
  getTitle(): string;
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  /**
   * Execute the script in the page context and return the value of the last expression (structured cloning).
   * From browserGuestManager wire to `guest.executeJavaScript(script, true)` (userGesture=true, consistent with element-picker).
   */
  executeJavaScript(script: string): Promise<unknown>;
  sendInputEvent(event: ControlledViewKeyInputEvent): void;
}

export interface ControlledViewKeyInputEvent {
  type: "keyDown" | "keyUp" | "char";
  keyCode: string;
  modifiers?: Array<"alt" | "control" | "meta" | "shift">;
}

export interface ControlledViewCdp {
  /** Passthrough to webContents.debugger.sendCommand; sessionId for cross-process iframe/OOPIF target. */
  send(method: string, params?: unknown, sessionId?: string): Promise<unknown>;
}

export interface ControlledView {
  webContents: ControlledViewWebContents;
  cdp: ControlledViewCdp;
  /**
   * A screenshot of the viewport that has been composed by the host compositor. Only used for ordinary screenshots without clips and non-fullPage;
   * The Desktop production implementation directly reads the guest surface from the main process, avoiding the tiling of small surfaces by CDP under Windows.
   */
  captureViewportScreenshot?: () => Promise<string | undefined>;
  /**
   * The free-size guest's visible surface retains host backing scale; screenshot targets are still calculated in CSS px.
   * The executor only reads CDP layout metrics and verifies the actual raster when this flag is on.
   */
  normalizeScreenshotToCssPixels?: boolean;
  /**
   * High-quality downsampling capabilities provided by the host graphics engine. The core executor does not directly depend on Electron,
   * Desktop production assembly uses nativeImage, and tests and other hosts can inject equivalent implementations.
   */
  resizeScreenshotToCssPixels?: (
    base64Png: string,
    target: { height: number; width: number },
  ) => Promise<string | undefined> | string | undefined;
}

export interface BrowserPoint {
  cx: number;
  cy: number;
}
