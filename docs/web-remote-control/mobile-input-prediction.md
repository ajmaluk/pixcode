# Cellular remote input prediction (ghost hint)

A remote-controlled input box displays a grey text (ghost hint) at the right time, which can be used by the user at a point. This text defines Host(desktopend/ CLI) side read-only queries, line formats, capability detection and switches. Cellular End (Phone)KMP This is done by this document, and the mobile phone side has its own feature flag.

## Chain

```text
Mobile PixCodeAgentServiceClient.invoke("conversationInputPredictionV4", target, params)
  → Desktop IPixCodeAgentService.conversationInputPredictionV4 (packages/services)
      The switch is off → directly returns unavailable without forwarding.
      Switch on → getReadOnlyClient(existing-only), does not pull up the runtime for prediction
  → CLI v4/conversation/inputPrediction (apps/pixcode-cli/packages/bootstrap)
      ConversationInputPredictionHandler: Same session replacement, LRU cache, downgrade
  → core input-prediction-sidecar: context assembly, prompt words, parsing, post-filtering, decision-making
  → app.generateWorkspaceText(querySource = "input_prediction"): auxiliary gear, a non-streaming call
```

It's a read-only, non-state query. It's not changing the status of a session. CAS. One forecast will be added to the session event log ModelRequest/ModelComplete Two events, same as the title generation. It won't enter the conversation.

## Line Formatting

Methodology: `v4/conversation/inputPrediction`i.e. `V4_METHODS.conversationInputPrediction`. The name of the service on the side of the phone is... `conversationInputPredictionV4`. Schema is defined in `packages/shared/src/pixcode-protocol-v4/input-prediction/contract.ts`(Advisory registered as managed module) `remote-input-prediction`, see table of contents `CONTRACT.md`).

### Request

