# Windows CUA Source code development running-time design

> Date: 2026-07-28 Status: Confirmed Scope: Windows Local Desktop Source Development Environment Associated repository: `z-code`,`C:\Users\dev\pixcode-cua`

## Background

PixCode Current Computer Use Product Link by macOS In the main:

```text
PixCode Host
  -> Install, verify and launch standalone Helper.app
  -> Generate socket + bearer token
  -> Inject credentials to the official pixcode-cua plugin
  -> plugin exposes tools to Agent through MCP
  -> Helper.app executed via AX / ScreenCaptureKit / CGEvent
```

External `@pixcode/pixcode-cua` Repository contains Windows UIA, named pope, foundation `SendInput` Click/keyboard and some element semantic actions, but not yet formed PixCode Full running link for local desktops:

- PixCode Default Project Helper allows only `darwin`;
- Windows standalone is wrong to enter. macOS Helper start logic;
- No loadable at current installation `ax_native.node`;
- Windows screenshots, clipboard, application startup and complete mouse action are not closed;
- UIA Collecting may still be the simultaneous blocking of the V8 main line;
- Coordinate input is calculated mainly on the main screen, not fully covering virtual desktops and mixing DPI;
- Windows tests are still mixed POSIX Path, Unix socket and file Mode scenario.

This design addresses the "source code development environment is truly operational" and does not address the installation package, pre-compile binary, code signature, automatic update or official release within the same milestone.

## 2. The principle of process and target validation

Windows Company Use follows the following process, screenshot and target validation principles:

- Windows Helper is an independent original process initiated by the host on an as-needed basis;
- Helper Watch `--parent-pid`;
- pope name contains random UUID;
- Quits the last client after closing, with Helper and pope;
- The screenshot uses Windows Graphics Capture, which can access the hidden window;
- Enter and bind a clear window and verify the window, logs, screenshots and user input status;
- UIA Element index bound to the current operation snapshot;
- Physical Escape can interrupt the current Computer Use turn.

(b) Achieving the non-revocation of any third-party exclusive binary or undisclosed agreement.

## Objectives

The first milestone must be achieved:

1. Build and load from source in the interactive desktop of Windows login users `ax_native.node`.
2. PixCode Local Host Starts Independent Windows Company Use Helper on Need.
3. Host Generates random named pope and bearer token, and only to the official CUA Plugin injection.
4. Helper is ready to start the official plugin. MCP server; Helper failed.
5. Agent Can be completed in a normal desktop application such as a notebook:
   - Application and window count;
   - UIA Tree observation;
   - Window activation;
   - (a) Elements or window coordinates;
   - Text input and shortcut keys;
   - Supported UIA Semantic Actions.
6. Helper crashes, exits, PixCode When closed or when the client closes, there is no orphan process that can continue to receive the request.
7. Windows source development failure must give a diagnostic reason and cannot be disguised as a success silently by compiling or loading a failure.

Once the first milestone has been completed, the following elements will continue to be added to the same structure:

- Windows Graphics Capture;
- Window snapshots and status action protection;
- Full mouse action;
- Multiple screens, negative coordinates and mixing DPI;
- Clipboard and application start;
- UIA (a) Work schedule, cancellation and overtime;
- In Chinese, emoji, combination keys and focus for validation.

## 4. Non-targets

This stage clearly does not include:

- SSH, WSL Docker or whatever works space CUA;
- Web Remote Control or Replayable Reality Link;
- Windows installation package, pre-compilation addon, code signature, SmartScreen, automatic update;
- macOS Helper Installation, TCC, signature or transformation;
- Linux AT-SPI Or Linux broker host modification;
- Windows permission settings UI or application level authorizations UI;
- Re-call, call or redistribute third-party exclusive Computer Use binary;
- Change of 30 current MCP Name of the tool;
- Create a new set of host capacity links that bypass Broker.

## 5. Core decision-making

### 5.1 Independence Windows Helper

Windows uses an independent Helper subprocess, no UIA/native Backend runs at:

- PixCode Host business processes;
- Agent Main processes;
- Official CUA MCP Plugin process.

Reason:

- Native crashes do not bring down the session, metinal, file and host services;
- UIA Blocking doesn't block. Agent MCP stdio;
- Life cycle and proof injection can be reused macOS (a) Control surface;
- Moving from Node Helper to SEA Or, in the case of original enforceable documents, the upper level agreement remains unchanged.

