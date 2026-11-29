# Inline browser backstage tab screen sync design

> Status: Achieved; 2026-07-30 Supplements homeer renderer + target gest boundary activity base, instead of permanently closing backstage arteries; On the same day, adding the event cycle fairness to the preparing pump, and macOS / Windows close-to-tray Back hidden-born Guest's transparent headline Bootstream. Date: 2026-07-23. Related norms: `docs/browser-use/2026-07-15-browser-turn-final-screenshot-spec.md`, `docs/browser-use/2026-07-15-responsive-browser-viewport-spec.md`, `docs/testing/browser-use-coverage-matrix.md`.

## 1. Problem and running evidence

The end of the wheel chart reported by the user is as follows: `1274 × 720`. Pixels against display, content horizontally `800px`, vertically `450px` Approximately complete repetition of cycle. There's only one of them in perpetuity. `source=browser_turn_end` Photo fact, so the repetition is not caused by conversion UI or by the compression of the picture.

The running time chain is as follows:

```text
browser-use tab is not the currently active tab in the sidebar
  -> TabsContent(forceMount) is still mounted, but data-[state=inactive]:hidden makes it display:none
  -> Electron guest retains the 800 × 450 compositor surface when it was last visible
  -> The page continues to run, and the current CSS viewport read by CDP has changed to 1274 × 720
  -> Page.captureScreenshot(fromSurface=true) outputs at 1274 × 720
  -> Chromium periodically fills the target PNG with the old 800 × 450 surface
```

Segregation, Electron. `<webview>` Revert the certificate:

- Normal `BrowserWindow` In the same CDP No repetitions under parameters;
- `<webview>` guest layout size, visible synthetic surfaces and CSS (b) A stable recurrence of inconsistencies in the view of the report;
- Increase `clip`,`captureBeyondViewport` or `Emulation.setVisibleSize` Can't be repaired;
- `fromSurface=false` The backstage/blocked guest may return a black map or wrong size and cannot be used as a retreat.

The root is the lack of a synchronized boundary "Mixable surface has been synthesized in the current view" before the backstage guest cut-off, rather than the problem of photo encoding, end-over or display layers.

### 1.1 main process lock under hiidden window

2026-07-30 Real macOS Again, a chain of independent failures was found: the user closes the last window and applies the product policy to hide the window without exiting; And then... BUA Launch screenshots in hiidden own window. Log stops at screenshot request, absence ready, Backend settled or app quit, main process CPU Continues to 100% and no crash dump. Samples of stuck Electron Browner program show the main threads running on a continuous basis V8 Promise/microtask.

```text
hidden owner window
  -> activity controller starts owner + guest continuous capture pump
  -> Electron capturePage(1×1) resolve immediately
  -> async continuation creates the next capture synchronously in microtask
  -> The next copy is resolved immediately, and the continuous branch has no macrotask yield.
  -> Promise microtask never clears
  -> renderer Ready IPC / 1500ms timeout / 35s watchdog / second-instance events cannot be scheduled
  -> The hidden single-instance process still occupies the lock and new windows cannot be opened. Users perceive it as "PixCode crashes and cannot be opened"
```

This is not a native crash or a window clean-up failure; The root is the movement design of the action pump that allows "capture immediately completed" to occupy the limit of the limit of Electron main event loop. Fixing the border must be on the pump itself, and cannot rely on coordonator timeout or watchdog underside because these timesr are with IPC It is the task of starving to death.

### 1.2 Hidden window created new gest without a frame

After the event cycle equity restoration, it's true. macOS The post exposed the issue of independence in the follow-up:

```text
20:35:41.963 User closes the window -> Darwin close policy executes hide()
20:36:23.173 BUA newTab; guest attach / navigate after owner has been hidden
20:36:31.363  screenshot request
20:36:31.541  guest activity capture failed
20:36:38.103 Retry screenshot, capture is always pending
20:36:52.930 User reactivates PixCode
20:36:53.533 The same screenshot succeeded
```

Electron 41 further confirms:

