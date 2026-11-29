# Windows CUA Top Operating Tip Design

> ** Partially replaced (2026-09-14)**: Trigger decision** in this paper** and **10 seconds security timer** have been changed in two places. The trigger isn't "every official." CUA Tools `tool-started`"——node_repl + SDK Reconstructed action level Tool call no longer exists and is now judged by cell `computerUse`, the anchor is the lead statement `setupComputerUseRuntime`); The security timer then relaxes from 10 seconds to 30 seconds and retreats to the bottom of the pocket, and the main thing that is hidden is the turn final e.g. clearance path. Window form, file, location, click penetration, `host source + cuaTurnKey` The synonyms of aggregation and multi-windows remain unchanged. See `docs/cua/2026-09-14-windows-cua-indicator-repair-spec.md`.

## Background and objectives

Windows Users in PixCode When observing or operating the desktop through the Computer Use, you can only judge whether or not the session toolbar and the results of the operation are still being implemented. PixCode The window is blocked by other applications, the information is invisible, and the user cannot continuously confirm whether the current machine is still being used Agent Operation.

This function displays a light, non-focused, click-penetrating hint at the top of the Windows desktop:

> PixCode Operating computers

A hint appears when the official Computer Use tool is actually started for the first time from a turn, and disappears when the turn ends or the chain of control is abnormally terminated. It does not provide a pause, stop or take over button; These controls are not within the scope of the present exercise.

## Design trade-offs

- Active press `session_id + turn_id` Maintenance: the first Computer Use tool to call the trigger trigger hint for the new turn; End old turn when new turn replaces old turn; `end_turn`, pipe/socket Closes, dissose will all end active turn.
- The hint is carried by a stand-alone desktop float window, without relying on the React tree of the main window.
- Picture-in-Picture Only macOS, not as the basis for Windows realization; Visibility silence. CUA Tool trigger level.

## Scope

### Organisation

- Windows desktop-local Computer Use.
- Directly initiated by desktop window, or by mobile phone `/remote` Reuse the same desktop-local Host initiated this machine Computer Use.
- Non-interactive operational tips for the top of the current monitor.
- Chinese/English text, bright and dark themes, DPI, multiple monitors and reduced-motion.
- Turn, failed, stopped, session closed, runtime restart, host exit and application exit terminal.

### \_Other Organiser

- macOS PiP or backstage mode.
- Linux top tip.
- Web/Cell phone-side self-rendering tips.
- Interactive buttons such as pauses, stops, manual takeovers.
- Real-time images, step lists, target window titles or per-action The case.
- Modify `pixcode-cua` broker/native wire protocol.

## Design principles

1. **CLI Provides an authoritative life cycle, and Host has a desktop projection.** CLI Send a streamlined temporary by-pass notification from the runtime original event; Host maintains active turn, Main only consumes the projection status reported by Host and manages raw windows, not from the toolcard or Renderer DOM Guess.
2. **tool level trigger + display. ** Every time it's real CUA Tools `tool-started` All re-trigger the hint and extend the visible deadline by 10 seconds; Do not duplicate the original window while the same tool is called. No follow-up. CUA when the tool is activated, the hint is maintained for up to 10 seconds after the last tool triggers.
3. ** Real CUA Tool trigger. ** Normal Agent Turn and Normal MCP Tools do not show hints.
4. **fail closed to hidden.** Host/runtime The corresponding active record must be removed when the life cycle is interrupted and no permanent float must be left.
5. ** Not into the screenshot. ** Float must be enabled to avoid exposure CUA The screenshot is fed again to the model.
6. ** The full process is underlined. ** The new code only generates and judges official `computer-use` Canonical education, no new `computer_use` Named link.
7. ** Not dependent on the dialogue projection subscription.** CUA Life cycle notifications should not be subject to old `session/event` It's... `deliveryKind` Or whether the v4 conversion subscription has any effect, does not allow access to snapshot, replay, conversion rame or protracted event stream.

## Status and time series

### Authority Keys

