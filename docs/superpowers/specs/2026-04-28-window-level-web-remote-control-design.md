# Window-level Web Remote Control Design

> ** Abandoned: ** This design describes the removed repository relay / `remoteControlToken` / `bridgeToken` Programme. Current Realise External Relay `wss://pixcode.uthakkan.in/ws` and `/remote` QR parameter, business message is centrally encapsulated `data.payload`.

## Background

Current Web Remote Control `token/sessionId` Tie a visit to a workspace. The mobile phone scan entered the current workspace bypass access; Creates a new play session under the same page when workingspace opens a desk `connectUrl` Rebootstream.

This model is suitable for " Sharing the current workspace ", but not for " Mobile phone end controls the entire desktop window for a period of time ". The target model should remove the "short-term pairing authorization for a cell phone to a window" and the "current workspace data bridge".

## Objective

The first version of the adaptation target:

1. The phone's on the side. `deviceToken` Controls a disktop window over the active period, not a workspace.
2. The same desktop window allows only one cell phone page connection at the same time.
3. Cellular and desktop end have a stand-alone selection, cell phone cut workspace/task Do not reverse the current desktopend tab/task.
4. Share the bottom of the cell phone and desktop end workspace/task Data. Cellular Operations `task-b` , the desktop end is left behind `task-a`; Manually cut after desktopend `task-b` The results of the mobile phone end are visible.
5. Desktop-side Main process to query the current view of the mobile phone workspace/task.
6. The first version still only supports access to the workspace that has been opened in the current window and does not support the workspace outside the new window outside the mobile phone.

## Non-target

No first edition:

1. Multiple cell phones control the same desktop window.
2. The current selection of the HotSync Desktopend for mobile phone operations tab/task.
3. Cell phone ends directly to create a new local workspace.
4. Directly New Cellular SSH / WSL / Docker remote workspace session.
5. More workspace Bridge while you're alive.
6. Full access system, read-only mode, device list and long-term device management.

## Core model

New model to break down the window level control session and workspace data bridge.

```text
Desktop Window
  └── WindowControlSession
        ├── windowControlSessionId
        ├── deviceToken
        ├── tunnelId
        ├── mobileConnected
        ├── mobileViewState
        │     ├── activeWorkspaceKey
        │     ├── activeTaskId
        │     └── updatedAt
        └── currentWorkspaceBridge
              ├── bridgeSessionId
              ├── workspaceKey
              ├── workspacePath
              ├── kind: local | remote
              ├── remote.workspaceIdentity
              ├── remote.remoteSessionId
              └── initialTaskId?
```

Semantic change:

```text
Old model:
  token/sessionId = an access to a certain workspace

New model:
  deviceToken/windowControlSessionId = Control the entire desktop window
  bridgeSessionId = the workspace data bridge currently opened on the phone
```

View state and operational status separation:

```text
desktop activeTaskId = current selection on desktop
mobile activeTaskId = current selection on mobile phone
task data/runtime = double-ended sharing
```

## Share Type

`packages/shared/src/web-remote-control.ts` Adds the type of window level.

```ts
export type WebRemoteControlTokenKind = "window-pairing";

export type WebRemoteControlWindowFailureReason =
  | WebRemoteControlFailureReason
  | "invalid-mobile-connection"
  | "desktop-bootstrap-timeout";

export interface WebRemoteControlWindowSession {
  windowControlSessionId: string;
  deviceToken: string;
  tokenKind: WebRemoteControlTokenKind;
  connectUrl: string;
  qrUrl: string;
  expiresAt: number;
  status: "idle" | "starting" | "running" | "active" | "error";
}

export interface WebRemoteControlMobileViewState {
  activeWorkspaceKey?: string;
  activeTaskId?: string;
  updatedAt: number;
}

export interface WebRemoteControlLocalWorkspaceBridge {
  bridgeSessionId: string;
  bridgeToken: string;
  kind: "local";
  workspaceKey: string;
  workspacePath: string;
  initialTaskId?: string;
  wsUrl: string;
}

export interface WebRemoteControlRemoteWorkspaceBridge {
  bridgeSessionId: string;
  bridgeToken: string;
  kind: "remote";
  workspaceKey: string;
  workspacePath: string;
  workspaceIdentity: string;
  remoteSessionId: string;
  initialTaskId?: string;
  wsUrl: string;
}

export type WebRemoteControlWorkspaceBridge =
  | WebRemoteControlLocalWorkspaceBridge
  | WebRemoteControlRemoteWorkspaceBridge;

export interface WebRemoteControlWindowBootstrapResult {
  windowControlSessionId: string;
  workspaces: WebRemoteControlWorkspaceTarget[];
  tasks: WebRemoteControlTaskTarget[];
  mobileViewState?: WebRemoteControlMobileViewState;
}

export interface WebRemoteControlWindowControlReadyEvent {
  type: "window-control-ready";
  windowControlSessionId: string;
  mobileConnectionId: string;
  expiresAt: number;
}
```