- newly built guest in hidden owner even after having completed navigation, first time `capturePage()` Still possible to return empty, throw `UnknownVizError` Or always giving;
- `invalidate()`# The owner full capture and # CDP `Page.startScreencast` None of them can create the first frame;
- `showInactive()` Capable of creating the front frame, but direct call will re-show the window that the user has just closed;
- First, turn the window into a window. `0` Again. `showInactive()`, and then reset after the first frame `hide()` (b) Restoration of the original opacity, with access to non-empty follow-up maps; Stay in the measured end state. `visible=false / focused=false / opacity=original value`.
- `showInactive()` \_Other Organiser owner/guest Two overlaps each. `capturePage()` It triggers. `UnknownVizError` Electron smoke has further led to the creation of a blackout. `SIGSEGV`; Window show events must keep a boundary between the initialization of the Viz surface, presentation Grace, and cannot synchronise existing ppmp as it is `showInactive()` After.

Ghent is not a capture pump frequency or a renderer gamer, but rather a power after its own window was born after heidden and never obtained a window level status. Electron's Capturer count can only maintain existing surface, not for the first frame from zero Bootstream.

## 2. Objectives and non-objectives

### 2.1 Objectives

1. Backstage, inactive browser-use Tab pre-screen, prepare for current nature. CSS Electron uniform surface.
2. The screenshot is not prepared to switch the user ' s current sidebar tab, grab focus, accept mouse/keyboard events or produce visible scintillation.
3. If you're going to be able to get a call from the press, you're going to have to get a clear call from the renderer. `Page.captureScreenshot`.
4. This cut-off was clearly terminated when preparations failed and the old surface, known to be potentially flat, could not continue.
5. Successes, failures, cancellations, time overruns and guest reconstruction paths must release temporary surface status.
6. Keep existing screenshot, clip, fullPage The contract for the end-of-wheel picture and the budget for the picture remains unchanged.
7. When no screenshots are being prepared or captured, owner BrownerWindow must restore the Electron default backstage current; It can't be because browser-use Tab persistent window awakening by life cycle GPU.
8. Activity must wake up with a phased limit: after Surface Ready ownr renderer no longer involved, target gest `capturePage()` The frequency must be fixed, and a maximum resource lease of 35s cannot be converted into an open space. GPU readback.
9. Preparing Phase even `capturePage()` Synchronization or immediate completion must also be done once between the next pumps; renderer IPC, cancellation, timeout, waitdog and application life cycle events must remain manageable.
10. macOS The user closes the window, or Windows users closes the tray after, BUA The new guest still completes a visible or end-of-wheel screenshot; The window should not be visible, focused, blinked or re-emerged in Windows taskbar during the Bootstream, after which it will remain in the pre-closure Hidden state. If the user voluntarily reopens the window during the Bootstream, the cleanup cannot hide the window again.

### 2.2 Non-targets

- Do not cover up copositor errors by cutting duplicate areas, re-detecting image relevance, or re-samping after intercept.
- No, I don't. browser-use Tab enforces current user activity tab.
- Not add relay, desktop Main or mobile task/stream/snapshot Business status.
- Do Not Modify `@pixcode/protocol`; This design only adds instantaneous platform coordination between the desktop Main and the owner renderer.
- Do not solve the independent Electron limit of the "manifest resonance view greater than the window synthesizeable area" in this restoration. If the scene cannot be prepared for the same size, it must fail rather than output the flat image; BCP-199 Electron covers continue as a separate task item.
- Not using opacity simulation windows for Linux; It's from Electron Linux. `setOpacity()` Yes. no-op, Call `showInactive()` It'll create real flash. Linux, the final window closes and it's coming in. `app.quit()`, will not be kept available BUA The screenshot. owner/guest. Transparent Bootstream only with reversible windows macOS Enables with Windows desktop wirring.

## 3. Options

Use "backstage screenshot preparation " + renderer ACK".

Programmes not implemented:

