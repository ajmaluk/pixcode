# Compact Thinking Control

## Background

Compactsummary is a request for assistance for a short output. Runtime through. `ENABLE_COMPACT_SUMMARY_THINKING` I don't know if I'm going to talk to you. reasoning/thinking providerOptions Passing through to the effect. This switch only controls whether summary is using thinking; Anthropic given thinking that the total budget of the request still shared with the visible output is limited by the current request by an adapter, limiting oversized thinking, without modifying the configuration of the main dialogue.

## Behaviour

- `ENABLE_COMPACT_SUMMARY_THINKING` Yes. `false` , effect petition will be disabled thinking/reasoning providerOptions.
- `ENABLE_COMPACT_SUMMARY_THINKING` Yes. `true` Compact continues to pass through the current (current default) `modelProviderOptions`; Anthropic sixed thinking is still bound by the total budget requested.
- Non-compact requests such as regular conversations, subagent, headline generation are not affected by this switch.

## Scope

Only control if the succession is inherited reasoning/thinking providerOptions, does not be responsible for requesting total budget constraints, does not change the configuration of the request for displays or normal models.
