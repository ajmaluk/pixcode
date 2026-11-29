# Browser Use Built-in WebView Video Recording Spec

> Status: 2026-08-14 revised implementation (Electron MediaRecorder / WebM).
>
> Goal: ordinary plugins such as `video2code` record PixCode built-in browsers through official Browser Use SDK removing
> Playwright/independent Chromium dependencies; ordinary plugins obtain no raw CDP/Electron permissions.
>
> This capability releases Browser Use plugin `0.3.0`, version/recording-document asset contracts
> `2026-08-14-browser-use-plugin-version-0-3-0-spec.md`.

## 1. Feature Summary

| Field            | Value                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Reuse built-in `<webview>`/Browser Use interaction links producing WebM external video encoders independent                                       |
| Capability       | Browser Use embedded WebView scenario recording                                                                                                   |
| Change layer     | validation / commit-effect / transient state / artifact materialization                                                                           |
| Operating mode   | implementation handoff                                                                                                                            |
| Primary seeds    | `BrowserGuestManager`, `DesktopBrowserScreenshotSurfaceCoordinator`, `BrowserControlMainBridge`, Browser client `Tab`                             |
| Out of scope     | Third-party plugin raw CDP; separate Chromium; whole PixCode window recording; recording tasks task snapshots; other video-processing transcoding |

## 2. Product and Security Decisions

1. Third-party plugins official `node_repl` Browser Use SDK `Tab.recording.*` only; permission boundaries
   `browser-use@pixcode-plugins-official` controlled plugin manifests high-privilege browser runtimes declare none.
2. v1 records controlled IAB tab WebView composited content. Page interactions/pictures same guest same
   CDP timelines Playwright browser/context creation none.
3. Asynchronous `start/status/cancel`, each BrowserControl command existing 30-second transport budgets;
   maximum 90-second recordings stateless `node_repl` calls unoccupied.
4. Recording actions restricted DSL (wait/click/type/hover/move/scroll/scrollTo/wheel/drag/waitFor), no
   `eval`/arbitrary scripts. Selectors CSS selectors; interactions CDP trusted input.
5. Recording Electron `session.setDisplayMediaRequestHandler` target guest `WebFrameMain` targeted authorization
   PixCode-owned hidden recorder renderers; renderers Chromium `MediaRecorder` direct VP8 WebM encoding.
   JPEG frames collection none, FFmpeg startup none, PATH/user-installed system software dependence none.
6. Recorder renderers one-time memory sessions main-specified target frames capture only; WebM chunks
   `MessagePort` streaming main disk writes. Recorded web pages/ordinary plugins capture streams, recording chunks, IPC permissions none.
   Recording surface leases explicit `surfaceScaleMode=unscaled`: owner renderers lease durations requested
   viewport temporary 100% free-size composition surfaces user-saved Fit/fixed preview ratios rewrite none; release React
   derived states automatic recovery. Original display streams trusted renderer canvases normalized requested
   viewport/fps `MediaRecorder`, high-DPI product-resolution leakage avoidance Fit low-definition surfaces
   target-resolution upscaling masquerade forbidden.
7. Main WebViews/short-term recording products only. Hosts `recordingStatus` completion responses WebM atomically
   workspaces model-visible paths final paths. Models main temporary paths direct dependence none.
8. Current Browser Use backends pure CLI, Server remote, uninjected Desktop IAB executors
   `backend_unavailable`; forms browser runtimes none.

## 3. Impact Brief

### 3.1 UI Surface Matrix

| User scenario                              | UI entry                                | Shared implementation                               | Display/draft owner                                    | Validation/gating                                                 | Commit action                         | Authority/persistence                          | Mode boundary                        | Must remain isolated from           |
| ------------------------------------------ | --------------------------------------- | --------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------- | ------------------------------------ | ----------------------------------- |
| Desktop tasks record current web pages     | Browser Use side pane                   | Current `UnifiedBrowserView` guest                  | Renderer tab shells + main recording jobs              | Official Browser Use runtimes, session/tab scopes, 90-second caps | Host materializes WebM into workspace | Job/main temp/workspace files; task DB none    | `desktop-continuous`                 | Other window/workspace/session      |
| Mobile remote-control recording initiation | `/remote` attached Desktop shared hosts | Same Desktop IAB guest/executor                     | Desktop main                                           | Trusted `clientMode` + workspaceKey + remoteSessionId             | Same Host workspace paths             | Replayable snapshots none                      | `web-remote-replayable` carrier only | Independent mobile browser runtimes |
| Hidden panels/Fit preview recording        | No new UI                               | Screenshot surface prepare/release                  | Main transient leases + renderer-derived 100% surfaces | Guest generations, surface identity, 100% scales, watchdogs       | Release surfaces post-capture         | No persistence; user preview zoom rewrite none | Desktop Electron                     | Relay/task recovery                 |
| Remote workspaces                          | Existing remote workspace tasks         | Existing Desktop IAB executors reachable reuse only | Desktop main + Host remote backends                    | workspaceIdentity + remoteSessionId; otherwise fail closed        | Backend uploads remote workspaces     | Remote files                                   | Remote workspace scopes              | workspacePath-only equality         |

