# Mobile Remote Access Minimum Runaway Planning (Historical Program)

> ** Abandoned: ** This paper describes the relay and remote-controlled host programmes that have been removed from the warehouse, which are kept as historical records only. Currently achieves an endpoint to select external play: definition as `wss://pixcode.uthakkan.in/ws` Standard test is `wss://pixcode.uthakkan.in/ws`. Default 2D entrance by App version selection `/remote/v3` or `/remote/v4`; `3.4.0` Stable threshold and pre-publication rules are available in the current architecture document, visible URL Override priority. Cell phone's through. shared-host In the only Windows Host window that connects to the target desktop local/remote workspace scope; Do not start cell phones. Host/Agent. Current facts [Web Remote Control Architecture](./web-remote-control-architecture.md) Yes.

Associated documents:

- `todo/web-remote-control.md`
- `docs/remote-workspace-session-in-current-window.md`

## Conclusions first

If this period is to be done by "** Minimum Runaway, without prejudice to safety,**", it is recommended that** not be followed** `todo/web-remote-control.md` The project "host process" opens a local WebSocket server, which is received by the Main Process Bridge, and is replaced by the following path, which is closer to the current status of the code:

1. Desktop Main, ** a single web remote control dedicated to the user click "Open Web Remote Control"**
2. This host doesn't give to renderer, Main owns it. `MessagePort`
3. Main to play to build control connection
4. Relay allocates a session data WebSocket to mine after cell phone access
5. Main Bridge: `relay data ws <-> MessagePort <-> host ChannelServer`
6. Mobile Phone Reuse `packages/web`# Just take the service entrance from the local # `/ws` Change to replayable mobile wss

The reasons for this are straightforward:

1. ** The current code is no longer a "host = one" activeServices The model is out. ** History was "base host + remote workspace session host"; The current contract has been consolidated as single Host press workspaceKey Exposure to remote workspace service scope.
2. ** Separately mobile host, local / remote can be handled uniformly. ** Local Workspace Rise `init-local` Remote workspace up `init-remote` It's all complete. `IServiceAccessor`.
3. ** There is no need to add an existing host to a local ws server. ** Directly reused already running `MessagePortProtocol + ChannelServer`, the overall change is smaller and the risk is lower.
4. ** Doesn't affect the links that are currently being used by desktop renderer. ** Web remote control is by-pass, and it's not easy to use the main window when it fails RPC The link is broken.

Besides, there's already a warehouse. `packages/relay/dist/*` But there's no match at this time.** source/package Definitions** should be considered historical and not as a baseline for this time. Relay is to be rebuilt as a formal package in Monorepo during this period.

## 0.1 Historical realization

Around the "session life cycle and error page" and "SSH Remote Steady, this early realization period adds to these:

1. Relay will keep a short period of time tombstone for the closed mobile session and record the reasons for closure
2. Mobile web will set a clear error page in the following scenes instead of always placing:
   - The link is dead.
   - Sessions have been occupied by other pages
   - Desktopend has been disconnected or stopped sharing
   - Relay is not available / connection abnormal
3. Desktop Main will keep it when an anomaly closes in Web remote control `error + failure reason`# No more going straight back # `idle`
4. SSH In remote mode, mobile host will wait for remote host real `Connected` Start the bridge again, and avoid the initialization of the end of the phone.

The product boundaries that were maintained at this stage of history:

1. Web Remote Control only supports access to Desktop** workspace**
2. New Docker/ Unsupported on Phoneend SSH / WSL workspace
3. Disconnecting reconnection and session recovery is not supported

Current Realization has evolved as shared-host Attachment + Restore: Cell phone `/remote` The only existing window in Windows Host that connects to the target desktop local/remote Workspace scope, do not create a dedicated mobile host; Cellular message streaming `replayable` snapshot/replay Restore, desktop continues to use `continuous` direct stream. The following section of this paper will be kept only as the record of the smallest early programme.

## 1. Scope and boundaries

### Objectives for the period

1. Desktop Current workspace can generate a Web remote control 2D code
2. After the mobile browser scan, open the re-use. `packages/web` UI
3. Cellular access to service capabilities consistent with current Workspace
4. At least two types of workspace:
   - Local Workspace
   - SSH remote workspace

### Do not do it explicitly.

1. Don't do it. TLS / OAuth / token
2. Do not do Disktopend to confirm bullet windows
3. We'll connect without making multiple phones.
4. Do not disconnect reconnect / session restore
5. Do n't sync with Desktop in real time for current tab / current tab
6. Do not do read-only control
7. No assurance of inter-equipment broadcasting consistency

