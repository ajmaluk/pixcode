# Todo 152: Restorepermission and syncinput box after the program is approved

state: replaced by Todo 151 and no longer run alone. 2026-09-15 users changed to directly split permissions with Plan; UI remainder issues were added to [Todo151](./todo-151-independent-plan-state-draft.md) after the initial approval. The following schemes retain the history of 2026-09-14, and do not represent current rulings, especially when the `prePlanMode` restore link is no longer supplemented by this article.

## Repaired

1. After ExitPlanMode is authenticated and successful, the input box no longer remains for the current Plan, displaying the permission to execute the end-restore; the next normal message cannot be re-entering the Plan due to the old draft.
2. Restore prior permission to enter Plan: There is already a session along the session's explicit permission to enter the session; a new session along the normal newly created task enters the Plan's previously defined permission, including user explicit selection. The source code cannot be split into `build` or upgraded to `yolo`.
3. Both end-restore the same target permission, not allowing UI display to be restored but Runtime still runs in a different mode. Submission of new user; rejection/feedback of non-retired Plan.

```text
Session access is now available / Permission to initialize new task or explicit selection
                       ↓ Save this time to return to target
                    submit Plan
                       ↓ Approved and withdrawn
          Runtime restoretarget → Composer Sync withdraws this time Plan
```

## Verified Code Facts and Implementation Restrictions

- `core/src/runtime/session-mode-port.ts` uses memory `prePlanMode`, returning `build` when missing; `methods/config.ts` has processed the memory prevalue when switching to normal mode, but the initial configuration Plan, Cold restore does not necessarily have that prevalue.
- `ui/src/v4/composer/useDraftConfigControl.ts` initiates a draft with Session only, then does not follow the exit, causing the execution end to have left the draft as a Plan.
- `newTaskDraft.ts` is normally newly built `recent.mode?? build`; `composerRecent.ts` will also write Plan recent after receiving Submission. Therefore, returning targets must be saved before entering/submitting the Plan, cannot approve the read that has been covered by the Plan, nor can the new Runtime default build when the user originally intended.
- The session ID is not used to determine that a session has already been created: pre-create before the first submission is not equal to having had a clear permission history.
- Priority replication has a return target mechanism; minimal information that needs to pass through the entry point or persistence is refined during implementation. The old record did not have any permission to actually maintain builds, not to guess full access.
- Only sync this real exit; no correct spelling, model, attachment, no general snapshot update to continue to cover user drafts, and no new permission/new plan to be specified by users after selection. The event repeat or reset cannot be used again to withdraw effect.
- No disconnection of mode, no change of system pronouns, no adjustment of Plan/Goal reciprocal or toolpermissionrule; desktop local and mobile shared-host use authorized output of results, no newqueue or cross-end broadcast permissions default values.

## Acceptance

- The session is entered into Plan from build/edit/ yolo, and after approval, the Runtime, input box, and subsequent normal Submission restore are consistent; no additional speech is required.
- The new session enters the Plan from the recent permission or user explicit selection, and the first run of the Plan does not lose the return target; the recent is covered by the Plan and cannot affect the return target.
- Reject, modify feedback remains Plan; the old output event is not covered when the user updates the next draft before approval; the original, model selection remains the same.
- Re-install, cold restore, repeat event and phone reconnection, and the lack of history doesn't crash, doesn't upgrade permission.
- Implementation of pre-compliance and interaction E 2 E; review, type/lint/structure check, record unverifyenvironment after completion. Current is a document only, not a proof of acceptance.