1. `fromSurface=false`: Backstage webview can return the black map and output size no longer with Brownser API It's... CSS Coordinates are consistent.
2. Activate the Browner Tab before the screenshot, cut back after completion: it can drive a surface update, but it can rip the focus of the user and produce flashes, and multitasks can also disrupt the tab owner syntax.
3. Crop the first repeat area and stretch it: cannot prove that the first covers the full view, which reduces the quality of the image and destroys the click coordinates.

## 4. Layer design

### 4.1 BrowserScreenshotSurfaceCoordinator

In disktop browser-use Add an injectable amplifier to the field. `BrowserGuestManager` Only rely on this interface, not directly accessing React, DOM Or specifically. IPC Achieved.

```ts
interface BrowserScreenshotSurfaceCoordinator {
  prepare(input: {
    requestId: string;
    windowId: number;
    workspaceKey: string;
    sessionId: string;
    browserId: string;
    browserGeneration: number;
    tabId: string;
    webContentsId: number;
    viewport: { width: number; height: number };
    signal: AbortSignal;
  }): Promise<{
    viewport: { width: number; height: number };
    release(): void;
  }>;
}
```

- Local desktop wirring with renderer IPC Achieved.
- Tests can be injected into make coordinator, verify call sequences, cancellations and releases.
- When you can't use your ownr renderer, you can't use it. `prepare` Unequivocal failure, do not retreat to the old Surface screenshot.
- `groupsByReadyRequestId` Ready is the only relative; Pending request no longer maintains a mirror that never participates in the search.
- `leaseReleases` It is the only source of fact that the group is currently valid. Last return after removal from Set surface/activity; No more synchronizing to maintain independence. `leaseCount`Avoid abort/watchdog/dispose When re-entering the counter and the real resource pool drift.

### 4.2 Main and Renderer Messages

Add Strict Association `requestId` \_Other Organiser

- `BrowserViewScreenshotSurfacePrepare`
- `BrowserViewScreenshotSurfaceReady`
- `BrowserViewScreenshotSurfaceRelease`

Message must be carried `workspaceKey`,`sessionId`,`browserId`,`browserGeneration`,`tabId` and `webContentsId`; Prepare still carrying main current actual `timeoutMs`, renderer returns to share default when the old payload is missing. Ender only handles full scope and current tab/guest (a) Matching requests; I'm sorry, main. `requestId` The ready, late or old generation to throw away.

These messages only indicate instant rendering readiness and do not enter Zustand protracted state, conversion fact, relay or replayable snapshot.

### 4.3 Renderer screenshot

After receiving prepare, target browser-use Tab into temporary `preparing` Status:

1. inactive `TabsContent` Do not use anymore `display:none`,`visibility:hidden` or `content-visibility:hidden`;
2. It is placed in the backstage of the sidebar content area, which maintains the actual layout size, but is under the current activity;
3. Capture layer disables popinter events, keyboard focus and accessible exposure, without changing current tab selection;
4. This is not where the original reissue reports, guest zoom and video override are rewrited;
5. `ResizeObserver` Observation Webview, two successive magnanimations of width stable and greater than zero `getBoundingClientRect()`;
6. Renderer back `webContentsId` and stability DOM We're going in. `ready`.

Capture layer must establish an independent locking context, active tab to keep the background and level of interaction. Specific CSS It must be true that Electron smoke proves that gest surface continues to synthesize while it is covered by the activity; We can't just do it. JSDOM Elements not included `display:none` As a basis for completion.

### 4.4 Main Intercept door ban

`BrowserGuestManager` Execute screenshot, crip screenshot or fullPage Before Screenshot:

1. Pass. CDP Read Current CSS viewport;
2. Call Cordonator `prepare`;
3. Verify the ready `webContentsId` Unchanged, View with Current Nature CSS - Yes, I'm here. `1px` (a) The rounding of the margin is consistent;
4. (b) To continue to wait for a steady return in the prepare budget in case of inconsistency;
5. Call existing only when consistent `executeBrowserCommandOnView`;
6. Yes. `finally` Medium Call `release`.

Existing Same Tab `inFlightScreenshots` The mutual rebuff remains. Appearance to count on the same screenshot request budget, not bypass timeout/backpressure.

### 4.5 Owner Renderer + target

