# Model attempt bug diagnostic field

## Background

`model_attempt` Only misinformed information after integration is currently kept. Stream request packaged as `TerminalStreamChunkError` , the real network anomaly may be in the wrong chain of cause and result in ARMS I can only see. `terminated`, cannot distinguish between connection reset, DNS, TLS or other transmission error.

## Objective

End of Failure `model_attempt` span, keep the existing dissensitization field and add an error in diagnosis at the end of the causal chain:

- `error.cause.type`
- `error.cause.code`
- `error.cause.message`

Field values must be processed by the existing error desensitizer, length and character set limits and `error.type`, `error.message` Same; It shall not be written in the main text of the request, in a certificate of authority or in a complete response.

## Collection rules

1. `TerminalStreamChunkError` It must be made public that it is wrongly packaged. `cause` And so the sorter and telemetry can read the original anomalies along the causal chain.
2. The causal chain field is only written when there is a embedded error and the source error is first recognized; Father span does not repeat the error text.
3. Existing behaviour cannot be maintained without a causal chain, and model requests cannot be influenced by the failure of telemetry fields.

## Example of queries

```sql
json_extract_scalar(attributes, '$["error.cause.type"]')
json_extract_scalar(attributes, '$["error.cause.code"]')
json_extract_scalar(attributes, '$["error.cause.message"]')
```

Could use these fields with `pixcode.model_attempt.error_category`, `pixcode.model_attempt.failure_stage`, HTTP Status code and request/session id together.

## Todo 103, border crossing and acceptance

- Source `79413e33cb`. Retain the above diagnostic intent and do not restore the old `registry.ts` Or a nest. `statusContext.model`; This time do not change the selection of models, the number of retries, the requested field or the error file that the user can see.
- Only fill in the cause when a stand-alone bug object exists; Normal Errror, self-meaning cause cannot duplicate its own registration as root cause.
- Follow the Cause priority, adapterError And then, the last single chain of packaging goes through. Keeps the original eight-layer cap and loop detection, without expanding to scan for any wrong object properties.
- G13-A01: terminate the flow packer to keep the real cause; \_Other Organiser adapterError; message with adapterError No change in identity.
- G13-A02(i) Embedded causes are dissensitized, common errors and self-citation do not create fiction; Deep chains and cycles have boundaries.
- G13-A03: The first span of the real memory Otel exporter receives diseming gynecology and does not repeat it; No embedded span does not add a cause attribute.
- G13-A04: flow usage, original Finnish return, partial tool input and try back while idle. When the original Finnish test still refers to the deleted AiSdkModelRegistry, it is moved only to the existing TeestProviderConfigFixture, without deleting or relaxing the original assertion.
- The sub-group only has log/telemetry side effects, does not change App interactive, does not add UI E2E; Use actual exporter and adapter to verify execution. Another source from Banner was still submitted by G13 The subsequent independent verification cannot be replaced by a sub-group.