`resolveWebRemoteControlWorkspaceKey()` Continue to use the existing rules:

```ts
workspaceKey = workspaceIdentity?.trim() || workspacePath;
```

Binding:

1. `deviceToken` It is a short-term window paiing token, not a permanent device.
2. `deviceToken` Default 8 hours expire; Sliding and refreshing when the end of the cell phone is working `expiresAt`.
3. Expire refreshing allows only current active mobile connection, not naked `deviceToken` Refresh.
4. I have to bring the Bridge / target / desk of the new workspace `workspaceIdentity` And... `workspaceKey` You have to. `workspaceIdentity?.trim() || workspacePath` Calculating.
5. Remote integration of structures, e.g. `buildRemoteWorkspaceIdentity`; The writing rules in relay, desktop Main or web are prohibited.
6. Desktopend 2D code `deviceToken` This is a one-off authorization for remote control, mobile web carrying `remoteControlToken` No first login is required during the visit.
7. `invalid-mobile-connection` and `desktop-bootstrap-timeout` To enter shared error type, avoid relay/web/Tests to use a nudist string.

## Relay Protocol

Relay needs to split two categories of session manager.

```text
WindowControlSessionManager
  deviceToken -> window control session

WorkspaceBridgeSessionManager
  bridgeToken / bridgeSessionId -> workspace bridge session
```

Window level session only saves authorization, connection and current migration case; workspace/task Quickshots exist play.

```text
deviceToken
  ├── expiresAt
  ├── activeMobileConnectionId?
  └── activeWindowControlSocket?
```

Window Level API:

```text
POST /api/remote-control/windows
  Desktop main creates a window-level remote control session and returns a deviceToken that expires in 8 hours.

GET /api/remote-control/windows/bootstrap/:deviceToken
  Mobile web bootstrap. After Relay verifies that the deviceToken has not expired, it requests the workspace/task snapshot and mobileViewState in the window in real time through the desktop control socket.

WS /ws/remote-control/window/:deviceToken
  Mobile window control socket. The first version only allowed one mobile socket. After the connection is successful, the relay delivers the mobileConnectionId.

POST /api/remote-control/windows/:deviceToken/workspace-bridge
  Mobile requests to open or switch the workspace bridge. Must carry the current active mobileConnectionId.

POST /api/remote-control/windows/:deviceToken/mobile-view-state
  Mobile reports the current activeWorkspaceKey / activeTaskId. Must carry the current active mobileConnectionId.
```

Change Class HTTP API \_Other Organiser

```text
X-PixCode-Mobile-Connection-Id: <mobileConnectionId>
```

Relay, only accept. `activeMobileConnectionId` Matching and responding to requests that are still open for window control socket; Otherwise, we'll return. `401 invalid-mobile-connection` or `409 session-conflict`. So that the second browser tab would even know `deviceToken` Can't cut Bridge or overwrite when window control socket is rejected `mobileViewState`.

When the connection is successful, relay sends to mobile:

```json
{
  "type": "window-control-ready",
  "windowControlSessionId": "<windowControlSessionId>",
  "mobileConnectionId": "<mobileConnectionId>",
  "expiresAt": 0
}
```

Mobile will only allow requests after the event has been received. `workspace-bridge` or `mobile-view-state`.

`deviceToken` Slide refreshing rules:

1. Bootstream only verifies that the expiry date is expired and does not refresh the expiry time.
2. The window control socket connection was successfully updated once.
3. `workspace-bridge` / `mobile-view-state` Verify that an active condition is successfully refreshed once.
4. Empty after disconnect `activeMobileConnectionId`, the subsequent nudity token request cannot refresh the expiry time.

Data Bridge API:

```text
WS /ws/remote-control/bridge/:bridgeToken
  Mobile RPC data socket of the current workspace.

WS /ws/desktop/bridge/:bridgeSessionId
  Desktop main dedicated host bridge data socket.
```

`/r/:deviceToken` You can keep it, but change the semantic to the window entrance. Relay can still use:

```text
?remoteControlToken=<deviceToken>&relayOrigin=<relay-origin>
```

Frontend like this URL The names of the parameters could be changed for the time being, with fewer changes to the entry points.

## Access and Login Policy

Release 1 treats the desktop end 2D code as a one-time, short-term authorized entry and does not make the use of Web login a remote prefix.

Access rules:

1. URL The tape. `remoteControlToken` , mobile web skips the current Web Outlook log-in door ban and goes straight into play Bootstream.
2. `remoteControlToken` The secure border expired by sliding 8 hours, active `mobileConnectionId` And a single phone connection strategy to carry out.
3. URL No, I don't. `remoteControlToken` Direct visits `/web-remote` , continue with the existing login page / waiting page for the list of follow-up devices and long-term device management.
4. If the browser is login, the first version will not be additional token own / device grant, but will still be used as a one-time token process.
5. Login enhanced assurance is a follow-up capability: The login user + access grant + window session can be added before botstream, but the current two-dimensional code-exempting process cannot be blocked.
6. Subsequent login enhancement, device grant, or feature flag must be injected with transective capacity through the Providers, which is prohibited from directly citing specific rights or switches.

`packages/web/src/main.tsx` The entry judgement needs to be divided:

```ts
hasRemoteControlToken = params.has("remoteControlToken");

if (hasRemoteControlToken) {
  // QR code one-time token mode: Web OAuth login is not required.
  return bootstrapWebRemoteControlByToken();
}

if (isWebRemoteRoute()) {
  // Device list after login / waiting page mode.
  return bootstrapWebRemoteAuthShell();
}
```

## Desktop Control Message

Desktopmain and replay control load continues, unmounted RPC Binary frame.

Can not open message

```ts
type RelayDesktopControlEvent =
  | { type: "window-control-registered"; tunnelId: string }
  | {
      type: "window-bootstrap-request";
      requestId: string;
      windowControlSessionId: string;
    }
  | {
      type: "window-bootstrap-response";
      requestId: string;
      windowControlSessionId: string;
      success: true;
      result: WebRemoteControlWindowBootstrapResult;
    }
  | {
      type: "window-bootstrap-response";
      requestId: string;
      windowControlSessionId: string;
      success: false;
      error: string;
    }
  | { type: "mobile-connected"; windowControlSessionId: string }
  | { type: "mobile-disconnected"; windowControlSessionId: string }
  | {
      type: "workspace-bridge-request";
      requestId: string;
      windowControlSessionId: string;
      workspaceKey: string;
      taskId?: string;
    }
  | {
      type: "workspace-bridge-response";
      requestId: string;
      windowControlSessionId: string;
      success: true;
      bridge: WebRemoteControlWorkspaceBridge;
    }
  | {
      type: "workspace-bridge-response";
      requestId: string;
      windowControlSessionId: string;
      success: false;
      error: string;
    }
  | {
      type: "mobile-view-state-update";
      windowControlSessionId: string;
      viewState: WebRemoteControlMobileViewState;
    };
```

Existing workspace list, platform request still goes control socket. The first edition can be kept as it is. request/response form, but the syntax of the argument is changed from workspace session to window control session.

## Windows Bootslap.

`GET /api/remote-control/windows/bootstrap/:deviceToken` Return value is based on desktopmain, relay does not save workspace/task Quickshot.

Bootstream time series:

1. Mobile requests Bootstream.
2. Relay Verify `deviceToken` Existence and `expiresAt > Date.now()`.
3. Relay found the corresponding desktop control tunnel.
4. Relay Send `window-bootstrap-request { requestId, windowControlSessionId }`.
5. Desktop Main reads from the current window runtime:
   - Renderer synchronized `WebRemoteControlWorkspaceTarget[]`
   - Renderer synchronized `WebRemoteControlTaskTarget[]`
   - Main Memory `mobileViewState`
6. Desktopmain returns `window-bootstrap-response`.
7. Relay returns as it is to Mobile.

Error semantics:

1. Token does not exist or has expired: `404/410 session-not-found | session-expired`.
2. Disktop control Tunnnel does not exist or is disconnected: `410 desktop-disconnected`.
3. No response in 10 seconds: `504 desktop-bootstrap-timeout`.
4. Enderer has not been synchronized workspace/task: allowed to return empty arrays, but must be accompanied `windowControlSessionId`; Mobile enters an empty state and provides a refreshment.
5. Some remote workspace missing `workspaceIdentity` or `remoteSessionId`: desktop Main filters the workspace in the snapshot to avoid the migration to unbridgeable status.