The first phase of the Helper form is:

```text
Node.js child process
  + @pixcode/pixcode-cua broker/server
  + ax_native.node
```

The formal product phase could be replaced by:

```text
SEA / signed native executable
```

But you can't ask for it. MCP plugin or Agent Feel the replacement.

### 5.2 Host only manages life cycle and evidence

PixCode Host Responsible for:

- Determines whether the local Windows development is enabled;
- Parsing Controlled Local `pixcode-cua` Source root directory;
- Start, stop and health check, Helper;
- Generate pope, token and capability generation;
- To the official authorities only. CUA I'm not sure if I'm going to be able to do this.
- Helper submission prevents old documents from entering the new ones after they have lapsed Agent;
- Use existing active-turn and Agent Recycle border completes security restoration.

PixCode Host is not responsible:

- UIA Tree collection;
- Screen or window screenshot;
- Mouse, keyboard injection;
- HWND(b) Management of element token or screenshot review;
- CUA The explanation of the tool parameter to the Platform action.

All these operational capabilities remain `pixcode-cua` Helper/backend.

### 5.3 Windows Graphics Capture

The Windows screenshot is officially available:

```text
Windows.Graphics.Capture
  -> Direct3D11CaptureFramePool.CreateFreeThreaded
  -> ID3D11Texture2D / SoftwareBitmap
  -> BGRA buffer or encoded image
  -> existing pixcode-cua image pipeline
```

No, I don't. `BitBlt`, PowerShell `System.Drawing` Or an external cut-off command as the official main route.

If... WGC Not completed for the time being. First milestone allowed. `includeScreenshot=false` It's... UIA Closed rings pass first, but screenshot capacity must be reported as unviable and cannot be returned to a false or blank successful outcome.

### 5.4 Window Level Inputs

Windows action no longer expresses only "Send global input to the current front window". Each window level action must be parsed to:

```text
WindowIdentity {
  pid
  hwnd
  processPath?
  title?
  bounds
}
```

At least verify before action is executed:

- HWND (a) The existence of a system of protection;
- HWND It's still the same pid;
- Target is not a locked, non-interactive desktop or rejected high integrity process;
- Window bases are not out of the current scope of access;
- Coordinates correctly map from window space to virtual desktop space;
- The target window can be safely activated or is already expected to be the front desk window.

The verification failure must require a re-observation, and the input may not be sent to other applications "just in front of the desk".

### 5.5 Observation snapshot

Gradualization of existing `state_id` Strengthened as Windows access:

```text
ObservationSnapshot {
  stateId
  revision
  windowIdentity
  accessibilityRevision?
  screenshotId?
  screenshotBounds?
  capturedAt
}
```

Rules:

- (b) Element index is valid only within the context of generating it;
- screenshot/state-image The coordinates are valid only in the screenshot review that generated them;
- Any action that may change the layout, focus or modal status of the window is no longer used for the next action;
- (a) Fail closed and returned to " re-observation" diagnosis when the bare, unknown or window did not match;
- post-write Continue saving `possibly_sent`, no automatic replaying of an action because of the need to re-observe.

## 6. Operational structure

```text
PixCode renderer / Agent request
             |
             v
PixCode local Host Process
  WindowsCuaHelperHost
    - local-only admission
    - child lifecycle
    - pipe/token generation
    - health + generation
             |
             | spawn
             v
Windows Computer Use Helper (Node child)
    - CuaPermissionBrokerServer
    - named pipe server
    - ax_native.node
    - UIA worker
    - WGC capture worker
    - SendInput actuator
             ^
             | authenticated broker RPC
             |
official pixcode-cua MCP plugin
             ^
             | MCP stdio
             |
PixCode Agent
```

The following path is prohibited:

```text
UI -> native addon
UI -> Repo
Host service -> concrete UIA implementation
remote Host -> local Windows Helper
ordinary MCP server -> broker credentials
```

## 7. Order of commencement

```text
PixCode local Host starts
  |
  |-- platform == win32?
  |-- PIXCODE_CUA_PRODUCT_HELPER enabled?
  |-- local host only?
  |-- official CUA plugin enabled for workspace?
  |-- PIXCODE_CUA_DEV_ROOT resolves to allowed source root?
  |
  | no -> no Helper, no credentials, no CUA MCP injection
  |
  ` yes
      -> build/runtime preflight
           - dist Helper entry exists
           - ax_native.node exists and loads
           - interactive user desktop available
      -> mint random pipe + token
      -> spawn Helper with parent pid and controlled environment
      -> Helper reads token without exposing it in logs
      -> Helper binds pipe
      -> Host authenticates and calls broker_info
      -> validate pid/platform/capabilities/version
      -> publish credential generation
      -> official plugin host receives canonical broker argv/env
      -> MCP server starts
      -> Agent sees CUA tools