Host uses the following keys to isolate one active event at a time CUA turn:

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
cuaTurnKey   = workspaceKey + NUL + sessionId + NUL + turnId
```

Divide `session-closed` Outside, life cycle notifications carry runtime raw `turnId`; of which `tool-started` Allow compatibility missing `turnId` \_Other Organiser This time tracker uses the session recently received `turn-started` turnId; Both are missing without a activated hint to avoid spreading the unknown source state to other sessions.

Tracker also maintains the single tone of the session `sequenceNumber` Watermark, processed `eventId` And there's a retired turn. Less than the late events, repeat events, all turn follow-up events that have been replaced by new turn or have been Teminal are ignored, avoiding old turn-backs or restarting the hint after the end. runtime/workspace Clears these temporary indexes at the same time. Bypass notification is the only protocol source for tracker, not the old one. `session/event` . The independent serial number is mixed.

### Event stream

```text
CLI runtime              CLI protocol sideband       Host tracker           Desktop Main       Overlay
    | turn_started              |                         |                       |                 |
    |-------------------------->| computer-use/           |                       |                 |
    |                           | operation-event         |                       |                 |
    |                           |------------------------>| remember turn         |                 |
    |                           |                         |                       |                 |
    | tool_call_scheduled       |                         |                       |                 |
    |-------------------------->|------------------------>| remember id/name      |                 |
    | tool_call_started         |                         |                       |                 |
    |-------------------------->|------------------------>| each CUA tool        |                 |
    |                           |                         |-- active(turnKey) --->| add key         |
    |                           |                         |                       |-- show -------->|
    | ... more CUA tools ...    |------------------------>| refresh deadline      | extend 10s      |
    | turn_complete/error       |                         |                       |                 |
    |-------------------------->|------------------------>|-- inactive(turnKey) ->| remove key      |
    |                           |                         |                       |-- hide -------->|

v4 conversation frame -----------------------------------------------> Renderer (existing link, does not participate in prompt state)
Old session/event (does not exist without deliveryKind)--------------------------X Host tracker
```

### Trigger Rules

`tool-scheduled` For creating `toolCallId -> toolName` Maps;`tool-started` to activate or refresh the hint. Because of the runtime started payload `toolName` is the optional field, Tracker first reads started with the name of the belt, then retreats from the scheduled map. CLI Sends only a toolname and call identifier, and does not send tool input, tool result, model text or screenshot content.

Scope of identification:

- Accept official `mcp__computer-use__*` And with a special plugin namespace `computer-use` Tool name;
- Interception, reading application status, clicking, rolling, drag, keyboard, input, open application, etc. are activated;
- `wait` and `request_access` Not activated because they do not represent a desktop being observed or operated;
- `stop_computer_control` Do not activate, and at it `tool-started` Clear the session active immediately upon arrival CUA turn.

### Closing rule

Remove the corresponding active key from the following event:

- `turn-completed`
- `turn-failed`
- `session-closed`
- `stop_computer_control` started
- Last CUA `tool-started` And then, 10 seconds, nothing new. CUA Tool Trigger
- workspace runtime restart/dispose
- Host process exit
- PixCode app quit

CLI Not Single `tool_call_result|tool_call_error` Send a bypass notice. Tool results do not actively hide tips; \_Other Organiser CUA `tool-started` 10 seconds after the timer closes, follow-up. CUA The tool is re-calculated. This would neither scintillate between successive tools nor be permanently left behind by failure of the tool or loss of the final notification.

Main Press `host source + cuaTurnKey` Maintain the assembly and last time for each active key CUA The 10 seconds deadline for the tool to trigger. The collection is shown as long as it is not empty; Last or timer clears the last key before hiding, thus covering multiple windows and parallel sessions.

CLI By-laws and Reporter. best-effort Desktop projection by-pass. Notification of construction, Host MessagePort Close competition or report abnormalities only for recording `warn`, may not interrupt v4 conversion period, notice of general agreement or CUA Tool implementation.

## Component boundary

### App ↔ Agent:`computer-use/operation-event`

Yes. `packages/shared/src/pixcode-protocol/index.ts` Add a strictly verified one-way notification, method fixed to `computer-use/operation-event`.`computer-use` and `operation-event` Use all underlineds. Payload is a coalition of the following:

```ts
type PixCodeComputerUseOperationEvent =
  | {
      kind: "turn-started" | "turn-completed" | "turn-failed";
      eventId: string;
      sequenceNumber: number;
      sessionId: string;
      turnId: string;
      timestamp: number;
    }
  | {
      kind: "tool-scheduled";
      eventId: string;
      sequenceNumber: number;
      sessionId: string;
      turnId: string;
      timestamp: number;
      toolCallId: string;
      toolName: string;
    }
  | {
      kind: "tool-started";
      eventId: string;
      sequenceNumber: number;
      sessionId: string;
      turnId?: string;
      timestamp: number;
      toolCallId: string;
      toolName?: string;
    }
  | {
      kind: "session-closed";
      eventId: string;
      sequenceNumber: number;
      sessionId: string;
      timestamp: number;
    };
