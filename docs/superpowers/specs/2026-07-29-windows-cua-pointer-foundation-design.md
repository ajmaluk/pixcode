# Windows CUA Full pointer and virtual desktop base design

> Date: 2026-07-29 Status: Confirmed Range: Windows local desktop continuous source development link Associated repository: `z-code`,`C:\Users\dev\pixcode-cua`

## Background

Windows CUA Phase 1 has completed the following closed rings in the source code development environment:

- PixCode Local Host starts independent Windows Helper as required;
- Helper uses random named pope and bearer token;
- Official CUA Plugin obtains the broker certificate through Hostness;
- UIA (a) To list applications and windows, observe element trees, and perform supported semantic actions;
- `open_application`, element/coordinate clicks and keyboard input can work in the real machine link in the Notepad;
- Helper Stop, Restart and PixCode The exit will not leave behind an old page that can continue to accept the request.

There are currently 30 MCP Tools, Windows active addon not yet exported `moveTo`,`scrollAt`,`drag`,`mouseDown` and `mouseUp`♪ And so ♪ `mouse_move`,`scroll`,`left_click_drag`,`left_mouse_down` and `left_mouse_up` On Windows still failed. Existing coordinate clicks are also calculated using the main monitor size `SendInput` Absolute coordinates, without covering virtual desktops, negative coordinates and subscreens.

There is also a gap in the cross-platform compact at the tool level: the pointer tool described above, although required in the tool description `app_ref` or `state_image` Fields, but only coordinates were kept when sending requests to broker, and no resolution was obtained `app_ref` Sending together. This way Windows can only execute a global scenario that does not identify the target window `SendInput`, with the existing Front Office Window, PID The design does not match the observation status.

In addition, Windows system history is currently reading an unrealized clipboard as an empty string and writing as an empty string no-op Success; native `screenCaptureStatus()` I'll be there. WGC Reporting on achievement `granted`. These return values make the model misperceptive of "capability not being achieved" as "real operation success" and must restore the syntax of real ability.

## 2. Objectives at this stage

This stage completes the basis of the Windows pointer input without changing MCP Number and name of tools:

1. Let the following five existing tools work in Windows Source Helper:
   - `mouse_move`
   - `scroll`
   - `left_click_drag`
   - `left_mouse_down`
   - `left_mouse_up`
2. Allows existing coordinates to be clicked on and new pointer actions to use Windows virtual desktop coordinates.
3. It's all over the place. `SendInput` Pre-validation target applications remain the only front-office applications; Can not prove when failed.
4. Reservations `left_mouse_down` / `left_mouse_up` , the session holder bound.
5. No part failed, no Helper stopped or no parent process left behind CUA Press the mouse button.
6. Unrealized cut-off and clipboard capabilities must be clearly reported unavailable/unknown, do not return empty values or no-op Success.
7. macOS And Linux continues to repeat its original reality and does not change their native speech.

## 3. Non-targets

This stage does not include:

- Windows Graphics Capture, D3D11, screenshot review or `state_image` (b) Pixels closed;
- UIA MTA worker, UIA Cancel. UIA (a) C. I. D.;
- The real realization of the original clipboard of Windows;
- Product installation packages, SEA, pre-edited addon, signed, SmartScreen, automatically updated;
- SSH, WSLDocker, remote workspace, cell phone `/remote` Or replayable links;
- Add Windows-specific MCP Toolname or input channel bypassing broker;
- Modify macOS Helper, Linux AT-SPI Or is there a 30-tool climate.

## 4. Option selection

### Scheme A: Add Windows-specific tools to the tool layer

For example, add `windows_scroll`,`windows_drag` , and this is done by the tool layer directly calling Windows.

Do not use. It re-introduces platform fork and tool syllable conflicts and bypasses existing broker delivery-state, session holder and life cycle constraints.

### Option B: Only five export for addon

Keep tool layer and broker unchanged, only achieved `moveTo`,`scrollAt`,`drag`,`mouseDown`, `mouseUp`.

Do not use. The current tool layer is not dissected `app_ref` To broker; A separate native export only turns an original unviable request into a global input that cannot verify the identity of the target.

### Option C: End-to-end neutralisation of existing platforms

Introduction of the programme:

- The tool layer retains coordinates and resolves `app_ref`;
- Broker, we're asking for a strict front office for Windows' global pointer. PID (b) Doors are prohibited;
- Node adapter continues through optional native ABI (a) Exposure;
- Windows addon, five of them. ABI and virtual desktop coordinates;
- Helper Lifecycle is responsible for release upon termination. CUA (a) The state of the input held;
- For unrealized system capacity read clear

It doesn't change. MCP No, it's not. Agent Sensory Windows exceptions.

## 5. Operational links

```text
MCP pointer tool
  |
  | resolve target -> screen point + app_ref
  | reject missing/mismatched scope
  v
official pixcode-cua plugin
  |
  | broker action RPC
  | { point/start/end, app_ref, session_key, ... }
  v
Windows Computer Use Helper broker
  |
  | resolve live app identity
  | verify exactly one frontmost app and expected pid
  | verify no-focus policy + holder state
  v
NodeAutomationAdapter
  |
  | existing optional native ABI
  v
ax_native.node
  |
  | virtual desktop mapping
  | SendInput move / wheel / drag / down / up
  | guaranteed release on partial failure or terminal shutdown
  v
interactive Windows desktop
```

