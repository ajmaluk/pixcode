# Windows CUA WGC Visual capture design

## Background

Windows source Helper has an UI Automation Element tree, pointer input and raw text clipboard, but visual links remain in place:

- `ax_native.node` It's... `captureWindowImage` Fixed Return `null`;
- Windows `SystemSurface` Statement `supportsScreenCapture=false`;
- `screenshot` Unable to capture selected monitors;
- `get_app_state(include_screenshot=true)` I can only return. UIA state, without window images;
- `space:"state_image"` and `space:"screenshot"` Coordinate semantics are available, but no Windows image source is available.

macOS A complete closed loop has been formed for " Window Identification + Window Image + Status Cache". Windows uses the same product boundaries, but bottom pixel sources use Windows Graphics Capture ()WGC) supports target windows that are blocked by other normal windows.

This design only covers local Windows source Helper. macOS, Linux, SSH, WSL Docker, remote workspace, cell phone `/remote` The link to product packing remains unchanged.

## Objective

This phase is completed at once. Windows Local Visual Closed:

1. `screenshot` (a) Capture the monitor selected by the user and retain the origin of the negative coordinate monitor;
2. Capture Assigned HWND, returns the content of the target window even if the window is completely blocked by other normal windows;
3. `get_app_state(include_screenshot=true)` Attach to the state the image of the same validated observation window;
4. Reuse Existing `state_id`,`space:"state_image"` And the latest screenshot visual-frame Semantic, no new cut-off revision protocol;
5. Validate monitor or window identity, process, implementable path and boundary before and after the screenshot, rejecting obsolescence UIA (a) The tree is in the same state as the new image;
6. native capture PNG Encoding in backstage tasker executed without blocking N-API/V8 (a) Main route;
7. Capability is only complete and accessible WGC The link is real when it exists;
8. Maintaining the current 30 MCP Tool name, parameters and tier/annotation No change.

## Non-target

This stage clearly does not include:

- Electron/macOS/Linux (b) Visual links re-engineering;
- SSH, WSL Docker, remote workspace or cell phone `/remote`;
- Product installation packages, signatures, stores idity, applications, pre-compilation x64/arm64 (a) Products;
- (a) Application or circumvention of the restricted capability of a "yellow-free capture border"; source develop acceptance system default WGC Borders;
- With BitBlt, PrintWindow, PowerShell, External Command, Electron `desktopCapturer` Or is it privately owned as fallback;
- New Rust/napi-rs Sidecar or additional resident process;
- Alter the existing UIA Synchronize to read as independent workker;
- Introduction of Independence `screenshotId` Intercept handle, or modify MCP tool schema;
- Video, current capture, painting, framed diff;
- (b) A commitment to minimize the "success map" of windows; Minimizing the goal must be an honest failure;
- HDR Full colour management. Phase 1 output SDR BGRA8 PNG, HDR Tonemaping as a follow-up product quality item.

## Programme confirmed

Use existing Windows C++ addon `ax_native.node`, add C++/WinRT+ D3D11 + WIC Achieved and adopted N-API Promise exposed to TypeScript.

Programmes not implemented:

1. **Rust/napi-rs Sidecar**: New processes, tool chains, publishers and protocol boundaries are not suitable for the current fast closed loop for source Helper.
2. **Electron `desktopCapturer`**: integration of independent Node Helper reverse to desktop renderer/main, destroys the boundaries that Helper can start independently.
3. **BitBlt/PrintWindow/PowerShell**: Can't reliably satisfy the semantics of the blocking window and will introduce different privileges, colours, DPI With life cycle behavior.

Technical selection based on:

- [`IGraphicsCaptureItemInterop`](https://learn.microsoft.com/en-us/windows/win32/api/windows.graphics.capture.interop/nn-windows-graphics-capture-interop-igraphicscaptureiteminterop) Provision `CreateForWindow` and `CreateForMonitor`, allowed from HWND/HMONITOR Create Capture itsem;
- [`Direct3D11CaptureFramePool.CreateFreeThreaded`](https://learn.microsoft.com/en-us/uwp/api/windows.graphics.capture.direct3d11captureframepool.createfreethreaded) Use internal worker thread to trigger rame event, not call thread ownership `DispatcherQueue`;
- [Windows document](https://learn.microsoft.com/en-us/windows/apps/develop/media-authoring-processing/screen-capture) Check first. `GraphicsCaptureSession.IsSupported` and the description WGC It's... frame-pool/session Life cycle;
- [Windows app capacity documents](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/app-capability-declarations) Description of restricted capability as a product manifest/The boundary is issued and therefore the "no system border" is not mixed into the source runtime acceptance at this stage.

## Structure and sequence of events

```text
screenshot / get_app_state(include_screenshot=true)
  |
  v
TypeScript capability + target identity gate
  |
  v
native Promise
  |
  v
Napi::AsyncWorker (backend MTA)
  |
  +--> IGraphicsCaptureItemInterop
  |      +--> CreateForMonitor(HMONITOR)
  |      `--> CreateForWindow(HWND)
  |
  v
Direct3D11CaptureFramePool::CreateFreeThreaded
  |
  v
Wait for the first valid frame / target closed / deadline
  |
  v
Only copy ContentSize to D3D11 staging texture
  |
  v
WIC memory PNG encoding
  |
  v
Check monitor/HWND/PID/exe/bounds again
  |
  +--> screenshot: write the latest visual-frame
  |
  `--> get_app_state: The image is entered into the state cache together with the UIA state
                         |
                         `--> state_id + space:"state_image"
```

All status connections remain the responsibility of the existing broker:

```text
monitor screenshot N
  `--> visual-frame N (origin = physical bounds of the display)
       `--> space:"screenshot" only allows reference to the current visual-frame

window capture_app N
  `--> UIA tree N + PNG N + capture bounds N
       `--> state_id N
            `--> space:"state_image" only allows reference to images with state_id N
```

The last time. screenshot/zoom Replaces session current visual-frame; The last time. `get_app_state` New is generated `state_id`. So the existing protocol already has a cut-off version of the boundary and no longer needs to be introduced `screenshotId`.

## Native ABI

Add additive to Windows addon, with options:

```ts
type NativeScreenCaptureSuccess = {
  ok: true;
  format: "png";
  data: Uint8Array;
  width: number;
  height: number;
  bounds: [number, number, number, number];
};

type NativeScreenCaptureFailure = {
  ok: false;
  error:
    | "unsupported"
    | "unavailable"
    | "busy"
    | "timeout"
    | "invalid_target"
    | "target_changed"
    | "too_large"
    | "device_lost"
    | "capture_failed"
    | "encode_failed";
};

type NativeScreenCaptureOutcome = NativeScreenCaptureSuccess | NativeScreenCaptureFailure;

interface AxWinNativeAddon {
  isScreenCaptureSupported?(): boolean;

  captureMonitorPngAsync?(
    bounds: [number, number, number, number],
  ): Promise<NativeScreenCaptureOutcome>;

  captureWindowPngVerifiedAsync?(
    windowId: number,
    pid: number,
    expectedCanonicalBundleId: string,
    expectedBounds?: [number, number, number, number],
  ): Promise<NativeScreenCaptureOutcome>;
}
```

`data` Notde in the process of implementation `Buffer` Load, but ABI Press `Uint8Array` Validation, avoid higher reliance on Buffer-specific methods. Failed outside undiscovered HRESULT, system error text, window title, executable path, image content, page or token.

Three exports must exist in groups. Old addon, semi-group export, abnormal return value or reprojected Promise all fail closed, does not allow a retreat to the sync-in-place function.

## Monitor Positioning

Broker has selected the monitor and holds its physical bases. No trust revealed to JS. `HMONITOR` The values are valid for the long term and are:

1. Received `[x, y, width, height]`;
2. Element Current Monitor, looking for a precise match to the bases `HMONITOR`;
3. Create WGC Read it again before item.
4. PNG Reconfirms after completion that the monitor still exists and that the bases remain unchanged;
5. Any match returns `target_changed`.

Successfully outcome `bounds` It's finally validated monitor physics. Negative `x/y` (a) Reservations, not zero; visual-frame Use that bunds as global to the point of origin of the image coordinates.

## Window Identity & Border

Window Capture Receiver HWND Expectations PID and the role of the United Nations in the promotion and protection of human rights UIA Options for observation. Perform the same verification before and after the capture:

1. `IsWindow(hwnd)` Really;
2. `GetWindowThreadProcessId` It's like hoping. PID;
3. Asked canonical execute path is the same as expected bookle id;
4. The target is not Helper's own, lock shell, or known protected system desktop;
5. (a) The target process is not above the Helper integrity level;
6. `IsIconic(hwnd)` (b) For false purposes, windows are larger than zero;
7. `GetWindowRect` (a) is a valid physical coordinate;
8. If Caller UIA b) observations, which shall be equal before the beginning of the capture;
9. After the capture. HWND, PID I'm not sure what I'm talking about, and I'm not sure what I'm saying.

If the window, process or boundary changes during observation, return `target_changed`. Yeah. `get_app_state` This error has failed the whole observation and demanded a new look, not the old one. UIA Try to combine images with images at another time.

WGC the frame pixel sizes and `GetWindowRect` Potentially affected by the realization of details of the system border or platform. Successfully outcome `bounds` This means that there are physical coordinates of the desktop that have been reviewed before and after the capture. `width/height` Organisation PNG Pixels size; Create upper layer with these two data sets `state_image` Coordinate mapping, not blindly trusting earlier. UIA Outer bases, or 1:1 when the two are not consistent.

## Pixels

Destroy the capture session as soon as each capture worker completes a map:

1. Create Support BGRA It's... D3D11 device;
2. preferred hardware adapter, allowed after failure WARP device; WARP Still. WGC Path, not BitBlt fallback;
3. Will DXGI Device packaged as WinRT `IDirect3DDevice`;
4. Use it. `Direct3D11CaptureFramePool::CreateFreeThreaded` Create 2-buffer frame room to avoid dependence on DispatcherQueue;
5. Create Capture session and start;
6. Waiting for the first size to be valid, while listening to item closed and deadline;
7. Copy only `ContentSize` Range, rejecting the reuse of historical edge pixels in texture;
8. Copy To CPU-readable Still texture, press `RowPitch` (a) Reading;
9. Use WIC Encoding in Memory BGRA8 PNG;
10. Close session/frame Pool and releasing stating, D3D, WinRT with the object of the event.

Output is a non-intersegregation standard PNG. Phase I use SDR BGRA8; HDR The colour accuracy of the monitor is known, but this should not be used to falsely report a Capture access before returning the blank chart.

## Threads, co-generation and resource ceilings

WGC With encoding cannot run on JS main thread:

- Every call used `Napi::AsyncWorker`;
- startup of workr MTA, and capture all C++/WinRT anomalies within the worker;
- `NAPI_DISABLE_CPP_EXCEPTIONS` Continued constraints node-addon-api; WinRT is an exceptional event. worker/native ABI;
- Use Independence `std::timed_mutex g_screenCaptureMutex` One, Helper, at the same time. WGC Captures;
- Waiting for Capture mutex up to 250 ms, return over time `busy`;
- The first valid frame is 2000ms, return timed out `timeout`;
- (a) Maximum unilateral 16,384 pixels;
- Maximum gross pixels 33,554,432 (cover single screen 8K);
- Max PNG 128 MiB;
- It's all over the distribution of big pieces. staging/PNG Back before Memory `too_large`.

Stop the new mission when you close the Helper. Worker checks the shutdown state before creating the session and after obtaining the frame; Received worker through RAII Close session, frame room, D3D/WinRT Object completes the Promise only after. No temporary images of the capture thread, window, process or disk should be left.

## Capitality and Status

Windows `supportsScreenCapture` To be true, it must also be satisfied:

```text
platform == win32
AND interactive desktop preflight passed
AND isScreenCaptureSupported() == true
AND typeof captureMonitorPngAsync == "function"
AND typeof captureWindowPngVerifiedAsync == "function"
```

`isScreenCaptureSupported()` Internal use `GraphicsCaptureSession::IsSupported()` and confirm operational system support `IGraphicsCaptureItemInterop::CreateForWindow/CreateForMonitor`.

Status syntax:

- Full link exists: `screenCaptureStatus="granted"`;
- Non-interactive desktop, lock/safe desktop or start preflight reject: `"denied"`;
- old addon, system does not support or ABI Incomplete: `"unknown"`, and capability is false.

Capability means that the current source Helper can perform visual capture, which does not mean that the installation package, signature or no border frame of the product has been completed.

## TypeScript Integration

### Adapter

`createNodeAutomationAdapter` Follow the grouping pattern of the original clipboard:

- Windows complete three export directly when it exists;
- Windows SystemsSurface continues to be uncharted. fail-closed Surface, no extra fallback;
- macOS/Linux Continue to use the existing SystemSurface;
- Malformed outcome, sync throw, Promise rejection is all shown as a purified broker error.

`captureScreenPng(area)` Callator Capture and convert the successful result to the existing screen capture structure. It doesn't slow down the second picture; session visual-frame Created by the existing backend.

### App state

`createAxWinReadOnlySource` Add a injectable window callback:

- `includeScreenshot=false` Do Not Start WGC;
- `includeScreenshot=true` First, get it. UIA snapshot and window identity, then called for verified capture;
- Attach to Success PNG, actual bases and pixel sizes;
- `invalid_target` / `target_changed` (b) Failed the entire operation;
- I'm sorry, I'm sorry, but I don't know. `busy`,`timeout`,`device_lost`,`capture_failed` or `encode_failed` , the reservation is permitted UIA ♪ Try, at the same time ♪ `screenshot=null`, and attach an additive, purified `screenshot_error` warning;
- \_Other Organiser `state_image` We're going to have to go to the hospital, we're going to have to go to the hospital. `space:"state_image"` There must be a clear rejection and a request for a new look.

It doesn't mean you can't lose it because of a single visual failure. UIA The information does not make the model think that the state contains the image.

## ErrorMap

| Native error                        | Broker Semantic                          | Retry Rule                                                      |
| ----------------------------------- | ---------------------------------------- | --------------------------------------------------------------- |
| `busy` / `timeout`                  | `timeout`                                | Read-only observation can be retried with the caller-in-species |
| `unsupported`                       | capability false / `not_authorized`      | Do not retry this session                                       |
| `unavailable`                       | `internal` Or start the Capability false | Retrace the retrace after restoration.                          |
| `invalid_target` / `target_changed` | `element_unavailable`, request request   | Do not repeat old state                                         |
| `too_large`                         | `invalid_request`                        | Try again after narrowing the target                            |
| `device_lost`                       | retryable `internal`                     | Do not automatically replay actions, try read-only capture only |
| `capture_failed` / `encode_failed`  | sanitized `internal`                     | Highlight Retry                                                 |

Visual capture is a read-only operation that can be explicitly retried; Any subsequent clicks, input, etc. will follow the original delivery-state, the visual failure cannot trigger the automatic replaying of the action.

## Coordinate Consistency

Windows process used `PER_MONITOR_AWARE_V2`# And so # UIA,`GetWindowRect`, monitor bases with WGC Capture bases are explained by physical pixels.

### `space:"screenshot"`

```text
Global physical coordinates = screenshot picture coordinates + selected monitor bounds origin
```

The negative coordinates of the non-main monitor must be retained. The last screenshot or zoom replaces the current visual-frame, the old screenshot coordinates are not allowed to continue.

### `space:"state_image"`

```text
Global physical coordinates = state_image picture coordinates + state capture bounds origin
```

State Cache saves physical success outcome actual bases and pixel sizes. If the actual pixel size does not match the width of the bases, the upper layer must be scaled up in the existing image transform; No silent clicks on the wrong location after 1:1 are defaulted. Window movement, scaling, minimization, destruction or HWND/PID Re-uses the old state.

## Security and privacy

- Non-interactive desktop, lockscreen and secure desktops are not captured;
- (a) Not capture high integrity level targets;
- native and TypeScript log does not contain PNG, pixel summary, window title, implementable path or user content;
- Default does not put PNG Writing disks;
- HF capture only allowed `debug` (a) Class life cycle statistics, which record only the type, time-consuming, size of the results and not the content;
- I'm sorry, but I'm sorry, but I don't know if I'm gonna be able to do this, but I can't.
- Live smoke uses non-sensitive marker and does not print marker or image content in the output.

(a) source acceptance of Windows capture borders at the development stage, as part of the system ' s demonstration of capture behaviour to users; Not by hiding windows, deception or private API Go around.

## TDD and validation policy

The stage of realization is to be completed by writing the failure test in the following order, and then by writing the minimum achievement:

1. **ABI/type tests**
   - All three exports will only be activated;
   - Missing one, old addon, non-functional, malformed outcome, subjected Promise all fail closed;
   - Buffer can be consumed by Uint8Array.
2. **adapter tests**
   - monitor/window success;
   - A map of each native error to the broker error;
   - Windows doesn't retreat.
   - macOS/Linux Path does not read Windows ABI.
3. **state source tests**
   - `includeScreenshot=false` (b) Not call for catch;
   - Successful images enter the same state as actual bases;
   - identity/bounds Change failed the entire operation;
   - Keep Transient value UIA Tree, but no. `state_image` target.
4. **native source tests**
   - CreateForWindow/CreateForMonitor;
   - free-threaded frame pool;
   - hardware/WARP Order of device;
   - ContentSize crop, RowPitch, WIC PNG;
   - mutex, deadline, size guards, RAII cleanup;
   - pre/post \_Other Organiser
   - Fixed error code without leaking HRESULT text.
5. **MSVC compiled-addon checks**
   - Three export presences;
   - It's not like you're going to be able to make a real return on the support system.
   - invalid bounds/HWND Return to structured failure, no crash.
6. **broker/source Helper tests**
   - `broker_info.capabilities.screen_capture`;
   - `screenshot` Create Correct Monitor visual-frame;
   - `get_app_state` Create an image-bearing state;
   - When No Image `state_image` fail closed;
   - Helper is normally closed and has no orphan.
7. ** Full house ban**
   - pixcode-cua focused/full tests, build, typecheck, lint;
   - PixCode CUA focused tests,`pnpm typecheck`,`pnpm lint`;
   - Existing non- CUA If baseline failures persist, they must be identified separately and cannot be falsely described as green.

## Live machine smoke

Live machine smoke default closed, must be visible opt-in, and only unlocked desktops. Tests for common applications initiated during a controlled test window or test, without relying on existing window content.

Authentication order:

1. Starts the source Helper and confirms the reality;
2. Capture selected monitor, parsing PNG Header, verify the width and moctor origin;
3. Start an identifiable test window and record it HWND/PID/bounds;
4. (a) The first capture of the target window;
5. Use another test window to completely block the target window, press again HWND Captures;
6. (a) Validation of valid, non-empty target images before and after the mask and not of the contents of the window;
7. Call `get_app_state(include_screenshot=true)`, confirm return image, new `state_id` And correct bases;
8. Authentication `state_image` (b) The intended security target in the coordinate conversion hit test window;
9. Minimise target window, confirm fair closed;
10. Restore all reception, window position and test resources, close Helper, confirm no orphan.

Any recovery failure makes smoke fail. Lockscreen, LockApp, foreground, non-interactive desktop environment is recorded only as "environmental dissatisfied" and cannot be reported through.

## Acceptance and inspection standards

- Windows source Helper. `screen_capture` Capability in full WGC ABI Below is true;
- `screenshot` Returns the validity of the selected monitor PNG, and correctly handles the origin of the negative coordinates;
- Assign HWND Target window images are still available when completely shielded by a normal window;
- `get_app_state(include_screenshot=true)` Return to the same validated window observation UIA tree, PNG, bunds and new `state_id`;
- `space:"state_image"` Only images and Capture bases for state;
- The target identity or bases does not produce a hybrid state;
- Minimise, High Integrity, Lock/Safe Desktop and Invalid HWND *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely *Absolutely _Absolutely _
- Old/semi-realized addon no misrepresentation of Capability;
- There is no BitBlt, PrintWindow, PowerShell, external command or Electron fallback;
- (a) Nature worker does not block the main JS and there are no residual threads, processes or temporary images after Helper exits;
- macOS/Linux,30-tool surface, remote/mobile (b) There is no behavioural change in the chain;
- Automatic door-bans meet the requirements of warehouses, normally unlocked desktops opt-in Live smoke has clear evidence.

## Known risks and follow-up product closed loops

- WGC The default system border may enter visual experience; No Border Requires Product identity/manifest/capability (a) Evaluation;
- HDR Present. SDR The colour and brightness of the color may not be fully consistent and follow-up is required;
- Part GPU/Drivers can occur device lost, currently only returns identifiable errors and does not automatically hide;
- WGC,`GetWindowRect` Possible system border differences with visible content borders, must return Capture bounds/(a) Size mapping;
- 8K PNG High peak memory with pixels and PNG (b) Cap protection, which still requires stress testing at the product stage;
- x64/arm64 Pre-compilation addon, installation of package signatures, upgrade compatibility and official release of smoke to follow-up product closed loops.

These risks do not change the selection at this stage: First, the source code development environment becomes reusable and verifiable Windows WGC The visual loops are closed and re-enactment and productization.
