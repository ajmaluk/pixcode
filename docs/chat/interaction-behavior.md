# PixCode Interaction Behavior

## Background

When PixCode's current turn is still running, continued user sends have two product semantics:

- Queue: hold later input as pending messages, auto-sending after the previous turn ends.
- Guide: hand it to PixCode CLI turn steering, injecting into the current turn at the next legal model-step boundary.

`AppSettings.pixcodeInteractionBehavior` controls this preference, defaulting to `queue`. The Composer
no longer exposes a session-level "append mode" toggle; `config.followupMode` in session projection is only the CLI/runtime's
current sync result for this app preference. After users switch in settings, open v4 sessions sync to the CLI
through `setFollowupMode`; new or prewarmed sessions through `createSession.config.followupMode`
inherit the current app preference.

## Behavior

`queue` is the default behavior. Desktop and mobile submitted busy/running inputs all serialize admission through the CLI/runtime
`CommandInbox`; renderer, host, relay, and desktop main maintain no second authoritative
conversation queue. Desktop receives facts directly through `desktop-continuous`, mobile Web remote control recovers the same CLI facts through
`web-remote-replayable` snapshot/gap, and neither delivery profile changes consumption rules.

Queue consumption boundaries are session ready, not any single timeline bar completing. `context_compaction`
`started` / `retrying` and `goal_verification` `started` all mean the current session still has
maintenance or judging activity running, and ordinary queues must not auto-drain in those states. After manual `/compact`
completes with the session ready, queue consumption may continue; auto/pre-request compact `completed`
means only that pre-compaction finished, with the original prompt possibly still running afterward, never a queue-ready boundary.

Goal mode additionally requires "the whole goal met": `goal_verification completed` is only one
verifier attempt's terminal state. Verifiers explicitly returning `passed: false` continue into the next
goal continuation; verifier format errors, request anomalies, or wrong tool calls fail open,
writing `passed: true` so occasional judging-path failures do not stall delivered goals. After `passed: true`,
ordinary queues still wait until the session target updates to `status: "complete"`.
While task meta / projection still has a non-`complete` target, queued messages keep waiting; an empty target
means no current goal and is unrestricted by this guard. User input during unmet goals likewise enters the
ordinary queue first, never bypassing the goal loop to send immediately. This guard covers `sendText`, queued `/goal`,
and queued `/compact`, preserving original admission FIFO. Manually stopping a verifier is not fail-open: it settles
verification as cancelled/failed, sets the target paused, and keeps the queue without auto-consumption by default.

Ordinary queue auto-consumption order is fixed as:

```text
queue head
  -> autoDrain=true ?
  -> session ready ?
  -> target absent OR target.status=complete ?
       no  -> keep the whole FIFO unchanged
       yes -> promote exactly one head item by its original kind
```

Queue items' "send now" is the user's explicit preemption path, keeping reservation + Stop barrier, outside the auto-
consumption guard above.

`guide` is a model/provider-independent runtime capability: it never rewrites in-flight provider requests, attempting turn steering only while
tasks stream, without attachments or stop requests. Existing ordinary queues express future
product-turn user intent without blocking explicit guides into the current active turn; the two input kinds separate by delivery track, with ordinary
queue relative order unchanged.
Guides may submit before tool calls appear and wait; only after all sibling tool results of the current model step
commit does the runtime consume all waiting guides at once by admission FIFO, using them in the same
product turn's next provider request. Consumption must not happen when one parallel tool finishes early; when one boundary takes
multiple guides, the last intent-bearing guide decides Selection, permission mode, and Plan intent.

While waiting for a legal model-step boundary, guides remain persistently carried by CLI `pendingInputs` / `TurnSteerQueued`,
but the renderer never displays `admittedDelivery=guide` as an ordinary future queue. It immediately shows the user message at the current conversation flow's end
with "Waiting to guide the current task…" below the bubble. After `TurnSteerDrained(delivery=guide)`,
the formal `UserInputRow(guided=true)` takes over display under the same `sourceCommandId` and the waiting hint disappears; if the runtime
downgrades that input to `admittedDelivery=queue`, the temporary conversation-flow message disappears and the same authoritative item returns to the ordinary queue panel.
The renderer only splits projection, maintaining no second accepted-input queue.

Pending-guide bubbles, waiting hints, and action buttons must share the bottom composer's content column and 8px horizontal padding per side (matching the composer dock's `px-2`),
with right edges aligned on both desktop and mobile Web. That temporary list renders message rows directly without the ordinary turn container,
so the list itself carries the horizontal padding and must not hug the content column edge.