```

Helper is not allowed until he has passed a health check. Agent Exposure of a person who can start but cannot connect CUA server.

## 8. Life cycle status machines

```text
DISABLED
   |
   | enable + local Windows admission
   v
STARTING ---- preflight/spawn/health failure ----> FAILED
   |                                            |
   | health verified                            | explicit retry/restart
   v                                            |
READY ------------------------------------------+
   |
   | app exit / manual restart / credential invalidation
   v
DRAINING
   |
   | stop admission -> settle admitted calls -> close pipe -> child exit
   v
STOPPED
```

Binding:

- The same Host Lifecycle and a maximum of one Windows Helper Establishment;
- STARTING/READY Use singleflight;
- FAILED Do not keep old tuple;
- READY \_Other Organiser
- DRAINING rejecting new action;
- Action written to broker after connection is disconnected, press still `possibly_sent` Processing;
- PixCode Stop an admission when Host exits, then end Helper;
- Helper watch parent pid, exits when the father process disappears;
- All keys and mouse buttons pressed by Helper must be released when stopping or restarting.

## 9. Development of source catalogues

Add visible development configuration:

```text
PIXCODE_CUA_DEV_ROOT=C:\Users\dev\pixcode-cua
```

Semantic:

- Only `win32` + Read on local Host + Production Helper icon;
- It must be deciphered as absolute, existential catalogues;
- It has to contain expectations. `package.json`, the Helper entrance and the native bild product;
- Paths are used only for code/build product resolution, not as workspace analysis;
- Do not write to the user workspace configuration;
- Not allowed for remote host;
- Revert explicitly developed diagnostics when not configured or invalid, and do not retreat to macOS Helper;
- Formal product construction does not depend on this variable.

Suggested development command:

```text
cd C:\Users\dev\pixcode-cua
pnpm install
pnpm build
pnpm rebuild:native

