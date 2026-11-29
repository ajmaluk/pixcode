# Chat Error Banner ARMS Structured attribution

Record time: 2026-08-06

## Objective

`chat_error_banner` It's UI. It's a visible error. ARMS Report entrance. It is only responsible for recording the error of exposure and cannot change the retest, error code, error text, session status or provider business actions requested by the model.

Current `failure_reason` Directly `ErrorAttribution.reason`. Model adapter reserved for old calls and provider business codes `unknown` That led to the fact that ARMS Could not close temporary folder:%s

- Upstream agent returned. `ERROR_RATE_LIMITED` Text;
- account provider `1309`(Coding Plan Due);
- HTTP 402 + `Insufficient Balance`;
- The same 402 causes of death caused by an adapter wrapper and upstream `invalid_request_error` It's divided into different reasons for presentation.

For not carrying `ErrorAttribution` The old wrong packaging of the burial site boundary must also preserve/fill the proven low base figure fact:

- `model_config_missing` → `error_source=runtime`,`failure_reason=model_config_missing`;
- `StreamRecoveryDiscarded` → `error_source=runtime`,`failure_reason=stream_recovery_discarded`;
- `ERR_SQLITE_ERROR` → `error_source=runtime`,`failure_reason=storage_error`;
- Include explicitly provider/network Semantic error by stabilizing error code or subject to a control file source/reason.

2026-08-17: Filling in old providers for false packagings that can still be proved provider rejects the facts: `1301`,`1213`,`3012` And by the program source `BAD_REQUEST` Unite to `invalid_request`; HTTP `405` Also classified as provider `invalid_request`. These rules are valid only at the boundary at which the property is attributed, without changing the daapter retry, the error file, or the business action. SSE Entered `response_body`, or non-flow request entered `response`/`parse` Phase, even if not. HTTP status/provider Code, too. `source` Consider provider; The runtime attribution remains at the request preparation stage.

Nothing. response/stream It's not like it's gonna be any more than that. `Model request failed.` Keep it. `unknown` It's not made by the rules. provider/network Gene.

This kind of extrapolation only happens. ARMS Payload boundary, without changing UI error code, retrying or running time; It is not possible to prove that the root causes are still empty and continue to enter "New Schema to be replaced".

2026-08-19:3.8.1 The cumulative exposure of the four remaining categories of gaps is followed by the correct-factor-based tiered repair of:

- Model capability / option before request sent by model border `error_source=runtime`,`failure_reason=invalid_request` Can't wait for UI to guess by case;
- When the old transcript is missing attribution, telemetry only allows consumption of alllist program code, stabilization of wrong packaging and controlled file; Naked. `Model request failed.` / `openai_error` I don't think so.
- Existing `source=provider`, but reason is empty or `unknown` old events, if carried simultaneously EPIPE When there's strong cyber evidence, it has to be produced at the atomic level. `network/network_error`, cannot allow thicker particles to cover it;
- `PixCode Protocol session stopped` Yes. PixCode Self-generated historical cancellation signal, cold hydration must be restored to cancelled, not recreated visible error. `off-peak-ticket-expired` At UI it is not known whether requeue is successful, this round is only attributed to `runtime/offpeak_ticket_expired`- Don't hide Banner as required.

Builtin Final Amount `1304` / `1308` / `1310` / `1313` It's still available in the adapter. `rate_limited` (a) as a run-time failure/retry classification; `chat_error_banner` The uniform norm for telemetry reason is: `quota_exhausted`. The exception was accepted only for trusting purposes, or PixCode Strictly matched in history. `[code][message][request-id]` Envelope, does not use custom provider's same number code as official business code.

2026-08-19 Second round `failure_reason=unknown` Accumulation checks only continue to contain errors that can be supported by independent low base figures:

- `UPSTREAM_NOT_FOUND`,`quota_limit`,`invalid_input`,`validation_error`, `internal_server_error` When it's clear that provider code returns the corresponding atom attribution;
- `getaddrinfo` DNS Failed, pre-termination/cut-out stream, server explicitly classified `network/network_error`;
- Clear. in-flight/and issue a concurring cap, provider end-of-service liability, balance/deficit/budget, invalid tool/input/model and Embedded HTTP 400/500 Errors are classified separately under existing criteria;
- Legacy's three-part envelope consumption is equal to exterior code consumption, but does not accept that exterior code is in conflict with non-wrapper code.

We still don't have to deal with naked. `Model request failed.`,`get_channel_failed`,`Provider returned a business error.`, `gateway_survival_resume_blocked` Naked. `openai_error`,`Request could not be completed`,`terminated`, `aborted` - Lack of input of evidence to stabilize the root causes; These values are maintained. `unknown` Wait. adapter/owner Supplements structured fields.

2026-08-19: Generalization `Model request failed.` No more "unktown elimination" by adding a base. Runner must synchronize the failure phase of the low base figure already used in ModelNetworkStatus / Otel with the final attribution and regularize the original anomaly as controlled `exceptionKind`:

- `errorPhase` Reuse `prepare | configuration | connect | response | stream | parse | validation | unhandled`;
- `exceptionKind` Only allowed `api_call | provider_business | transport | validation | protocol | type_error | generic`, prohibition of transmissibility of arbitrary name;
- Normal stream failed before creating `prepare`, failed to create `stream`; Continue to distinguish `prepare/response`, retry slip `connect`;
- `failure_reason=unknown` You can keep it, but you have to be able to press new events. phase/exceptionKind The drums, through the existing ones. `trace_id` Down. model-attempt Otel instead of uploading original message, script or requestId.

## Binding and non-target

- Local validation of certainty prior to request can be used `ErrorAttribution` Fields are written in the model boundary; provider business code/message I'm just saying that the only way I'm going to be able to do business is if I'm going to be able to do it. `chat_error_banner` telemetry. Neither of them changes the adapter `ModelFailureReason` Glossary, retry decision, error code/message Or ChatErrorBanner's monograph.
- Not Already `unknown` , and then then you will be able to use the original value to avoid destroying the existing one. ARMS Aggregation; The only exception is the final amount of trusted trustin specified above, which is only available in the telemetry `rate_limited` Regulate as `quota_exhausted`.
- `failure_reason` and `error_source` The same evidence must be determined in the same attribution; No loss program code, HTTP status or the controlled source of the file, and then any non-empty reason unified back to provider.
- `invalid_request` When the local validation and the disagreement of the provider rejection is not in place, the only reason is to retain the evidence, `error_source` Keeps the empty value.
- Only lower base figure standard is reported, not complete URL, header, certificate or user input.
- The old protocol allows the carrying of optional items by error, session protection and task meta `attribution`; The old data missing this field is still processed according to the original compatible path and no attribution drift is allowed for live and cold transport.
- `error_message` Continue with the currently visible banner text; This field is already a user-visible error to expose the facts.

## Underlying Priority

```text
There is already a structured reason other than unknown
        ↓
trusted builtin final state quota code standardization
        ↓
Stable local error code/error wrapper derivation
        ↓
Common semantic code under trusted provider business code / provider source code
        ↓
HTTP status + message/code combination
        ↓
Strict legacy envelope / controlled mode with visible error copy
        ↓
unknown
```

Each level must return to the same evidence. `{ errorSource, failureReason }`. Only when the original is empty or `unknown` I don't think so. EPIPE, ECONNABORTED Only strong web evidence can correct the roughness of the grain. Stable transport code using controlled allowlist and overwhelming identified Node/Undici Networks and time-out code; Even if the old events are kept `providerErrorCode`, the visible file does not repeat the code, and must be restored by the code atom. `network/network_error` or `network/timeout`.account provider `1234` Although it's from provider business experience, semantics are network failure, hence legacy `[1234][message][request-id]` It has to be restored. `network/network_error`♪ Can't produce ♪ `provider/network_error` The ambivalent combination. HTTP `413` No separate decision: token/context Evidence. `context_exceeded`, request body/tool/media Structural evidence `invalid_request` The rest of you stay here. `unknown`.

Standardization only occurs ARMS Payload inside. `unknown` This indicates that there is no reliable evidence to modify the product error process because a new provider error has occurred.

## Standard

Keeps the current value and supplements it with an unknown error that can be safely identified:

`rate_limited`,`quota_exhausted`,`balance_insufficient`,`plan_expired`, `plan_access_denied`,`model_not_found`,`context_exceeded`,`server_error`, `network_error`,`timeout`,`stream_idle_timeout`,`tls_error`,`auth_failed`, `invalid_request`,`provider_not_configured`,`provider_overloaded`, `offpeak_ticket_expired`.

Provider code is entered as a local rule only; Original code continues to use existing `provider_error_code` fields.

## No Variables

```text
User request → adapter / retry / session state (keep the original path)
       └→ TurnError → ChatErrorBanner
                       └→ buildChatErrorBannerTelemetryPayload
                          └→ Single parsing evidence → failure_reason + error_source
```

ARMS The failure to report is still handled by the existing sidewalk, which does not block UI or model requests.

## Authentication

- Overwrite Proxy rate-limit Scripts, 1309, 402, Insufficient Balance, 429, 5xx, unknown error.
- Overwrite Model capability/option Local pre-censorship 1210/1211/1214/1301/1301/1305/ 1308/1310 EPIPE/ECONNABORTED/ECONNRESET/ECONNREFUSED/ENOTFOUND, ETIMEDOUT/UND*ERR*\* timeout,413 context/request-body Diversion and off-peak marker.
- Overwrite unknown second round DNS, stream termination, in-flight/concurrency, provider server, balance/budget/arrears, invalid tool/input, UPSTREAM_NOT_FOUND and embedding 400/500 evidence and retaining negative examples for the above-mentioned explicit non-targets.
- Overwrite Normal prepare/stream, generate prepare/response, retry connect, controlled. exceptionKind, live/cold hydration Equivalence and `failure_phase` / `failure_exception_kind` ARMS Expand.
- The assertion is not. `unknown` There's no change in the rest of the list.
- Claimed final amount code changed only to telemetry reason and not to change / UI action.
- The assertion that the source is missing is clear network/runtime is still entering the correct source, disagreement remains empty.
- It's history. `PixCode Protocol session stopped` Restore to cancelled, similar provider text is still wrong.
- The assertion. `error_message`,`error_code`, provider/model De-sensitive fields remain unchanged.
- Run UI Focus Test, `pnpm typecheck`,`pnpm lint`.
