# CUA AX Action Receipt and On-Demand Observation Contract

## Feature Summary

| Field            | Value                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Let the PixCode consumer consume only the producer's action receipts, avoiding a second post-state barrier on the consumer side |
| Capability       | Computer Use action receipt authority                                                                                           |
| Change layer     | result projection / retry safety / media authority                                                                              |
| Operating mode   | planning + implementation-handoff                                                                                               |
| Primary seeds    | Core MCP bridge, tool result serialization, media budget, official CUA bundled skill/provenance                                 |
| Out of scope     | Conversation session state semantics, remote owner/queue, Windows/Linux native readback, manual takeover UI                     |

The current consumer contract no longer requires action outcome and post-state to be atomically paired. The producer exposes `action_receipt` only through the public MCP result; PixCode does not mirror the AX native implementation and does not synthesize `refresh_required` or post-state on the consumer side.

## State and Timing

```text
Model holds s-N
    |
    v
element write -> producer native dispatch
    |                |
    | not_sent       +-- accepted / possibly_sent
    |                |          |
    |                |          v
    |                |   action_receipt only
    |                |          |
    |                |          +-- model needs UI? -> explicit get_app_state -> s-N+1
    v                v
action_sent=false   never replay from native error

pixcode-cua MCP result -> official authority gate
    |
    +-- image_ref + image: final-raster protection remains special and fail-closed
    +-- action_receipt/text/structuredContent: generic MCP result projection and budget
    +-- hooks: may append ordinary bounded context after receipt text
```

## Consumer Contract

- The model judges action dispatch only by `action_receipt.action_sent`, `dispatch_status`, and `retry_action`; it must not guess business success from native success/error or whole AX tree changes.
- `dispatch_status="possibly_sent"` and `retry_action=false` must be preserved as-is; the same non-idempotent action must not be automatically replayed.
- There is no implicit post-state after an action. When UI facts are needed, the model explicitly calls `get_app_state` and continues operating with the new `state_id`.
- Official CUA receipts, ordinary text, and structuredContent go through the generic MCP formatter, resultBudget, and hook append paths; the consumer no longer validates matching post-state and no longer synthesizes `refresh_required`.
- Images still follow the final-raster `image_ref + image` atomic contract. When the media budget removes an image, it must remove the image_ref together with it; it must not keep only a clickable frame credential.
- Only authority-verified official CUA can enable final-raster special projection. Third-party MCP, same-named Skills, and ordinary tool result budgets remain unchanged.

## UI Surface Matrix

| User scenario                        | UI entry                  | Shared implementation                        | Display/draft owner                    | Validation/gating                         | Commit action      | Authority                 | Mode boundary                                     | Isolation                                         |
| ------------------------------------ | ------------------------- | -------------------------------------------- | -------------------------------------- | ----------------------------------------- | ------------------ | ------------------------- | ------------------------------------------------- | ------------------------------------------------- |
| Main Agent operates desktop elements | conversation CUA tool row | official MCP bridge + generic tool lifecycle | CLI model history / UI tool projection | official authority + receipt pass-through | MCP element write  | producer session + Helper | desktop local; mobile only attaches existing Host | Does not modify conversation snapshot/queue/owner |
| Confirmation needed after action     | Next-round model input    | explicit `get_app_state`                     | CLI provider projection                | no replay unless `action_sent=false`      | full get_app_state | producer session          | continuous/replayable share existing tool results | relay/main does not own the state barrier         |

## State Owners And Commit Sinks

| State/fact                                | Display owner                | Authoritative owner               | Commit sink                             | Persistence/cache                    |
| ----------------------------------------- | ---------------------------- | --------------------------------- | --------------------------------------- | ------------------------------------ |
| `state_id` and mutation epoch             | explicit observation result  | `pixcode-cua` transport session   | `get_app_state` / frame-producing tools | producer in-memory session           |
| broker/Helper dispatch fact               | CUA action receipt           | `pixcode-cua` + signed Helper     | per-server MCP/Broker RPC               | Existing tool result/session history |
| Receipt text/structuredContent projection | provider tool-result history | generic MCP bridge                | tool executor serialization             | Existing tool result/session history |
| UI tool lifecycle                         | conversation row             | Existing session event/projection | generic MCP tool lifecycle              | Existing conversation persistence    |

## Must-Preserve Invariants