Electron's. `backgroundThrottling: false` Not a single guest isolation switch: the entire window and its other WebContents will continue to be drawn when any of the WebContents in the same BrownerWindow is disabled; Disables the window while keeping Page Vision as `visible`. So you cannot permanently close the back channel when the main window is created, or pretend to obtain tab level isolation through the target Webview.

The first version of the program, "Dynamic set to false, and then back to true" is further rejected. Electron 41 on Hidden WebContents `setBackgroundThrottling(true)` , while the getter restores to `true`, but it's still called internally `RenderWidgetHostImpl::WasShown()`, it won't start again `WasHidden()`; Real smoke rAF Keep running, CPU Can't come back. It's... API It cannot be reversible.

Final adoption of Electron `capturePage()` I'm not the original. capturer-count Semantics: Hidden page is considered visible when capturer count is not zero, cycle is automatically returned to count and heidden is restored after Capture Promise settle. `<webview>` WebContenss: Capture owns no wakeup call, Capture best no driver own renderer `ResizeObserver + rAF` Ready to shake hands. Activity controller therefore divides the life cycle by two stages, with the rest of the window always absent:

```text
preparing:
  owner: start A -> start B before awaiting A -> A settle -> macrotask yield -> start C -> ...
  target guest: start A -> start B before awaiting A -> A settle -> macrotask yield -> start C -> ...
  invariant: even if A/B settle immediately, no target may chain another pump turn in the same microtask drain
ready:
  owner: stop creating captures -> final captures settle -> hidden
  target guest: one 1×1 capture at most every 200ms
sibling guest: no capturer
release
  -> stop creating target guest captures
  -> await the final capture settle
  -> capturer count returns to zero
  -> Chromium restores background scheduling
```

`1 × 1` Capture is only used to maintain reversible activity without reading, recording or perpetuating page images. Prepare phase overlapping sequence ensures that the owner is able to complete the sequence. `ResizeObserver + 2 rAF`, and up to two for each target not settle capture. Each previous capture settle must pass a macrotask border and enter the next round; This preserves the overlapping semantic of "start the next one first" and assures Ready that IPC With a boundary recovery timer can run. Ready has completed his duties and the pump must be stopped immediately; Target. Only keep a list. in-flight Pulse, capture start interval at least `200ms`. The real Electron smoke must prove that the frequency still allows hidden guest push rendering, while the owner and sibling are restored/maintained.

Disktop Main adds injectable content:

```ts
interface BrowserScreenshotActivityLease {
  readonly invalidated?: AbortSignal;
  markPrepared?(): void;
  release(): void;
}

interface BrowserScreenshotActivityController {
  acquire(input: {
    windowId: number;
    webContentsId: number;
    requestId: string;
    reason: "browser-screenshot";
  }): BrowserScreenshotActivityLease | undefined;
}
```

Attribution and constraint of status:

1. `desktopWindowChrome` Do not set permanent `backgroundThrottling: false` Use Electron default `true`.
2. When the coordonator activates a preparation group, you must first get your own source + target date activity base, and then send the renderer `Prepare`; Otherwise, hidden, minimized, or completely hidden renderer may still be due to rAF And copositor frozen and unable to return `Ready`.
3. Controller has to verify the target. `hostWebContents.id` It belongs to the owner window; Controlled when matching fails, preventing waking across windows.
4. First and own + model case to start one overlap at each of the preparing stages `1 × 1 capturePage()` pump; Following the same goal simply add references and do not add pop. The other gest with the window is not awakened.
5. Only one statement is held from prepare until all actual releases are released. Share the group with the joint request of Guest; Line up group not wake up early.
6. renderer `Ready` After that, coordonator must call `markPrepared()`: owner pop stop, target goal pump cut to `200ms` Minimum start interval, single in-flight . The Capturing mode.
7. group settle send first `Release`, re-enactment; The last one will stop repumping, and the final capture naturally settle. `release()` Must wait.
8. The last pump is delayed to a microtask; If coordonator synchronises the next queue group, new acquire cancels the pump and avoids Capturer count repeating after a short Zero hidden/visible Scheduler.
9. Any owner/guest When an action capture fails, the controller must make `invalidated` Signal entered; Before Ready refused immediately, Ready invalidated the delivery. The pump cannot be stopped and then wait quietly for the full prepare timeout budget.
10. Activity controller belongs to the immediate resource state of researchtop main, not enter renderer Zustand, relay, review fact or webremote replayable snapshot.
11. Continuous pump must go through the awakening macrotask delay; If that happens, `markPrepared()`,`release()` or invalidation, Delay should immediately end and read again the verse, cannot create the next capture extra.

