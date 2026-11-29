# CUA permission error passthrough contract

## Conclusion

CUA no longer returns or translates `CUA_PERMISSION_REQUIRED`. Helper/Broker failures uniformly return as ordinary MCP
tool errors, and the model decides from the accurate original error message whether to call the read-only `request_access`, prompt the user to authorize,
or take other recovery actions such as reactivating the app or re-observing.

## Reason

`permission_denied` is not equivalent to missing macOS TCC. Foreground-window mismatch, the trusted Host's
`prevent_activation` policy, Windows UIPI, Linux XTest, invalid targets, and some native capability
failures can all use that error code. The producer cannot reliably determine the permission kind from a generic error code alone; the consumer then auto-popping a permission dialog from error
text would spread one unreliable inference into product behavior.

## Runtime contract

```text
Helper/Broker error
        |
        v
ordinary MCP tool error + original message + delivery evidence
        |
        v
model chooses request_access / re-observe / activate / stop

official request_access success (macOS only)
        |
        v
read-only text result + namespaced typed permission metadata
        |
        v
trusted PixCode Host may ask the user whether to open onboarding
```

- There is no producer-level macOS permission translation branch.
- There is no consumer-level error-text scanning or automatic permission dialog triggered by ordinary errors.
- `request_access` stays read-only; it only reports the current authorization subject, permission state, and capabilities, and does not proactively pop system dialogs.
- A macOS success result carries a strict, versioned permission snapshot in the MCP result `_meta["pixcode.cua/request-access-status-v1"]`,
  for a trusted Host that has already verified official-CUA authority to respond to; the model-visible JSON
  text stays unchanged. On non-macOS, with missing fields, or with illegal enums, that metadata is not emitted.
- `accessibility=denied|stale` and `screenRecording=denied` are definite permission gaps; `unknown`
  is not enough to trigger permission guidance.
- The Host must simultaneously confirm official-CUA authority, the exact `request_access` tool name, and live desktop
  delivery, then have the UI re-read fresh state and ask the user. The producer itself does not open system settings.
- The settings page keeps user-initiated permission guidance.
- `action_sent`, `request_delivery_state`, and `retryable` remain safety facts;
  a non-idempotent action with `possibly_sent` must not be replayed automatically.
- `broker_unavailable` continues to use the existing `CUA_NOT_READY` contract, because it expresses transport readiness
  and safe-retry boundaries, not a permission classification.
- macOS, Windows, and Linux use the same error passthrough rules and do not rewrite error meaning based on `process.platform`.

## Model recovery rules

- When an error explicitly mentions Accessibility or Screen Recording, `request_access` may be called once to obtain status.
  If the result shows a definite permission gap, tell the user authorization is needed and end the current turn; do not continue CUA, auto-retry, or promise to continue automatically after authorization.
- When an error belongs to foreground, focus policy, stale target, or capability, follow the recovery path given by the original error and
  do not infer a macOS permission problem.
- With `possibly_sent`, first re-observe or read independent business state; replaying the action unchanged is prohibited.

## Verification

- Real stdio MCP: the original `permission_denied` message reaches the model, and the result contains no
  `CUA_PERMISSION_REQUIRED`.
- `broker_unavailable`: still returns `CUA_NOT_READY`.
- `possibly_sent`: delivery evidence is preserved and native dispatch is not repeated.
- Consumer replay: ordinary failed ToolCallRows display normally, live/cold restore are consistent, and no automatic permission dialog appears.
- `request_access` metadata: legal macOS states are emitted per schema with text verbatim unchanged; non-macOS, missing fields, and illegal enums emit no trusted metadata.
- The real-model gate uniformly uses the real model specified by the eval provider configuration; final success must be verified by fixture-owned app state.
