# Goal Manual Review Case Coverage

## Background

Goal related e2e has covered a portion of the automatic assertions, but there are a number of status combinations that lack manual revenueors that can be automatically operated. The current demand is not to make all these combinations a strong assertion e2e, but to allow the use of the rule to run automatically to a state of observation and to bring UI, queue, network and operational state evidence to anatomy for manual acceptance.

## Scope

This time, complete the non-abnormal path. manual-review case:

- Contactd when no goal set goal: observation UI target, network request, running state and durability thread.
- used to read: See if the target replacement only retains the current target.
- Running no goal/ already goal `/goal`: Observation only enters, no immediate requests are made, and targets are updated for subsequent consumption.
- Stop: observation completed/interrupted Semantics, no paused, queue retained and defaults do not automatically consume.
- Goal Verification Phase: Observe UIs without independent validating proscribes and collects compact/fork/edit Control status.
- queue multiple goal, normal text, `/compact` Mixing: Observe order, goal kind, edit, delete, reorder and "direct" consumption.
- Manual / auto Compact grouping with queued goal: observation of success, stop, current state of failure if failed; The path to failure does not impose an assertion.
- fork/edit/session Toggle group: disable the control when observing goal running, restore the control after completion, edit the old query after target semantics, session switching goal/queue/Models do not string.

This is the one that clearly does not cover the abnormal path: 429, 503, SSE Interrupted, sidecar failed, grid-breaker, disk full.

## Realization strategy

- Extension `packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-goal-run-cases.test.ts`.
- Hold `PIXCODE_E2E_MANUAL_REVIEW=1` With Capture mode portals, continue to generate every step of screenshot, chat root, queue, messages, tool blocks, network submary.
- Use the "observe but do not fail" strategy for scenarios that are unstable or require real failure: wait for a short window and write unobserved status to continue if no target state is observed.
- Enhances the summary of requests for recent model requests `/goal`, Goal marker and compact scheme, assist manual judgment of whether the protocol layer is in place `/goal` When normal user message is passed.

## Acceptance mode

Run manual-review After spec, manual view `manual-review/goal-run-cases/<case>/summary.md`:

- `chat.targetObjective` / `chat.targetStatus` Matches the current case.
- `queue` It's... `kind` Is it consistent with expectations.
- `network.recentModelRequests` The request is in accordance with the protocol.
- `messages` Hide or not continuation/system reminder.
- `details` is the medium control state, store snapshot, compact marker fit the product definition.