## Desktop Main Adaptation

`WebRemoteControlManager` From workspace runtime to window runtime.

```ts
interface WindowControlRuntime {
  windowId: number;
  windowControlSessionId: string;
  deviceToken: string;
  expiresAt: number;
  activeMobileConnectionId?: string;
  tunnelId: string;
  connectUrl: string;
  qrUrl: string;
  controlSocket: WebSocket;
  mobileConnected: boolean;
  mobileViewState?: WebRemoteControlMobileViewState;
  currentBridge?: WorkspaceBridgeRuntime;
  error?: string;
  failure?: WebRemoteControlFailure;
}

interface LocalWorkspaceBridgeRuntime {
  bridgeSessionId: string;
  bridgeToken: string;
  kind: "local";
  workspaceKey: string;
  workspacePath: string;
  initialTaskId?: string;
  host?: WebRemoteControlHostHandle;
  dataSocket?: WebSocket;
  disposeBridge?: () => void;
}

interface RemoteWorkspaceBridgeRuntime {
  bridgeSessionId: string;
  bridgeToken: string;
  kind: "remote";
  workspaceKey: string;
  workspacePath: string;
  workspaceIdentity: string;
  remoteSessionId: string;
  initialTaskId?: string;
  host?: WebRemoteControlHostHandle;
  dataSocket?: WebSocket;
  disposeBridge?: () => void;
}

type WorkspaceBridgeRuntime = LocalWorkspaceBridgeRuntime | RemoteWorkspaceBridgeRuntime;
```

`start(windowId)` Conduct:

1. Could not close temporary folder:%s
2. Connection Relay `/ws/desktop/control`.
3. Access `tunnelId`.
4. POST `/api/remote-control/windows` Creates a window level session.
5. Save `WindowControlRuntime`.
6. Back `deviceToken / connectUrl / qrUrl / windowControlSessionId` To the desktop bomb layer.

`createWorkspaceBridge(windowId, workspaceKey, taskId?)` Conduct:

1. Finds the target workspace from the list of workspaces that the current window has synchronized.
2. If the target is remote workspace, the requirement exists simultaneously. `remoteSessionId` and `workspaceIdentity`.
3. Release old `currentBridge` The host, the data socket and the protocol bridge.
4. Request play to create Bridge session.
5. ♪ The local workspace ♪ `InitLocal` Creates a dedicated host.
6. I'm sorry, but I'm sorry, but I'm sorry, but I'm sorry, but... `remoteSessionId` Remote target, pass. `InitRemote` Creates a dedicated host.
7. Connection `/ws/desktop/bridge/:bridgeSessionId`.
8. Relay data sock with host `MessagePort`.

`mobileViewState` Conduct:

1. Copy that. `mobile-view-state-update` , and then only write to window runtime.
2. Optional to forward to desktop renderer for display of "cell phone is viewing" task-b".
3. Disable writing to desktopend action tab/task Status.

## Web Adaptation

`packages/web/src/main.tsx` Hold `remoteControlToken` Parameters, but interpret them as `deviceToken`.

Bootstrap process:

1. If... URL The tape. `remoteControlToken`, Skip Web Outlook login check.
2. `GET /api/remote-control/windows/bootstrap/:deviceToken`.
3. Get inside the window workspace/task List and `mobileViewState`.
4. Create `WS /ws/remote-control/window/:deviceToken`.
5. Copy that. Relay, it's off. `mobileConnectionId`.
6. If there is one, `mobileViewState.activeWorkspaceKey`, first open the workspace; Otherwise open the first available workspace.
7. Carry `X-PixCode-Mobile-Connection-Id` Request `workspace-bridge` Get the Bridge. `wsUrl`.
8. With Bridge `wsUrl` Creates the current workspace service accessor.
9. Render `Root`♪ Into ♪ `initialWorkspaceAbsPath / initialWorkspaceIdentity / initialTaskId`.

Normal `/web-remote` Process:

1. URL No, I don't. `remoteControlToken` , and then move on to the current Web Outlook login logic.
2. The display login page is not entered.
3. Login to display waiting page, waiting for backup device list capability.
4. This path does not affect a one-time token access to 2D.

Task Click behaviour:

1. Also workspace task:
   - UI owns `onSelectTask()`.
   - Carry `X-PixCode-Mobile-Connection-Id` POST `mobile-view-state`.
   - Do not notify dsktop changer.