### 4.6 macOS / Windows hidden-born transparency Bootstream

capturer-count Activity is valid for a gest that has "had Surface and is now being hidden" but cannot be created hidden-born The first frame of guest. Desktop swinging macOS hide-close With Windows close-to-tray Two. hidden-but-alive Life cycle enabled `transparentWindowBootstrap` capability; Controller doesn't spread the act to Web, mobile phone or Linux.

Starts when the first activity case finds its owner window hidden owner/guest Before Capture pop:

```text
snapshot originalOpacity
  -> Windows: setSkipTaskbar(true)
  -> setOpacity(0)
  -> subscribe focus
  -> showInactive() # Does not activate the app and does not grab focus; the window is transparent to the user
  -> 100ms presentation grace # Disable concurrency CopyFromSurface
  -> owner + target guest pump creates/maintains the first frame
  -> renderer Ready
       -> if user is not focused: hide() -> restore originalOpacity
       -> if user has focus: restore originalOpacity, keep visible
       -> Windows: setSkipTaskbar(false)
  -> guest paced capturer maintains surface
  -> Page.captureScreenshot
```

Binding:

1. It must be before `showInactive()` (b) zeroing; No anomaly should be shown first.
2. Original level must be restored by snapshot, cannot be assumed to be fixed `1`.
3. Windows must `showInactive()` Former Temporary `setSkipTaskbar(true)`And... hidden/focus/error Restore any path `false`; The original state of the main window product contract is shown in taskbar. Otherwise, transparency windows without pixels may re-emerge taskbar buttons or previews.
4. Bootstream belongs to the first of its kind; Repeat with guest show/hide.
5. `showInactive()` Keep After `100ms` presentation grace; Grace does not start activity inside `capturePage()`, avoid the CopyFormSurface when Viz surface has not been created. renderer Ready/The actual screenshot can be done directly using transparent visible windows within the Grace without waiting for the timer.
6. Renderer Ready, Prepare timeout, Capture justice, abort, Watchdog, Window destroy and coordonator dispose all have to clean up Bootstream.
7. If received during Bootstream `focus`, considered to be the user's active restoration window: restore immediately opacity/taskbar, and ban subsequent cleanup calls `hide()`. main single-line focus determination and hide/restore It must be done in the same synchronized cleanup segment, avoiding the reverse hiding of the user window.
8. `showInactive()` Filling window level only, status portunity, unchanged Browner API active tab, renderer tab selection, workspaceKey, session owner or picture lasting semantics.
9. Windows does not start Bootstream when it is already visible or when it's in a multiimized state, avoiding minimizing the error to Hidden; Linux wiling keeps Capability closed and follows existing Capture activity.

Activity case must be independently recycled. The default screenshot transport button is `30s` Playwright budget maximum `32s`; The security watchdog is... `35s`. Watchdog only forces the restoration of renderer capture player, stop acting capture pump, and do not falsify the bottom Chromium cut-off is over.

There may be two different facts after the cutoff:

```text
caller timeout / cancel
  -> activity lease: Release immediately, stop owner renderer and target guest from running frames in the background
  -> inFlightScreenshots: continue to be retained until the Chromium Promise actually settles
```

CDP `Page.captureScreenshot` There is no reliable request for cancellation. API. Even if the caller is timed out, the bottom Promise is likely to continue; Together, tab, try again and continue to be... `inFlightScreenshots` Interception, but not to wait for late arrival to shut down the back channel indefinitely.

## 5. Time series