```

CLI In runtime `onSessionEvent` Entry, anything. `record.deliveryKind` Before judgment, put `TurnStarted`,`ToolCallScheduled`,`ToolCallStarted`,`TurnComplete`,`TurnError` and `SessionEnded` Map to the above-mentioned notification. Notification retains runtime original `eventId` and `sequenceNumber`, allows a gap in serial numbers but must be demixed; Not normal steaming, taol progress/result or send a notification of the content of the model.

This notification only follows the already existing App Agent stdio connects to send. It doesn't create new ones. Agent Runtime, do not write events store, do not enter v4 topic, snapshot, replayable or remote replay business status. Old Agent Windows hints remain hidden when this notification is not supported and cannot be returned Renderer/DOM Guess.

### Services:`CuaOperationTurnTracker`

Duties:

- Consumption passed. `pixcodeComputerUseOperationEventSchema` Interim life cycle notification for validation;
- Maintain current turn, tool name and action CUA turn;
- Only call reporter when inactivated active or inactive;
- workspace/runtime Clean up all relevant states while dispose;
- Life cycle notifications only go. `debug` Log. Status jumps to go. `info`.

It does not depend on UI, Electron or specific Helper.

`PixCodeAgentService.wireClient` Verify `computer-use/operation-event` Then go straight to tracker. Existing `session/event` Still serving the consumer of the old agreement, but no longer acting CUA tracker input, avoid raw `sequenceNumber` Projection with protocol `seq` The two serial numbers cover each other.

### Host Main Message

Add a strict one-way message for schema:

```ts
type HostCuaOperationStateResponse = {
  type: "cua-operation-state";
  active: boolean;
  sessionId: string;
  turnId: string;
  workspacePath: string;
  workspaceIdentity?: string;
};
```

Only `serviceAuthorityMode="desktop-local"` . The Host assembly reporter. Remote workspace Host, server and normal Web do not send the message. Cell phone. `/remote` Reuse desktop-local Host still triggers a hint on the physical Windows screen, but the cell phone Renderer does not create another hint.

### Desktop Main:`WindowsCuaOperationIndicator`

Duties:

- Aligning Different Host/window the active key;
- Lazy to create a lightweight `BrowserWindow`;
- Press the current app locale/theme Updates of the file and colours;
- Positioning to the top of the work area where the current mouse is located when a new round changes from empty to non-empty;
- Destroys the window while appkit is in.

Main does not parse `tool.updated`, do not maintain session business state, and do not direct Host/Agent Write back.

## Windows Float Visual and Window Properties

Default visual:

- Documentation: Chinese `PixCode Operating the computer`; English `PixCode is controlling your computer`;
- Top spacing: the visible card top is below the top of the work area `12px`;
- Visible card height maintained `38px`; Maintain width in Chinese/English, respectively `234px`/`308px`;
- Transparent window leaves left/right outside card `8px` Let's go. `6px` Down `12px` , so the Chinese/English window is the same `250px × 56px`/`324px × 56px`; Window Auto-Face Up `6px`(b) Ensure that the location of the visible cards following the expansion of the canvas remains unchanged;
- Packagings: compact round corners, popover synonyms and borders; Use only CSS Draws a double-layered shadow without using the Windows raw window shadow;
- (b) Use of low contrast three points of respiration on the left, without adding brand illustrations;
- Entry: `opacity 0 -> 1`,`translateY(-6px) -> 0`,`140ms`;
- Exit: Inverse Animation, `120ms`;
- `prefers-reduced-motion: reduce` , and keep only the direct invisibility.

Window constraints:

```ts
{
  alwaysOnTop: true,
  focusable: false,
  frame: false,
  resizable: false,
  show: false,
  skipTaskbar: true,
  transparent: true,
  hasShadow: false,
}
```

### Top Level and Hide Reuse

`BrowserWindow` Constructing Parameters `alwaysOnTop: true` Only apply for a top when you are first created. Windows executes in a transparent window `hide()` It'll probably clear the original. `WS_EX_TOPMOST`; Follow-up calls only `showInactive()` It's only visible, not guaranteed. Z-order, so that the plain front-office window may cover the hints.

Each window shows that the same unfocused toplink must be implemented, including the first time `loadURL` When displaying after completion and following turn reuse hidden windows:

```text
showInactive()
      |
      v