set PIXCODE_CUA_PRODUCT_HELPER=1
set PIXCODE_CUA_DEV_ROOT=C:\Users\dev\pixcode-cua
pnpm dev:desktop
```

The actual script name can be adjusted at the time of implementation, but the boundary and fail-closed The semantics must not change.

## 10. Windows native/backend Design

### 10.1 UIA Thread

- COM/UIA Run in Independence MTA (a) Workspace;
- Node/V8 The main line is only done for parameter validation, queue and Promise;
- Each request carries a deadline or cancels a signal;
- Large UIA Trees must have nodes, depths, text lengths and time budgets;
- Helper waits or cancels workker when closing, not allow workr to use destroyed N-API handle;
- UIA \_Other Organiser snapshot/revision, with capacity caps and phase-out strategies.

### 10.2 Enter execution

- Use virtual desktop coordinates:
  - `SM_XVIRTUALSCREEN`
  - `SM_YVIRTUALSCREEN`
  - `SM_CXVIRTUALSCREEN`
  - `SM_CYVIRTUALSCREEN`
  - `MOUSEEVENTF_VIRTUALDESK`
- (b) Reconciling coordinates for visible conversion at physical/logical space boundaries;
- Verify the target before each input HWND/PID;
- Activate Failed, UIPI Rejected or not interactive session fair closed;
- `hold_key`, Drag and mouse-down/up (a) The liquidation must be terminated;
- Prioritizes the release of input status when the user or stop signal is interrupted.

### 10.3 Windows system surface

Windows system surface is ultimately responsible for:

- Application start;
- Clipboard reading/writing;
- A window screenshot;
- (a) Screen/shower information;
- Cursor information.

We can't let Windows default in. macOS It's... `screencapture`,`pbcopy`,`open` Command path.

## 11. Broker and the security border

The source code development phase remains:

- Random named pope;
- High entropy, bearer token;
- token constant-time comparison;
- The official pugin education limit;
- Normal tool sub-processes env sanituation;
- Token log de-sensitization;
- Helper generation;
- action delivery state;
- interactive-session and UIPI Check.

The source code development phase is not declared complete:

- current-user-only named pipe DACL;
- Windows executes the signature;
- Installation package identification;
- SmartScreen;
- Application-level user authorization.

These uncompleted items must be specified in the diagnosis and document and cannot be described as " Windows security company ".

Bearer token is not allowed to appear:

- Logs;
- error message;
- telemetry;
- process title;
- Copyable UI text.

Prioritize existing reuses one-shot Token or controlled inheritance mechanisms; Token should not appear as a regular argv.

## 12. Errors and semantic restoration

| scene                                    | Must act.                                                   |
| ---------------------------------------- | ----------------------------------------------------------- |
| Common Studio C++ toolchain missing      | Build failed and give a clear indication of dependence      |
| `ax_native.node` Missing                 | dev preflight failed, silent `available=false`              |
| addon ABI Do not match                   | Node ABI, addon path and reconstruction tips                |
| Non-interactive session/ lock            | Helper unviilable, no input                                 |
| Helper start timeout                     | End this child, clean the pie, do not release tuple         |
| Health check failure                     | Not to inject the official plugin                           |
| Help action after break                  | `possibly_sent`, do not automatically retry                 |
| HWND/PID/revision stale                  | Return to re-observation of diagnosis, do not execute input |
| UIPI Reject High Permission Applications | Unequivocal mission denied, not automatic                   |
| Helper crashes                           | \_Other Organiser active-turn/recycle Borders restored      |
| PixCode Close                            | Stop admission, release input, close page, exit child       |

## 13. Warehouse responsibilities

### `z-code`

- Windows local Helper admission;
- `WindowsCuaHelperHost` (a) Life cycle realization;
- dev root resolver;
- credential injection;
- active-turn/restart/recycle Integration;
- Windows Host single and integrated tests;
- Development of a start-up statement.

### `pixcode-cua`

- Windows Helper CLI/entry;
- Windows named-pipe broker host;
- `ax_native.node` Build and load strictly;
- UIA worker;
- WGC screenshot;
- window identity / revision;
- Windows system surface;
- Windows input and multiscreen coordinates;
- (b) Cross-platform test repairs;
- nate with live desktop.

### Official `pixcode-cua-plugin`

- Keep it up. broker-only (b) Thin shells;
- Missing socket/token I'm not sure I'm going to be able to do that.
- Do not start the second Windows broker in plugin;
- Amends the window names and tests only if necessary.

## 14. Phased implementation

### Phase 0: Build and test baselines

- Complete Windows C++ built prerequisites and check;
- Lets the native build failure in the development command;
- Amends the undeclared Lint dependency;
- Fix on Windows POSIX path/Unix Socket test assumptions;
- Tests should be clear when missing sskip or fail, not full deference;
- Hold macOS/Linux Test semantics remain unchanged.

### Phase 1: Development State run closed loops

- Add Windows Helper entry;
- Host initiate independent child as required;
- named pipe + token + health;
- Officially;
- UIA list/capture;
- Window binding clicks, inputs, keys and supported semantic actions;
- Notepad live smoke;
- stop/restart/orphan cleanup.

### Phase 2: Visual and complete pointer

- WGC window capture;
- screenshotId/revision;
- `state_image`/window coordinate mapping;
- move, scroll, drag, mouse-down, mouse-up;
- Virtual desktops, multiple screens, negative coordinates, DPI;
- clipboard, launch app.

### Phase 3: Reliability

- UIA MTA worker, deadline, cancel;
- stale token LRU;
- foreground/bounds/user-input guard;
- (b) An express interruption of the PHYsical Escape or equivalent;
- CJK, emoji, dead key, keyboard layout;
- modal, minimized, occluded window;
- High integrity applications and lock-in behaviour;
- named pipe DACL.

### Next product closed ring

- Pre-edited x64/arm64 artifact;
- SEA Or original Helper;
- Installing packages;
- Signature, version, Hash and identification;
- Please CI and Windows live doors are closed;
- User Settings and Reading UI.

## 15. Acceptance and inspection standards

### Autonomy

`pixcode-cua`:

- `pnpm typecheck`
- `pnpm lint`
- Windows platform/path/pipe/native targeted tests
- broker delivery-state tests
- Helper lifecycle tests
- Windows screenshot/input contract tests

`z-code`:

- `pnpm typecheck`
- `pnpm lint`
- services Windows Helper host tests
- official plugin credential injection tests
- Agent recycle/generation regression tests

Platform-specific tests must be clearly classified. macOS POSIX Mode, Unix socket or `.app` Tests can be done in Windows for clear reasons, but platform neutral tests should not skip the whole for green results.

Live transport test for Broker must use the real support address of the current platform: Windows uses the only one in every case `\\.\pipe\pixcode-cua-test-<random>` named pipe, macOS/Linux Use Unix socket in the controlled temporary directory. Accreditation, NDJSON, Dispatch, Timeout graceful-stop The platform ' s neutral compact must be continued on Windows named page; Only those relying on the socket file node `0600/0700`, symlink, stale-file With unlink asserted allowed to skip in Windows and by independent Windows named-pipe Branch test, hold "no touching." POSIX The boundary of the filesystem node.

### Windows Live

In Login User Session Organisation

1. Start PixCode Helper shows up on demand.
2. Agent I can see the official. CUA Tools.
3. An itemized note book window.
4. Access UIA tree.
5. Click to edit area and confirm target HWND.
6. Enter Chinese, English and emoji.
7. Implementation `Ctrl+A`, replacement text and Enter/Tab.
8. Pass. UIA Action Operations button or menu.
9. Restart Helper to recreate the creation.
10. Close PixCode There's no residue after that, Helper.
11. Check the screenshot of the mask when the Chase 2 is finished.
12. Phase 2 Verify subscreens, negative coordinates and different DPI.

Each physical inspection must record:

- Windows version;
- Node version and ABI;
- (a) Addon architecture;
- PixCode commit;
- pixcode-cua commit;
- Test applications;
- Whether local interactive session;
- Failed log path;
- No scenes covered.

## 16. Compatibility constraints

- macOS `desktop-continuous` The main link remains unchanged;
- The web remote replayable link is completely out of the design;
- local/remote The judgement must be completed before the Helper appointment;
- Do Not Add `workspaceIdentity` and `workspacePath` (b) Mixing;
- Do Not Modify Agent With App `@pixcode/protocol` Unless a new cross-process product agreement does follow;
- broker method/schema ♪ Changed in ♪ `@pixcode/pixcode-cua` (b) Strict internal verification and maintenance of the compatibility of old calls;
- IO use a different step API;
- Use of servicees logs `createServiceLogger(scope)`;
- UI is not included at this stage; If further changes `packages/ui`, must read before implementation `DESIGN.md`.

## 17. Risk

1. **Tool chain risk**: Current machine lack of Visual Studio C++ workload, physical validation blocked.
2. **ABI Risk**: Systems Node, PixCode bundled Node and Electron ABI Could be different. Independent Node Helper must specify which Node runtime and target which one ABI Build.
3. **UIA Block risk**: current sync BFS Maybe it's stuck, Helper. Need to work.
4. **Mixed complexity**: WGC With WinRT, D3D11 Window closure and equipment reconstruction should not be treated as minor patches.
5. ** Focus on competition risks**: call only `SetForegroundWindow` Could not close temporary folder:%s
6. ** Tested debt**: a large number of existing tests will be available macOS/POSIX Assuming death, Windows green baselines need to be classified first.
7. ** Version drift**: PixCode compile-time `@pixcode/pixcode-cua`, Helper Runtime arias and plugin versions are currently not entirely consistent, and the development of closed loops must record the actual service/client version.

## 18. Confirmed items and opening items

Item 1 has been confirmed through this reporter contract; Remaining issues for use in implementation plans spike/Test closes without changing the process boundary of this design:

1. ** Confirmed: Windows dev Helper uses Node runtime. ** fixed return `command = process.execPath`, and set up in the child environment `ELECTRON_RUN_AS_NODE = "1"`. Disktop Host is correct pixcode-agent Use the same model; CLI/test Most `process.execPath` Nature points to Node. `ax_native.node` Yes. N-API Addon, must be rebuilt on the target Windows machine for that runtime. The stocker phase does not inject.
2. WGC Native Layer Return BGRA Buffer, go straight back. JPEG/PNG.
3. Existing `state_id` Whether or not to expand to revisitation or whether to add fields.
4. one-shot Token Document Minimum for Windows dev ACL Achieved.
5. Physical Escape in Phase 2 or Phase 3.

The default principle is to choose the least but continue to be marketable and to adopt TDD/spike Closes the open entry after you have obtained the evidence on runtime.
