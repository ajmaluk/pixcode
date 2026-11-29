# Windows App Identity and Transparent Launch

## Status

Current-facts document + implementation spec. Supersedes `docs/open-application-activation-contract.md` (activation is no longer a standalone model-surface capability; its semantics merge into `get_app_state`).

Goal: **delete the `open_application` tool** so that `get_app_state(app_ref={name})` is self-consistent on Windows — it can find an already-running app by name; if not found, launch it first, and when pixels are needed but the window is invisible, make it visible. The tool surface nets minus one, with no new tools or parameters.

Scope statement: this document does not cover Linux (cua currently does not need to support Linux). On the macOS side, `open_application` was removed from the tool surface on 2026-09-11; this round pushes the same contraction to Windows and fills in the launch capability Windows lacks.

---

## 1. Current State (2026-09-14 Real-Device Measurements, Windows 11 26200)

All conclusions are measurements on this machine, not static-reading inferences.

### 1.1 Windows Takes an Independent Code Path

`selectPlatformAxSource` (`src/broker/server/platformAxSource.ts:109`) uses `createAxWinReadOnlySource` (`src/native/win.ts`, 413 lines) in the win32 branch and **does not pass through `nativeAxSource.ts`**. The macOS transparent-launch control flow (`nativeAxSource.ts:1676-1751`) therefore never executes on Windows.

| Capability                                     | macOS                                                                            | Windows                                                          |
| ---------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `captureApp` implementation                    | `nativeAxSource.ts`                                                              | `src/native/win.ts`                                              |
| Transparent background launch                  | Present (`openApplicationInBackgroundAsync`, `ax_macos.mm:8883`)                 | **No export**                                                    |
| Name → canonical identity                      | `resolveApplicationBundleId` (LaunchServices, `macosApplicationResolver.ts:106`) | Only a 5-entry hard-coded table (1.2 below)                      |
| Wait for the AX tree to stabilize after launch | `settleFreshlyLaunchedTree`                                                      | **None**                                                         |
| `window_id` participates in capture            | Yes                                                                              | Yes (`win.ts:313`, and validates the returned window_id matches) |

### 1.2 "Launch by Name" Is Currently Just a Calculator Alias Table

`windowsSystemSurface.ts:34`:

```ts
const WINDOWS_PACKAGED_APP_ALIASES = new Map<string, string>([
  ["calculator", CALC],
  ["windows calculator", CALC],
  ["calc", CALC],
  ["calc.exe", CALC],
  ["calculator", CALC],
]);
```

Names outside the table fall to `openRunner([name])` → `spawn("Notepad")` → ENOENT → `open_application failed: could not launch "Notepad"`. **`{name:"calculator"}` working is not design; the table just happens to contain it.**

### 1.3 `app.name` Is the Window Title, Not the App Name

`BuildAppInfoFromHwnd` (`ax_win.cc:1294`) fills `WindowTitleW(hwnd)` into `name`. Measured `listApplications()`:

```
{"pid":2888, "name":"Untitled - Notepad", "bundle_id":"...\\Notepad.exe", "aumid":null}
{"pid":28932,"name":"◐ agent-cli",        "bundle_id":"...\\WindowsTerminal.exe",      "aumid":null}
{"pid":13036,"name":"agent-cli changelog - agent-cli Docs - Google Chrome", ...}
```

`win.ts:118 windowsNameMatches` is **case-insensitive substring** matching. Three concrete behaviors:

| `app_ref.name` | Result                                  | Reason                                                                                                                |
| -------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `"calculator"` | ✅ Hit                                  | The Calculator window title happens to equal the app name                                                             |
| `"Notepad"`    | ❌ `capture_app: could not be resolved` | The title is `Untitled - Notepad`, which does not contain "Notepad"                                                   |
| `"set up"`     | ⚠️ Silently picks wrong                 | Hits two records at once (see 1.4); `win.ts:188` takes `active` or the first, **without throwing an ambiguity error** |

Substring semantics are themselves dangerous: `{name:"cli"}` would hit the `◐ agent-cli` terminal window.

### 1.4 One UWP App Produces Two Records, Both Cloaked

Measured for Settings:

```
applicationInfo(348) name=settings bundle_id=...\SystemSettings.exe aumid=null
  listWindows(348)     window_id=198526  bounds=[0,1,938,701]
applicationInfo(14556) name=settings bundle_id=...\ApplicationFrameHost.exe aumid=windows.immersivecontrolpanel_...
  listWindows(14556)   window_id=722794  bounds=[88,77,956,711]
applicationInfoByAumid(setting).pid = 14556
```

DWM measurements show both HWNDs are `cloaked=2` (DWM_CLOAKED_SHELL, suspended state), `visible=True`, `iconic=False`.