```text
CLI/runtime screenshot(tabId)
  -> desktop main / BrowserGuestManager
       -> enter per-tab viewport mutation queue
            -> CDP read CSS viewport
            -> coordinator.prepare(requestId, full scope, webContentsId, viewport)
                 -> activityController.acquire(owner window, target guest)
                      -> macOS / Windows hidden owner: opacity=0 + showInactive() bootstrap
                      -> preparing: start owner + target guest continuous 1×1 capture pumps
                           -> each completed turn yields to Electron main event loop
                 -> owner renderer
                      -> target inactive tab: hidden -> background capture layer
                      -> ResizeObserver + 2 stable animation frames
                      -> ready(requestId, webContentsId, DOM viewport)
                 <- ready
                 -> activityLease.markPrepared()
                      -> hide() + restore opacity when not activated by the user
                      -> owner stops; target guest switches to 200ms paced capture
            -> validate guest identity + viewport
            -> Page.captureScreenshot
            -> finally coordinator.release(requestId)
                 -> renderer removes capture layer state
                 -> activity lease release
                      -> target guest stops; Chromium restores hidden scheduling
  <- PNG or structured screenshot failure
```

This sequence is only synchronized to render surfaces without changing tab owner, active Browner API tab or user sidebar selected.

## 6. Errors and clean-up

- Prepare Maximum waiting `3000ms`; The budget is used only to accommodate the surface stabilization process in a slow machine or back-office window, and cannot be a substitute for content verification for guest education, video, continuous stabilization frame and raster. Window destruction, lack of response, viewing zero, change id or request cancellation failed to return the intercept.
- I'm gonna have to put the current reality on it. `timeoutMs` Put it in prepare payload; Local authentication insurance for renderer `timeoutMs + 1000ms`(Default `4000ms`). Normal path is still sent bymain on prepare settle `Release` Early clearance; The extra 1000 ms only prevents release from being lost to verify that the cycle is permanently alive and that the effective budget of the main cannot be cut short.
- Do not execute if failure `Page.captureScreenshot`, avoid perpetuating the known damage images into the end of the wheel.
- `release` We must wait and be successful. CDP Anomalous, timeout, abort and late submission
- Prepare phase abort, timeout, send failed, window destruction or conditionor destruction must be released After ready, abort must automatically release the corresponding surface case, not just the bottom. CDP Promise settle.
- Activity watchdog force settle group, stop capture pop and record `warn`; The bottom screenshot is still on. `inFlightScreenshots` Tombstone, until real settle.
- Activity process immediately ends when it fails, by way of case integration; If the surface has Ready, manager checks the image again before returning it, the lateness of the picture after losing the activity warranty cannot be considered a success.
- Continuous pump cannot wait through Promise Microtask for renderer Ready; The immediate completion of the capture must also allow timer, IPC, second-instance And Windows Lifecycle gets a dispatch first.
- Transparent Bootstream Cleaning If Window Destroyed, No Call `hide()` / `setOpacity()` / `setSkipTaskbar()`; If the window has been used for Focus, only restore opacity/taskbar, the window is visible. `showInactive()` When setting failed, activity must be controlled and cannot be returned to visible `show()`.
- Renderer ignores the unknown directly; New prepare can cover old requests that are identical to tab's, but cannot cover different requests that are still active.
- HF prepare/ready/release Use UI only `logger.debug` and service/main debug log; Log does not record pictures base64, page body or complete URL.
- The auto-tails are... best-effort: to follow the existing syntax of "recording and skipping pictures without prejudice to the completion of the dialogue" when surface preparation fails; Visible screenshot API returns a structured error.

## 7. Multi-end and identity borders

- Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` I am still reading the same photo fact of successful permanence.
- Cell phone command continues. shared-host Attachment to own desk window; Do not create a separate Browner runtime or host.
- `workspaceIdentity` Continue to pass. `workspaceKey = workspaceIdentity?.trim() || workspacePath` Segregation; Remote workspace `remoteSessionId` The current route is unchanged.
- prepare/ready/release Do not enter relay, do not carry stream, queue, snapshot or clientMode Restore semantics.
- macOS(b) Windows and Linux share the same coordonator contract; Opacity window for desktop wiling Bootstream only supports opacy in Electron macOS/Windows Enabled, Windows temporarily hidden taskbar entry. Windows High DPI It's a risk face that has to be verified, and the surface and raster contract itself does not make platform-specific judgements.

## 8. Testing and acceptance

### 8.1 Automated

1. UI: inactive browser-use Tab, after receiving prepare, no more `display:none` However, it does not change the nature of events, Focus, pointer and accessability; Restore after release.
2. Renderer IPC: scope, generation, tabId, webContentsId, requestId Either does not match with ready.
3. Coordinator: Ready, Timeout, abort, Window detroyed, late ready and so on. (b) Activity case must be obtained before prepare; I'm not sure if I'm going to be able to get a copy of this. Queued group not obtained; Ready toggle activity case; activity invalidation, prepare/send/ready After the release of abort, awatchdog, window detroyed and dissose.
4. Manager: prepare must precede CDP screenshot; success/error/abort All of them. Do not call when prepare failed `Page.captureScreenshot`; Could not close temporary folder:%s Prepare must be per-tab Access status queue, prohibition of action in line for space rotation.
5. Existing screenshot, clip, fullPage and in-flight Backpressure test continues to pass.
6. Real Electron smoke: Let's get the best in `800 × 450` Visible, then turn tab into inactive and adjust the sidebar to `1274 × 720`; Post-prepare screenshot must be current CSS View, four corners different, and not to appear. `800 × 450` Repeated cycle.
7. Real Electron activity smoke: hidden under windows ownr renderer, target guest and sibling guest into the flow; Preparing only to restore the running frame to the ownr renderer+target gest; `markPrepared()` After owner resuscitates the throttle, target guest continues the capture pulse at no greater than 5 Hz, and sibling always runs; Released and finally Capture settle after three are in the throttle again. Smoke must also inject a capture projection, prove that the pump stops and reports prominently. Full process `getBackgroundThrottling()` Hold `true`.
8. Controller Schedule Return: Order owner/guest `capturePage()` immediate and continuous; Before the first timer turn comes, each target will have only initial overlap capture, without exhausting the whole synchronous sequence; Timer must be able to run, then `markPrepared()` / `release()` You can stop the repump.
9. Controller window returns: hidden owner executes before first capture pump `setOpacity(0) -> showInactive()`; Ready executes the release Grace when it is not activated by the user, and the target becomes active after it is started. `hide() -> restore originalOpacity`.♪ Grace before ♪ owner/guest Capture must count to zero. Avoid `UnknownVizError` / native crash. If received during Bootstream `focus`, must immediately restore opacy, and Ready/release No more Hind; Neither the viewer nor the unused platform of Capability can be called API. Windows, that's another assertion. `setSkipTaskbar(true)` \_Other Organiser `showInactive()` Before, and hidden/focus/error Restore during Cleanup `false`.
10. Real Electron. hidden-born smoke: Hide owner, then dynamic attach/navigate guest; Transparent bootstream before capture is empty or failed, and postbootstream frame and final screenshot is not empty; After the clean-up. `isVisible() === false`,`isFocused() === false`, recovery and subsequent hidden screenshots are still successful. Smoke in macOS With Windows; Windows also overwhelm temporary taskbar hiding.

### 8.2 Acceptance and Inspection

- User Maintains conversation/Other sidebar tab activities do not change UI, do not blink, do not spell again.
- The same page is active in line with the content, size and scroll position of the background screenshot.
- Windows 125%/150%/160% DPI At least one manual or real move; Can't just rely on mock.
- `pnpm typecheck` and `pnpm lint` It must be adopted.
- hidden-born guest must macOS Real Electron overlay; Windows close-to-tray Windows CI/Manual smoke, which currently covers only single measurements of the taskbar life cycle in non-Windows environments; Linux does not enable transparent Bootstream.
- If CI cannot overwrite other macOS Version, Windows close-to-tray, Linux or minimized-window Compositor, presentation of statements must list risks and items to be completed.

## 9. Impact face and use of case cuttings

This time it belongs to... `commit-effect + recovery + rendering/performance + app-shutdown-policy`. Activity case changes the Electron power/synthesis policy only during the preparation of the desktop screenshot, and macOS hide-close / Windows close-to-tray , then create a transparency window; No change, Browner. API, Photo fact, Tab life cycle, workspace education or multiple-end reinstatement contract. The code chart tool is not available in the current workspace, calling for accurate symbol search and 2-layer direct caller to complete.

| Impact                 | Conclusions                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Lord Capability        | `capability.browser-screenshot-surface`; The entrance is still visible/tails                                                         |
| Runtimer               | Electron Main. `DesktopBrowserScreenshotActivityController`; Ender only. prepare/release                                             |
| Direct Call Chain      | `BrowserGuestManager -> DesktopBrowserScreenshotSurfaceCoordinator -> activity controller -> BrowserWindow`                          |
| Delivery at the border | Impact only `desktop-continuous` Local instantaneous resources; I have to. `web-remote-replayable` Relay, snapshot, remain isolated. |
| No Variables           | workspaceKey, tab/session ownership, photo fact, UI self-action, protocol Shape, user focus                                          |
| Evidence               | Controller Status Single + coordinator/manager Existing Test + hidden-born Real Electron. smoke/runtime trace                        |

| Case    | Initial Status                                   | Events                                                                    | Expected                                                                                        | Classification                     |
| ------- | ------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------- |
| BAS-001 | I'm sorry, own window, backstage, no screenshot. | browser-use Tab Persistence                                               | Keep default currents, do not run frames                                                        | accepted                           |
| BAS-002 | Backstage, own window.                           | Visible or end-of-cycle chart                                             | Before awakening owner + target guest, restle post pump                                         | accepted                           |
| BAS-003 | Same as capital and prepare                      | Two requests, ready                                                       | Share experience group and a list                                                               | accepted                           |
| BAS-004 | Different guest request queue                    | Previous image unreleased                                                 | Only active group target gest is awakened                                                       | accepted                           |
| BAS-005 | ♪ Ready before ♪ timeout/abort                   | Failed                                                                    | Releaser and action case, do not execute the screenshot                                         | accepted                           |
| BAS-006 | Back, back, hang up.                             | host cancel/watchdog                                                      | Resume the throttle, keep the same tab in-flight Protection from heavy loads                    | accepted                           |
| BAS-007 | own window destroy                               | Any stage                                                                 | Clean-up, without access to detroyed WebContents                                                | accepted                           |
| BAS-008 | Replayable                                       | Read Enduring Screenshots                                                 | Do not disseminate activity case or add a new cell phone                                        | pruned; desktop-local No Variables |
| BAS-009 | hidden owner; Capture completed immediately      | I'm gonna need to get to the pump, and I'm gonna need to get to the pump. | Each round is exported from the macrotask; IPC/timer Runable and capture numbers remain bounded | accepted; This rooting back.       |
| BAS-010 | macOS ♪ and I've been ♪                          | After that, antach enest and request a screenshot.                        | Transparent Bootslap frame; Screenshot successful and window maintained hidden/unfocused        | accepted; This rooting back.       |
| BAS-011 | Transparent Bootstream in progress               | User Active Focus PixCode                                                 | Recovery immediately; Ready/release No more Hide User Window                                    | accepted; Window State Competition |
| BAS-012 | Windows owner hidden to tray                     | After that, antach enest and request a screenshot.                        | Transparent Bootstream; I don't want you to see me, taskbar. Hide to Tray After Screenshot      | accepted; Windows Reciprocal Path  |
| BAS-013 | Linux or visible/minimized owner                 | Requesting intercepts                                                     | Do not start transparent bootstream; Continue existing activity/close Life cycle                | accepted; Platform boundary        |

The representative combination is dominated by "Active Group x Life Cycle Events" and does not match the number of tabs, the type of workspace, `desktop-continuous` / `web-remote-replayable` (a) Make a complete arrangement; The complete scope continues to be certified by the established coordonator education test.
