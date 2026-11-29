# OpenAI-compatible reasoning canonical request fields

## Status

Implemented

## Background and root causes

PixCode , according to which policy and buddled model catalog used to OpenAI-compatible Save Extension Parameters As `openaiCompatible.extra_body`. Runner, then expand the wrapper and hand it over. `@ai-sdk/openai-compatible`. This allows for two expressions of the same parameter between "model configuration" and "final request" and Python/OpenAI Clint's `extra_body` Call the parameter wrongly as the protocol field.

Actual provider and AI SDK The contracts are all contractual direct options:

- `reasoningEffort` -> wire `reasoning_effort`
- `thinking` -> wire `thinking`
- `enable_thinking` -> wire `enable_thinking`

GLM-5.2 The old map is back. `reasoning_effort` Put it in `chat_template_kwargs`, leading to support of the top layer `reasoning_effort` It's... OpenAI-compatible Gateway denied the request.

This time only corrects. PixCode Auto-generated model request parameters; Do not change the model recognition, think slot collection, default slot, UI, protocol or protocol connection selection.

## Contract requested

```text
model/catalog reasoning profile
          │ canonical AI SDK options
          ▼
providerOptions.openaiCompatible
          │ copy to resolved provider-name namespace
          ▼
@ai-sdk/openai-compatible
          │ serialize once
          ▼
provider wire body (no PixCode-generated extra_body)
```

PixCode Automatically generated OpenAI-compatible Parameters fixed to:

| Model contract                   | Slot                       | canonical option                                    | Eventually, fire                                     |
| -------------------------------- | -------------------------- | --------------------------------------------------- | ---------------------------------------------------- |
| GLM-5.2                          | `max` / `high` / `nothink` | `reasoningEffort=max/high/none`                     | `reasoning_effort=max/high/none`                     |
| DeepSeek V4 Auto-infer           | `high/max`                 | `thinking.type=enabled` + `reasoningEffort=<level>` | `thinking.type=enabled` + `reasoning_effort=<level>` |
| Qwen thinking toggle             | `enabled/off`              | `enable_thinking=true/false`                        | `enable_thinking=true/false`                         |
| Kimi/MiMo Wait, thinking toggle. | `enabled/off`              | `thinking.type=enabled/disabled`                    | `thinking.type=enabled/disabled`                     |

GLM-5.2 UI key `nothink` Keep it unchanged, only profile option map to `none`; Do not add lias or UI slots.

The embedded decalog of DeepSeek V4 is displayed `off/high/max`; The above table only describes automatic extrapolations when there is no exact catalog. `low/medium` Only as old configuration values to `high` Not canonical to show the slots.

## Compatible borders

- Existing programmatic/user If it's visible, `openaiCompatible.extra_body` Runner continues to develop in the same logic, and to maintain a backward compatibility.
- PixCode Your own researching policy, workspace datalog completion and booklid datalog no longer generated `extra_body`.
- Canonical direct field is still copied to SDK Actual read dynamics provider-name namespace; raw provider-name Override's existing priorities remain unchanged.
- title/goal-title These short sidecars continue to ask to shut down thinking and share the same model perception. no-thinking Conversion; Git group message generation requires a distinction between call intent: keep user selection when requesting to carry a visible thought thinking/providerOptions; Press still when no visible variant no-thinking The sidecar project closed the inherited thought. Bug Reason: group message is the generation of the user-initiated submission message, using the currently selected model and the intensity of thinking; The old contract puts it in the same way as the auto-title sidecar, and it's always thinking about models. `max/high/low` Change to Disabled.
- no-thinking The conversion must keep the original options before deleting the existing effort: direct thinking toggle as available; GLM-5.2 and explicit support `none` It's... GPT Basic model converts effort to canonical `reasoningEffort=none`. Mini Max M3 Press already when missing options `apiFormat` Writing official closure parameters; No, no, no, no. effort-only Model only removed effort, not forged `none`.
- GPT Only official point numbers are recognized (e.g., `gpt-5.1`);`gpt-5-2025-08-07` This one. GPT-5 Dateshot cannot misjudge the year as a minor version, or be written to which it does not support `none`.
- Compact to keep its existing borders; All paths must not think about new ones to shut them off. `extra_body`.

## Do not do it explicitly.

- Do not remove visible users `extra_body` - It's compatible with unpacking.
- Do Not Modify provider/Model recognition rules, reassonating standards, default selection or models-dev snapshot.
- No add-up Base URL Extrapolating, allowlist, 400, and then deleting, or provider ad hoc.
- Do not modify UI, PixCode Protocol, Endurance, Queue, Remote or Workspace education.
- Do not project the background window, max output or other metadata of the Budped Catalog to runtime.

## Validation range

- adapter policy/unit tests claim independently that they do not copy the production.
- Use Real `@ai-sdk/openai-compatible` And make fech a direct assertion GLM♪ DeepSeek, Qwen and thinking toggle end with two bodies ♪ PixCode Auto Generate Path does not contain `extra_body` or `chat_template_kwargs`.
- core sidecar desktop test overwrite GLM, DeepSeek, Qwen, Kimi K2/K3 MiMo, Mini Max, Claude and GPT: A model that supports off produces the correct closing parameters, and a model that does not support off does not forge `none` All paths are not synthesized `extra_body`.
- Core runtime test overwrite Git part message when it's not loaded with a visible varian GLM-5.2 Canonical effort generation `reasoningEffort=none`, and the main request options are not modified; Keep self-selected while also overwrites the carrying of visible variant thinking/providerOptions, and merge the visible output budget with the Anthropic sixed thinking budget into the legal overall budget of the Wire.
- E2E I14 Authenticate simultaneously GLM-5.2 `max/nothink` Main Request and Title `reasoning_effort=none`, I15 Validate DeepSeek V4 `high/max`, I65 Validate Qwen and Kimi Custom projecter created by the form `enabled/off`. All three are from the UI selection of the assertion to the final request that was captured by the replay server.