- `EnumerateUserHwndsForPid` (`ax_win.cc:2223` via `listWindows`) **does not filter cloaked**; `screenCaptureProbeWindows` (`ax_win.cc:2267`) filters. The two calibers disagree.
- `PickPrimaryHwndForPid` (`ax_win.cc:929-952`) takes "the largest-area non-minimized window" — a cloaked window is not iconic and still qualifies. So for a shared host pid, **which identity is reported is decided by the window geometry at that moment**. Measured corroboration: the same pid 14556 reported "calculator" in the previous session and "settings" this session (Calculator had been killed).

### 1.5 The AUMID Channel's "Launch" and "Bind" Are Asymmetric

The comment at `ax_win.cc:2185` says "the broker must still complete final identity binding from HWND properties using `applicationInfoByAumid`". Measurements show this is wrong for packaged **desktop** apps:

```
applicationInfoByAumid(Microsoft.WindowsNotepad_...!App)  => null   (Notepad is running)
applicationInfoByAumid(windows.immersivecontrolpanel_...) => pid 14556  ✅

activateApplicationByAumid(Microsoft.Paint_...!App) => pid 1936
  FOREGROUND_CHANGED = false                       ← cold start did not steal focus
  applicationInfoByAumid(Microsoft.Paint_...!App)  => null
  applicationInfo(1936) => name="Untitled - Paint" bundle_id=...\mspaint.exe
  listWindows(1936)      => [{window_id:1313674, focused:false}]
```

Root cause: `PKEY_AppUserModel_ID` exists only on UWP windows hosted by `ApplicationFrameHost`. The new Notepad/Paint are packaged desktop apps whose windows lack this property.

**Conclusion: binding must be pid-first with AUMID as fallback**; each covers half:

| App form                         | pid returned by activation  | That pid has a visible window     | AUMID binding | Adopt     |
| -------------------------------- | --------------------------- | --------------------------------- | ------------- | --------- |
| packaged desktop (Paint/Notepad) | The app itself              | ✅                                | ❌ null       | **pid**   |
| UWP (Settings/Calculator)        | The real process (e.g. 348) | Window cloaked / non-visual frame | ✅ host pid   | **AUMID** |

### 1.6 Installed-App Registry: `shell:AppsFolder`

Measured 134 entries, with `Name` + `System.AppUserModel.ID` + `System.Link.TargetParsingPath` all present:

```
Calculator aumid=Microsoft.WindowsCalculator_8wekyb3d8bbwe!App target=(none)
Google Chrome aumid=Chrome                target=C:\Program Files\Google\Chrome\Application\chrome.exe
WeChat aumid=D:\Weixin\Weixin.exe target=D:\Weixin\Weixin.exe
CC Switch     aumid=com.ccswitch.desktop  target=...\cc-switch.exe
```

`IsValidAppUserModelId` (`ax_win.cc:821`) requires **exactly one `!`**, so `Chrome` / `com.ccswitch.desktop` / `Microsoft.AutoGenerated.{GUID}` are all rejected by the existing AUMID channel — today only 38/134 are reachable.

Classified by "valid AUMID or `.exe` target":

| Class                                                    | Count | Launch method                  |
| -------------------------------------------------------- | ----- | ------------------------------ |
| Valid AUMID                                              | 38    | `ActivateApplication(AO_NONE)` |
| `.exe` target                                            | 75    | `CreateProcess(target)`        |
| Not launchable (`.url` / `.msc` / `.html` / shell CLSID) | 21    | Reject                         |

**113/134 (84%) are launchable**; the 21 rejected are all document links, management consoles, and shell namespace items — things that should not be launched as apps in the first place.

Enumeration cost (PowerShell COM automation, including two property reads per entry; native is faster): 386 / 281 / 280 ms.

### 1.7 Focus Semantics: the Two Paths Differ, and Win32 Cannot Block It

| Path                                                           | Measured                                                                      | Notes                                                               |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `ActivateApplication(AO_NONE)`                                 | **Does not steal focus** (two independent measurements, including cold start) | Equivalent to macOS `activates=NO`                                  |
| `CreateProcess` / `spawn`                                      | **Steals focus** (`FOREGROUND_CHANGED=true`, new window `focused:true`)       |                                                                     |
| `CreateProcess` + `STARTF_USESHOWWINDOW` + `SW_SHOWNOACTIVATE` | **Still steals focus**                                                        | charmap calls `SetForegroundWindow` itself; nCmdShow is only a hint |
| `ShowWindow(SW_SHOWNOACTIVATE)` un-minimize                    | **Steals focus** (`focused=true`, foreground 32324→25792)                     | Restoring a minimized window cannot avoid the focus transfer        |
| `PreventActivation` / `IsFocusStealPrevented`                  | Honest no-op (`ax_win.cc:3345-3357`, "Windows has no equivalent")             | No usable suppression mechanism                                     |

