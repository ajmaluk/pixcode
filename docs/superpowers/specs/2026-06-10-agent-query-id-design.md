# Agent Query ID design

## Background

`sessionId` I don't know. I don't know. `traceId` Marking of technical observation links, `inputId` Mainly for UI stop, queue and terminal. Model requests also lack a user-specific attribute field: from the moment a real user input is consumed, until the next real user input is consumed, all intermediate model requests should be attributed to the same query.

## Objective

- Add `queryId`, which indicates the life cycle of a "real user input".
- Normal prompt, queued prompt dry, turn stronger queryId.
- A multiple model request triggered by user input, tool loop follow-up request, sstream request continues to be the same queryId.
- Model Aadapter Layer `generateText` and `streamText` Request for writing in header `x-query-id`.
- Old call? queryId When angent side backslides to `inputId`, avoids loss of the main path attribute of the historical client.

## Non-target

- No, I don't. `queryId` Alternative `traceId`,`sessionId` or `inputId`.
- No change in UI terminal exit, stop route and task own command `inputId` Semantics.
- No new user query is forged for purely assistive requests. Only existing requests for ancillary models such as titles, compression, goal verifier traceContext Top queryId; No real user query can be empty.

## Semantic

Create a real user input queryId:

```text
user message/query A
  -> model request 1, x-query-id=A
  -> tool calls
  -> tool results
  -> model request 2, x-query-id=A
  -> retry/recovery request, x-query-id=A
until next consumed user message/query B
```

Steer is a new real user input. It does not modify the running model request, but injects a new user message after the tool result and before the next mobile request. Every piece of steer must have its own. queryId.

## Dissemination rules

- Create UI when creating normal input `inputId` and `queryId`.
- renderer-local Could not close temporary folder:%s queryId, continue using the original when the real dry queryId.
- If you want to save your life, we are free to play most common value. queryId, own host continue using the original when actually sending queryId.
- `session/send` and `session/steer` Add optional protocol parameters `queryId`, the main path call must be passed.
- I'm here to see you, Agent Runtime. `executeTurn` Create turn traceContext , and then click the queryId.
- `steerTurn` Take it. queryId Save to sending input; The next time you're done with your new name traceContext That's what I'm talking about. queryId.
- from request traceContext/metadata Read queryIdand write `x-query-id`.

## Compatibility

The protocol field is optional because the old client, supporting requests and historical test paths may not be available for the time being queryId. Compatibility strategy:

- `session/send`:`queryId ?? inputId`.
- `session/steer`:`queryId ?? inputId`.
- adapter: only status quotex exists queryId It's written only when it's written. `x-query-id`.

## Edge Cases

- Multiple team arrives: each track is independent query, cannot be merged into one queryId.
- ♪ and I've been ♪queryId Enter the model request and cannot be withdrawn by the syntax of " withdrawing pending input ".
- Steer is still pending queue: the future can be pressed `pendingInputId/queryId` Increase in withdrawal agreement.
- Tool call and Tool result cannot insert user message; Steer can only be injected after the tool result and before the next model request.