### 3.2 Shared And Divergent Behavior

| Concern           | Shared across surfaces                          | Deliberately different                                                                      | Why it matters                                                        |
| ----------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Browser authority | BrowserControl session/tab authority            | Ordinary plugins CDP direct access none                                                     | Recording official plugin gate bypass none                            |
| WebView residency | Screenshot/recording background surfaces shared | Recording leases longer bounded watchdogs 100% surfaces; screenshots current preview scales | Hidden panels native-clarity frames permanent throttling disable none |
| Artifact path     | Models workspace final paths only               | Main temporary paths host↔main internal only                                                | Remote Agents Desktop temporary paths reading avoidance               |
| Delivery          | Task/session message streams unchanged          | Mobile BrowserControl shared-host RPC only                                                  | Continuous/replayable semantics mutual spread none                    |
| Encoder           | All Desktop IAB forms VP8 WebM                  | MIME support recorder renderer startup probing                                              | System FFmpeg availability recording prerequisites none               |

### 3.3 Feature Relationships

| Rank           | From                          | Semantic edge                          | To                                                         | Condition                                   | Why inspect it                               | Evidence                       |
| -------------- | ----------------------------- | -------------------------------------- | ---------------------------------------------------------- | ------------------------------------------- | -------------------------------------------- | ------------------------------ |
| must-inspect   | embedded browser recording    | records guest from                     | Browser Use side-pane guest                                | Same tab/generation                         | Pictures/interactions same source            | Manager runtime tests          |
| must-inspect   | recording job                 | holds bounded lease through            | screenshot surface coordination                            | Capture phases only                         | Hidden panes frame emission                  | Coordinator/manager tests      |
| must-inspect   | recording surface             | temporarily overrides display scale of | owner renderer free-size canvas                            | Recording leases only                       | Fit/50% recording source resolutions none    | Renderer + coordinator tests   |
| must-inspect   | recording artifact            | materialized by                        | Host browser bridge                                        | Completed statuses + validated output paths | Main temp paths leakage none                 | Bridge tests                   |
| must-inspect   | third-party video2code plugin | executes through                       | official stateless Browser Use MCP                         | Official plugins enabled                    | Plugin high privileges none                  | Manifest/docs tests            |
| invariant-only | recording transient state     | must-not-enter                         | desktop/mobile task delivery                               | All client modes                            | Replayable/continuous unchanged              | Protocol diff + tests          |
| invariant-only | recording scope               | isolated by                            | workspace key + remoteSessionId + session + tab generation | Every command                               | Workspace/session cross-wiring prevention    | Protocol/manager tests         |
| evidence-only  | recording capability          | covered by                             | schema/client/main/bridge/runtime evidence                 | Accepted cases                              | Type-only real frame-capture tests avoidance | Focused tests + Electron smoke |

### 3.4 State Owners And Commit Sinks

| State/fact                | Draft/display owner                | Authoritative owner                                       | Commit command/service            | Persistence/cache               | Evidence                        |
| ------------------------- | ---------------------------------- | --------------------------------------------------------- | --------------------------------- | ------------------------------- | ------------------------------- |
| Recording id/status/phase | Browser SDK serialized results     | `BrowserGuestManager` process-local job registry          | `recordingStart/status/cancel`    | 1-hour bounded temporary states | Manager tests                   |
| WebView media streams     | No UI drafts                       | Target guest `WebFrameMain` + isolated recorder renderers | `getDisplayMedia`/`MediaRecorder` | WebM chunk streams              | Recorder tests + Electron smoke |
| Capture residency         | Renderer background surfaces       | Desktop main coordinator                                  | Prepare/release leases            | No persistence                  | Surface tests                   |
| Recording surface scales  | Renderers prepare payloads derived | Desktop main recording leases                             | `surfaceScaleMode=unscaled`       | Preview zoom states writes none | Renderer/coordinator tests      |
| Final WebM paths          | Browser SDK results                | Workspace filesystems / remote backends                   | Host artifact materializers       | User workspace files            | Bridge/materializer tests       |

