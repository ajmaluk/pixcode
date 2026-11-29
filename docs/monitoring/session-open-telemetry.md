# Session First time open ARMS Bury it.

## Objective

Recording the key time between the desktop console, Renderer from the pane acquire an already available session, to the first authority snapshot to finish rendering and enter a key time difference between Renderer, Windows Host, CLI Runtime and history session recovery phase. The current achievement of using pane acquire as the observational starting point for Renderer; The original user mouse event has not yet entered this unified link.

Only two new entries have been added to this programme ARMS Custom Event:

- `perf_ui_session_open_start`: The logical opening starts with a report once as the denominator for a sample without a result (crash, break-up, permanent jam).
- `perf_ui_session_open_result`: One report at the end of a success, failure or timeout. `value` Yes. `total_ms`.

Not sent separately for each phase ARMS event. Phase timed to local use of monotonic clock calculations in processes, by `v4/conversation/subscribe` It's... ACK Carry CLI/Host timing; Renderer summarizes the events in Result.

## Product boundary

- Only Desktop `desktop-continuous` Install Real ARMS reporter; Web/mobile `web-remote-replayable` Do Not Send ARMS.
- Only measures the process by which an already existing session is navigationed, restored or separated by the user. Empty drafts first create session, draft preheating session lift, and sending `createSession` All recovery success is "New" Task........ can not be sent `perf_ui_session_open_start/result`. New Task This indicator is entered only as a session after leaving the current pane and being opened in a visible fashion.
- Only once the user logic is open, no subscribe retry, same-sub or ACK The back and back of the frame as a new opening.
- `open_kind` Distinction `cold`,`warm`,`keep_warm`: Only create a new program and start this subscribe `cold` Open the carry Host/CLI/Renderer First frame phase Timing; `warm` and `keep_warm` Record this time when replaying existing program store `total_ms` with paper timing, but not with the last subscribe phase.
- session content, workspace path/identity, prompt, tool input output, MCP Server name and Skill The text is not allowed in. ARMS.
- `MCP` Starts is runtime parallel work, no MCP Connections are time-consuming and add to the total duration of the session screen; MCP The first model request awaits additional model requests for observation.
- `content_settled`(History patches, catalogues of plans, lazy loads of resources completed) are not the end point of this indicator; The end point of this indicator is the current stock entered `live`, the first snapshot of the target session is paper and interactive. Residues in the reconnect snapshot cannot end this opening alone.

## Time boundary

```text
R0 pane acquire
  -> R1 acquire / subscribe initiated
  -> Host prepare
  -> CLI process bootstrap (new processes only)
  -> CLI session restore / context / history / V4 projection
  -> initial frame ready / transport
  -> Renderer snapshot apply
  -> React commit
  -> paint + main-thread yield
R8 interactive_ready
```

`total_ms = R8 - R0`.(b) The time that passes through the process does not directly diminish the absolute duration of the different processes; Host/CLI Calculates the sensory time starting with apane acquire.

## ARMS Events

### `perf_ui_session_open_start`

`group=ui_perf`,`value=1`.properties:

| Fields            | Take Values                                                           |
| ----------------- | --------------------------------------------------------------------- |
| `session_open_id` | Opaque connection id opened by this logic                             |
| `session_id`      | Current session ID, maintain existing talk/session Association Policy |
| `open_trigger`    | sidebar/search/deeplink/reload Low base barrel                        |
| `open_kind`       | `cold` / `warm` / `keep_warm`                                         |
| `client_mode`     | `desktop-continuous`                                                  |

### `perf_ui_session_open_result`

`group=ui_perf`,`value=total_ms`. Except for the start event field, projects allow:

| Fields                                              | Meaning                                                                                                                                                           |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`                                            | `success` / `failed` / `timeout`                                                                                                                                  |
| `error_phase` / `error_code`                        | Failure phase and structure                                                                                                                                       |
| `total_ms`                                          | pane acquire → interactive_ready                                                                                                                                  |
| `renderer_prepare_ms`                               | nick subscribe initiates                                                                                                                                          |
| `host_prepare_ms`                                   | Host. Request received. CLI Subscribe Request sent                                                                                                                |
| `provider_registry_sync_ms`                         | (a) Historical field name; Current Record Host Waiting for this Envirronment Provider The time-consuming Registry readies does not mean crossing Environment sync |
| `task_meta_read_ms`                                 | Host Read session/task Time-consuming metadata                                                                                                                    |
| `cli_request_ms`                                    | Host Launch CLI Subscribe, request. CLI ACK                                                                                                                       |
| `cli_bootstrap_ms`                                  | New CLI Process ready; Reused process is empty                                                                                                                    |
| `cli_session_restore_ms`                            | CLI Accept conversion subscribe                                                                                                                                   |
| `initial_frame_encode_ms`                           | CLI Build initial frame encoding                                                                                                                                  |
| `initial_frame_transport_ms`                        | Initial flight ready.                                                                                                                                             |
| `renderer_snapshot_apply_ms`                        | rame Copy ProjectionStore application complete                                                                                                                    |
| `react_render_ms`                                   | snapshot apply → React commit                                                                                                                                     |
| `paint_to_interactive_ms`                           | React committee post-paint main threadyeld                                                                                                                        |
| `cli_process_state`                                 | `spawned` / `reused`                                                                                                                                              |
| `session_runtime_state`                             | `cold` / `warm`                                                                                                                                                   |
| `attempt_count`                                     | subscribe/retry Number                                                                                                                                            |
| `persisted_message_count`                           | Number of historical messages, only in numbers, not in text                                                                                                       |
| `snapshot_row_count`                                | Number of front-screen projects                                                                                                                                   |
| `snapshot_bytes`                                    | First Frame Size                                                                                                                                                  |
| `plugin_count` / `skill_count` / `mcp_server_count` | Number of low base                                                                                                                                                |

These stages are parallel, and do not require simple additions to the stages in the propertiers `total_ms`; Watch the board. `total_ms` Mainly, attribute to the stage field.

## CLI/Host Internal Timing

`openTiming` Only allowed to appear `v4/conversation/subscribe` ACK, do not enter sessions-index, workspace-config, resync or review snapshot:

- Host:`hostPrepareMs`,`providerRegistrySyncMs`,`taskMetaReadMs`,`cliRequestMs`; These timings are now all mapped to the end. ARMS Resault's snake_case field.
- CLI:`cliBootstrapMs`(new process)`cliSessionRestoreMs`,`initialFrameEncodeMs`; These timings are now all mapped to the end. ARMS Resault's snake_case field.
- Renderer:`rendererPrepareMs`,`initialFrameTransportMs`,`rendererSnapshotApplyMs` By the Renderer local monotonic clock, `reactRenderMs` Calculate with snapshot apply to React committee, and map to ARMS result.
- CLI Returning simultaneously `sessionRuntimeState` and `snapshotRowCount`;`cliProcessState` By Host whether or not runtime is reused.
- `plugin/skill/memory/history` It's a more detailed phase. ARMS; If the core of the line is abnormal, then it's already in place. CLI/Host debug/trace A second level of diagnosis to avoid zooming each session into multiple events.

Skill Discovery can read every one. `SKILL.md` Parsing metadata, but not loaded at session open Skill Text to the context of the model. MCP The connection can be started in parallel after the runtime construction, and the first model turns waiting for the tool to be registered.

## Heavy, failed and sampled.

- `session_open_id` Generate in Renderer and pass through this logic open; retry/recovery Reuses the same ID.
- start/result Events by ARMS Watch the sidewalk. fire-and-forget, do not block UI or protocol.
- Desktopend start/result 100 per cent reporting; Do not add phase-by-stage events, not stream/delta Level reported.
- More than session-open Watchdog Call to Report `status=timeout`; Available when process crashes, window destruction leads to no result start/result The shortfall is estimated to be incomplete.
- Details `plugin/skill/memory/history/projection` The sub-phase is only available. CLI/Host Structure debug/trace Not as high frequency ARMS event.