**Decision: accept that the Win32 branch steals focus.** Stop attempting suppression. The tool description must state this honestly and must not claim "background launch".

### 1.8 Observation Capability Matrix: Measured `get_app_state` Behavior in Four Target States

"Does observation need activation" is not a yes/no question — two of the four states need it, at completely different costs.

| Target state                                              | UIA tree              | Window screenshot       | Needs                        | Focus cost                                    |
| --------------------------------------------------------- | --------------------- | ----------------------- | ---------------------------- | --------------------------------------------- |
| Not running                                               | —                     | —                       | Launch                       | packaged **does not steal**; Win32 **steals** |
| Running, window normal (may be occluded by other windows) | ✅ 229 elements       | ✅ 112,795 B            | **Nothing**                  | —                                             |
| Running, UWP suspended (`cloaked=2`)                      | ❌ **1 element only** | Residual frame 20,478 B | `ActivateApplication(AUMID)` | **Does not steal**                            |
| Running, minimized (`iconic=True`)                        | ✅ Complete           | ❌ `invalid_target`     | Un-minimize                  | **Inevitably steals**                         |

Key measurements:

```
# A window launched in the background that never gained focus — observation fully normal
listWindows → focused:false ; captureApp → 229 elements ; PNG → 112,795 B ; focus untouched throughout

# A suspended UWP woken by AUMID (no focus cost)
before activation: cloaked=2 focused=false elements=1
after activation: cloaked=0 focused=false elements=129   FOREGROUND_STOLEN=false

# Minimized window: tree intact, UIA writes still take effect
after minimize elements=61 (same as before minimize; element refs stable)
setValue(while minimized) = {"ok":true} ; readElement.value = "minimized-uia-write-ok"
```

**Windows.Graphics.Capture therefore does not require the foreground and is unaffected by occlusion** — `ValidateWindowTarget` (`screen_capture_win.cc:267-269`) rejects only `IsIconic || !IsWindowVisible`, with no foreground criterion.

### 1.9 Defect: Minimized Apps Are Completely Unobservable Today

`win.ts:370-377` escalates the screenshot's `invalid_target` into a wholesale throw:

```
capture_app: the verified Windows capture target is unavailable (invalid_target);
re-observe before acting.
```

A minimized app's `get_app_state` thus **fails wholesale**, even though its UIA tree is intact and writable. And the model can never follow that hint through: observing again yields exactly the same result. Today's only escape hatch is `open_application(activate=true)` — `ActivateApplication(pid)` (`ax_win.cc:3228`) contains `if (IsIconic(target)) ShowWindow(target, SW_RESTORE); SetForegroundWindow(target);`.

This spec's fix is neither "degrade" nor "add a tool", but making the observation path **perform the minimal action necessary to complete the requested observation** (2.2): if the tree suffices, do not touch the window; restore it only when the model explicitly wants pixels. This is the same principle as the same path already launching non-running apps.

Note that `ActivateApplication(AUMID)` **cannot** restore a minimized window (measured: after re-activation `iconic` remains True and the screenshot remains `invalid_target`) — it only lifts UWP suspension. The two must be treated separately.

### 1.10 Raw Input Already Carries Its Own Activation

`activateConcreteWindow` (`electronInputHandlers.ts:951-979`) calls `adapter.activateWindow(pid, bundleId, windowId)` before dispatching window-level raw input, atomically completing raise + focus + activate + verify, failing closed with `action_sent=false` on failure.

"Deleting activation would make Windows raw keyboard/mouse unusable" therefore does not hold — **raw input raises the target window to the foreground itself**. Combined with UIA element actions not needing the foreground (1.8 measured `setValue` on a minimized window still `ok:true`), exactly one scenario on the model surface genuinely lacks activation: **needing pixels of a window one cannot see**.

The `activateWindow(pid, expectedCanonicalBundleId, windowId)` chain already exists in full: export at `ax_win.cc:3258` → wrapper at `nodeAutomationAdapter.ts:238` → type at `electronNativeBackendTypes.ts:380`. Missing is only a model-visible tool.

---

## 2. Design

### 2.1 Native Additions (`src/native/ax_win.cc`)

The already-linked `shobjidl.h` / `propsys.h` / `propkey.h` suffice; **this part does not need WinRT** (WinRT is already in the build — `screen_capture_win.cc` uses `Windows.Graphics.Capture`; AppsFolder just does not need it); the `shell:AppsFolder` parsing name is already used in `ApplicationIconPngForPid` (`ax_win.cc:3056`).

