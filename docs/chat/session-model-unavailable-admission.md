# Session model unavailable: unified admission and UI notice

Updated: 2026-11-05

## Background

After an experience plan (Start Plan) expires, an activity ends, or the account / Team switches, an account Provider (such as `account:pixcode-start-plan`) is delisted from the Provider Registry, but the session's resident `modelSelection` still points to it. Under the existing decision, an unavailable selection stays "unbound" and is not automatically rewritten to another model (see the restoreWarning boundary in `docs/v4-refactor/17-cold-resume-runtime-activation.md`).

Previously only V4 `sendText` validated before ACK whether the Selection was in the Registry. The legacy protocol `session/send` (phone remote / Bot input with attachments), `/compact`, and `/goal` continuation all depended on an `ensureModelReady` hook that had degenerated into an empty implementation, so input was admitted and only then threw `Provider does not exist in Provider Registry: account:pixcode-start-plan` at the Core modeling stage, ending as a TurnError and entering automatic reporting. On the UI side, the submission gate silently disabled sending and the toolbar fell back to the "Select model" placeholder with no explanation.

## Current behavior

```text
the Registry delists the session's resident Provider
        │
        ├─ CLI: every entry that creates a Turn shares prompt-turn.resolveTurnModelAdmissionMessage
        │     · V4 sendText / createSession firstInput / sendQueuedNow promotion   → ACK failed, reasonCode=modelUnavailable
        │     · V4 compact / sendGoalCommand / resumeGoal                      → same, rejected before writing the target or changing the queue
        │     · legacy protocol session/send, session/compact                           → -32031, data.code=PIXCODE_RUNTIME_MODEL_UNAVAILABLE, data.reasonCode=modelUnavailable
        │     · legacy protocol session/goal set / replace / resume                 → same; only branches that continue (non-Plan, no active turn) are admitted,
        │       and admission precedes setTarget / updateTargetStatus: on failure the target and history stay as they were, with no broadcast; show / pause / clear / no-target resume semantics are unchanged
        │     · the session model is not automatically rewritten; Core no longer throws Registry-internal wording for these entries
        │
        └─ Renderer: derives the "model unavailable" banner from the selectionIssue resolved by the Model Selection View for the session's original selection
              · three reasons: provider-not-found / model-not-found / account-connection-unavailable
              · same source as draftConfig being cleared and the submission gate returning null (effectiveSelection is null)
              · copy reuses pixcode.error.PIXCODE_RUNTIME_MODEL_UNAVAILABLE; dismissible. The dismissal fingerprint = the unavailable reason + the session's original selection
                (composerDraft.modelSelection, i.e. the View's resolution input); unrelated changes such as catalog revision do not re-pop it;
                after switching to another model, if that model later becomes unavailable it must show again
              · which Composer banner shows and whose dismissal it is are derived in one place, SessionPane's composerBanner,
                with priority: draft has no available model > this send failed > session model unavailable > projection lastError;
                while the model remains unavailable, the projection's provider_not_found / model_not_found and the unavailable banner are the same fact and are not shown twice;
                after the unavailable banner is dismissed, the remaining projection errors take their turn, each dismissible
              · on paths still modeled in Core, such as subagent / goal automatic continuation, a TurnError's provider_not_found /
                model_not_found is also localized with the same copy, without exposing internals
```

The determination has a single source: the model catalog published by the current Worker Registry (`record.app.listModels()`). When the host provides no catalog, the request passes through to Core.

## Implementation entry points

- CLI determination and V4 entries: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/prompt-turn.ts` (`resolveTurnModelAdmissionMessage` / `resolveModelUnavailableMessage`), `commands/handlers/goal-compact.ts` (compact / goal)
- Legacy protocol entry: `assertLegacyTurnModelAvailable` in `pixcode-protocol/server-operations.ts`
- Renderer: `resolveSessionModelUnavailable` in `packages/ui/src/v4/composer/composerSubmissionConfig.ts`, `composerError` in `SessionPane.tsx`, `MODEL_NOT_IN_REGISTRY_CODES` in `ChatErrorBanner.tsx`
- Deleted: the `ensureSessionModelAvailable*` and `V4CommandCoreHost.ensureModelReady` transition hooks

## Out of scope

- Automatically mapping an unavailable selection to another plan in the same Family (a product decision, not adopted).
- Last-known-good debouncing of business error codes / 401 in experience-plan availability queries (involves fail-closed semantics; decided separately).

## Verification

- CLI unit tests: `v4-native-commands`, `v4-native-goal-compact`, `v4-native-queue`, `v4-native-session-mgmt`, `session-selection-protocol`.
- Desktop E2E: `conversation-session-model-unavailable-reselect` (candidate, see the coverage matrix): before delisting the Provider, leave one 400 projection error and verify that the unavailable banner shows first, both banners are independently dismissible, sending remains disabled after both are dismissed, an ordinary refresh does not re-pop it, and reselecting restores function; then delist the reselected Provider and the banner must reappear, recovering after a second reselection.
- Legacy protocol goal admission: `session-selection-protocol.test.ts` (set / replace / resume are rejected with the target unchanged while the model is unavailable, and succeed once it is available again).
