# AskUserQuestion Five-Minute Auto-Continue

## Goals

An ordinary `AskUserQuestion` should not block a running task indefinitely by default. Each ordinary question reaching the head of the interaction queue receives a five-minute window managed by the CLI/runtime; when the user does not answer, the runtime closes it successfully with an empty answer, letting the model continue using its best judgment. The sidebar only projects that authoritative state and does not decide timeout itself.

Ordinary permission requests and `ExitPlanMode` plan approvals do not participate in automatic ending.

The user can turn off "Question auto-continue" on the settings page. The configuration defaults to on for upgrade compatibility; after it is turned off, all current ordinary
`AskUserQuestion` items and questions registered while off wait permanently for a user answer. Turning it back on affects only questions newly registered after it is turned on
and must not restore old questions' deadlines.

## Product Timing

```text
0:00                    1:00                              5:00
 │──── silent wait 60s ────│──── visible progress capsule 240s ─────────│
 │   static full label        │   fill right boundary keeps shrinking left         │
 │                      │                                  └─ answers: {}, continue
 └────── user's first meaningful action: permanently pauses this auto-ending ──────────────┘
```

- `0..60s`: the sidebar displays a static full "Waiting for confirmation" and does not express remaining time.
- `60..300s`: capsule size and text position remain unchanged; the blue accent fill linearly shrinks from 100% to 0%, with the left boundary fixed and the right boundary retreating left.
- `240..300s`: the question panel's top right additionally displays discrete seconds `59s..1s`; it does not display `60` or `0`, and clicking the seconds only pauses the timer.
- `>=300s`: the runtime submits `{ answers: {} }`; the tool result explicitly tells the model the user did not answer and it should continue using its best judgment.
- After the user produces a first meaningful action at any stage, the state permanently becomes `snoozed` and the capsule returns to static full. This interaction no longer ends automatically.

## User Settings

- The AppSettings field is `askUserQuestionAutoResolutionEnabled`, defaulting to `true`; when an old settings file lacks the field it parses as on, with no migration.
- The settings page "Interaction" group uses a "Question auto-continue" switch. Turning it off first persists AppSettings, then notifies all windows to push the preference to their respective connected local/remote hosts.
- Turning it off must immediately apply to already-running main Agents, background tasks, Bots, and subagents; it cannot wait for the next session creation or merely hide a UI animation.
- When turned off, existing `hiddenGrace` / `visibleCountdown` items convert to persisted `snoozed`; old questions not yet at the head are recorded as not timeable and, even if it is turned back on later, obtain no deadline.
- Turning it back on changes eligibility only for newly registered questions; questions the user already manually paused, that settings paused, or that registered while off all remain permanently waiting.
- Rapid consecutive toggles apply serially in the actual order the host submits them to the CLI, and an old request arriving late must not overwrite a new value.

## State Model

`PendingInteraction.autoResolution` is optional state; absence of the field means no timing.

```text
                      visibleAt
registered ──> hiddenGrace ─────────> visibleCountdown
                    │                         │
                    │ meaningful input /      │ meaningful input /
                    │ setting disabled        │ setting disabled
                    └──────────────┬──────────┘
                                   v
                                snoozed

visibleCountdown ── deadlineAt ──> resolved(answers: {})
any pending ── normal answer / stop / turn close ──> resolved / removed
setting disabled ──> current Ask items and those registered while off permanently have no timing eligibility
setting re-enabled ──> only Ask items newly registered afterward can enter hiddenGrace
```

- `hiddenGrace`: `startedAt`, `visibleAt`, `deadlineAt`.
- `visibleCountdown`: follows the same three absolute times; stage change is a recoverable event rather than business state inferred locally by the UI.
- `snoozed`: `startedAt`, `snoozedAt`; no longer contains a deadline.
- Production constants are fixed as `visibleAt = startedAt + 60_000` and `deadlineAt = startedAt + 300_000`. Tests shorten waiting by injecting a clock/scheduler and cannot change product values.
- The Registry records timing eligibility for each question at registration. Turning the global setting off revokes eligibility for all current questions; turning it back on must not backfill existing registrations.

Only the head ordinary `AskUserQuestion` obtains `startedAt`. A later pending interaction starts its own complete five minutes only after the previous item leaves the queue, avoiding queueing time consuming its answer window.

## Authoritative Chain and Recovery Boundaries

```text
Settings Switch ──> AppSettings ──> cross-window broadcast
                                           │
                                           v
                                  each connected host service
                                           │ strict workspace protocol
                                           v
AskUserQuestion tool ───────────> CLI interaction coordinator
        │ requestUserInput                  │ timer / setting gate / snooze / resolve
        │                                   ├──────────────> tool result
        │                                   │
        │                                   └─ durable autoResolution event
        │                                                   │
        │                                                   v
        └──────────────────────────────────────────> product projection
                                                            │
                                                            ├─ task snapshot
                                                            └─ sessions-index summary
                                                                     │
                                                                     v
                         desktop-continuous live / web-remote-replayable snapshot+gap
                                                                     │
                                                                     v
                                              UI pending dialog + sidebar badge
```