2. Crossworkspace task:
   - Carry `X-PixCode-Mobile-Connection-Id` POST `workspace-bridge`.
   - Replaces the current Bridge service accessor.
   - Update Web Local `activeWorkspaceKey / activeTaskId`.
   - Carry `X-PixCode-Mobile-Connection-Id` POST `mobile-view-state`.
   - No, I'm not. `deviceToken`, do not jump the new window level entrance.

Release 1 can be remounted `Root` to replace service accessor and avoid introducing complex multiple accessor heat switches on the UI level. Remounts only when you cut a workspace on your mobile phone, without prejudice to the desktop.

## Desktop-end Visible Cellular Status

Disktopmain Save Single `mobileViewState`:

```ts
type MobileViewState = {
  activeWorkspaceKey?: string;
  activeTaskId?: string;
  updatedAt: number;
};
```

Desktopends can add platform events if they need to be displayed:

```text
PlatformChannels.WebRemoteControlMobileViewStateChanged
```

Adding this event must be accompanied by modifications:

1. `packages/shared/src/channels.ts` It's... `PlatformChannels`.
2. `PlatformChannelMap` It's... request/response Type.
3. `packages/shared/src/platform.ts` It's... `IPlatformService` Subscription interface.
4. Desktop preload / renderer plainform.
5. web fallback no-op, achieve compatibility with the tasktop/ web.

Only the state is displayed when you subscribe, without changing the current selection. Prohibits direct listening to hard-coded string channels in renderer.

## Data sharing and refreshing

In order to ensure that the results of mobile phone operations are followed up by the desktop, a low-risk refreshing strategy is adopted.

1. Bridge host's writing on the task still falls into the same set workspace/task Persistence.
2. Force reload messages and running status of the desktop when manually cutting into a task.
3. First edition does not rely on real-time infusion to desktop renderer, avoid main resolution RPC Data frames or maintenance of the second cross-host event bus.

If follow-up is to be real-time, the official platform channel and the source of events must be supplemented:

```text
PlatformChannels.WebRemoteControlTaskInvalidated
{ workspaceKey, taskId }
```

The source of the incident must be service/runtime \_Other Organiser It is prohibited to use a loose hard-coding string, or to use a resolution RPC Binary frame extrapolation task update.

Only tag caches expire after receipt, without changing the current active task. This will not break the desktop end if the end of the cell phone continues to operate, but the latest results can be seen when the desktop end enters the desk.

First edition does not cross Zustand strongly synchronize and does not register mobile host to database `BroadcastHub`.

## Single-cellular connectivity policy

The same version of the first edition. `deviceToken` Only one mobile window control spot is allowed.

If the second cell phone or the second browser tab is connected:

1. Relay returns or closes as `session-conflict`.
2. Do not issue new `mobileConnectionId`.
3. Don't kick out old phones.
4. Anything from the second page `workspace-bridge` / `mobile-view-state` HTTP Requests are all due to lack of activity `mobileConnectionId` Rejected.
5. Desktop bomb layer status displays a conflict error or maintains an active status.

Select not to kick the old end to avoid an error in the user scan that could lead to the interruption of the current hand-off.

## Steps of relocation

1. Shared Protocol Layer
   - Extension `packages/shared/src/web-remote-control.ts`.
   - Adds the type of window session, Bridge session, Mobile view state, Mobile transfer case.
   - Remote workspace type to be carried `workspaceIdentity` and `remoteSessionId`.
   - Retain the old type for some time and reduce the risk of step-by-step migration.

2. Relay
   - Split the window session manager and the Bridge session manager.
   - New window level Bootstream, workspace Bridge, Mobile view state API.
   - `deviceToken` Achieves 8 hours of expired and active renewal.
   - `workspace-bridge` / `mobile-view-state` Verify Action `mobileConnectionId`.
   - Bootstream extracts snapshots in real time through desktop control cache workspace/task.
   - Reservations `/r/:token` The entrance, change the syntax to `deviceToken`.
   - (c) The implementation of single-cellular connection conflict management.

3. Desktop Main
   - Rebuild `webRemoteControlManager` Status model.
   - `start()` Change to create window runtime.
   - Add `createWorkspaceBridge()`.
   - Remote Bridge before creating strong verification `workspaceIdentity` and `remoteSessionId`.
   - Response `window-bootstrap-request`, return the current window synchronized workspace/task Quickshot.
   - Save & Exposure `mobileViewState`.
   - Remote workspace Bridge `createWebRemoteControlHost()` . The InitRemote path.