```text
TurnSteerQueued(admitted=guide)
  -> CLI queue fact retained
  -> renderer pending guide (conversation flow + waiting hint)
  -> TurnSteerDrained(guide) -> formal guided user row
  -> delivery fallback(queue) -> ordinary queue panel
```

On desktop while tasks run, `Cmd+Enter` or holding `Cmd` while clicking send (macOS), and
`Ctrl+Enter` or holding `Ctrl` while clicking send (Windows/Linux),
apply the opposite delivery semantics to only this message relative to the session `followupMode`:

| `followupMode` | `Enter`                | `Cmd/Ctrl+Enter`                                                                                               |
| -------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `queue`        | Ordinary queue         | Send now: atomic `sendText(requestedDelivery=startNow)` preempts the current turn without creating a QueueItem |
| `guide`        | Guide the current turn | Ordinary queue                                                                                                 |

Chords or modifier clicks cover only this input, never calling
`setFollowupMode` or rewriting persisted settings. Ordinary `Enter`, `Shift+Enter`, and ordinary send-button clicks keep the
current interaction. In idle states (including new-task drafts), `Cmd/Ctrl+Enter` sends normally like Enter;
`Cmd/Ctrl+Shift+Enter` keeps line breaks. Chord capability disables only in mobile Web remote control's mobile input viewport;
desktop Electron, even with windows narrower than 768px or Windows devices reporting `hover: none` / `pointer: coarse`,
must keep platform-primary-modifier submission, never substituting generic media queries for the desktop / Web remote product boundary.

When the desktop running composer has sendable content with the send button enabled, pressing the platform primary modifier auto-opens
the send button Tooltip without hover. The title shows this message's opposite behavior: "Send now" for default queue,
"Add to queue" for default guide; the shortcut area shows `⌘ + Enter` on macOS and
`Ctrl + Enter` on Windows/Linux. Releasing the primary modifier, window blur, submission start, input becoming unsendable, switching to idle/mobile, or component
unmount closes the auto-hint. Ordinary hover Tooltips keep showing the original send behavior, and modifier hints write to no settings or protocol.

```text
keydown(Cmd/Ctrl)
  -> running && canSend && desktop ?
  -> open tooltip(opposite action, Cmd/Ctrl + Enter)
keyup / blur / submit / !canSend
  -> close modifier tooltip
```

```text
running composer Cmd/Ctrl+Enter OR Cmd/Ctrl+click send
  -> queue mode: sendText(requestedDelivery=startNow)
  -> guide mode: sendText(requestedDelivery=queue)
  -> CLI CommandInbox serial admission
  -> changes only this input intent
```

Queue mode's `startNow` must atomically acquire the foreground promotion lease inside the CLI, execute the Stop barrier,
and start the new turn directly after the old foreground fully idles. That path must not call ordinary queue admission, create or
briefly project QueueItems, or depend on the renderer observing the queue before sending a second promotion command. After the CLI accepts
`sendText(startNow)`, the initiating side immediately clears the Composer; if the command rejects before acceptance, the original draft and attachments stay unchanged.
`sendQueuedNow` serves only explicit promotion of existing QueueItems, no longer carrying new inputs' immediate sends.

```text
guide admitted
  -> wait for next tool result batch
  -> commit every sibling ToolCallResult
  -> drain waiting guides inline (rule: turn-steering.md "Drain boundary")
  -> persist one guided user fact per guide
  -> start the next provider request in the same product turn
```

If the current turn text-only completes, stops, or interrupts without forming a usable tool result batch,
unconsumed guides must re-deliver the same `ConversationInputIntent` in place to the ordinary queue; original text, attachments, clientId,
`sourceCommandId`, `queueItemId`, and admission FIFO stay unchanged. Attachment/compact/verifier
busy ineligibility, or runtime steer rejection, follows the same fallback without silent loss.

Model/provider dimensions prune by invariant: all integrated models reuse the same message history and next ordinary provider
request, with no guide allowlists by model name, provider name, or upstream protocol format.

## Boundaries

This setting changes only whether busy states prefer attempting turn steering, never task realtime transport semantics:

- The desktop main path remains `desktop-continuous`.
- Mobile remote control remains `web-remote-replayable`.
- Relay and desktop main own no session, stream, queue, or snapshot business state.
- guide/queue CLI product guards do not fork by delivery profile; replayable only recovers and owns no business queue.
