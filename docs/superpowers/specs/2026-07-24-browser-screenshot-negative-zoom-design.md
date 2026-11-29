# Windows negative zoom with Browner Use screenshot design

Date: 2026-07-24 state: modified and achieved by Windows Electron running time evidence

## 1. Issue and corrected running-time evidence

Windows Development Global Zoom As `-2`(factor `0.826446...`) At the time of the first restoration, fix the Brownser Use screenshot from the base `1500ms` Instead of returning successfully, return timeout `1280 × 720` PNG An internal precision flattening:

- Horizontally repeat cycle as `800px`;
- Repeat cycle vertically as `450px`;
- Vertical Offset `450px` Post sample pixel error `0`;
- The result of the tool contains only one picture, and therefore is not repeated insertion.

Message Track `C:\Users\dev\.pixcode\cli\debug\model-io-sess_5c7bc8b8-f95f-43eb-b075-cf9f59d5278a.jsonl` Shows the model only visiblely once. `tab.screenshot()`. Desktop Main also records:

1. `21:18:14` (b) Visible screenshots of the
2. `21:18:24` Yes. `turnEnded` Formerly sponsored by Browner Runtime.

The end of the wheel is already there. best-effort Behavior, not single. PNG The reason for the internal lay-out.

## 2. Root causes

The logical dimensions of a response video are: `1280 × 720` But the Fit preview is only distributed in the current sidebar `800 × 450` Real company surface. Windows scale, negative zooming with Electron best scenario, no resemblance macOS Retina, that's enough to cover the target. CSS We're going back in.

The first restoration only takes the negative scaling off.

```text
1549 × 871 / layoutScale 1.21 ≈ 1280 × 720
```

Revert as logical and send ready. It only proves the value. CSS/layout The coordinates are correct and cannot be shown to have been covered by the same size by the original compositor master. Main Call after receipt of the wrong ready `Page.captureScreenshot` Chromium will be used `800 × 450` Surface Periodic Filling `1280 × 720` Output.

```text
CSS viewport 1280 × 720
  -> responsive Fit visualScale = 0.625
  -> Windows guest compositor surface = 800 × 450
  -> renderer falsely reports ready only by logical layout
  -> Page.captureScreenshot target = 1280 × 720
  -> 800 × 450 surface is tiled periodically
```

This means that the protocol for the preparation of the screenshot lacks a second dimension: in addition to the logical view, the current one must be carried compositor/preview scale, and select the real available cut-off source accordingly.

The subsequent reality of the Electron probe further confirms:

- `Emulation.setDeviceMetricsOverride(scale: 1 / surfaceScale)` It's still going to level off.
- `dontSetVisibleSize: false` (a) Rejected by gestwidget, which will still be paved;
- `captureBeyondViewport: true` Could not fix the frame, continuous file capture may hang up;
- `deviceScaleFactor` I'm not sure if I'm going to be able to do this, I'm going to have to do it.
- Main Process Direct Execution `guest.capturePage()` Can obtain a non-painted synthesized surface; The four-angle scheme is all correct and no after the high-quality integration to the logical report `800 × 450` cycle.

So the root causes are impossible. CDP Fixes metrics scale. Final programme retained `surfaceScale` Contract, but `surfaceScale < 1` The average view screenshot is read in the normal view.

## 3. Objectives and non-objectives

### 3.1 Objectives

1. Windows Desktop zoom `< 1` And resonant Fit `< 100%` , the screenshot is still output and CSS The size, the quadrant is correct and uncycled. PNG.
2. Keep User Current Fit/Fixed scale preview, sidebar tab, focus, mouse map and access status remains unchanged.
3. macOS Retina, Windows High DPI, Linux, Desktop zoom `>= 1` and non-responsive report continue to repeat the same cross-platform path without writing Platform special sentences.
4. When prepare, capture, recovery fails, do not return or perpetuate images that are known to be potentially flattened.
5. Visible amplifications are shared with end-of-wheel maps; The number of additional end-of-wheel screenshots per se is outside the scope of this change.

### 3.2 Non-targets

- Not detect, trim or reweight damaged tile; The size integration only works on `capturePage()` Returning correctly has synthesized surface.
- Do not prep preview to `100%`, avoid visible beating, tailoring and focus change.
- Do not create a second Browner runtime, a second Guest or a mobile phone end-specific cut-off link.
- Do not modify review team, snapshot, queue, owner/lease or `desktop-continuous` / `web-remote-replayable` Semantics.

## 4. Option selection

Use'ready report CSS ". ".

### 4.1 Renderer ready contract

Surface ready to report the current status except for the full existing identity and logical report:

```ts
interface BrowserViewScreenshotSurfaceReadyPayload {
  // Existing identity and viewport fields
  surfaceScale: number;
}
```

`surfaceScale` The semantic is the current ratio of the preview relative to the logical report:

- responsive Fit/(a) To use a fixed percentage of the renderer's actually applied visual scale;
- Normal mode is `1`;
- It must be limited and greater than `0`;
- Renderer sends two successive versions of animation frame while confirming the stability of guest id, logical view and surface scale.

