# Desktopend "Application to start up, poignantly enter" phased burial point design

> Date: 2026-06-17 Responsible: Data & Visualization & Range: Distinction of Start-up Chain "Procedure Create Users to Enter" into 7 paragraphs, with separate sections ARMS `sendCustom` Reported for subsequent performance optimization. Replaces the existing renderer-only internal rendering `perf_ui_first_screen`.

## Background and issues

Existing `perf_ui_first_screen`(See `docs/monitoring/performance-monitoring.md` The time horizons are:

- Start: start of the start of the period for the newer JS round `main.tsx` Modular Layer `performance.now()`)
- End: React first call()`pixcode-react-startup-ready` Events)

Online average, 75ms. It's ** covering only the fraction of the renderer's internal rendering**, leaving out the big points of the user's subjective feeling:

- Electron runs with its own cold start (process creation main JS)
- Main Process Initialization, Window Creation (main JS ) loadURL)
- Enderer Process Starts, HTML Shell, roundle download/ parsing
- ** Start-up door block after React committee** (maxicolysis / processer start / workspace recovery) - this period `RootStartupLoading`, input box not available

** Objective**: To report the total length of time that the process creation input box is really available and to break down into the attributable phase and position the optimisation point.

## Objectives and non-objectives

** Objective**

- Add a new "start to enable input" total time-consuming + 6 subdivision stages, all in ARMS `group=ui_perf`.
- Reset Existing `perf_network_*_dns_ms` The "One Event Name in Each Stage" paradigm allows each segment to be stabilized. mean/p50/p90/p99.
- All (100%) and every process is cold-started only once.

** Non-target**

- No changemain / preload / IPC Definition of channel - reuse of existing `PlatformChannels.ReportArmsCustomEvent` Chains and `additionalArguments` (c) Injecting mechanisms.
- Don't move. `perf_ui_first_token` / `perf_ui_message_complete` / `perf_ui_stream_stall` Three incidents.
- Do not cover the secondary window / reload when running (first link to the main window only).

## Why use "independent events at each stage" instead of "single events"

ARMS Report links (%1)`desktopMainIpcRemote.ts:126-148` In there, just... `value` Map to Standard Numeric Indicators `metric_value` It's stable. mean/(b) Segregation aggregation; `properties` It's for dimensions/counting. Existing network sites (in thousands of US dollars)`performance-monitoring.md:155-156` It's just used **`perf_network_*_duration_ms`(total)+ `perf_network_*_dns_ms`(phased)** Individual events are divided in stages, with no bet that propertiers numbers can be aggregated. This design follows the validated paradigm.

## Time anchor and cross-process clock

Start at **main process**, end at **renderer process**, two processes `performance.now()` The originals are different** and are non-derogable**. Unified **epoch ms**:

- anchor `T0 = process.getCreationTime()`(Epoch ms, Main / Renderer created by the main process)
- Harmonization of remaining borders `Date.now()`

All stages are reduced in one place in the renderer, seven times at a time, avoiding dispersive calculations.

### Seven.

| Tags | Collection Location                                                          | Process  | Meaning                                |
| ---- | ---------------------------------------------------------------------------- | -------- | -------------------------------------- |
| `T0` | `process.getCreationTime()`                                                  | main     | Process Creation (Occupational Points) |
| `T1` | `main/index.ts` Top of the module, first row `Date.now()`                    | main     | Main JS Start                          |
| `T2` | `app.whenReady().then` Turn back to the entrance (index.ts:981)`Date.now()`  | main     | Frame Ready                            |
| `T3` | Main Window `loadURL` Before Call `Date.now()`                               | main     | Start loading renderer                 |
| `T4` | `renderer/src/main.tsx` Top of module `Date.now()`                           | renderer | Bundle Start                           |
| `T5` | `pixcode-react-startup-ready` When Trigger `Date.now()`                      | renderer | React first session                    |
| `T6` | Activate Door Ban `isStartupRenderBlocked` By `true→false` Time `Date.now()` | renderer | Input Box Available                    |

### Seven phases (neighborship)

