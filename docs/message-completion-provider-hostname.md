# message_completion provider_name

## Background

`message_completion` previously only reported `model_provider`. In custom provider scenarios, that field is usually an internal provider id or uuid and cannot be directly analyzed by the real request domain.

## Approach

- Retain `model_provider` for compatibility with existing data warehouse definitions.
- Add `provider_name`, currently taking the hostname of the provider endpoint, reporting only the hostname without protocol, path, query, header, or API key.
- The initial send snapshot parses the hostname from the endpoint `baseURL` in the current provider registry.
- At runtime, when `model_request_started` is received, if the event carries `baseURL`, the hostname of the real request `baseURL` overrides the send snapshot.
- `send_btn` and `message_completion` share the same prompt telemetry extraDetail; first sends, continued chats, and queued sends all carry the same `provider_name` initial snapshot in the send event.
- When a URL cannot be parsed, the field is left empty, avoiding reporting an internal uuid or raw endpoint as a hostname.

## Impact

This change only affects UI telemetry extraDetail and does not modify the app-agent protocol or task flow semantics. Desktop continuous and mobile web-remote replayable both reuse the same prompt telemetry state, and `provider_name` is reported as an ordinary dimension field with the existing `message_completion`.