The following links are prohibited:

```text
tool -> Windows API
renderer -> native addon
remote Host -> local Windows Helper
missing app scope -> unchecked global SendInput
failed drag -> mouse button remains down
```

## 6. Tool-level domain compacts

### 6.1 Single-point operation

`mouse_move`,`scroll` and `left_mouse_down` After the resolution of the target, you must also get:

```text
ResolvedPointerTarget {
  point
  appRef
}
```

Visible Top `app_ref` It covers the targets. `app_ref`, but the overwrite value is still given live resolution by broker. Requests must not be sent only `point`.

Windows requests must fail before any native input if access source is available but unable to access the decryptionable application field. It can't be because pid-scoped ABI Does not exist and returns unbridled global input in silence.

### 6.2 Drag

`left_click_drag` The starting point and the end point must be analysed separately:

```text
from_target -> { startPoint, startAppRef }
to          -> { endPoint, endAppRef }
```

Rules:

- Visible Top `app_ref` Where it exists, it binds both ends together;
- Otherwise, both ends must be able to decipher the same application identity.
- The two ends are clearly different. PID/identity , before the broker calls;
- (b) Do not perform drag if the same application cannot be proved;
- No "Current front-office application" is allowed to guess the missing end.

### 6.3 Clean-up operations

`left_mouse_up` Arbitrary targets are still not accepted. It only releases the same. MCP Session successfully sent or possibly successfully sent `left_mouse_down`. It's a security clean-up, not a recalibration of the application; Even if the user is down/up The window has to be released. CUA Press the button yourself.

## Broker, front desk door block.

Windows, no. macOS `CGEventPostToPid` The ability to equalize prices, `SendInput` Always works on the current interactive desktop. Therefore:

1. From `app_ref` Parsing the only live PID;
2. Re-list the list immediately before the native distribution;
3. Just one. `active=true` Apply and PID It's the target. PID only when movement is allowed;
4. 0 or more active applications, exit of target, identity difference or front desk PID Fail closed;
5. Errors require the target to be reactivated and re-observed, not automatically activated and not automatically re-played;
6. `mouse_up` It's the only pointer that doesn't enforce the front door, because it's only responsible for releasing the registered. CUA holder.

Door disabled to validate logic from the front desk of the existing raw click and to use the error message from click-specific Extension to Universal Method. macOS/Linux It's... pid-scoped Or have a global path to keep the status quo.

```text
SCOPED
  |
  | resolve live identity
  v
FRONTMOST_CHECK
  | expected pid == unique active pid
  |------------------------------ no -> REFUSED (no input sent)
  v yes
NATIVE_DISPATCH
  |------------------------------ transport lost after send -> possibly_sent
  v
DONE
```

## Windows native input contract

### 8.1 Virtual desktop coordinates

All absolute mouse input for unified reading:

- `SM_XVIRTUALSCREEN`
- `SM_YVIRTUALSCREEN`
- `SM_CXVIRTUALSCREEN`
- `SM_CYVIRTUALSCREEN`

Converts to the virtual top left corner of the desktop as origin:

```text
normalizedX = (x - virtualLeft) * 65535 / (virtualWidth  - 1)
normalizedY = (y - virtualTop)  * 65535 / (virtualHeight - 1)
```

Requests:

- Rejects non-limited coordinates and invalid virtual desktop sizes;
- Input points can be negative;
- A point beyond virtual desktops, not silent clamp;
- Absolute movement must be set at the same time `MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK`;
- Existing `clickAtPoint` \_Other Organiser move/drag (a) Sharing the same conversion function;
- Do not use the main screen fallback constant to forge success.

### 8.2 Indices

Windows addon complete optional ABI:

```text
moveTo(x, y)
scrollAt(x, y, amount, direction)
drag(fromX, fromY, toX, toY, button)
mouseDown(button)
mouseUp(button)
```

Conduct:

- `moveTo`: an absolute virtual desktop move;
- `scrollAt`: Move first to the target point and then send both vertically and horizontally to the wheel;
- `amount=0`: Legal no-op, does not produce a wheel event;
- `drag` Move to the starting point, lower to a limited number of plugs to the end point, release;
- `mouseDown` / `mouseUp`: Only declared buttons are supported; The current tool surface is exposed only left;
- Any `SendInput` Part of the writing is considered a failure;
- Drag any failure after down must best-effort Reproduction;
- The modifiers. down/up Continue with broker `withSyntheticModifiers` Management.

### 8.3 State of input and cessation

Windows addon maintains the synthetic input status held by this Helper process. The minimum requirement is a tracking mouse button; Existing `keyDownGlobal` / `keyUpGlobal` The state of the key generated is also included in the same end-of-entry.

