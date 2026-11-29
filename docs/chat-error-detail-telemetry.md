# Chat error detail telemetry

Todo103 G13-C; sources `e690365f2e`, `a5f4687368`. The error summary, display detail, error classification, and retry behavior are retained, and only underlying error diagnostics are supplemented.

```text
Core bounded error-chain projection
   -> TurnErrorPayload
   -> ProductProjection / V4 lastError schema
   -> SessionPane / UI error normalization
   -> chat_error_banner
```

- `underlyingErrorMessage`: the message of the deepest non-wrapper frame.
- `underlyingErrorDetail`: the same frame's detail / errorDetails / details.
- When there is no non-wrapper frame, the last frame is used; when there is no corresponding content, the field is omitted. The original error chain's cycle protection and length limits are reused, and arbitrary context / headers / responseBody are not traversed.
- The UI only passes structured fields and does not re-infer the underlying cause. The underlying message may, after inspection, be reported as `error_detail_message`; existing event names, deduplication, and classification dimensions are retained.
- Explicit difference from upstream: `docs/monitoring/conversation-telemetry-v4.md` prohibits uploading complete detail, URLs, authentication headers, and raw responses. Therefore upstream `error_detail_text` direct reporting is not restored; truncating to 500 characters does not equal desensitization. `underlyingErrorDetail` is only retained in the internal protocol / UI and cannot directly enter telemetry.
- New message reporting complies with length limits, and when credentials / authentication headers, URLs, or HTML raw responses are identified, a fixed desensitization prompt is used; this does not affect the local display detail. This text check is not a complete recognizer for arbitrary sensitive content, and error producers still must not stuff complete prompt/tool content into the message.
- Both Live and snapshot schemas retain the fields; the types must not merely be expanded only to be dropped by intermediate conversion, and desktop continuous / web replayable routing is not changed.

Acceptance: Core multi-layer cause and the same underlying frame; omitted / wrapper / cycle cases; projection and runtime schema round-trip; UI normalization wrapping paths; Banner conversion and final payload; identified sensitive text and overlong underlying messages are limited, and underlying detail is never reported.