- Deadline, user answer, and pause commands are first-come-first-served in the actual processing order of the CLI command queue.
- A race between setting off and deadline is also first-come-first-served in actual CLI processing order: if off applies first, pending is retained and persisted as
  `snoozed`; if the deadline has already closed first, late setting synchronization must not produce a second tool result.
- Normal answers, stop, turn termination, and interaction removal must clean up timers.
- After CLI/UI reconnection or process recovery, persisted absolute times are used to recover; the latest stage is saved by overwriting with a `runtime/user_input_auto_resolution` session entry by interactionId, and if the deadline has passed at recovery time it immediately closes with an empty answer.
- If the global setting is off at recovery time, any persisted active deadline must first convert to `snoozed` and cannot briefly auto-close within the recovery window.
- `snoozeInteractionAutoResolution { interactionId }` is idempotent: repeated pauses, already-closed interactions, and interactions not supporting timing all return noop.
- `workspace/updateInteractionPreferences` is a strict control-plane method from host to the corresponding workspace CLI. Parameters carry a complete workspace ref; the CLI ACKs only after persisting all affected interactions.
- `userInput.autoResolutionUpdated` is a recoverable event recording start, entry into the visible stage, and pause; the snapshot is current fact, and events serve continuous increments and replayable gap recovery.
- `SessionSummary.pendingInteraction` carries only the lightweight `kind`, `toolName`, and auto-resolution state needed by the sidebar, so a background task can distinguish ordinary permissions, `AskUserQuestion`, and `ExitPlanMode` without opening details.

### Multi-Client and Identity Isolation

- The desktop renderer continues using the `desktop-continuous` main chain and does not splice mobile replayable runtime messages.
- Mobile `/remote` continues attaching to the desktop's existing host; it starts no separate Agent runtime and does not sink timer state into relay/main.
- Mobile uses `web-remote-replayable` snapshot/gap to recover the same authoritative deadline or `snoozed` state and cannot restart five minutes itself. A deadline turned off by settings while mobile is disconnected remains permanently waiting after reconnection.
- Interaction owner/lease, origin, `workspaceIdentity`, `workspacePath`, and `remoteSessionId` routing remain unchanged. Identity keys continue using `workspaceIdentity?.trim() || workspacePath`.
- Background tasks, Bots, subagents, and ordinary tasks go through the same coordinator; subagent origin is not lost because of automatic closure.
- A local Bot reuses the window Host's Agent service; a remote Bot holds an independent desktop-attached remote runtime
  RPC port. Setting synchronization must push simultaneously to these **cached** Bot runtimes and is prohibited from creating a new remote
  Host/Agent to synchronize preferences; a newly created Bot runtime applies the latest preference before exposing task/session services.
- Setting synchronization does not fork by `clientMode`; it changes the same authoritative registry of the shared-host runtime. Changed interaction facts are still delivered respectively through desktop `continuous` and mobile `replayable`.

## Meaningful User Actions

The following actions send one pause command:

- The mouse first enters the entire ordinary `AskUserQuestion` panel;
- Clicking an option, or selecting an option with the keyboard;
- Typing or pasting in custom input;
- Forward/backward question navigation;
- A Bot multi-question question first records a valid per-question answer.
- Clicking the final-minute seconds at the question panel's top right;
- Clicking the sidebar AskUserQuestion "Stop timer" capsule.

Opening a task, programmatic automatic focus, scrolling, or a window becoming visible again does not itself count as a meaningful action. Hovering an AskUserQuestion sidebar capsule only replaces "Waiting for confirmation" with "Stop timer" and sends no command; clicking the capsule sends the pause. The mouse entering the question panel is explicit reading/answering intent and pauses immediately. The UI sends only the first pause; the runtime remains responsible for idempotency, preventing duplicate side effects from reconnection or multi-client races.

## Question Panel Final-Minute Prompt

- Only an ordinary `AskUserQuestion` still carrying `deadlineAt` displays seconds when remaining time is strictly less than 60 seconds; `snoozed`, ordinary permissions, and `ExitPlanMode` do not display them.
- Seconds are derived from the absolute `deadlineAt`: first a single timeout waits to enter the final minute, then only the currently open question panel calibrates by second; sidebar task rows add no JS interval.
- Clicking the seconds sends only a pause command and does not select an option or submit an empty answer; after the authoritative projection enters `snoozed`, the seconds disappear and the sidebar returns to blue static "Waiting for confirmation".
- Mobile has no hover and is still paused by option clicks, input, navigation, or clicking the seconds; desktop continuous and web remote replayable both recover the same absolute deadline.

## Question Local Progress Boundaries

The CLI/runtime authoritatively manages interaction lifecycle and auto-ending state; the current question, focus, and unsubmitted answer drafts in a mounted renderer are local form state. The two use `interactionId/requestId` as the identity boundary, and whether snapshot object references change cannot judge whether it is a new question.

