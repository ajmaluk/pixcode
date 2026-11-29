# Desktop Readerer User Operation Trace

## Status

- This is the implementation norm for the linguistic Trader user-operater `Electron Desktop Renderer '.
- Add Only `ui_action` Span; Web, cell phones, Host, CLI, RPC and PixCode Protocol doesn't access.
- `/event/report` Keeps the current events, fields and count, and does not use the Catalog.

## Structure

```text
User operations
  -> Renderer Feature Catalog
  -> Renderer creates/ends ui_action
  -> Renderer bounded batching
  -> Main Transparent Broker
  -> OTLP
```

Main distributes only greyscale configurations, validates the watch and uses its own documentation to export it. Main does not create, close, resample, rewrite or re-link Span; Host/CLI Do not receive TraceContext.

## Catalog

### Core: 25 leaves

| feature_id                         | action                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `workspace.local.lifecycle`        | `open` / `switch` / `close`                                                                                         |
| `workspace.remote.lifecycle`       | `open_dialog` / `connect` / `reconnect` / `disconnect`                                                              |
| `workspace.project_binding`        | `attach` / `detach` / `work_outside_project`                                                                        |
| `task.lifecycle`                   | `create` / `open` / `archive` / `rename` / `delete`                                                                 |
| `task.layout`                      | `open_split` / `split_right` / `split_down` / `close_pane`                                                          |
| `conversation.composer.message`    | `send` / `stop`                                                                                                     |
| `conversation.composer.attachment` | `add` / `remove` / `retry_upload`                                                                                   |
| `conversation.composer.config`     | `change_model` / `change_thought_level` / `change_mode`                                                             |
| `conversation.queue.item`          | `send_now` / `edit` / `remove` / `reorder`                                                                          |
| `conversation.queue.policy`        | `resume` / `toggle_auto_drain` / `toggle_followup` / `clear_and_send` / `keep_and_send`                             |
| `conversation.history.branch`      | `retry` / `edit` / `fork` / `rewind_files`                                                                          |
| `conversation.history.feedback`    | `like` / `dislike` / `clear_feedback` / `copy`                                                                      |
| `conversation.blocking.user_input` | `select_option` / `submit_text` / `cancel`                                                                          |
| `conversation.blocking.hook`       | `review` / `dismiss`                                                                                                |
| `conversation.navigation`          | `load_older` / `jump_bottom` / `open_turn`                                                                          |
| `conversation.subagent`            | `expand` / `open_side_pane` / `open_split`                                                                          |
| `conversation.background_work`     | `open` / `cancel`                                                                                                   |
| `workbench.file`                   | `open_tree` / `refresh` / `open_file` / `open_preview`                                                              |
| `workbench.terminal`               | `open` / `close`                                                                                                    |
| `workbench.browser`                | `open` / `navigate` / `back` / `forward` / `refresh` / `open_external`                                              |
| `workbench.git`                    | `open` / `commit` / `generate_commit_message` / `run_action`                                                        |
| `extension.plugin`                 | `open_store` / `search` / `open_detail` / `install` / `enable` / `disable` / `update` / `uninstall` / `save_config` |
| `extension.mcp`                    | `authorize` / `refresh` / `enable` / `disable`                                                                      |
| `automation.lifecycle`             | `create` / `update` / `run_now` / `enable` / `disable` / `pause` / `resume` / `delete`                              |

### Settings: 17 leaves

| feature_id               | action                                                                                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings.navigation`    | `open_section` / `back_to_workspace` / `open_onboarding`                                                                                                                                                            |
| `settings.locale`        | `change_locale`                                                                                                                                                                                                     |
| `settings.appearance`    | `change_theme` / `change_ui_font_size` / `change_code_light_theme` / `change_code_dark_theme` / `toggle_code_line_numbers` / `toggle_code_line_wrap` / `change_code_font_size`                                      |
| `settings.terminal`      | `toggle_system_profile` / `save_font_family` / `change_shell`                                                                                                                                                       |
| `settings.search`        | `toggle_native_search`                                                                                                                                                                                              |
| `settings.network`       | `save_http_proxy` / `save_no_proxy` / `save_ca_certificate`                                                                                                                                                         |
| `settings.desktop`       | `toggle_hardware_acceleration` / `toggle_close_to_tray` / `toggle_keep_awake`                                                                                                                                       |
| `settings.update`        | `toggle_preview_updates` / `toggle_auto_update`                                                                                                                                                                     |
| `settings.notification`  | `toggle_notification` / `toggle_notification_sound`                                                                                                                                                                 |
| `settings.conversation`  | `change_interaction_behavior` / `toggle_ask_user_auto_resolution` / `toggle_model_io_retention` / `toggle_show_reasoning` / `toggle_show_todos` / `toggle_total_tokens_reminder` / `toggle_agent_always_background` |
| `settings.tool_grouping` | `toggle_explore_grouping` / `toggle_terminal_grouping` / `toggle_changes_grouping`                                                                                                                                  |
| `settings.task`          | `toggle_auto_archive` / `change_auto_archive_days`                                                                                                                                                                  |
| `settings.storage`       | `change_data_directory`                                                                                                                                                                                             |
| `settings.memory`        | `toggle_memory` / `refresh_memory` / `change_memory_scope`                                                                                                                                                          |
| `settings.browser`       | `toggle_browser_use` / `import_browser_data` / `toggle_insecure_certificates` / `clear_cache` / `clear_all_data`                                                                                                    |