| Event Name (in%2)`group=ui_perf`) | `value`             | Intersection                        | Optimizing pointing                                                         |
| --------------------------------- | ------------------- | ----------------------------------- | --------------------------------------------------------------------------- |
| `perf_ui_launch_to_input`         | ** Total duration** | `T6 - T0`                           | User's subjective "start to use" master indicator                           |
| `perf_ui_launch_electron_init_ms` | `T1 - T0`           | Process Create Main JS              | Electron Binary + V8 Start (basically uncontrollable, looking at baseline)  |
| `perf_ui_launch_app_ready_ms`     | `T2 - T1`           | main JS → whenReady                 | Synchronise Initialization                                                  |
| `perf_ui_launch_window_ms`        | `T3 - T2`           | whenReady → loadURL                 | Start-up configurations such as windows/data directories/network strategies |
| `perf_ui_launch_renderer_load_ms` | `T4 - T3`           | loadURL bundle execution            | HTML Shell, roundle download/ parsing                                       |
| `perf_ui_launch_react_commit_ms`  | `T5 - T4`           | bundle → React commit               | Renderer Internal Render (= old) `perf_ui_first_screen` Semantic)           |
| `perf_ui_launch_startup_gate_ms`  | `T6 - T5`           | React committee input box available | Secular / prevention / workspace recovery                                   |

Each `properties` The tape. `session_id`(Same start-up connection key, use `T0` Whether to create or renderer_id) so that the seven pieces can be spelled back to start once.

## Data stream

```
main process
  T0 = ​​process.getCreationTime() // anchor point
  T1 = Date.now() (top of index.ts module)
  T2 = Date.now() (app.whenReady callback entry)
  T3 = Date.now() (before main window loadURL)
    └─ Serialize {T0,T1,T2,T3} and inject webPreferences.additionalArguments
       In the form of --pixcode-launch-marks=<json> (precedent: --device-id= of desktopWindowChrome.ts:283)
         │
renderer process
  Parse {T0,T1,T2,T3} from process.argv (precedent: preload/index.ts:14 read argv)
  T4 = Date.now() (top of renderer/src/main.tsx module)
  T5 = Date.now() (pixcode-react-startup-ready, one-time)
  T6 = Date.now()  (Root: isStartupRenderBlocked true→false)
    └─ Calculate 7 segments uniformly at T6 → reportUiLaunchStages(...)
       → uiPerfArmsTelemetry singleton reporter.reportArmsCustomEvent × 7
       → window.pixcode.reportArmsCustomEvent → IPC → armsRum.sendCustom
```

The public dimensions (app_version / arms_env / data_mid / platform / renderer_id) are consolidated by the Main Handler and are not filled over again on the UI side.

## Endpoint T6 Determination and Boundary

- **T6 Definitions**`Root.tsx` It's... `isStartupRenderBlocked`(L547by `shouldShowRootStartupLoading` Calculated by `true→false` The moment of the flip -- right now. `RootStartupLoading` Back off. `LexicalChatInput` mounts and edits. In Root, add one. `useEffect` Listen to that Boone flip. Turn it over. `false` Organisation `T6` and triggers reporting (sure that each process is only triggered once).
- ** Unlogged / WelcomeScreen Boundary**: `shouldShowRootStartupLoading` Yes. `welcomeScreenOpen` Back `false`(`rootStartupGate.ts:47`), i.e., the door is forbidden to "clean up" but shows a login page,** without input box**. Started** Not reported** `perf_ui_launch_to_input` The main link (which is not "able to enter") avoids contamination distribution. Method of determination: T6 jumps in whole batch if it is in the WelcomeScreen state at the time of trigger. It is only reported that it has been entered into the start-up of normal access to the work area.
- **reporter injection sequence**: compared to old `perf_ui_first_screen` Different, T6 occurred after Root Mount, when the door was blocked, and the reporter was long ago `setUiPerfArmsReporter` Injection,** not required** `pendingFirstScreenPayload` Suspended replenishment logic (this logic is deleted with old events).

## The clock is strong.

- `Date.now()` It is a wall clock, which may theoretically cause negative/jump changes when the intermediate system is activated. Each paragraph `value` I'm sorry. `Math.max(0, Math.round(...))`(To follow existing agreement).
- Sentry: Total duration `T6 - T0` If > `LAUNCH_TO_INPUT_SANITY_MAX_MS`(e. g. 300,000 ms / 5m) Considered abnormal, whole batch discarded and `logger.warn` No, no, no, no.
- `process.getCreationTime()` It's possible to return on very few platforms. `null`/`-1`; This is a time when the whole batch has jumped (unable to match the anchor points). `logger.warn`.

## Existing `perf_ui_first_screen` Treatment: abandoned, completely replaced

His semantics are being `perf_ui_launch_react_commit_ms`(`T5 - T4`) Full coverage. Cleaning up together:

- `uiPerfArmsTelemetry.ts`: Delete `UI_PERF_EVENT_FIRST_SCREEN`,`reportUiFirstScreen`,`pendingFirstScreenPayload` and `setUiPerfArmsReporter` within the by-product branch.
- `renderer/src/main.tsx`: Delete `uiFirstScreenStartedAt` and `pixcode-react-startup-ready` Call in listening `reportUiFirstScreen` Part of the case (the incident itself is monitored and retained - T5 still needs it).
- Test / Document `perf_ui_first_screen` . Replace the entry with the new event.

> Note: The historical board of old events is broken. Accepted with the demand side (targeting a more complete start-up link, with the old 75ms segment integrated into the new link).

## Changes to the list of documents

| Documentation                                                | Changes                                                                                                                                                        |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/desktop/src/main/index.ts`                         | Top of the module `T1`;`whenReady` Turn back on the entrance. `T2`; Remove `T0=process.getCreationTime()`                                                      |
| `packages/desktop/src/main/desktopWindowLifecycle.ts`        | `loadURL` Preface `T3`; Take it. `{T0,T1,T2,T3}` Injecting Main Window `additionalArguments`                                                                   |
| `packages/desktop/src/preload/index.ts` Or renderer entrance | From `process.argv` Parsing launch marks, exposed to renderer                                                                                                  |
| `packages/desktop/src/renderer/src/main.tsx`                 | Remember `T4`;`pixcode-react-startup-ready` Note. `T5`(Remove old `reportUiFirstScreen` Call)                                                                  |
| `packages/ui/src/Root.tsx`                                   | `useEffect` Listening `isStartupRenderBlocked` Flip `T6`, assemble Marks `reportUiLaunchStages`(includes WelcomeScreen skipping the decision)                  |
| `packages/ui/src/lib/uiPerfArmsTelemetry.ts`                 | Add `reportUiLaunchStages(marks)` Article 7; Delete `reportUiFirstScreen` and residual logic; Add constant                                                     |
| `packages/ui/src/lib/uiPerfArmsTelemetry.test.ts`            | Delete the old first_screen example; Add: 7 payload correct, negative clamp zero, sentinel discards, WelcomeScreen skipping, reporter not injected in misadult |
| `docs/monitoring/performance-monitoring.md`                  | Organisation `perf_ui_first_screen` 7 for `perf_ui_launch_*`                                                                                                   |

## Constant

| Constant                                          | Value                       | Location               |
| ------------------------------------------------- | --------------------------- | ---------------------- |
| `UI_PERF_ARMS_GROUP`                              | `"ui_perf"`(reused)         | uiPerfArmsTelemetry.ts |
| `UI_PERF_EVENT_LAUNCH_TO_INPUT` Wait 7 Event Name | See table above             | uiPerfArmsTelemetry.ts |
| `LAUNCH_TO_INPUT_SANITY_MAX_MS`                   | `300000`                    | uiPerfArmsTelemetry.ts |
| `LAUNCH_MARKS_ARGV_PREFIX`                        | `"--pixcode-launch-marks="` | Shared constant        |

## Error Handling

- All internal reports. try/catch, Lose only `logger.warn`, do not block the start-up of the main process (continue existing agreement).
- Reporter returns silently when not injected (t6 is injected, normal does not trigger).
- The missing anchor (T0 invalid / argv does not resolve the marks) skips the whole batch, and does not release part of the data.

## Test

- ** Monometric**`uiPerfArmsTelemetry.test.ts`):
  - Organisation `{T0..T6}` 7 Payloads name/group/value Correct. Neighborhood calculations are correct.
  - A negative part (clock echo) is a negative part, and the value is zero, the rest is normal.
  - The total length of time > Sentry threshold whole batch is not issued.
  - The WelcomeScreen logo is the true whole lot of unsolder.
  - Reporter's not injected/ Reporter's throwin' the wrong buttons and don't throw 'em, don't block 'em.
- ** Local Validation** (`arms_env=local`):
  - Cold Start Login main log `beforeReport` Seven in turn `custom:perf_ui_launch_*` And, total, the sum of the paragraphs.
  - Sections of magnitude `react_commit` Should be close to the old first_screen ~75ms.
  - No cold start login. `perf_ui_launch_to_input`.
  - Return:`perf_ui_first_token` / `perf_ui_message_complete` / `perf_ui_stream_stall` Not affected.

## Future adjustable items (non-current)

- `react_commit` / `startup_gate` If you find a large head, you can then break it down (e. g. workspace recovery vs programr starts).
- We've got a stable mass. p50/p90/p99 Set a baseline warning for start-up performance.
- A secondary window / reload link is not mixed with a cold starter distribution if it is monitored.