setAlwaysOnTop(true, "screen-saver")
      |
      v
moveTop()
```

- `showInactive()` Maintaining the keyboard focus for the target application;
- `screen-saver` Level to keep the tipbar above the normal window, the system taskbar and the common full screen window;
- `moveTop()` Moves the window to the front of the current level without activating it;
- The above call does not change mouse penetration, taskbar hides and Capture exit;
- Windows Secure Desktops (e. g., UAC), lock screens and partially exclusive full screen programs are not covered by the application window, and hints do not commit to showing on the surface of these systems.

### Shadow Ownership and Crop Borders

Old realization. `234px × 38px` Put the card on. `236px × 40px` In the transparent window, there's only four around. `1px` I'm sorry, but CSS Shadows are `0 4px 12px rgba(..., 0.20)`. CSS The shadows were thus cut off by the window boundary; In the meantime, `BrowserWindow.hasShadow` It's open by default. DWM Draws the second layer of original shadows by the rectangular window frame. The final visual expression is the superseding of the hard edge and the wide rectangular ash belt at the bottom of the card, rather than its natural proliferation along the round corners.

The restored shadow owner can only have one:

- `BrowserWindow` Visible Settings `hasShadow: false`No, it's not. DWM Draws rectangular shadows;
- `body` Use `padding: 6px 8px 12px` It's a security zone that is transparent. `.indicator` Full of content box;
- Use bright shades `0 1px 2px rgba(15, 23, 42, 0.08), 0 6px 12px -6px rgba(15, 23, 42, 0.18)`;
- Dark shadows used `0 1px 2px rgba(0, 0, 0, 0.18), 0 6px 12px -6px rgba(0, 0, 0, 0.28)`;
- Shadows, borders, and transparent security zones. capture-excluded Within BrownerWindow, do not change the semantics of mouse penetration, focus or screenshot.

After creation, you must call:

```ts
window.setIgnoreMouseEvents(true);
window.setContentProtection(true);
```

The floating layer is not going to be. key/focused window, do not block mouse, do not appear in Alt+Tab or taskbar, do not appear in Windows 102004+ system screenshot and WGC Capture.

## Unusual and non-variable

- Host Send Repeat active/inactive It has to wait.
- Unknown inactive key ignores directly.
- When a Host exits, Main clears all the keys of that Host; Host cannot be relied on to send successfully an inactivated before exit.
- BrownerWindow Create, Secure Properties Configuration or loadURL Failures are only recorded in warn, not affected. CUA (a) Tool implementation; Synchronising to create/configure failed fail-hidden, and at most automatically try again within the current active epoch, to prohibit the formation of a re-testing loop.
- Active collections are maintained after the system has accidentally closed the float window; Main in the window `closed` Reconcile is immediately scheduled in the echo to recreate when you are not empty, so that you do not have to wait for the next post status.
- Every one CUA Tool triggers set a 10-second security deadline; The subsequent tool triggers the key by an extended deadline. Legitimate long turn can still run, but no new CUA The tool triggers with a hint of up to 10 seconds.
- desktop `continuous` And the phone. `replayable` (a) The state does not enter the UI status machine; It only consumes temporary life cycle notifications received by its own host, which are not durable, do not enter snapshot, do not broadcast to Web. Cell phone. `/remote` Pass. shared-host Attachment returns the host to trigger the same physical Windows hint, but relay does not own this state with the mobile phone.
- `workspaceIdentity` It's only for identity isolation. `workspacePath` It is still used in path semantics and is not allowed to mix.

## Test Policy

### Shared/CLI Protocol Test

- schema accepts six legal life cycles payload, reject empty id, negative serial number, missing mandatory filling turn/tool Fields and unknown kind.
- CLI Yes. `record.deliveryKind` Sends a side notification when no v4 subscription exists.
- Project only start/terminal, tool scheduled/started; Do not divulge input, result, model text or screenshot.
- Sideband note only recorded alarms without blocking the existing v4 frame and tool execution.

### Servers module testing

- Normal turn and normal MCP The tool is not activated.
- `tool-scheduled` The name of the record, `tool-started` Activate canonical `computer-use`.
- Every canonical CUA `tool-started` Sending each action refresher to Main to reset the 10-second timer on the float; Repeat `eventId` It must still be heavy.
- Started owning toolName Don't depend on scheduled.
- Same turn more than CUA Tools to update each of the originals without repeating the original window.
- tool result/error Don't hide.
- turn completed/failed Report once each time.
- session close, stop tool, runtime/workspace Clear all clear.
- Lack of certainty turnId . Do not activate.
- More session, more workspace, `workspaceIdentity` Fallback is isolated from each other.
- Low `sequenceNumber` Late. `turn-started` Can not replace the current turn. terminal/retired Turn the late tool event does not revive the reminder.
- Repeat `eventId` There should be no duplication of effort.
- Reporter error does not affect the status machine or the owner v4/The protocol event is delivered.
- runtime `unavailable` The tracker active for workspace must be cleared, even if there is no follow-up runtime request.

### Shared/Host Unit Test

- `computer-use/operation-event` and `cua-operation-state` Schema accepts full legal payload.
- Missing sessionId/turnId, illegal act or empty workspacePath When refused.
- Only local host injects reporter; No report on remote workspace.

### Desktop Main Unit Test

- The first active creates and shows windows.
- Repeat active tidbits.
- More Host/turn Aggregation, last inactive to hide.
- Host exit clears all its active keys.
- Window available always-on-top, unfocused, taskbar hidden, mouse piercing, and content protection.
- Press both first-time display and hidden reuse `showInactive -> setAlwaysOnTop(true, "screen-saver") -> moveTop` , and the window is not activated.
- Window Visible Close Original `hasShadow` Transparent canvas available `6px 8px 12px` A security zone. CSS Shadows are no longer cut by stable window boundaries.
- Centered at top of the work area of the mouseplay and complied with DPI Coordinates.
- The visible card remains in its original size after expanding the transparent canvas and the top of the card is still working area `+12px`.
- Reposition the current mousedisplay every time aggregate changes from empty to non-empty; Parallel source does not jump when joining.
- (a) Extension of the security timer for the corresponding key to 10 seconds for each activity refreshing; The timer must hide the key after it expires, even if it is not inactive. CUA Tools can be re-showed.
- Window creation or security attribute configuration abnormal fail-hidden Just one re-test with the boundaries.
- locale/theme Update refreshing content without re-focusing.

### Windows Run-time Validation

1. Start Development PixCode The front desk opens the notebook.
2. Initiates those that contain screenshots, clicks and input CUA turn.
3. The observation hint is the first. CUA The tool appears after it has been started and does not blink during a continuous operation.
4. Validation of target applications remains focused and prompts are not clickable.
5. Authentication CUA Screenshot does not contain hints.
6. Validate success, tool failure, stop, close the desk, restart Host and hide after exit application.
7. Starts a new turn on the double monitor from the two monitors to the mouse monitor at the time.
8. Watch the shadow around the rounded angles in light and dark background and confirm that there is no rectangle DWM Grey bands, hard-cut sides or double shadows.
9. Authentication Single Times CUA 10 seconds automatically hidden after the tool is triggered, and 10 seconds after the subsequent tool triggers the clock from a new time point.
10. Authentication Agent When the process crashes, the protocol closes, requests time overruns without runningtime restart, hints to hide and tracker without residue after a maximum of 10 seconds.

## Document and Capability Chart Update

\_Other Organiser

- `docs/product-capability-map-office-computer-use.md`\_Other Organiser CUA (a) Old descriptions that have not yet been analysed;
- Capability graph `surface.computer-use-task-experience`: add Windows desktop operation indicator producer/consumer;
- The status chain in the capability chart is updated to `CLI runtime lifecycle -> computer-use/operation-event -> desktop-local Host tracker -> cua-operation-state -> Desktop Main overlay`;
- dedicated live control/takeover Still planned, only read-only alerts are added this time, without claims of support for the takeover.

## Acceptance and inspection standards

- Windows CUA Turn the first real Computer Use tool started after the top tip was visible.
- Every time it's real. CUA Tool triggers display or refresh tips; The continuous tool does not blink, the last triggers automatically disappear after 10 seconds, and the turn final can be closed in advance.
- Use v4 conversion only, no old `session/event` The subscriptions are done in a consistent manner.
- Normal Agent/MCP Turn never shows.
- Not to focus, not to block, not to enter. CUA Cut-off.
- Top card size and position unchanged, shadow only CSS Draws and does not display rectangular system shadows or stable state shears.
- Multiple windows, multiple sessions will not be hidden or permanently left in advance.
- macOS, Linux, Web, cell phone replayable syntax and existing Helper/PiP Behavior remains unchanged.
- Targeted testing,`pnpm typecheck` and `pnpm lint` All through.