### 3.5 Must-Preserve Invariants

- `workspaceKey = workspaceIdentity?.trim() || workspacePath`, remote identity/`remoteSessionId` retained.
- Recording ids authorization credentials no; status/cancel complete BrowserControl scopes revalidated.
- Same tabs one recording maximum; recording `captureActive=true`, 32-tab LRU tab eviction forbidden.
- Turn/session/window/tab ends running recordings cancellation MediaRecorder/media tracks stopping recorder
  renderers, file handles, MessagePorts closure surface/cursor overlay release.
- Completion/failure/cancel one-time display-media handlers cleanup; failed products artifacts exposure none.
- Recording surface ready requested viewport/`surfaceScale=1`; Fit/50% preview surfaces
  main acceptance forbidden. Release/failure/cancel user original preview zoom recovery 100% persistent states none.
- High-frequency chunk logs `debug` only production chunk `info` none.
- Output paths current workspaces; `..` escape/absolute cross-root overwrites rejected.
- Desktop `continuous` mobile replayable states splicing none; mobile independent Host/Agent/browser runtimes none.

### 3.6 Codegraph Evidence

Current environments `codegraph` commands unavailable feature graph seeds/`rg` two-layer calls:

| Seed                                                 | Query           | Direct callers / key path                               | Depth | Interpretation                                |
| ---------------------------------------------------- | --------------- | ------------------------------------------------------- | ----: | --------------------------------------------- |
| `BrowserGuestManager.execute`                        | callers/callees | Host requests → main runners → manager → guest CDP      |     2 | Recording command authority/real guest owners |
| `DesktopBrowserScreenshotSurfaceCoordinator.prepare` | callers         | Manager screenshot paths → renderer background surfaces |     2 | Recording hidden-pane wake leases reuse       |
| `createBrowserControlMainBridge`                     | callers/callees | Agent services → host pending maps → main results       |     2 | Final artifact materialization sinks          |
| `Tab`                                                | affected API    | Browser client facades → BrowserCommand schemas         |     2 | Plugin-facing async recording APIs            |

### 3.7 Graph Drift / Delta

- `capability.browser-webview-video-recording`, `state.browser-recording-job-registry`,
  `evidence.browser-webview-video-recording-tests`.
- Recording/screenshot surfaces, stateless Browser Use MCP, workspace keys, desktop/mobile delivery boundaries
  semantic edges planning-mode feature graph writeback.

## 4. States and Timing

### 4.1 State Machines

```text
                start(scope, tab, actions)
 idle ------------------------------------------------> preparing
                                                        |
                                                        | surface ready + recorder started
                                                        v
                                                     capturing
                                                        |
                                                        | actions finished
                                                        v
                                                     finalizing
                                                        |
                             +--------------------------+------------------+
                             |                                             |
                             v                                             v
                          completed                                     failed
                             |
                             | Host validates/materializes outputPath
                             v
                       workspace artifact

 preparing/capturing/finalizing -- cancel | turn/session/window/tab end --> cancelled
 completed/failed/cancelled -- TTL -------------------------------------> cleanup
```

### 4.2 Event Order

```text
Browser client      node_repl/Browser SDK      Host       Desktop main       owner renderer        recorder / target
      | recording.start(options) |               |              |                    |                    |
      |-------------------------->| BrowserCommand|              |                    |                    |
      |                           |-------------->| parentPort   |                    |                    |
      |                           |               |------------->| sync CSS viewport  |                    |
      |                           |               |              |-- prepare(unscaled)->|                    |
      |                           |               |              |<-- ready(scale=1) ---|                    |
      |                           |<--------------| running{id}  |                    |                    |
      |<--------------------------|               |              | getDisplayMedia(target WebFrameMain)       |
      |                           |               |              |<========== MediaRecorder =================>|
      |                           |               |              |<--------- WebM chunks ---------------------|
      | recording.status(id,out)  |               |              |                    |                    |
      |-------------------------->|-------------->|------------->| completed(temp.webm)|                    |
      |                           |               |              |-- release --------->| restore preview   |
      |                           |               | copy/upload + rewrite path                                   |
      |                           |<--------------| workspace WebM|                    |                    |
      |<--------------------------|               |              |                    |                    |
```