```ts
// Installed-app list. Source: shell:AppsFolder, reading PKEY_ItemNameDisplay +
// PKEY_AppUserModel_ID + PKEY_Link_TargetParsingPath.
listInstalledApplications(): {
  name: string;
  aumid: string | null;        // non-null only when it passes IsValidAppUserModelId
  target_path: string | null;  // non-null only when it ends in .exe
}[]

// Launch by identity. Non-empty aumid takes ActivateApplication(AO_NONE) (does not steal focus);
// otherwise CreateProcess(target_path) (steals focus, see 1.7). Returns pid or null.
launchApplicationAsync(aumid: string | null, targetPath: string | null): Promise<number | null>
```

`BuildAppInfoFromHwnd` (`ax_win.cc:1293`) gains `window_id`: the HWND is already in hand; copy the conversion from `BuildWindowFromHwnd` (`ax_win.cc:1328`). Identities reported by `listApplications` / `applicationInfo` then carry "which window this was read from", and `captureApp` no longer needs to independently re-run the area heuristic.

`PickPrimaryHwndForPid` excludes cloaked windows — aligning its caliber with `screenCaptureProbeWindows`. Reason: a cloaked window has no pixels on screen; selecting it as the primary window hands the model a tree it can neither see nor click. `listWindows` retains cloaked windows but adds `cloaked: boolean` to each (callers need to know the window exists but is suspended).

