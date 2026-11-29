# Plan Usage ARMS Custom Event

PixCode Desktop End Through ARMS cursom event LLM request level viewer.

## Event caliber

| Fields       | Value                                                                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| group        | `plan_usage`                                                                                                                                                     |
| name         | `plan_request` / `plan_ttft`                                                                                                                                     |
| value        | `plan_request` Yes. `1`;`plan_ttft` Yes. `ttft_ms`                                                                                                               |
| Trigger Time | `plan_request` Report on live fact feed when it enters a real network; `plan_ttft` Report after calculating the first token of the local foundation program time |

The incident does not wait. `message_completion` I don't copy it. `/event/report` . The full text of the article. `plan_request` Don't bind it. `send_btn` And follow the truth. `model_request_started`, `model_request_completed`,`model_request_failed`,`model_retry_scheduled`, `model_stream_stalled` Five-class state, so cover the front and backstage real. LLM request. Initial, cold hydration, Gap release not generate events, and not from V4 `apiRetry`, accepted or quaued projectors. Clients are not filtered by white list; The real state is not. `provider_id` Time `unknown` Go to the bottom.

`plan_ttft` Still renderer user experience calibration: sent a seed from this renderer's desktop to this renderer received the first live text, thought or tool progress. I can't use it. provider/runtime TTFT Instead, cut to the background and don't pay back. Full life cycle and multiple-end borders [conversation-telemetry-v4.md](./conversation-telemetry-v4.md).

## Custom Properties

| Properties       | Annotations                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `provider_id`    | From which the request was made; Inline provider reserves stable ID (e. g.) `builtin:pixcode` / `builtin:pixcode-coding-plan`) Custom provider fixed `custom` |
| `provider_scope` | `builtin` / `custom` / `unknown`, with `provider_id` Together.                                                                                                |
| `model_name`     | Model of the model request event id/name; Only retain the embedded stabilization model ID from the white list for telemetry, the rest of the text `custom`    |
| `ask_mode`       | Query source of model request                                                                                                                                 |
| `request_status` | `plan_request` Special purpose; `started` / `completed` / `failed` / `retry_scheduled` / `stream_stalled`                                                     |
| `request_id`     | Model request id                                                                                                                                              |
| `task_id`        | PixCode task id                                                                                                                                               |
| `input_id`       | User input id                                                                                                                                                 |
| `query_id`       | query id                                                                                                                                                      |
| `event_key`      | Protocol event to heavy button                                                                                                                                |
| `attempt`        | Current Model Request                                                                                                                                         |
| `max_attempts`   | Max attempt                                                                                                                                                   |
| `ttft_ms`        | `plan_ttft` Special, first token delay milliseconds                                                                                                           |

`provider_id` / `model_name` and `chat_error_banner` It's... `provider_id` / `model_id` Shared `@pixcode/shared` The same white list and subsumation: custom provider id and model names are named by the user, as they appear in the original report, reveal private names and create high base numbers, and are therefore all grouped together. `custom`. The white list matches and output with standardized lowercase ID. It's a function of the value. It's not changed. `provider_id` There are gates to do nothing for empty hours and there are no changes to the provider selection for local logs and operations.

Internal program has two sets of IDs: Run-time IDs ()`account:pixcode-start-plan` ) and old report identity (`builtin:pixcode` / `builtin:pixcode-coding-plan` / `builtin:pixcode-start-plan` and account-provider Corresponding item). V4 projector `/report` Detail used to map run-time IDs as the identity of the old report. `plan_ttft` and `perf_ui_*` Photo by Flickr user Detail, used with permission `plan_request` Use run-time ID directly from the protocol event. Therefore, both sets of IIDs must be treated as built-in and preserved, otherwise the built-in users will fall into the same group. `custom`.`model_name` Allow `<providerId>/<modelId>` Composite value or `custom:<providerId>:<modelName>` Encoding value, remove the nud model ID first and then search the list.

Model white list `@pixcode/shared` Official GLM Model List (Preliminary List)`OFFICIAL_GLM_MODEL_IDS`) as a source with historical built-in models outside the official list; A new model on the official list is added to the white list and is not included in the list. `custom`.

`provider_id=unknown` It's an old bag with no protocol. It doesn't fit in. `custom`; Under this branch `model_name` By model ID's own white list, the middle white list is kept or written. `custom`.

ARMS Main Process Bridge will be automatically completed `app_version`,`arms_env`,`device_mid`,`platform`,`renderer_id`,`metric_value`.

## Query Recommendations

- Request quantity: sift `group=plan_usage`,`event_name=plan_request`Press `provider_id` / `model_name` Group.
- First token delay: sift `group=plan_usage`,`event_name=plan_ttft` Look. `value` or `ttft_ms` Average, P95.
- Users visited: read as above after screening ARMS Association access to users, or press in log query `properties.device_mid` Go heavy.
- Don't with `/event/report` It's... `message_completion` (a) Direct additions; The two are different chains. The former are. ARMS Request level viewer, the latter being the operational detail.