`recording.start` tasks startup capture/encode waits none; each `status` fresh JS kernels string ids
readdressing. Browser/tab continuity BrowserControl registries JS globals no.

## 5. Protocols and APIs

### 5.1 BrowserCommand

- `recordingStart { tabId?, options }`
- `recordingStatus { recordingId, outputPath? }`
- `recordingCancel { recordingId }`

`options` `viewport`, `fps`, `maxDurationMs`, `settleMs`, `showCursor`, restricted `actions[]`.
Default viewport 1280×720, 25 fps, maximum 60 seconds; schema hard caps 90 seconds. `jpegQuality` unpublished old-call
compatibility fields new recorders ignore subsequent protocol major versions removal.

### 5.2 Browser client

```js
const job = await tab.recording.start({
  viewport: { width: 1280, height: 720 },
  actions: [
    { type: "wait", durationMs: 800 },
    { type: "click", selector: "#start" },
    { type: "scroll", deltaY: 600, durationMs: 1000 },
  ],
});

const status = await tab.recording.status(job.id, {
  outputPath: "recordings/demo.webm",
});
// status.status === "completed" status.artifact.path workspace final paths.
```

## 6. Case Planning

### 6.1 Boundary Decisions

| Boundary        | Decision                              | Includes                                | Excludes / prunes                               | Source                                 |
| --------------- | ------------------------------------- | --------------------------------------- | ----------------------------------------------- | -------------------------------------- |
| Browser runtime | Existing IAB guests recording only    | Desktop shared-host / mobile attached   | Plugin Playwright, independent Chromium         | User requirements + runtime boundaries |
| Duration        | Async jobs schema maximum 90 seconds  | Capture + encode phase polling          | Single 600-second node_repl calls               | 120-second tool caps                   |
| Interaction     | CSS selectors + trusted CDP input DSL | URL2Video common actions                | eval, custom JS, network requests               | Browser safety                         |
| Artifact        | Host workspace materialization        | Local copies; existing backends uploads | Main temp path exposure                         | Process responsibility                 |
| Encoder         | Chromium MediaRecorder                | VP8 WebM; startup `isTypeSupported`     | FFmpeg, external binaries, independent Chromium | Zero-install dependencies              |
| Delivery        | Browser RPC only                      | Desktop continuous, mobile carriers     | Task snapshot/replay queues                     | Remote architecture                    |

### 6.2 Accepted Cases

`E2E status` columns **actual landed automation**, plans no. Recording-link modifications check here layers additions.