```text
IDLE
  |
  | mouseDown succeeds
  v
HELD
  | mouseUp succeeds ----------------------> IDLE
  |
  | drag/input failure/helper stop/parent gone
  v
RELEASING
  | best-effort synthetic up for owned inputs
  v
TERMINAL
```

Binding:

- First closes the new broker admission and then calls the native input clean-up;
- Cleanup only releases Helper registered input and does not use any user physics buttons as CUA (a) Status;
- After rejecting new hold/down;
- The clean-up failed to record the dissensitization diagnosis, and Helper cannot report clean shutdown;
- Not at this stage. UIA Call migration to worker to avoid mixing the two separate milestones.

## 9. Authenticity of screenshot and clipboard capabilities

Yes. WGC and before the primary clipboard is realized:

- Windows `screenCaptureStatus()` Back `unknown` No return. `granted`;
- `captureScreenPng` / `captureWindowPng` Continue to return untried, and the final tool has clearly failed to call;
- `get_app_state(include_screenshot=true)` You can go back. UIA-only State, provided that it is not shown;
- `read_clipboard` Reverts explicitly an unviable error without an empty string representing the real empty clipboard;
- `write_clipboard` explicitly returns unviable error, cannot no-op (a) Success in return;
- No more PowerShell, `System.Drawing`, BitBlt or external command fallback.

This stage is limited to a statement of repair capacity, which does not materialize with Windows cripboard or WGC.

## 10. Errors and retesting syntax

| scene                                      | Result                                                    |
| ------------------------------------------ | --------------------------------------------------------- |
| Missing native pointer ABI                 | `not_authorized`                                          |
| target missing application field           | Before action failed                                      |
| Drag with different/unknown identities     | Before action failed                                      |
| The target is not the only front desk. PID | `element_unavailable`, reactivating and observing.        |
| Coordinates are not on virtual desktop     | `invalid_request` or stable mission error; No input       |
| `SendInput` returns 0/ Part Write          | `permission_denied`                                       |
| Failed to down later Drag                  | Backup up, backup failed.                                 |
| Break after action write                   | Reservations `possibly_sent`, do not replay automatically |
| Helper terminal stop                       | Freeze admission, release registered input, close page    |
| WGC/clipboard Not achieved                 | Unable to return false success.                           |

## 11. Test strategy

Achieving compliance TDD, write the failed test first.

### 11.1 TypeScript module testing

- Every pinter tool has been analyzed. `app_ref` To broker;
- Visible Top `app_ref` Override target scope;
- (b) Drag and application pass, cross-application rejection, lack of identity;
- Windows broker. Yeah. move/scroll/drag/down Execute the only front desk PID (b) Doors are prohibited;
- Windows `mouse_up` Press session holder only to clean and not request the front desk PID;
- native ABI Missing maintains `not_authorized`;
- clipboard read/write No more empty values/no-op Success;
- No more misreporting;
- macOS/Linux There's no change between the handler behavior and the test.

### 11.2 Native Source/Blank Tests

- Export five points ABI;
- Use the virtual desktop formula `SM_*VIRTUALSCREEN` and `MOUSEEVENTF_VIRTUALDESK`;
- Negative coordinates, boundaries, hyperboundary, zero dimensions covered by pure function tests;
- Scroll four directions and amount = 0;
- (b) Regular, partial and unsuccessful release;
- Only released;
- Non-interactive session and technical match continued failed.

### 11.3 Windows Real Machine Tests

Use local interactive desktops without startup or attachment SSH/WSL/Docker/remote:

1. Build from Source `ax_native.node` and `dist/windows-helper.js`;
2. Start source desktop and official CUA plugin;
3. Validation in a clear front desk test window down/up;
4. Replaying old scoped requests after cutting to another front desk application, must be refused and not move/roll/press;
5. Stopping after down Helper, confirming that the mouse has not been pressed;
6. (a) Verifying the absolute position when having a sub-screen with negative coordinates; If the current machine does not have to expand, preserve the automated formula test and make it clear that the real thing is to be filled;
7. Confirmed None Helper/plugin-host/pipe Orphans.

Not dependent provider/model (a) Complete the milestone; Model-driven acceptance as additional evidence when available in provider cannot replace direct official-plugin True validation.

## 12. Compulsory authentication

`pixcode-cua`:

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm rebuild:native
pnpm build
```

`z-code`:

```powershell
pnpm typecheck
pnpm lint
pnpm exec vitest run packages/services/test/cua
pnpm test:unit:affected
```

If `pnpm test:unit:affected` There's still a problem. CUA The unrelated known Windows base position, which must be complete, failed, and contrasted with the clean base; Don't put the focused green on the full pass.

## 13. Follow-up milestones

Following the completion of this phase, the following sequence will continue and the whole remains the same: Helper/broker Structure:

1. UIA MTA (b) Worker, deathline, lifting of the isolation from the card;
2. Windows Graphics Capture, window/screenshot revision,`state_image` Coordinates;
3. Primary clipboard;
4. Chinese, emoji, combination keys, mix DPI and multi-screen matrix;
5. Product closed rings: SEA/Pre-edited addon/Signature/installation/updating.

Until these follow-up items are verified, Windows cannot be declared CUA Complete product release status achieved.
