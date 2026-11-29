# Highspeed Client Share Card

## Constraints

- After a speedup card expires, the client publishes the bottom-left share card directly based on persisted token/TPS statistics and no longer calls the server `share` interface.
- The in-session entry and the bottom-left entry open the same share dialog; the dialog retains the Copy image operation.
- Copy image only generates an SVG image of the statistics area and does not include the dialog bottom copy or buttons.
- The share address, share id, and corresponding mock have been removed from the Highspeed share flow.

## 20/80 Time Estimation Basis

- Ordinary model total time is composed of 20% tool time and 80% model inference time.
- Highspeed only shortens the model inference part, and tool time remains unchanged; the model inference speedup multiplier uses the card-level `highspeedTps / regularTps`.
- For each message, the ordinary model time is inferred from the actual Highspeed execution time `H`: `N = H / (0.2 + 0.8 / modelSpeedup)`.
- Time saved is `max(N - H, 0)`; multiple serial messages on the same card are calculated separately and then summed, avoiding deviation caused by directly inferring total time from card-level TPS.

## CLI Persisted Real Durations

- At turn terminal state, the CLI aggregates `modelDurationMs` and `toolDurationMs` from model request and tool lifecycle events, and writes both, together with the uncategorized `otherDurationMs`, into the user transcript's `highspeed` metadata; these fields are optional and compatible with old messages.
- Share statistics preferentially use this persisted real breakdown: tool time remains unchanged, and model time is restored to ordinary model time using the `highspeedTps / regularTps` multiplier; ordinary total time = tool time + other time + ordinary model time.
- If an old message has no real breakdown fields, the 20/80 estimation above continues to be used, avoiding historical cards becoming invalid due to schema upgrades.
- Parallel tool execution is calculated as the union of time intervals, avoiding parallel tools being double-counted; model retry requests are accumulated by each request's actual duration.