| Case ID | Setup                                                                    | Action                              | Assertions                                                                                                                     | Evidence layers                  | E2E status                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------- | ------------------------------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BVR01   | Visible IAB animation pages                                              | start → wait/click/scroll → poll    | WebM nonempty resolution/fps/duration correct interactions same videos                                                         | Schema + client + main + file    | ✅ focused unit (`browserGuestManager.test.ts` BVR01/BVR04, `browserVideoRecorder.test.ts`, recorder injection) + ✅ Electron smoke (`scripts/browser-webm-recording-smoke.mjs`: EBML headers, real playback resolutions, seek real durations, picture dynamic ratios, measured decode frame rates)<br>⬜ Gap: smoke recorder direct manager DSL actions absent "interactions same videos" automation evidence absent |
| BVR02   | Browser side panes hidden                                                | Start recording                     | Surface leases frame capture completion release                                                                                | Main + renderer/CDP              | ✅ focused unit (`browserGuestManager.test.ts`: prepare invalidation, recording invalidation, leases other webContents three frame-capture absence lease returns)<br>⬜ Gap: hidden pane real surface runtime probes                                                                                                                                                                                                  |
| BVR03   | Two sessions/tabs                                                        | Foreign recording ids status/cancel | Fail closed statuses/paths returns none                                                                                        | Protocol + main                  | ✅ focused unit (cross-session status, cross-session cancel original jobs alive, wrong tabId)                                                                                                                                                                                                                                                                                                                         |
| BVR04   | Active recordings                                                        | Turn/session/window/tab ends        | Stop/ack/release/cursor cleanup cancelled states                                                                               | Main lifecycle                   | ✅ focused unit (endTurn / closeSession / closeWindow each cancelled + recorder.cancel + lease release; recorder external abort recovery cases)<br>⬜ Gap: closeTab entries unit tests absent                                                                                                                                                                                                                         |
| BVR05   | Same-tab active jobs                                                     | Start second recordings             | Structured execution errors; first tasks continue                                                                              | Main states                      | ✅ focused unit (execution_error, second recorders absent, first jobs running)                                                                                                                                                                                                                                                                                                                                        |
| BVR06   | Output `../outside.webm`/`.mp4`                                          | Completed status materialization    | Path escape/wrong extensions rejected workspace-external writes none                                                           | Host IO                          | ✅ focused unit (`browserRecordingArtifactMaterializer.test.ts` four + `browserControlMainBridge.test.ts` materialization)                                                                                                                                                                                                                                                                                            |
| BVR07   | Chromium VP8 WebM unsupported/recorder renderer crashes                  | Start/finish capture                | Failed statuses recorder unavailable; artifacts faking none                                                                    | Main recorder                    | ✅ focused unit (`electronBrowserWebmRecorder.test.ts`: MIME allowlists, renderer crashes, MessagePort unexpected closures, disk-write failures; `browserGuestManager.test.ts`: recorder unavailable → failed artifacts absent)                                                                                                                                                                                       |
| BVR08   | Mobile attached local workspaces                                         | Recording RPC                       | Runtime/snapshot creation none; workspace/session/tab scopes                                                                   | Host/protocol                    | ⚠️ Partial: `scopeKey` `clientMode` unit tests web-remote clients Desktop jobs lookup absent. `attachGuest` options `clientMode` unaccepted layer mobile-attached tabs construction impossible "runtime/snapshot creation none" host/server layers validation                                                                                                                                                         |
| BVR09   | Tab current previews Fit/50%, recording requests same/different viewport | start → prepare → capture → release | Renderers temporary requested viewport 100% composition; ready scale=1 only; completion/failure original preview zoom recovery | Shared payload + main + renderer | ✅ focused unit (`browserScreenshotSurfaceCoordinator.test.ts` scale=1 only; `UnifiedBrowserView.test.ts` UI temporary switching; `browserGuestManager.test.ts` main viewport override restoration)<br>⬜ Gap: Electron runtime smoke zoom restoration uncovered                                                                                                                                                      |

**Coverage notes**

- `scripts/browser-*-smoke.mjs` Electron GUI/screen-recording permissions **CI unintegrated** manual/local gates. Recording-link changes manually
  `pnpm --filter @pixcode/desktop test:browser-webm-recording-smoke`.
- `packages/desktop/test/*.test.ts` (non-e2e unit tests) `tsconfig` includes none type errors `pnpm typecheck` interception none.
- `browserVideoRecorder.ts` `width/height/fps/durationMs/frameCount` input-derived WebM parsing none.
  Electron smoke container real resolutions/durations unit-layer field assertions tautological.

### 6.3 Pruning Decisions

- Browser UI recording buttons none; plugin/agent API entries. `packages/ui` transient surface requests derived
  100% capture layouts controls none user preview zoom states writes none.
- SSH/WSL/Docker × actions full permutations none; workspace materializer local/remote representatives sufficient,
  BrowserControl unreachable remote/server forms structured `backend_unavailable`.
- Conversation-session E2E none; conversation/session state semantics unchanged. Protocols, manager, Host, real Electron
  smoke recording links direct media encoding provider conversation fixtures avoidance.

## 7. Completion Gates

- `video2code` Playwright Python imports, browser install/launch checks, independent Chromium startup scripts none.
- Official Browser Use documentation/manifests `Tab.recording.start/status/cancel`, fresh-kernel examples executable.
- Visible/hidden IAB guests playable VP8 WebM; recordings DSL-triggered real interactions.
- Recording owner renderers `surfaceScale=1`; current previews Fit/fixed non-100% native-size
  surface streams release original preview ratios recovery.
- FFmpeg uninstalled PATH ffmpeg/ffmpeg.exe absent recording startup/completion.
- Temp artifacts Agents direct returns none; output path escapes rejected.
- Lifecycle cancel, scope isolation, surface leases, tab LRU capture protection automation evidence.
- Task/replayable snapshot fields none; workspaceIdentity/remoteSessionId/clientMode passthrough no regression.
- Focused tests, `pnpm typecheck`, `pnpm lint`, one real Electron recording validation.