4. Web
   - Bootstrap is changed to the window level.
   - `remoteControlToken` Mode bypasses the Web Outlook login door and goes directly token Bootstream.
   - Normal `/web-remote` No token mode to keep login / waiting page.
   - Create window control spot first and get it `mobileConnectionId`, request further Bridge or report the view state.
   - click to update mobile view state or toggle workspace Bridge.
   - Cross Workspace No New `connectUrl`.
   - Still disables the direct creation of new remote workspace.

5. UI and Refresh
   - The desktop bomb layer displays the window level remote control status.
   - Optional display of mobile phone current workspace/task; If you want to subscribe to a new event, you must go `PlatformChannels` + `IPlatformService`, the hard-coding channel is banned.
   - desktop task to replace reload; Real-time inclusion is left to the official platform channel and to the source of the event.

6. Cleaning old models
   - Delete the workspace session token binding assumption.
   - Update `docs/web-remote-control/web-remote-control-architecture.md`.
   - Updates the name of the relevant test and fixture.

## Test plan

Relay Monometry:

1. Create window control session returns 8 hours `deviceToken` and `expiresAt`.
2. The same. `deviceToken` Second Mobile socket returns `session-conflict`.
3. No activity on the second page `mobileConnectionId` I don't think so.`workspace-bridge` / `mobile-view-state` Back `401 invalid-mobile-connection` or `409 session-conflict`.
4. Active mobile operation will slide up `expiresAt` No, Bootstream doesn't refresh.
5. Workspace Bridge creates mobile data socket and desktop Bridge socket attach.
6. Mobile view state update can be saved by clicking on window session.
7. Bootstream pulls a snapshot by desktop control socket; Desktop returns a specific error over time.

Desktop Main

1. `start(windowId)` No workspace contact.
2. `createWorkspaceBridge()` Can create host for local workspace.
3. `createWorkspaceBridge()` Reuse for remote workspace `remoteSessionId` Find target and request `workspaceIdentity` There.
4. Cut Bridge will release the old one. host/data Socket, but no equipment is rebuilt token.
5. `mobileViewState` Do not affect desktop tab/task.
6. `window-bootstrap-request` Returns the current window synchronized workspace/task Quickshot.

Web/UI Single measure:

1. URL The tape. `remoteControlToken` , do not render login pages, use them directly `deviceToken` Gets the window data.
2. URL No, I don't. `remoteControlToken` Visits `/web-remote` , still following the current Web Outlook login / waiting page logic.
3. Web first create window control etc. and save `mobileConnectionId`.
4. Click to update the mobile action desk and carry the active connection header.
5. Click on request Bridge, do not jump `connectUrl`, and carry an active conditioner.
6. Use remote task / workspace `workspaceIdentity` As quarantine key.
7. `connectRemote()` Continue to return explicitly unsupported in remote control mode.

Integrated validation:

1. Desktop opens remote control, cell phone scan into default workspace.
2. Mobile browsers can also access remote-controlled pages via 2-dimensional token without login.
3. Turn on the phone. `task-b`, desktop stays in `task-a`.
4. The cell phone is here. `task-b` Send messages and produce results.
5. Desktop manually cut to `task-b` And you can see the results of the end of the phone.
6. The second cell phone scan was the same token, saw the clashes.
7. The second cell phone is called directly. bridge/view-state HTTP API The old cell phone was not affected by the rejection.
8. Creates and opens normal under file workspace, and does not string up in a remote direction from the path.

Mechanical verification:

1. `pnpm lint`
2. `pnpm typecheck`

## Risks and trade-offs

1. Remount `Root` Cut workspace is easier and more stable than hot switch accessor, but cross workspace switch will be short-lived.
2. Only one resource Bridge, avoid more workspace RPC Multi-routing complexity.
3. Without strong real-time synchronization, make sure that the results are visible and lower than what is available. Zustand/broadcast Structure intrusion.
4. `deviceToken` is 8 hours of skiding short-term pairing token, 2D entrance not required to log in; Additional optional login enhancement checks, active revocations, rights tips and feau flag are still required before official release.

## Recommended landing order

Priority is given to window-level session and single phone control, and the processing experience is optimized:

1. Relay + shared type first landed.
2. Desktop Main states the window runtime.
3. Web Bootstream and task click migration.
4. To complement the desktop task to reload.
5. Updates documents and tests.

Each step can be independently validated and the old workspace level entrance retained for a period of time for the regression comparison.