### Minimum product definition for this period

"Minimum Runner" is defined as:

1. Desktop Start Web Remote Control from the current workspace
2. The cell phone scan will get directly into the workspace.
3. Cell phones complete at least file browsing, basic chats, basic terminal connections
4. Desktop closes Web remote control and the end-to-end connection is disabled immediately

## 2. Status quo constraints

## 2.1 Desktop Status

The current service structure for desktops is:

- App has only one master workspace window and one Host Prof.
- Host Inline Press workspaceKey Maintenance of 1 workspace per workspace CLI
- Ender, pass. `MessagePort` Roger that.
- "base services + workspaces" in one copy. `IServiceAccessor`

This means:

1. **remote workspace scope in Host only exposes workspace related services** `setting/credential/oauth/modelProvider` These are global capabilities.
2. **base host does not represent the current remote tab** because the current tab is actually used file/system/terminal/pixcode task/session Probably from another session host

So Web remote control, if you borrow the existing host directly, can easily cause incomplete service in a local/remote scenario.

## 2.2 Web Status

`packages/web/src/main.tsx` There are only two types of entrances at present:

1. `/ws`
2. `/ws/remote/:id`

And... `Root` Supported `initialWorkspaceAbsPath` And this is important for Web remote control because we can get the end of the cell phone ** directly to the target workspace **, without the need for an advanced project selection page.

## 2.3 Relay Status

Current `packages/relay/` Only compiles, no:

- `src/`
- `package.json`
- `tsconfig.json`
- build/dev scripts

The current relay should therefore be read ** Repackaged**, rather than iteratively on the current source code.

## 3. Recommended programmes

## 3.1 General structure

```mermaid
flowchart LR
  UI["Desktop UI\nCurrent workspace menu"] --> Platform["IPlatformService.startWebRemoteControl()"]
  Platform --> Main["Desktop Main\nWebRemoteControlManager"]
  Main --> Host["Dedicated Mobile Host\nInitLocal / InitRemote"]
  Host --> Remote["SSH Remote Server\n(remote workspace only)"]
  Main --> RelayCtrl["Relay Control WS"]
  Phone["Mobile Browser"] --> RelayWeb["Relay Web / Bootstrap"]
  Phone --> RelayData["Relay Mobile WS"]
  RelayCtrl --> RelayData
  RelayData --> Main
  Main --> Host
```

## 3.2 Key design decisions

### Decision A: Create a dedicated mobile host every time web remote controls are activated

Do not recycle the current link.

Reason:

1. It's the best life cycle.
2. Local / unified
3. It's smaller than failure.
4. It's a direct possession. `MessagePort` Make the bridge.

### B: relay split control and data surface

It's suggested to split into two categories ws:

1. **desktop control ws**
   - Register for tunnel
   - For notifying that "some mobile session is already connected"
2. **desktop session data ws**
   - One for each mobile session
   - Only binary after entering the bridge. RPC Frame, no more information control.

This would avoid:

1. In the same ws JSON Controls the flow of messages and binary copies
2. Base64 Packaging RPC Frame
3. Write an additional session multiple path reuse protocol at both ends of play /main

### Decision C: Web Remote Control For Workspace, not Window

UI launch must bring the current workspace context tomain:

- Local workspace: `workspacePath`
- Remote workspace: `workspacePath + remoteSessionId`

I don't know. `remoteSessionId` To parse the current mobile host should rise `init-local` Or is it? `init-remote`.

## 4. Submodule planning

## 4.1 `packages/shared`

Add a new web remote control field type, suggesting a stand-alone document, such as:

- `packages/shared/src/mobile-access.ts`

The recommendations include:

```ts
export interface WebRemoteControlContext {
  workspacePath: string;
  remoteSessionId?: string;
}

export interface WebRemoteControlStartResult {
  status: "running";
  sessionId: string;
  qrUrl: string;
  connectUrl: string;
  workspacePath: string;
}

export interface WebRemoteControlStatus {
  status: "idle" | "starting" | "running" | "error";
  sessionId?: string;
  qrUrl?: string;
  connectUrl?: string;
  workspacePath?: string;
  error?: string;
}
```

Extension at the same time:

- `packages/shared/src/channels.ts`
  - `PlatformChannels.StartWebRemoteControl`
  - `PlatformChannels.StopWebRemoteControl`
  - `PlatformChannels.GetWebRemoteControlStatus`
- `packages/shared/src/platform.ts`
  - `IPlatformService.startWebRemoteControl(context)`
  - `IPlatformService.stopWebRemoteControl()`
  - `IPlatformService.getWebRemoteControlStatus()`

