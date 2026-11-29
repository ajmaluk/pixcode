# Assistant Row Actions (current facts)

The Assistant turn's action area provides copy, like, dislike, fork, and retry, and shows the assistant message's creation time at the end. The action area is attached only after the last completed assistant body segment of a turn; when a turn has multiple text parts, it is not repeated on intermediate parts.

## Behavior

- Copy copies the turn's merged assistant body, not just the last part.
- Like / dislike are mutually exclusive feedback. Clicking the currently selected item again clears the feedback; clicking the other item switches directly.
- Feedback is written through V4 `setAssistantFeedback` into the assistant message's `info.metadata.assistantFeedback` (the transcript is the persistent authority), then advanced into the live projection by the `AssistantFeedbackUpdated` event; cold recovery replays the same event after that message's parts. The projection writes the feedback to that entity's last assistant text row, consistent with the latest row the UI reads. When a message has multiple text blocks (one block per row in both live and cold recovery), the feedback does not land on an intermediate row.
- Feedback does not enter provider-visible history and is not injected into subsequent Agent prompts.
- Whether Fork is available is decided entirely by the CLI projection's `row.actions.canFork`; a stable assistant row that is still running can also be allowed by the CLI stable resolver, and the pane does not guess from phase on its own.
- Retry sends V4 `retryTurn`, targeting the corresponding turn/row.
- Fork sends V4 `forkAssistant`; a successful ACK returns the child sessionId, and the authoritative sessions/projection then converges.
- The time comes from the CLI projection's `AssistantTextRow.createdAt` and expresses the message creation time, not this turn's work duration. Today shows only hour and minute, yesterday shows "Yesterday + hour:minute", earlier in the current year shows month, day, and time, and across years shows year, month, day, and time; invalid or non-positive timestamps are not shown, avoiding a 1970 placeholder time.

## Time source

```text
live ModelStreaming event.timestamp ──┐
cold message.info.time.created ───────┤
                                      v
                           AssistantTextRow.createdAt
                                      |
                            locale/timezone formatter
                                      |
                    completed assistant action toolbar
                         /                         \
          desktop hover/focus          mobile /remote always visible
```

Live continuous uses the CLI event time directly; cold hydration must pass the transcript assistant message's `info.time.created` to the synthesized `text_start` event and must not degrade to "first session time + synthetic sequence number". Event total order is still decided by `sequenceNumber`; timestamps are only for display. Desktop continuous and mobile replayable ultimately consume the same `row.createdAt` fact and format it in their local locale/timezone.

## Feedback state path

```text
desktop / mobile assistant action toolbar (selected state shown locally first)
                    |
                    v
        V4 setAssistantFeedback(messageId, entityId, feedback)
                    |
                    v
CLI writes assistant message info.metadata.assistantFeedback (persistent authority)
                    |
                    v
AssistantFeedbackUpdated ──► projection: that entity's last assistant text row row.feedback
                    ▲
cold hydration: replay the same event after that message's parts
```

Desktop continuous and mobile replayable both consume the same `row.feedback`.

## Display and accessibility

- The UI reuses `MessageAction`'s compact ghost/icon styles and semantic color tokens; the selected state keeps clear background feedback.
- Uses `aria-pressed`, localized labels, and visible focus states.
- On desktop it shows with assistant turn hover/focus; mobile `/remote` has no hover, so the action area is directly visible and buttons are not wrapped in Tooltip, avoiding the first touch tap being swallowed by hover/portal.
- The time shows and hides with the action area, arranged after all available actions; it is read-only metadata and adds no clickable area.
- Tap selection animation respects `prefers-reduced-motion`.

Implementation entry points: `ConversationRowView.tsx` and the shared test ids.
