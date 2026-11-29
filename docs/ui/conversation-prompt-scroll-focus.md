# Conversation Prompt Scroll Focus

## Feature Summary

| Field                 | Value                                                                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Users submit new prompt while reading above, only once the current "Scroll Bottom" action is executed on the immediate sending path |
| User-visible surfaces | V4 conversion company, queue item "Send immediately", desktop/Web/mobile shared UI                                                  |
| Existing docs         | `docs/conversation-session-case-catalog.md`,`docs/testing/conversation-session-e2e-coverage-matrix.md`                              |
| Existing code owners  | `ConversationTimeline` Hold renderer-local (a) Scrolling status; `SessionPane` Organization composer/queue command                  |
| Out of scope          | Perpetual forced bottoming, protocol/CLI Que Change, Synchroniser Scroll Position, edit/retry/Auto dry                              |

## Clarification Log

| Round | Question                                                       | User answer                                                                        | Boundary fixed                                  | Follow-up needed |
| ----- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------- |
| 1     | Regular dispatch, teaming, queue send-now Is it all triggered? | Message entry does not trigger; Click on message queue to send trigger immediately | Send decision immediately separate from enqueue | no               |

## Boundary Decisions

| Boundary | Decision                                    | Includes                                                          | Excludes / prunes                                       | Source                               |
| -------- | ------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------ |
| Trigger  | Reuse existing instant Scroll Bottom action | Directly; Que item click send-now                                 | Only enquee, auto-drain, edit, retry                    | user                                 |
| Lifetime | One-time recovery `following=true`          | The natural follow-up of this and beyond.                         | (a) Permanent lock; User rolls up and continues to pull | user + existing scroll state machine |
| Failure  | Could not close temporary folder:%s         | accepted/no-throw send                                            | rejected/throw                                          | existing ACK boundary                |
| Client   | Shared Renderer Semantic                    | We're not going anywhere, you're not going to be able to do that. | Synchronize Scroll Position across Devices              | architecture invariant               |

## Domain Scope

| Domain                | Include?      | Why it can change behavior                                                         | Primary sources                       |
| --------------------- | ------------- | ---------------------------------------------------------------------------------- | ------------------------------------- |
| Conversation/session  | yes           | `inputRouting.mode` Distinction start-now With enqueue                             | conversation protocol declaration     |
| Renderer scroll state | yes           | `followingRef`, scroll memory and bottom action to determine user reading position | `ConversationTimeline.tsx`, SRM cases |
| Mobile replayable     | boundary only | Share UI, but restore protocol cannot have a rolling state                         | message flow architecture             |
| Protocol/CLI          | no            | Do Not Add command/result or quaue state                                           | renderer-local invariant              |

## Concept Map And State Owners

```text
composer start-now --ACK accepted--\
                                  +--> SessionPane intent --> ConversationTimeline bottom action ref
queue send-now click -------------/
composer enqueue -----------------X

scrollToBottom(): following=true -> instant bottom -> existing content-follow behavior
user scrolls up: following=false -> hold reading position
```

| State / fact              | Authority                                                  | Evidence                      |
| ------------------------- | ---------------------------------------------------------- | ----------------------------- |
| start-now vs enqueue      | current V4 `snapshot.inputRouting.mode` + held disposition | focused policy unit test      |
| queue send-now click      | `ConversationQueuePanel` user action                       | SessionPane component test    |
| scroll position/following | `ConversationTimeline` component instance                  | timeline action-ref unit test |
| conversation/queue truth  | CLI projection                                             | unchanged                     |

## Dimensions And Candidate Combinations

| Candidate ID | State                                                      | Event                                           | Expected effect                                | Status                                                      |
| ------------ | ---------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------- |
| PSF01        | existing session, user is above bottom, routing=`startNow` | composer send resolves accepted                 | instant bottom; `following=true`               | accepted                                                    |
| PSF02        | existing session, user is above bottom, routing=`enqueue`  | composer input is accepted into queue           | keep reading position; `following=false`       | accepted                                                    |
| PSF03        | queue visible, user is above bottom                        | click queue item send-now                       | immediately run the same bottom action         | accepted                                                    |
| PSF04        | direct composer send throws/rejects                        | send fails                                      | keep reading position and draft                | pruned from trigger by success guard                        |
| PSF05        | PSF01/PSF03 already moved to bottom                        | user scrolls up again                           | existing scroll handler sets `following=false` | accepted invariant                                          |
| PSF06        | automatic queue drain                                      | runtime consumes an item without send-now click | no new forced scroll intent                    | ignored; existing following state decides content anchoring |

## Pruning Decisions

| Decision ID | Pruned combinations                                         | Guard/invariant                                   | Product reason                                | Representative coverage      |
| ----------- | ----------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------- | ---------------------------- |
| P1          | provider/model/goal/tool × prompt scroll                    | routing result is the only relevant UI dimension  | these axes do not change scroll intent        | PSF01/PSF02                  |
| P2          | desktop continuous × mobile replayable product-state matrix | scroll is renderer-local                          | delivery changes recovery, not this UI action | shared component unit        |
| P3          | edit/retry/automatic drain                                  | no composer-new-prompt or explicit send-now event | avoid unrelated jumps while reading history   | absence of trigger in wiring |

## Accepted Cases And Coverage

| Case ID | Setup                                                                 | Action                                          | Assertions                                                                                      | Evidence layers             | E2E status |
| ------- | --------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------- | ---------- |
| SRM05   | long session, user scrolled away from bottom, routing start-now       | submit composer prompt and receive accepted ACK | bottom action runs once, latest content visible, following restored; later user up-scroll holds | UI + command ACK            | planned    |
| SRM06   | long running session, user scrolled away from bottom, routing enqueue | submit composer prompt                          | queue gains item; scroll position/following unchanged                                           | UI + projection             | planned    |
| SRM07   | long session with visible queue, user scrolled away from bottom       | Click a queue item "Send Now"                   | bottom action runs immediately; command still follows existing send-now lifecycle               | UI + command ACK/projection | planned    |

## E2E Handoff Notes

- Reuse the existing V4 long-conversation scroll fixture and queue fixture.
- Use controlled-stream only for SRM06; SRM05/SRM07 need no new provider contract beyond existing fixtures.
- Desktop continuous is the formal representative. Mobile replayable only needs a shared-component assertion unless a future remote-specific regression appears.
- Keep the implementation renderer-local; do not add protocol fields, snapshot state, relay state, or persistent scroll state.