The request for a cell phone to service is in the `PixCodeAgentSessionTarget`(workspacePath Add the following fields to the list:

| Fields      | Type          | shall fill | Annotations                                                                                                                                                                                                                  |
| ----------- | ------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessionId` | string(≥1)    | Yes.       | Session id                                                                                                                                                                                                                   |
| `revision`  | int ≥ 0       | Yes.       | Current session on cell phone review, participation in cache key                                                                                                                                                             |
| `draft`     | string ≤ 4000 | Yes        | Enter the current draft of the box. The default or pure blank indicates the next full input for the projection, and the non-empty indicates the continuation of the draft; Please cut off the side of your cell phone first. |
| `requestId` | string 1..128 | Yes        | Request number for cell phone generation.                                                                                                                                                                                    |

CLI Side params uses strict schema, the redundant field is rejected.

### Response

```jsonc
{
  "decision": "show", // See table below
  "candidates": [{ "text": "Run the test again", "confidence": 0.9 }], // 0..3, in descending order by confidence
  "topConfidence": 0.9, // 0..1; 0 when there are no candidates
  "requestId": "r-42", // Return after requesting
}
```

- `candidates[].text` Yes \*\* The text is reproduced in the annex to the draft. The draft is empty and it is the whole input.
  - Length 1.40 UTF-16 code unit, single line.
  - It can't be pure blanks.
  - ** Do not do trim**: for example, English can start with spaces. The cell phone just spelled it. `draft + text`.
- `decision` , and then select the value:

| decision                   | Meaning                                                                                                                                                                                                     | Cellular Behaviour                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `show`                     | Top candidate confidence 0.8                                                                                                                                                                                | Presentation `candidates[0]`                                             |
| `suppress_below_threshold` | There is a candidate but there is insufficient confidence, or model output cannot be parsed                                                                                                                 | Do Not Display                                                           |
| `suppress_no_context`      | Context inadequate: absent session CLI Memory, or the number of genuine user input rounds is insufficient (if no draft is required, two rounds are required, one round is required if a draft is available) | Do Not Display                                                           |
| `unavailable`              | Host switch off, no running time, old CLI, no model, model timeout or failure                                                                                                                               | (a) Not to display; This session can reduce the frequency appropriately. |
| `cancelled`                | The same session came to update the request, and this request was suspended.                                                                                                                                | Discard                                                                  |

Divide `cancelled` Outside, the phone should be checked. `requestId` and `revision` It's still the latest, not the latest.

### Failed semantics

- Service Layer** does not miss due to failure of prediction**: switch off, no running time, long-term old CLI Method not found, CLI Return data that does not match the schema, and it will be returned uniformly `unavailable`.
- RPC It is possible that the error itself (channels are broken, timeout) may still be thrown to the cell phone. Cell phones treat any anomaly as "no hint"\*\* without hinting to users and without retrying.

## Capability detection

v4 `hello.capabilities.inputPrediction`:

- `true`: Host switch is on, mobile phones can start forecasting.
- `false` or the field is absent (old Host): Cell phones** cannot initiate projections**.

The judgment must be written. `=== true`.`hostCapabilitiesSchema` This option field is wire-compatible for the old client. Fields by `createHello()`(`packages/services/src/pixcode-agent/pixcodeAgentConnectionScope.ts`) At each time you hold a hello, you press a switch. It shares the same determination function with the door of the service method, which is not inconsistent.

Hello can only indicate that the host side has been opened. If Host connects to a remote end (SSH♪ On the old ♪ CLI# This can't be known by hello # # This time the request will be # `unavailable`.

## Switches

| Item                    | Value                                                                                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Environmental variables | `PIXCODE_REMOTE_INPUT_PREDICTION`, read by the Desktop Host process `packages/services/src/pixcode-agent/inputPredictionSwitch.ts`)                                                                                                        |
| Take Values             | After the end of the first blank: no or empty default value (open); `"1"` • Open; `"0"` , or any other value close                                                                                                                         |
| Defaults                | ** Open** (`REMOTE_INPUT_PREDICTION_DEFAULT_ENABLED = true`). User decision (2026-10-23): Enter predictive all channels by default. The model is called once each request has a cost; Timeset to close `PIXCODE_REMOTE_INPUT_PREDICTION=0` |
| Entry into force        | Every hello and every request is read again. The running change process environment variable will not take effect and the desktop end needs to be restarted                                                                                |
| Misconduct              | Invalid value (non-empty and not) `"1"`)Close, no error.                                                                                                                                                                                   |
| Test                    | `packages/services/test/inputPredictionSwitch.test.ts`,`packages/services/test/pixcodeAgentService.v4.test.ts`(inputPrediction Examples used)                                                                                              |

The environment variable is used instead of setting an entry because it is the Host side switch, which is not intended for ordinary users. The initial greyscale phase is closed default; 2026-10-23 Change to default open by decision of the user (in accordance with default access to all mobile phone lines) and retain the environment variable as a closed device. This document will need to be updated simultaneously if the settings are changed.

## Service-level behaviour

### Cancel, Replace and Timeout

- ** Console substitute**: same `sessionId` Only one ongoing forecast is retained. When the new request arrives, the old request is suspended. The old request is returned. `cancelled`. The different sessions are not affecting each other.
- ** Timeout**CLI Single model calls up to 20s (`INPUT_PREDICTION_MODEL_TIMEOUT_MS` Overtime. `unavailable`. Even if the model is not implemented in a timely manner, abort will immediately give up waiting.
- ** Connection disconnected or process closed**: all ongoing projections are suspended and the cache cleared.
- There's no visible cancel at this time. RPC. If the mobile phone wants to be cancelled, then the next request can be sent (which triggers substitution). If the cell phone is simply no longer needed, just throw it back.

### Cache

Here. `(sessionId, revision, normalizedDraft)` Keys, 16 LRU Cache, Cache final result (`unavailable` and `cancelled` No Cache. You don't call a model when you hit a cache, you replace it with this one. `requestId`. Pure blank drafts and no drafts use the same key.

### Context and decision-making

- Context from CLI \_Other Organiser
  - Round = Real user input, with it to enter the last non-empty assistant text before the next real user. Synthetic Messages and provider-only The context is not a cycle, nor does it cut off the wheel (e.g. in a hidden alarm line between the prompt and the answer).
  - Take only the last six rounds: User enters the full text, the assistant replies to 800 words, the total budget is 6000 words, and the excess is removed from the oldest part.
- The draft uses the "Next input forecast" hint, and the draft uses the "renewal" hint when it is not empty. Both require the output of 3 candidates with confidence JSON, language is consistent with user.
- \_Other Organiser
  - Concentrate the candidacy into a single line and remove the duplicate prefix of the model.
  - Cut to 40.
  - Enter the same candidate discard as the last 2 users (comparable) `draft + text`, ignores case and blank.
  - Can you reset the candidate by three before the confidence drop?
- The model chooses to follow the current model selection for the session and to use the support slot (the lowest open reasoning slot with Git Commit). Return when the session does not have a model selection `unavailable`.

### Log

When you are demoted, you will only remember the warn, which will include only the name of the event, sessionId and erroneous messages,** do not take note of the draft and the session**. Substituted requests do not log.

## Cellular Ender Advice KMP)

1. Just... `hello.capabilities.inputPrediction === true`, and only when the cell phone side flag opens is the forecast enabled.
2. Trigger timing: predict the next input when the input box is empty, insensitive and free of session time; The forecast is continued when the user enters a pause (about 600-800 ms). Discards the result after sending messages, switching sessions or receiving new views.
3. Every request is self-inflicted. `requestId` and current `revision`. I'll take it back. `requestId` or `revision` It's not just the latest. `cancelled` Just throw it away.
4. The cell phone side timeout is about 25s, CLI 20s is slightly longer so that the downgrading of the service end can be achieved first. Timeout or any anomaly is considered to be no hint.
5. Show Only `decision === "show"` It's time. `candidates[0]`, the text of the draft is spelled as grey; Write on adoption `draft + text`.

## Compatibility

- New Host + Old CLI(e.g., far end) SSH Old version above: Method does not exist, service layer back `unavailable`.
- The old Host: hello does not have the field and the mobile phone does not send a request.
- Old phone: No requests. Hello, more optional fields from the Ri do not affect the resolution of old mobile phones.