The term "incorporated" cannot be interpreted as "incorporated". This value is only for logical verification.

### 4.2 Main guest surface capture

`BrowserGuestManager` During holding a surface case:

1. Validates the best information and logical reports of the case;
2. Normal view screenshot `surfaceScale < 1` , call directly in the Main process `guest.capturePage()` Read visible images that have been correctly synthesized by Electron.
3. Use existing host `nativeImage` Quality resize Capability, will PNG Normalize to geologic size;
4. `surfaceScale >= 1`, crip and fullPage Keep moving. CDP (b) The cut-off chart path;
5. Releases after bottom operation, regardless of success, anomaly, cancellation or settlement.

This call should be made to the capital in the main `webContents` Come on, it's not the renderer. `<webview>.capturePage()`; The latter has been triggered in history by V8. FATAL The ban on use is still prohibited. The final path does not change metrics, DPR, media query, DOM Geometry, Tab status or user focus, and no Windows platform branch.

### 4.3 Errors and reinstatements

- Illegal or unstable `surfaceScale`: prepare not ready, eventually go on the existing structured timeout.
- I'm not sure if I'm gonna be able to do this, but I'm not sure if I'm going to be able to do this. CSS Decoding failed: visible request to return to structure `execution_error` If you don't back down, it'll be smooth. CDP Image of Viewport.
- change before capture: terminate the request, not use the old list for the new gest.
- Auto-tail screenshot continues. best-effort Skips the failed picture without prejudice to the normal end of the task.

HF prepare/ready/capture/release Only details. `debug`, the image base 64 or the page body cannot be recorded.

## 5. Time series

```text
Browser screenshot request
  -> main read logical viewport
  -> renderer compose target guest
       -> stable guest id
       -> stable logical viewport 1280 × 720
       -> stable surfaceScale 0.625
       -> ready
  -> main acquire surface lease
  -> verify guest identity
  -> main guest.capturePage() reads the correct 800 × 450 synthesized surface
  -> nativeImage high quality normalized to 1280 × 720 CSS size
  -> release surface lease
  -> return PNG
```

The link does not change guest or the geometry that the user sees.

## 6. No programme was adopted

### Temporary DOM range cut to 100%

Could expand surface, but the same guest is also currently visible preview; Toggles the scroll or sidebar changes, and adds active/inactive Tab two sets of behavior.

### `fromSurface=false` Or just change. `captureBeyondViewport`

Existing Electron quarantine certification has proven that backstage/covered guest may return black maps or wrong dimensions and cannot repair old surface flats.

### Identify and crop/do damage pictures

Could not prove that the first file covers the full view, which would undermine the correlation between the intercept coordinates and the subsequent click coordinates.

### capture-only CDP metrics scale

Windows Electron probe proved `scale`, DPR, page scale, guest zoom and visible size paths cannot allow small surfaces to overwhelm the logical report, where visible size requests are also denied by guest widget. Can not continue to rely on the creation of a mock only CDP Parameters are grouped.

## 7. Testing and acceptance

Strictly press TDD Implementation:

1. Shared/UI: ready payload check and report stable `surfaceScale`; Negative zooming on is still only used for logical reports, no longer representing raster ready.
2. Coordinator: completeness, report, surfaceScale Verification; Illegal, changing and late should not create a case.
3. Manager:`surfaceScale < 1` Normal view screenshot has to be called in `guest.capturePage()` I'm not sure if I'm going to be able to do this. Success, anomalies, cancellations and guest changes are after the bottom operation settle release.
4. Execuator: only normal video screenshot uses injections clip, fullPage And it's still the same with the quality retrace. CDP/CSS Pixels contract.
5. Electron compositor smoke:
   - logical viewport `1280 × 720`;
   - History/ Visible `800 × 450`;
   - Windows scale factor `1.25` With Desktop zoom `-2`;
   - The test must be identified before it's repaired. `800 × 450` (a) Cycle lay;
   - After repair PNG Yes. `1280 × 720`, four-point sentinel is different, with a horizontal/vertical cycle matching rate below the threshold.
6. Product returns: restart dev desktop, at zoom `-2` Lower to open the real model. `example.com` And a graphic screenshot; You have to actually look at the picture. You can't just... `ok=true` and IHDR Size as passed.
7. Implementation `pnpm typecheck` and `pnpm lint`.

## 8. Multi-end and structural boundaries

- Change only occurs in the instant screenshot of Desktop owner renderer and main.
- Web/Cell phone does not create stand-alone mpededbrowser runtime, still through shared-host Reads the photo fact that the desktop has been successfully sustained.
- `workspaceKey = workspaceIdentity?.trim() || workspacePath`,`remoteSessionId` And complete. browser/session/tab Keep going. prepare/ready/release.
- Do not add a new play state, do not write screenshot status into replayable snapshot.
- If the current machine cannot overwrite macOS/Linux, the submission statement must identify the risks of Windows being validated and other platforms to be returned by CI.