If relay controls the type of message to be shared, add:

- `DesktopControlMessage`
- `RelayControlMessage`

## 4.2 `packages/desktop/src/main`

This is the main battlefield for the current period, and it is proposed to create new specialized modules, such as:

- `packages/desktop/src/main/webRemoteControlManager.ts`

Duties:

1. Receive UI Launched `start/stop/status`
2. Parsing the current workspace is local or remote
3. Start single-handedly for Web remote control
4. Keep this host `MessagePort`
5. Create playcontrol wss
6. Create a playdata ws when the mobile session is actually accessed
7. Responsible `MessagePort <-> relay data ws` The binary bridge.
8. It's for cleaning after the session.

Here is suggested to maintain in-house:

```ts
interface WebRemoteControlRuntime {
  windowId: number;
  workspacePath: string;
  remoteSessionId?: string;
  remoteTarget?: RemoteTarget;
  hostProcess: ElectronUtilityProcess;
  messagePort: MessagePortMain;
  controlSocket: WebSocket;
  dataSocket?: WebSocket;
  relayTunnelId: string;
  sessionId: string;
  qrUrl: string;
  status: "starting" | "running" | "stopped" | "error";
}
```

The current tracking structure needs to be adapted:

- Now. `remoteWorkspaceSessionProcessMap` Just remember. `process + webContentsId`
- At least this period will be filled. `target`
- Otherwise, main can't be based on `remoteSessionId` Revert `init-remote` We need it. `RemoteTarget`

### Why don't we change here?

Because host already supports:

- `InitLocal`
- `InitRemote`
- `MessagePortProtocol`
- `ChannelServer`

If only a little bit of the spawn logic would allow "** not to send the port to the renderer, but to leave it in the hand of the main**", that would suffice.

## 4.3 `packages/desktop/src/preload`

Extension `window.pixcode` bridge:

- `startWebRemoteControl(context)`
- `stopWebRemoteControl()`
- `getWebRemoteControlStatus()`

Keep it done, main IPC Forward, no business logic.

## 4.4 `packages/desktop/src/renderer/src/main.tsx`

Bring in the new capabilities. `desktopPlatform`:

- `startWebRemoteControl`
- `stopWebRemoteControl`
- `getWebRemoteControlStatus`

## 4.5 `packages/ui`

UI minimizes, does not open complex pages, only makes a light-volume + status panel.

Suggested entry point:

1. More Menu for Current Workspace
2. or workspace sidebar tool portal

Minimum interactive:

1. Click "Web Remote Control"
2. Popup a dialog / popover
3. Internal presentation:
   - QR code
   - Copy Link Button
   - Current Status
   - Close Access Button

Not for the current period:

1. List of connected devices
2. Permission Settings
3. Cell phone connection confirmed the bullet window.

Watch out:

1. UI Log Unanimously go `packages/ui/src/logger.ts`
2. I'm going to have to fill the paperwork in with a Chinese bilingual.
3. New UI to Compatible 4 Sets of Subjects
4. Press `DESIGN.md` Reuse Existing dialog/button/tooltip System, don't create another visual style.

## 4.6 `packages/web`

Web Remote Control Mode reuses the existing web UI, but adds a Bootstream path.

Recommended process:

1. Turn on the phone. `https://relay-domain/r/<token>`
2. Web Entry Read `token`
3. Request first. `GET /api/remote-control/bootstrap/<token>`
4. Got it:
   - `workspacePath`
   - `wsUrl`
5. Again. `connectViaWebSocket(wsUrl)`
6. Take it. `workspacePath` As `Root.initialWorkspaceAbsPath`
7. ♪ And in the meantime ♪ `restoreSession` Turn it off, and avoid the mobiles bringing in the local browser's tab status.

This period Mobile web suggests two points for clarification:

1. ** Straight to workspace**
2. ** Do not restore previous local browser session**

## 4.7 `packages/relay`

Relay as a formal package reconstruction, recommended directory:

```text
packages/relay/
  package.json
  tsconfig.json
  src/
    index.ts
    entry.ts
    server.ts
    sessionManager.ts
    tunnelManager.ts
    bridge.ts
    types.ts
```

### Role

1. Mindtop tunnel
2. Generate Web Remote Control session
3. Hold map of token- > session
4. Provide mobile Bootstream API
5. Connect mobile ws and desktop data wss
6. Provide a health check

### Minimum interface

```text
GET  /health
WS   /ws/desktop/control
POST /api/remote-control/sessions
GET  /api/remote-control/bootstrap/:token
WS   /ws/remote-control/:token
WS   /ws/desktop/session/:sessionId
GET  /r/:token
```