`toggle_*` Pass. `state_after=enabled|disabled` (a) Expressing the target value; `change_*` Only low base numbers are allowed; `save_*` Starts only when the visible submission is made. `toggle_memory` Do not delete existing memoory.

## Life cycle and fields

The operation begins when the local validation is about to produce a genuine syntax side effect. Navigator ends after the target view is submitted, set to end after the corresponding preferences or service is successfully written, Comand received only in Renderer `accepted` ACK After that. (a) The confirmation operation begins with the final confirmation; Overtime or Unmount As `abandoned`. Telemetry anomalies cannot change the operational results.

stationary home: `completed` / `failed` / `rejected` / `cancelled` / `noop` / `abandoned`.

regular source: `local_commit` / `shared_settings` / `setting_service` / `platform_result` / `authority_ack` / `optimistic_projection`.

Span Name Fixed As `ui_action`, service.name Fixed to `pixcode-desktop-renderer`. Allow fields to include only Catalog identifiers, surface/trigger, outcome, controlled state, workspace/remote Type and action_id. Prohibit prompt, reply, file content, path, workspaceIdentity, remoteSessionId, proxy address, certificate path, font name, Cookie, browsing records, Model I/O...............................................................................................

## Greyscale, batch and failed contracts

`/api/v1/client/configs` It's... `data.configs.rendererActionTrace` Release:

```json
{
  "enabled": true,
  "sampleRatio": 0.05,
  "enabledGroups": ["core", "settings"],
  "configVersion": "2026-08-25-v1"
}
```

- Production default closure; Missing, first time out, failure to resolve or illegal configuration are not collected.
- Production sampleRatio Only 0 to 0.20 per cent; Develop/automate test visual use 1.0.
- Unknown group ignores; Configure update only affects the new Span.
- Renderer queue 256; Watch 32 256 KiB; 2 seconds or full batch trigger.
- Main ingress 32 batch; OTLP Timeout 3 seconds, try again at most.
- Full queue, illegal. DTO Or the export failure will only be lost by telemetry and will not be pressured back into business.

## Receiving and Inspection

- Catalog feature/action The only and complete.
- `/event/report` Call and payload zero change.
- Host/CLI/RPC/Protocol Zero change.
- Web/Cell phones are not initialized, not sent, but.
- Main preserves the Renderer generated traceId/spanId/Time/Resource/Attribute.
- No sensitive fields, no new 50ms Long Task Renderer Heap does not exceed 10 MB, batch IPC P95 Less than 5 ms.