```text
Same requestId
hiddenGrace ── first meaningful action ──> snoozed
     │                              │
     └──── CLI projection updates metadata ───┘
                                    │
                                    └─ UI retains questionIndex / drafts / focus

New requestId ──> create new question instance ──> initialize by currentQuestionIndex / answerDrafts
```

- For the same `requestId`, `autoResolution`, owner/lease, origin, or other non-question-lifecycle snapshot updates must not reset the current tab, selected answers, custom input, or first-action marker.
- During task switching, if `sessionId` has changed but the previous task's snapshot has not yet changed generation, that old snapshot must not render the current task's question or participate in current-task draft cleanup; only a projection with `snapshot.sessionId === sessionId` can serve as pending interaction authority.
- A new `requestId` must create a new local question instance and cannot inherit the previous round's drafts.
- When a page first opens, reconnects, or a replayable snapshot remounts, it still initializes using that request's carried `currentQuestionIndex` / `answerDrafts`; ordinary metadata updates after mounting do not reverse-overwrite local editing progress.
- Desktop and mobile each retain unsubmitted renderer-local drafts by `workspaceKey + taskId + requestId`; after task switching unmounts the question component, switching back to the same task must restore the current question and filled answers. Final `resolveInteraction` remains first-come-first-served in the runtime; after a request successfully closes, the corresponding local draft is cleaned up. If real-time cross-client synchronization of per-question drafts is required in the future, explicit protocol state must be added; object rebuilding cannot be borrowed for implicit synchronization.

## Tool and History Semantics

- `AskUserQuestion` successful output allows `answers` to be an empty object.
- An empty answer is not a user rejection, selects no default item, and produces no permission deny.
- The model-visible tool result uses explicit semantics of "the user did not answer; please continue using your best judgment".
- UI history displays "Not answered, automatically continued" and generates no fabricated user message.
- Normal answers, active rejection, ordinary permissions, and `ExitPlanMode` retain existing semantics.

## Sidebar Display

- Ordinary permissions, `ExitPlanMode`, and other non-Ask blocking interactions: green static "Waiting for confirmation", with no animation and no "Stop timer" action.
- Question `hiddenGrace` / `snoozed`: use an independent light-blue surface + dark-blue text, static full "Waiting for confirmation". Among these, `hiddenGrace` still has a deadline, hover displays grey "Stop timer" and allows click-to-pause; `snoozed` retains blue "Waiting for confirmation" but is no longer clickable.
- Question `visibleCountdown`: fixed blue track + inner blue fill; default text is fixed centered as "Waiting for confirmation", and on hover/focus-visible it hides the fill and switches in place to grey "Stop timer" without changing capsule width; clicking sends the existing idempotent pause command.
- Do not reuse `brand`, which is black/white under the PixCode theme, and do not borrow `success` to express a waiting state; Ask and ordinary confirmation separately use stable interaction semantic tokens.
- Ordinary task rows, timeline rows, and grouped task rows reuse the same badge component.
- Use absolute time and CSS `transform: scaleX(...)`/animation to recover progress, without creating a high-frequency JS interval for each task.
- Under `prefers-reduced-motion`, continuous animation is disabled and the ratio refreshes by absolute time only when protocol state, focus, or visibility changes.
- Desktop and mobile widths, light/dark themes, and Chinese/English use the same semantic tokens and i18n keys.

## Acceptance and Pruning

Must cover:

- Fake-clock stages at 0s, 59s, 60s, 180s, final-minute `59s..1s`, and 300s, plus empty-answer closure;
- Pause in silent/visible periods, repeated-pause noop, and cleanup on normal answer/stop/turn close;
- Question-panel mouseenter, top-right seconds click, programmatic focus not pausing, and sidebar hover not pausing;
- Multiple pending items serially obtaining complete windows;
- Sessions-index background summaries and desktop continuous / web replayable recovery;
- Three sidebar row types, dual themes, Chinese/English, and desktop/mobile layouts;
- Default on, registration before off, turning off during timing, registration while off, and turning back on without retroactivity;
- Q09–Q14 and Q23–Q25 conversation cases.

Explicit pruning:

- Permissions and `ExitPlanMode` are not fully permuted with the countdown because the protocol has no `autoResolution` for them.
- Timing is not cross-multiplied by each specific option count, question count, and input method; coverage is by the first-meaningful-action boundary.
- Real waiting for five minutes is not required; automation injects a clock/scheduler, and production constants receive separate static assertions.
- Relay/main stores no business timer; recovery validates only shared-host runtime snapshot/gap.
- Main Agent, background tasks, Bots, and subagents do not each copy a complete GUI E2E; the shared registry is covered by fake-clock/protocol tests,
  desktop GUI retains only one representative path, and mobile replayable is covered by recovery integration tests.

The GUI candidate is located at
`packages/desktop/test/e2e/conversation-session/permissions/conversation-session-ask-user-question-auto-resolution-setting.test.ts`.
It may use `PIXCODE_E2E_ASK_USER_QUESTION_CLOCK_SCALE=20` to scale the runtime's 60-second/300-second windows only under `PIXCODE_ENV=test`; production ignores that injection. The candidate is not promoted to formal E2E before manual confirmation.