### Key statements

`GET /r/:token` There are two types of realization:

1. Production state: direct return to web bild product entrance
2. Develop state: forward/redirect to web dev server

To minimize landing, it is recommended that relay support an environmental variable:

- `WEB_REMOTE_CONTROL_ORIGIN`

Dev direct/proxy when it's there, and local static resources when it's not there.

## 5. Agreement recommendations

## 5.1 Desktop Open Web Remote Control

1. UI Rotation `startWebRemoteControl({ workspacePath, remoteSessionId? })`
2. Main:
   - Nothing. `remoteSessionId` - ♪ Get up ♪ `InitLocal`
   - Yes. `remoteSessionId` - ♪ Find the match ♪ `RemoteTarget` Get up. `InitRemote`
3. Main Create playcontrol wss
4. Relay back `tunnelId`
5. Main `POST /api/remote-control/sessions`
6. Relay returns:
   - `sessionId`
   - `token`
   - `connectUrl`
   - `qrUrl`
7. I'm gonna need you to get me back to the ender.

## 5.2 Cellular access

1. Turn on the phone. `/r/:token`
2. Page Draw Bootstream
3. Page Company `ws/mobile/:token`
4. Relay finds the corresponding session and notifys the datatop control ws:

```ts
{
  type: ("mobile-session-request", sessionId);
}
```

5. main Create as soon as received `ws/desktop/session/:sessionId`
6. Relay starts transmitting binary data as it is after both Mobile Ws and Disktop Session Ws are ready
7. Here's a little bit of a good news.

```text
desktop session ws <-> MessagePortMain <-> host ChannelServer
```

## 5.3 Closures

On either end close:

1. Relay Close the other side ws
2. main destroy mobile host
3. Mayin cleanup runtime Map
4. UI states back idle

## Phased implementation plan

## Stage 0: Packing and scaffolding

Target: Relay from "historic remnants only" to a formal package.

Tasks:

1. New `packages/relay/package.json`
2. New `packages/relay/src/*`
3. \_Other Organiser
   - `pnpm --filter @pixcode/relay dev`
   - `pnpm --filter @pixcode/relay build`
4. Put Relay in the root. `typecheck`
5. Put Relay in the root. `lint`

Exit criteria:

1. `packages/relay` I'm independent. dev/build
2. Root builds a link to this bag.

## Phase 1: Local link access (not first UI)

Objective: to certify "relay data ws < - > Main Message Port < - > host RPC It's all right.

Tasks:

1. Main supports the creation of mobile host and the retention of port
2. Relay supports three types of connection
3. Well, web, we'll use a temporary. URL Parameter Mode Link to Relay
4. Manual input token to verify local workspace to open

Exit criteria:

1. Do not rely on QR, open manually URL We can already see local workspace from the cell phone.
2. File and terminal services have at least one successful operation

## Stage 2: Desktop UI closed loop

Objective: To bring "open Web remote control" to the product UI.

Tasks:

1. `IPlatformService` Patch start/stop/status
2. I'm sorry, preload / renderer Bridge.
3. UI Add entrance and 2-D shell layer
4. Add Copy Link, Error Tip, Close button

Exit criteria:

1. User does not need to spell manually URL
2. Full Web remote control can be started and turned off from desktop UI

## Phase 3: SSH Remote Workspace Support

Target: Current remote workspace is integrated into the same process.

Tasks:

1. I don't know what you're talking about. `remoteWorkspaceSessionProcessMap` Supplementary `target`
2. `startWebRemoteControl(context)` Support `remoteSessionId`
3. I'll use it. `InitRemote` Create mobile host
4. Mobile web workspace path

Exit criteria:

1. From SSH Remote tab initiate Web remote control
2. The end of the cell phone sees the remote file system and the remote terminal.

## Phase 4: Stability and closure

Objective: To make this link sustainable, not a single demo.

Tasks:

1. Log Completion
2. Unusual clean-up
3. Add the most critical single/integrated test
4. Update development documents and associated commands

Exit criteria:

1. The end of the phone will not be left without a host / ws Zombie session
2. Relay restart, desktop off, and so on.

## 7. Minimum log scheme

### Main Log

Unique use `packages/desktop/src/main/logger.ts`, suggested prefix:

- `[mobile-access] start`
- `[mobile-access] relay-control-connected`
- `[mobile-access] session-created`
- `[mobile-access] data-bridge-open`
- `[mobile-access] stop`
- `[mobile-access] cleanup`

### ui Log

Unique use `packages/ui/src/logger.ts`, only low frequency logs, e.g.:

- Open the shell layer.
- Copy Link
- User click off

### Relay Log

Relay maintains its own structured prefixes, such as:

- `[relay] tunnel-registered`
- `[relay] session-created`
- `[relay] mobile-connected`
- `[relay] desktop-session-connected`
- `[relay] bridge-closed`

## 8. Test recommendations

At least the following categories should be added during the period:

1. relay `SessionManager` Monometric
2. relay desktop/mobile Matching and Timeout Clearing Single Measure
3. main `WebRemoteControlManager` Single measurement of life cycle
4. web Bootstream

The manual regression example contains at least:

1. Local workspace scan successfully
2. SSH Remote workspace
3. Desktop closes access and the end of the cell phone is disabled.
4. Desktop recovery after the active breakup
5. Desktop exit without residue play session

## 9. Risk and trade-offs

### Risk 1: remote workspace resolution still relies on existing `remoteSessionId`

This is the current minimum path, but it indicates that Web remote control still relies on "renderer knows which remote session is behind the current workspace."

This time we accept this coupling, and then if the warehouse is introduced, `workspaceId / workspaceDescriptor` And another upgrade.

### Risk 2: Mobile host will create local global services

For example, setting / credential / outh / modelProvider It'll all be in the new host.

Accepted during the current period because:

1. This local/remote unified
2. It's cleaner.
3. Run through priority.

If resource consumption is to be optimized, then consideration will be given to disassemblying "global local services" and "workspace services" into a combination of host assembly.

### Risk 3: Web UI may expose desktop-type interaction on mobile phones

The movement end of the current period to accept the desktop UI is not perfect and is only guaranteed to work.

The mobile phone layout will be followed up with a specific optimization.

## 10. Order of recommended landing

The actual order of commencement is suggested as follows:

1. Reconstruction `packages/relay`
2. main border host + MessagePort Bridge
3. web mobile bootstrap
4. Local workspace running through
5. Two-dimensional entrance.
6. SSH Now, remote workspace, run.
7. Test and document close

## 11. One-sentence version

The most stable minimum option for this period is: ** make Web remote control a "main holding dedicated host session + relay control/data dual channel + web reuse the existing UI workspace mode"** instead of continuing to assume that there is a single host that represents both local/remote current working areas `activeServices`.

## 12. Current landing status

As of today, this link has completed its smallest skeleton:

1. `packages/relay` Formally packaged, equipped with desktop control, mobile Bootstream, desktop/mobile , data ws these basic entrances
2. Accessed. `WebRemoteControlManager`, can pull up a special host for the current workspace and build a session by relaying
3. Web supported `remoteControlToken + relayOrigin` A Bootstream mode with a cell phone that can reach the target workspace
4. DISTOP UI already has sidebar entrance and 2-D shell layer
5. Local workspace with SSH Remote workspace modeled on the same launch interface

In addition, a round of most critical stabilization amendments has been completed:

1. Relay's gonna make it before the bridge is built. RPC Frame to avoid the initialization of the front screen after the sweep.
2. Disktop Main will maintain the error state of web remote control and avoid falling back when the bridge fails. `idle`
3. The 2-D bomb deck will be rehearsing the current Web remote control status. `running -> active / error` Change
4. SSH In remote mode, Main will wait for the mobile host to complete the remote link and start the bridge. RPC Avoid initializing the end of the phone.
5. Docker / WSL Detecting returned desktopmain through playcontrol socket proxy, no longer misusing ourb fallback fixes `false / []`

A clear border is still being maintained:

1. Web Remote Control New Remote Session on the page is not completed `MessagePort` Injecting the chain.
2. So the cell phone page currently only supports access** the current workspace** that has been initiated and opened by desktop
3. If follow-up supports "New on Cellular Pages" SSH / Docker / WSL Connect, a moving-end takeover protocol needs to be designed separately for remote session

## 13. Local connection orders

The current minimum alignment proposal is set out in the following order:

1. Start Relay
   - `pnpm dev:relay`
2. Start
   - `pnpm dev:web`
3. Start desktop and point to relay
   - `PIXCODE_WEB_REMOTE_CONTROL_RELAY_URL=http://localhost:8787 pnpm dev:desktop`

There is also a need for an environmental agreement to be added to the coordination:

1. Relay needs to know which Web address to jump after the phone's scan.
2. Local development settings `WEB_REMOTE_CONTROL_ORIGIN=http://localhost:5173`

So a more complete example of a startup is:

```bash
WEB_REMOTE_CONTROL_ORIGIN=http://localhost:5173 pnpm dev:relay
```
