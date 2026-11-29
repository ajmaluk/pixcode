# Draft preheat session reconstructed after the change of the runtime

- Date: 2026-08-20
- Branch:`fix/draft-prewarm-runtime-rebuild`(based on `feat/cua-merge-0819`)
- Status: Design confirmed, to be implemented

## Background

The users reported two phenomena, which were diagnosed as being two ends of the same chain:

1. ** Pictures could not be uploaded** (dev) — attachments could only be removed by adding a static input box; None in the log. `attachmentBeginV4`.
2. ** Passed out, computer controls greened and not sent ** (production) — image upload successful and post-point failed.

### Gene.

CUA Helper Ready triggers ant runtime unconditional recovery (`packages/services/src/node.ts:1094-1102` The design note says it's for recycling. `BROKER_UNAVAILABLE` It's a standed anent. Recycles the newly created, unsustainable session of the General Assembly in the context of the General Assembly:

```
10:42:46.139 attachmentCommitV4 OK Image upload completed (gen1)
10:42:46.340 cua helper ready pid=33314 "Computer control turns green"
10:42:46.991 agent process exited pid=33308 recycling stranded agent
10:42:49.531 agent process started runtimeGeneration=2 new runtime
10:42:50.091  attachmentBeginV4 FAIL  sessionNotFound: sess_e0b036a8
10:42:50.129  subscribeConversationV4 FAIL  sessionNotFound: sess_e0b036a8
```

Draft `effectiveSessionId = sessionId ?? prewarmSessionId`(`SessionPane.tsx:1487`),`sessionId === null` This post is part of our special coverage Syria Protests 2011. After the preheating session disappeared:

- `SessionPane.tsx:1637` Subscriptions to error `prewarmBinding.discard()`;
- `discard()` Yes. `blockedInvalidationVersion = current.invalidationVersion`(`useDraftSessionPrewarm.ts:354`);
- `reconcile()` Yes. `blockedInvalidationVersion === requestedVersion` direct return()`:313-315`** The same version will not be rebuilt **;
- And... `prewarmSessionId` Permanently nuld, attachment stuck `waitingSession`, is phenomenon 1.

When cold starts `createSession` As a result `PixCode Protocol client disposed` Failed (%1)`useDraftSessionPrewarm.ts:139-144` It's just that, if you don't try again, you'll get to the same end.

## Option selection

It has been confirmed in the discussion that:** Recovery is tolerated, ex post compensation** rather than avoiding recycling on the side of services.

Reason: Do not change the semantic of the serviceces layer. (That's where the branch fixes")CUA The tools are never loaded and deliberately introduced) and the risks are concentrated in the renderer; The price is that the user will see a brief retransmission.

Alternatives rejected/deferred:

- Distinguishing the trigger source on the side of the recovery `onHelperHealthy` Cold Start First Ready vs. `onHelperCredentialsRotated`) so that the workspace that is being served is not recycled;
- Here. `PixCodeAgentService` Fill in active turn query, put `hasActiveTurnRef`(`node.ts:1467` Current `() => false` It's really on.

These two articles are not in conflict with this programme and can be pursued separately.

** The recovery trigger is more than one source**, which is the key basis for choosing "reimbursement" rather than "recycling side block". The recovery path of the livens watchdog will be recovered, except for the first cold startup. dev log for 2026-08-2012:26:

```
12:26:43.617  cua helper liveness: Helper unreachable (attempt 3); triggering resolver recovery
12:26:44.980  cua helper ready pid=97629
12:26:45.489  PixCode agent cleanup ... reason='workspace-dispose'
              runtimeIdentity: /Users/dev/.pixcode/workspace/default:4:57273
```

Helper ready after 509 ms triggers recycling and the workspace has reached generation 4. If you switch from the recycling side block, you need to cover it simultaneously. `onHelperHealthy`,`onHelperCredentialsRotated` Rehabilitate three paths with Livingress, with a significantly larger change than the renderer side.

## Objective

- Runtime replaces the draft to automatically get a preheated session valid in the new runtime.
- (a) Prohibiting dispatch during a change of name; Reconstruction has been successful or has been delayed.
- The attachments are automatically retransmitted to a new session after their replacement, without the need for the user to re-activate manually.

## Non-target

- Do not modify the recycle semantics on the side of the service, do not touch `hasActiveTurn`.
- Do not deal with formal session mode (%)`sessionId !== null`) The recovery - the path by CLI It's... `cold-session-resume.ts` Responsible.
- No change. `useDraftSessionPrewarm` The external interface.

## Design

### 1. Triggering and rebuilding links

Reuse ready-to-use circuits and do not create new subscriptions:

```
transport.onRuntimeRestart SessionPane props:446, filtered by workspaceKey
  → Add new effect (only sessionId === null)
  → invalidateDraftRuntime(workspacePath, workspaceIdentity) already exists: pixcodeSessionStoreWorkspaceSlice.ts:408
  → draftRuntimeInvalidationVersion + 1
  → reconcile()：clear blockedInvalidationVersion → retireCurrent → startCurrent
  → onReady → new binding → prewarmSessionId → effectiveSessionId
```

** The only new code in this section** is the one in the SsessionPane (see sections 2, 3 and 4 for door closures and annex changes). Rebuild, clear the gates, fly alone, and clean up old conversations are all the same logic that has been in the coordonator:

- `reconcile()` Yes. `requestedVersion` Clear it when it changes. `blockedInvalidationVersion`(`useDraftSessionPrewarm.ts:297-302`) Disarm `discard()` (b) The permanent gates set;
- `retireCurrent()` → `controller.dispose()`and `dispose()` Only `promotionState === "draft"` Time. `deleteSession`(`:169`).\*\* Sending in progress (`pending` This protection already exists when you encounter a change of generation that does not miss the running session.

** Official speech does not trigger **: `sessionId !== null` It's always the same. `invalidateDraftRuntime`.

### 2. Sending door ban

Maintained in the SsessionPane `draftRebuilding` Status, no changes to the Hook interface (%1)`binding === null` It's impossible to distinguish between "rebuilding" and "permanent fall," but SesionPane knows if it triggered it itself.

- Invalidate Time `true`;
- New `prewarmBinding` Arrival `false`;
- **Excess 5s** Post `false`, drop back to the established "Create a session when sending" path (`SessionPane.tsx:1829` / `:1886` It's... `beginPromotion` Branches;
- Re-replaces the timer in reconstruction;
- Access `SessionPane.tsx:3494` It's... `disabled` (a) Calculation;
- with a hint text to avoid a silent ash on the button.

Timeout value based on: measured ant `start → ready` Some 550-650 ms, `createSession` Hundreds more ms, 5s have enough to keep the user waiting.

** Unable to permanently disable**: the reconstruction failure must come back, otherwise the user cannot send any message if the runtime continues with the anomaly.

Timeout and reconstruction success are not mutually exclusive: after release, late `prewarmBinding` It's still arriving and updating. `effectiveSessionId` The annexes were subsequently re-enacted. Timeout will only be lifted and reconstruction will not be cancelled.

### 3. Competition for re-transmission of annexes

The change is accompanied by two chains:

- `useComposerAttachments.ts:461` It's... `onRuntimeRestart` Reactions - clean-up, `autoRetryCount + 1`Press. `target.sessionId` (a) Joining teams;
- `:441` The effect--`attachmentSessionId` ♪ When it's real ♪ `waitingSession` Get back in line.

The problem is... `:461` Read it. `targetsRef.current`, that's the old value written during the rendering period\*\*`:192-199`). It still holds the invalids when the replacement event arrives. sessionId So, you get old id in the team -- that's what happened in the log. `sessionNotFound` The cause.

Untie two chains:

- `:461` No further basis `target.sessionId` I decided to join the team.** `waitingSession`** (old and changed id necessarily lapsed), by `:441` Reunification;
- Add `restartEpoch`(look inside state, `onRuntimeRestart` Reverting incremental), Add `:441` Effect's dependence, force a cleanup after replacement. `waitingSession` Join the team.

`restartEpoch` Required: Official session status runtime after restart `attachmentSessionId` No change. Just rely on it. `waitingSession`.

Two types of annexes that are not affected `:470-476` Skipped:

- `localZeroCopy`(Draw local file into, `ref` It's a local path, never passed. `localPath`;
- `referenceOwnership === "session"`(Attached).

### 4. Re-transmitting quotas

`:481` Current `autoRetryCount >= 1` Summary `failed`. The replacement is not an "upload of failed re-test" but a "up-to-back session" where the same counter will burn down the user's visible upload re-test quota.

** Renumber as two counters separately:**

- `autoRetryCount` (a) Retain the original syntax (the automatic retry of the upload itself) and maintain the upper limit of 1 and remain unchanged;
- Add `runtimeRebuildRetryCount`, increases only when a draft is triggered by a change of attitude, with a ceiling of 5.

The non-merger counter is due to the fact that the number of shifts is higher than originally estimated: the same workspace in the dev log at 2026-08-2012:26 has arrived `runtimeGeneration=4`(three times) and recovery triggers more than one source (see Option), a single counter ceiling3 will be depleted in normal use and misstated.

Use it. `restartEpoch` (a) Heavy, guaranteed** that the same change will only trigger a repeat **; The upper 5 is used only as the bottom of the helpper's recurring crash.

### 5. Tests

| Layer                | Example                                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| coordinator          | `invalidationVersion` Retirre + reconstruction on incremental; `blockedInvalidationVersion` Cleared                                                             |
| controller           | `dispose()` Yes. `pending` Do not delete the session (return to protection)                                                                                     |
| attachments          | Change back. `waitingSession`; New sessionId On arrival, enter the team; Official sessionId And when it doesn't change, it can be used. `restartEpoch` Wake up. |
| attachments          | The same. `restartEpoch` (b) Do not repeat it internally; `runtimeRebuildRetryCount` Five is the verdict. `failed` and does not affect `autoRetryCount`         |
| Doors are forbidden. | Disable in reconstruction; The new binding arrives for release; Timeout Disable and Fallback                                                                    |

Two locally known pits:

- Timeout Timer `unref`, the defect will be covered by the Vientest Runner (runner's own survival event cycle); tsx subprocessors are required for validation, and cannot be measured on a single basis.
- dsktop side `test/*.test.ts` Not in any tsconfig attribution, root `pnpm typecheck` (a) Infrequent coverage; Changes that require separate verification when desktop is involved.

## Borders and Failure Patterns

| Situation                          | Behaviour                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| It's a new life in reconstruction. | `invalidationVersion` +1, reconcile retirre + built; Door-free timer reset                                                |
| Sending in transit                 | `promotionState === "pending"`,`dispose()` No session is deleted; Formal session by cold-resume Responsible               |
| Switch Workspace                   | `invalidateDraftRuntime` Press `workspacePath` / `workspaceIdentity` Orientation without prejudice to other workspaces    |
| Reconstruction failed / timeout    | Disable and return to no preheat delivery path; Annex maintained `waitingSession` Until next time there's a valid session |
| Old session cleanup failed         | No harm done - the old session has gone with the runtime, `deleteCreatedSession` The catch ignored failure                |

## Risk

- ** Revisibility**: Users will see the annex progress bar return to 0 and repeat it once. It is an expected act, and it is necessary to ensure that the case is filed (art. `chat.attachments.upload.runtimeRestarted` It doesn't sound like a mistake.
- ** Interrogation of information** `onRuntimeRestart` Disables the sending of 5s when an error in a non-draft state is triggered. effect Internal `sessionId === null` Tighten up and cover it in the test.
- ** This programme does not eliminate recycling per se**: CUA Helper starts cold and recycles anent, and users still experience a session change. Complete elimination requires one of the two deferred alternatives mentioned above.