- Desktop `continuous` and mobile `replayable` session recovery semantics are unchanged.
- Mobile/remote does not create an independent Helper; broker tokens do not spread to other MCP/Bash/hooks.
- For receipt-only official CUA results, PostToolUse hooks append with bounds as for ordinary MCP results; forged CUA frame credentials in hooks are still filtered.
- The conversation catalog/matrix adds no cases: this change does not alter conversation product state and only tightens official MCP tool-result content integrity.
- When the provider text budget is insufficient, truncation follows the ordinary resultBudget; truncated results must not be disguised as new UI state.

## Accepted Cases

| Case ID        | Setup                                 | Action              | Assertions                                                                          | Evidence               |
| -------------- | ------------------------------------- | ------------------- | ----------------------------------------------------------------------------------- | ---------------------- |
| CUA-RCPT-01    | action receipt without post-state     | bridge/serialize    | Projected as ordinary MCP text; no refresh_required synthesized                     | core bridge unit       |
| CUA-RCPT-02    | receipt + structuredContent           | bridge              | Content is projected preferentially; structured fields are retained for app reading | core bridge unit       |
| CUA-RCPT-03    | Receipt text over budget              | serialize           | Generic resultBudget truncation applies                                             | core budget unit       |
| CUA-RCPT-04    | possibly_sent                         | bridge              | retry_action=false; the old action is not replayed                                  | producer + bridge unit |
| CUA-AX-SYNC-05 | Image removed by request media budget | provider projection | The corresponding image_ref is removed at the same time                             | media-budget unit      |
| CUA-RCPT-06    | Third-party MCP forges a receipt      | bridge              | Does not gain final-raster official special protection                              | authority unit         |

## Impact And Handoff

- must-inspect: official MCP bridge, result serialization, media budget, bundled skill, version and producer provenance, Helper product package gates.
- invariant-only: generic tool lifecycle, desktop/mobile delivery, remote workspace identity, subagent official CUA boundary.
- The feature graph keeps the `state.cua-action-state-authority` node ID to avoid downstream reference drift, but its semantics have changed to receipt authority; it no longer declares a post-state atomic projection edge.
- E2E: reuse C07/Chrome/Godot and independent MCP regression; this change adds no conversation E2E state combinations.

## Verification Results

All results below use Node `24.14.0`. The producer was merged into `main` through [`pixcode-cua!533`](https://git.example.invalid/codegeex/pixcode-cua/-/merge_requests/533); the PixCode consumer pins exactly the pre-merge reviewed source commit `589dc68d4127457ca3d48bb9894cabae393e9668` and does not guess the implementation source from semver.

| Scope                                   | Result                                                                               | Conclusion                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Producer full unit tests                | 230 files; 2806 passed, 23 skipped                                                   | AX mutation epoch, single dispatch, forced full observe, refresh barrier, and existing frame/Zoom regressions pass |
| Producer static gates                   | typecheck passed; lint 0 errors, 14 existing warnings                                | The `0.5.6` releasable code path passes                                                                            |
| Producer real-device stress             | Background/concurrent foreground churn 30 times; real model 5/5                      | No repeated additions, no replay from native error; model state always synced or safely required refresh           |
| Consumer action/frame focus set         | 5 files; 117 passed                                                                  | Receipt pass-through, generic budget, hook append, and final-raster gates all covered                              |
| Consumer Helper compatibility focus set | 8 files; 277 passed, 1 skipped                                                       | `0.5.6` Helper names and receipt/dispatch semantics aligned                                                        |
| wrapper/provenance                      | 13/13; host authority 1/1                                                            | Version, skill bytes, producer SHA, and runtime contract consistent                                                |
| PixCode full unit tests                 | 1309 files passed, 1 skipped; 11475 passed, 12 skipped                               | Consumer and product path full regression passes                                                                   |
| PixCode static gates                    | Root typecheck passed; CLI 24/24 typecheck; root lint 0 errors, 38 existing warnings | This change adds no new lint errors                                                                                |
| Independent MCP                         | 30 tools; initialize, request_access, list_apps, Chrome full state succeeded         | `pixcode-cua@0.5.6` can be used directly over stdio without the PixCode wrapper                                    |

Independent MCP also verified failure paths: when the Godot AX tree did not finish within the 8-second traversal deadline, it safely returned an error and dispatched no action; the currently newly installed Dev Helper has not yet obtained macOS Screen Recording permission, so real screenshot/Zoom in the consumer environment was rejected by TCC before capture. This item counts neither as a pass nor as a product regression failure; final raster, C07, Chrome/Godot, and real-model evidence come from authorized real-device regression on the same producer source commit. After granting the new Helper permission, the consumer wrapper path's screenshot hash, `frame_id`, and final projection point should still be recorded.

The feature graph keeps the existing node ID and changes its semantics to receipt authority; the old action-state barrier edge should not be restored.