`listApplications` changes to producing **by identity** rather than by pid: when one pid hosts multiple different AUMIDs, it produces multiple records. The risk assessment has been downgraded — the Windows `resolvePid` at `src/native/win.ts:188` takes `active` or the first on multiple hits and **does not throw an ambiguity error**, so duplicate pids are tolerable (the one that throws ambiguity errors is macOS's `nativeAxSource.ts:1374`, not on this path). The 128-record slice is retained.

### 2.2 JS (`src/native/win.ts`)

`resolvePid` → `resolveTarget(appRef): { pid: number; windowId?: number } | null`, with name resolution changed to two layers:

1. **Installed-app name exact match** (case-insensitive, authoritative) → yields `{aumid, target_path}`, then find the live process from it:
   - valid `aumid` → `applicationInfoByAumid(aumid)` → pid + window_id
   - otherwise → match in `listApplications()` by `bundle_id === target_path`
2. **Window-title substring match** (keeping today's semantics, preserving existing uses like `{name:"Notepad"}`)
3. Both layers empty but layer 1 found an installed app → enter launch
4. Layer 2 multiple hits → **throw an ambiguity error listing candidates** (aligning with macOS, replacing today's silent pick-one)

`captureApp`'s preliminary step extends from "launch if no process" to **"make the target observable"**, covering the three abnormal states of 1.8:

```
resolveTarget(appRef)
  ├─ null (no live process)
  │    → listInstalledApplications() exact-matches name
  │        hit → launchApplicationAsync(aumid, target_path)
  │                 → bind: pid has a non-cloaked window ? use pid
  │                        : aumid ? applicationInfoByAumid(aumid)
  │                        : re-resolve among live processes by target_path
  │                 → settleFreshlyLaunchedTree (port of the macOS version, below)
  │        miss → throw, with copy giving only paths that genuinely work
  │
  ├─ hit but the primary window is cloaked (UWP suspended) and an aumid exists
  │    → activateApplicationByAumid(aumid) to wake → re-read
  │      free: measured not to steal focus; the tree grows from 1 element to 129
  │
  └─ hit but the primary window is iconic (minimized)
       ├─ include_screenshot=false (default) → do nothing, return the full tree
       └─ include_screenshot=true         → restore the window (steals focus), then screenshot
```

The last item is the one place this spec leaves "activation" in, and it needs neither a new tool nor a new parameter: **`include_screenshot` is the focus switch**.

`include_screenshot` is an existing model-visible parameter with `default(false)` (`schemas/observation.ts:45`), and the tool description already says "set true only when vision is needed". "The model explicitly wants pixels" therefore already has an expression, and a minimized window **physically** cannot produce pixels without being restored (`ValidateWindowTarget` rejects `IsIconic`, `screen_capture_win.cc:268`). The trigger condition is thus precise and self-consistent:

| Situation                                 | Touch the window? | Focus cost |
| ----------------------------------------- | ----------------- | ---------- |
| Window normal (including fully occluded)  | No                | None       |
| Window iconic, `include_screenshot=false` | No, tree only     | None       |
| Window iconic, `include_screenshot=true`  | Restore           | **Yes**    |
| UWP suspended cloaked                     | AUMID wake        | None       |

That is, **the default path never steals focus**; focus-stealing happens only when the model explicitly says "I want to see the picture" and that picture genuinely cannot be obtained.

This also fixes the 1.9 defect along the way: `invalid_target` no longer throws when the window is iconic — either restoration already succeeded or the pure-tree path of `include_screenshot=false` is taken. Other `invalid_target` / `target_changed` cases (the window genuinely changed or vanished) keep their throwing semantics unchanged; that is identity drift and must fail closed.

The restore action must leave a broker-side log (aligning with the existing `[cua-captureapp-launch]`, adding `[cua-captureapp-restore]`): this is a user-visible desktop change and must be traceable. The model surface gains **no new** output fields — screenshot success itself indicates the window was made visible, and the behavior is written in the tool description.

`settleFreshlyLaunchedTree` must be ported. The root cause from the macOS round (`nativeAxSource.ts:1731`) holds equally on Windows: a just-launched app's AX tree is still growing, and element indices the model recorded in the first cell point at different nodes by the next cell. Measured: the Paint window appears about 3.5s after activation.

The post-launch window-wait budget is **10 seconds** (500ms × 20). The original 3 seconds (following the macOS cadence) is not enough: a 2026-10-26 real-device measurement of PowerPoint (cold start on the day of a KMS reinstall) took **7.8 seconds** from `launchApplicationAsync` returning a pid to the first visible window appearing, and the 3-second budget reported an already-successful launch as a resolution failure, sending the model off to change names by the error copy. The timeout must also have **dedicated copy** and must not fall into the generic "could not be resolved": the error must state truthfully "launched <name> by name (pid X); no window appeared within N seconds; the app may still be starting", and suggest retrying the binding later with the same reference (the name or pid X) — at that moment the process is already on its way up, and retrying after the window appears usually binds. The wording names no specific method (aligning with the mac 2026-09-16 discipline): the call surface may be the SDK's `getApp` or a broker method, so give only parameter-level guidance that genuinely works on both sides. This caliber aligns with the macOS-side design "the launch-completed pid is the identity; a slow window is not a resolution failure" (the LaunchServices pid direct-fetch in `nativeAxSource.ts`).

Launcher pid ≠ GUI pid cases reuse the existing mechanism: take the canonical path via `processExecutablePath(launcherPid)`, then re-resolve among live processes (`electronNativeBackend.ts:1683-1700` already has this logic; move it to win.ts).

`AppsFolder` enumeration results are cached for the Helper's lifetime; **on a name miss, re-enumerate once before judging failure**, so newly installed apps do not require a Helper restart.

### 2.3 Tool Surface: Delete `open_application`

The tool itself disappears; this is not a platform contraction. Deleted with it:

| Deleted object                                          | Location                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool definition (about 183 lines)                       | `src/tools/observation.ts:1038-1220`                                                                                                                                                                                                                                                                                                                                                              |
| Registration / tier / policy / legacy mapping           | `manifest.ts:138`, `tier-table.ts`, `action-policy.ts`, `legacyToolMap.ts:26`                                                                                                                                                                                                                                                                                                                     |
| Input schema                                            | `src/tools/schemas/openApplicationAppArg.ts`, `schemas/index.ts`, `schemas/jsonSchemas.ts`                                                                                                                                                                                                                                                                                                        |
| Broker method and handler                               | The method name in `broker/types.ts`, the two special cases in `broker-client.ts`, the handler in `electronNativeBackend.ts` (688 lines) + helpers serving only it (`resolveAppByPid` / `rollbackFreshApplication` / `discoverFreshApplicationForRollback` / `settleActivatedAppByPid` / `positiveWindowId` / `activateMacFilePanelSurface`, 378 lines total) + the `broker_info` capability flag |
| Windows launch machinery                                | `windowsSystemSurface.ts`'s `openApplication`, the calculator alias table, the whole `openRunner` / `WindowsAumidActivator` suite (173 → 44 lines); with it, `nodeSystemSurface`'s `windowsOpenRunner` / `windowsActivateApplicationByAumid` options and the injection points in `helperMain` / `windowsDevHelperMain`                                                                            |
| Platform contraction mechanism (dead code once emptied) | `src/tools/platform-surface.ts` in full + `tools/index.ts:61-62`, `manifest.ts:241-242`, `computer-use-runtime.ts:111-167`                                                                                                                                                                                                                                                                        |
| Activation contract document                            | `docs/open-application-activation-contract.md` (activation is no longer an independent contract; its semantics merge into `get_app_state`)                                                                                                                                                                                                                                                        |
| `prevent_activation` rejection branch                   | `electronNativeBackend.ts:1386-1389`. It guards the model's explicit activation request, and that request no longer exists; moreover the gate never takes effect on Windows (`IsFocusStealPrevented()` is hard-coded false, `ax_win.cc:3353`), so keeping it is dead code                                                                                                                         |

**One place the spec was wrong, corrected by facts**: `adapter.openApplication` (the adapter layer's launch capability) **must be retained**. `reopenWindowlessApp` (darwin-only) uses it inside `capture_app` to reopen windowless macOS apps — exactly the existing precedent for "the observation path performs the minimal action needed to complete the observation". What is deleted is therefore the **tool** and the **broker method**, not this capability. `NodeSystemSurface.openApplication` accordingly becomes **optional**: macOS implements it, Windows no longer does (Windows launching goes through the native `launchApplicationAsync`, the whole path inside `captureApp` in `src/native/win.ts`, not through the system surface), and `nodeAutomationAdapter` exposes it conditionally on whether the system surface has the capability. `settleApplicationWindow` and `hasOnscreenWindow` are likewise retained — they have callers outside the handler.

**Activation is no longer a capability but the minimal action `get_app_state` performs to complete an observation.** Splitting "activation" apart, the three things each return to their place:

| Capability                              | Owner                                                                | Focus cost                                                  |
| --------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| Wake a suspended UWP                    | Automatically inside `get_app_state` (2.2)                           | **None**                                                    |
| Raise to foreground (for raw input)     | Raw input does it itself at dispatch (1.10 `activateConcreteWindow`) | Yes, but it is raw input's existing semantics to begin with |
| Restore a minimized window (for pixels) | `get_app_state` + `include_screenshot=true` (2.2)                    | Yes, explicitly triggered by the model                      |

None of the three needs an independent tool. A narrow `activate_window` tool was considered and rejected: it would have exactly one use scenario (pixels of an invisible window), and that scenario is `get_app_state`'s own responsibility to begin with; an extra tool does not reduce what the model must understand, it merely renames `open_application`.

`file-url-window-verification` (`src/lib/`) loses its callers together with the `urls` parameter (referenced only by `electronNativeBackend.ts:63` and `observation.ts:63`) and is deleted with it.

### 2.4 Model-Surface Contract Changes

`app_ref.name`'s semantics extend from "window-title substring" to "installed-app display name (exact) or window title (substring)"; the description needs rewriting.

`window_id`'s description **stays untouched** (it currently says macOS save-panel only, do not guess placeholder values such as 1) — window resolution stays entirely inside the broker, and the model neither needs nor should provide it for Windows observation.

`get_app_state`'s description must state three things truthfully: a non-running target will be launched (packaged launches in the background; others take foreground focus); a suspended target will be woken (no focus cost); a minimized target with `include_screenshot=true` **will have its window restored and thereby take focus**, so keep the default `include_screenshot=false` when the tree suffices, to avoid disturbing the user.

The tool count goes from 15 to 14 (`open_application` out, nothing added). Both comments in `manifest.ts`, "canonical 15-tool surface" and "Source: `tool_manifest.py`, verbatim", must change — this is an intentional fork from the upstream Python manifest, and leaving the comments unchanged would be a falsehood. `APP_ASSOCIATION_MODE_BY_TOOL` deletes its entry in sync (the drift gate will force this step).

The tool surface therefore has **nothing new for the model to learn**: `get_app_state`'s parameters are unchanged; its behavior becomes "perform the minimal action necessary to give you what you asked for".

---

## 3. Test Plan (Tests First)

New:

- `test/native/windows-installed-app-resolution.test.ts` — AppID three-shape classification, `.url`/`.msc` rejected, name exact match takes precedence over title substring, one re-enumeration after a miss.
- `test/native/windows-transparent-launch.test.ts` — the full not-running→launch→bind→settle chain; packaged binds by pid, UWP falls back to AUMID (pinning both rows of the 1.5 table); launcher pid ≠ GUI pid re-resolution.
- `test/native/windows-name-ambiguity.test.ts` — title-substring multiple hits throw an ambiguity error listing candidates (replacing silent pick-one).
- `test/native/windows-observability-states.test.ts` — pinning the 1.8 four-state matrix row by row: a normal window (including fully occluded) yields tree and pixels with no activation at all; cloaked → re-read after AUMID wake; iconic + `include_screenshot=false` → tree only, **window untouched**; iconic + `include_screenshot=true` → screenshot succeeds after restore; when the window genuinely vanishes/drifts, `invalid_target` / `target_changed` **still throw**.
- Cloaked: `PickPrimaryHwndForPid` does not select cloaked; `listWindows` still reports it but with `cloaked:true`.
- The launch path must reject uninstallers (name or target path containing `uninstall` / `uninstall`).

Rewritten / deleted (about 3,200 lines):

| File                                                                                                        | Lines | Disposition                                                                                                         |
| ----------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------- |
| `test/windows-open-application-identity.test.ts`                                                            | 771   | Delete; identity-semantics assertions move into the new transparent-launch suite                                    |
| `test/open-application-new-instance.test.ts`                                                                | 584   | Delete (`new_instance` disappears with the tool)                                                                    |
| `test/open-application-identity-conjunction.test.ts`                                                        | 474   | Delete                                                                                                              |
| `test/open-application-args.test.ts`                                                                        | 423   | Delete                                                                                                              |
| `test/open-application-error-taxonomy.test.ts`                                                              | 268   | Delete; error-taxonomy assertions move into `get_app_state`                                                         |
| `test/broker/windowsSystemSurface.test.ts`                                                                  | 201   | Slim (remove openApplication and the alias table)                                                                   |
| `test/get-app-state-transparent-launch.test.ts`                                                             | 205   | Expand: add the Windows branch                                                                                      |
| `test/native/windows-app-ref-resolution.test.ts`                                                            | 278   | Rewrite `resolveTarget`                                                                                             |
| `test/tool-platform-surface.test.ts`                                                                        | 47    | Delete (`open_application` is the sole entry; the mechanism becomes dead code with it)                              |
| `test/resolve-opened-app-active-settle.test.ts`                                                             | 237   | Delete (`settleActivatedAppByPid` is deleted with it; native activation carries its own foreground-validation loop) |
| `test/manifest.test.ts` / `tier-table` / `schemas-*` / `skill-tool-signatures` / `tool-return-shape.parity` | —     | Sync tool counts and signatures (15 → 14)                                                                           |

E2E: `docs/cua-act-verify-windows-scenarios.md` needs a "cold-start and observe by Chinese app name" case (today `{name:"Notepad"}` necessarily fails).

---

## 4. Phases

| Phase | Content                                                                                          | Independently verifiable                                 |
| ----- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| A     | Native: `listInstalledApplications` + `launchApplicationAsync` + `window_id` + cloaked caliber   | ✅ Purely additive exports; no existing behavior changed |
| B     | `win.ts`: `resolveTarget` + transparent launch + iconic restore + settle + ambiguity throw       | ✅ `get_app_state({name})` end to end                    |
| C     | Delete the whole `open_application` surface + platform contraction mechanism + contract document | ✅ Net deletion                                          |

C depends on B (replacement capability first, then delete the old tool); B depends on A. The iconic restore in B contains no new native code — both `activateWindow` / `activateApplication` already exist and both contain `IsIconic → SW_RESTORE` (`ax_win.cc:3300` / `3228`).

---

## 5. Unverified Items and Risks

- Win32 launch focus-stealing has been measured only on charmap (n=1). Apps differ in how much they respect nCmdShow; some may genuinely not steal focus. **This does not change the design** (we have accepted focus-stealing); it affects only copy rigor.
- `launchApplicationAsync` is not designed for `.exe` targets with arguments (AppsFolder's `TargetParsingPath` contains no shortcut arguments). Apps launched with arguments may behave differently.
- The 134 entries of `listInstalledApplications` include uninstallers (e.g. an uninstall entry for Weixin). Exact-name matching mitigates, but if the model truly passes that name, the uninstaller will execute. **The resolution layer must explicitly reject**: launching is disallowed when the name or target path hits `uninstall` / `uninstall`. This is the design's only new danger surface and must have tests.
- AppsFolder enumeration cost on machines with very many apps is unmeasured (this machine: 134 entries / 280ms).
- After producing `listApplications` by identity, the 128-record slice may fill more easily.
- `setValue` taking effect on a minimized window is measured, but the foreground genuinely changed in that same round (minimizing itself hands the foreground to the next window, and whether `setValue` additionally stole focus cannot be separated from this n=1 measurement). This does not affect the 2.2 design, but "operating a minimized app is completely side-effect-free" must not be written into model-surface copy.
- ~~The end-to-end "restore minimized → screenshot succeeds" triggered by `include_screenshot=true` had no real-device verification~~ — Phase B filled it in: after minimizing charmap, `screenshot=false` returned 27 elements with the window staying minimized and focus unmoved; `screenshot=true` restored the window and returned a 38,140B screenshot (focus stolen, accepted).
- The restore-window side effect has no independent output field on the model surface, only the indirect signal of screenshot success + broker logs. This is a deliberate trade-off to avoid expanding the tool surface; if the model is later found to misjudge the user's desktop state because of it, reconsider adding a field to the observation payload.
- **Known asymmetry (a Phase B implementation choice)**: the "installed display name" layer needs one asynchronous enumeration and participates only in `captureApp`; `list_windows` / `application_info` still have only the window-title substring layer. Thus `list_windows({name:"Notepad"})` still cannot resolve, while `get_app_state({name:"Notepad"})` can. There is no regression (the old implementation could do neither), but the calibers are uneven — leveling them requires making `AxReadOnlySource.listWindows` asynchronous, a broker-wide contract change across platforms, out of this spec's scope.
- **`cloaked` / `minimized` do not reach the model surface**: they are native facts not carried when `adaptSnapshot` maps to the broker's `AxRawWindow`. The model therefore cannot tell from `list_windows` that a window "exists but has no pixels". Filling this in requires touching `AxRawWindow` (a cross-platform contract); not done this phase.
- Under an old addon (not reporting `window_id`), the window-state check is skipped wholesale: when `makeObservable` cannot get a `window_id` it does not guess, leaving window selection to the native `PickPrimaryHwndForPid` (more reliable than `listWindows`' EnumWindows z-order first — the latter is precisely the source of the 136x39 shell auxiliary-window problem in its comment). The cost is that on such addons neither the cloaked nor the minimized remedy takes effect, which is the additive ABI's existing degradation semantics.

- **The eval harness was not updated with this deletion (follow-up work)**: 16 files under `evals/pixcode-gui-eval/src/evaluators/` reference `open_application` about 104 times, with `cua-open-application-tasks.mjs` and `pixcode-agent-open-application-tasks.mjs` written entirely for it. The cross-repo drift mirror (`evals/pixcode-gui-eval/tool-manifest.json`) is synced, `zge validate --all --definition-only` still passes 37 / fails 0, and the CI-visible gate is green; breakage would appear only on the macOS real-device lane. **These cases were already invalid before this deletion**: they are gated by `process.platform !== "darwin"` to run only on macOS, while the mac surface excluded `open_application` as early as 2026-09-11. Cleaning it up needs a macOS real device and cannot be verified on Windows — blind-editing a harness that cannot run is worse than leaving it.
- `test/macos-background-application-open.test.ts` is **trimmed** rather than deleted: 15 cases drive the deleted broker method, and another 3 drive `adapter.openApplication` directly (completion-backed ABI coverage of the retained capability); the latter stay.
- SKILL.md's 14KB cap (the resident preload budget) is nearly full: after adding two Windows focus exceptions it is 14,322 / 14,336. One old sentence duplicating the new paragraph was compressed to make room. Measure size before adding anything to SKILL next time. (2026-09-16 update: after rebasing to `dbae0665`, upstream compressed some itself; now 14,275 / 14,336, 61 bytes of headroom.)

- **Known limitation, decided not to fix: `list_apps` hides UWP apps behind a shared host entirely.** The cause is `ListApplications` deduplicating by pid (`seenPids.insert(pid)`), while all UWP apps share the one ApplicationFrameHost pid, so only one record emerges, named by the topmost window title in EnumWindows z-order. Measured 2026-09-16: with Calculator and Settings both awake on pid 19076, `list_apps` still had 7 records with the AFH record named Calculator, and **Settings did not exist in list_apps at all**. The same-root phenomenon: `application_info({pid})` on AFH reports the largest-area window's name and AUMID.

  The reason for not fixing is not "small impact" but that **the half that would cause misoperation is already fail-closed**: `{pid:host}` no longer silently returns another app's tree, observation-time wake no longer activates the wrong AUMID, and that error hands the caller the host's window list directly. What remains is purely **incomplete discovery**. The real fix is making the shared host **produce records by window** (each carrying its own `window_id` and AUMID identity) rather than one record by pid, but that changes the external shape of the core `list_apps` method: many tests pin its structure, and the `app_ref.pid` mental model of "one app, one pid" would loosen with it; the benefit (discovery completeness) does not match that risk surface.

  The concrete consequences of leaving it in place are only two, neither causing misoperation: asked "which apps are open now", the model under-reports same-host UWP apps; `application_info({pid})` on AFH reports the wrong app name. **Workarounds**: bind by app name (the main path, usable), or take the `window_id` from that shared-host error.

- **The full failure baseline has never been triaged item by item, so "N = N" can serve only as a regression gate, not as a health proof.** This repo has long had about 50 failures on Windows, summarized as "macOS / PiP contracts necessarily red on Windows". Checking one item by item on 2026-09-16 found `test/windowsDevHelperMain.test.ts > runs the source Windows Helper against the real native addon` is not a platform difference but **the test itself doubly broken and never passing**: first, `fork` lacked `PIXCODE_CUA_DEV_MODE=1` (this source-Helper composition root self-checks peer primitives at the native load point; Windows does not have them yet, so without explicit opt-in it necessarily refuses to start — product behavior correct); second, the startup handshake sends `transport_ready` before `ready`, while it used `once()` requiring the first message to be `ready`. The cost was that the "dev-mode Helper can start against the real addon" signal was always empty. Fixed (the baseline went 52 → 51 with it). **Corollary**: the remaining 51 may still hide real problems; when judging regressions, "new failures = 0" is trustworthy, but do not treat that number as "the rest are all platform differences".
