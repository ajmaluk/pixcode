# Reasoning Inline Streaming Summary

## Background

The assistant thought / reasoning block itself already expresses "the model is thinking". During streaming it stays collapsed by default, and the trigger shows the raw streaming content directly after `Thinking ·`; the summary follows the label immediately, its width grows with the content, and it uses at most the remaining space on the current line. The user can still expand it to view the full content.

## Rules

- When a thought block has `isStreaming=true`, it stays collapsed by default. The trigger's `Thinking` text continues to use `animated-gradient-text`, keeping a lightweight text gradient and adding no new color token.
- The collapsed format is `Thinking · <streaming content>`. The Chinese running label is the localized "thinking" label and the completed label is the localized "thought" label; English keeps `Thinking` / `Thought`.
- Streaming content derives summary snapshots at newline boundaries, but newlines are not converted to `<br>`: new tokens on the same line update in place; when the next non-empty line appears, the old line exits upward and the new line enters from below. Vertical switching reuses the tool summary queue and rhythm (300ms animation, 500ms dwell, at most the current item plus two pending items), and converges directly to the latest line when the main thread stalls or reduced motion is on.
- The current-line summary viewport follows the separator dot immediately and does not use `ml-auto` or `text-right`. When content does not fill the width, it grows naturally from left to right; once the viewport reaches the remaining width outside the label and arrow, it stays on one line and scrolls to the end after each streaming update of the current line, moving old content left and keeping the latest token visible.
- When the summary overflows horizontally, the viewport uses a 16px mask fade on both left and right sides; when it does not overflow, no mask is attached, avoiding faded edges on short content. Overflow state must be re-measured when container or content width changes.
- Streaming summary text uses the secondary text color `text-foreground-subtle`; the icon, separator dot, and arrow continue to use the weaker `text-foreground-subtlest`.
- After expanding a thought while it is running, the header switches to `icon + **Thought** + · + duration`, hiding the single-line streaming summary and its horizontal mask; duration is timed from the start of thinking and updates every second, and the full thought continues to stream below.
- The completed state shows `icon + **Thought** + · + duration`; the three text nodes use `gap-2`, and in Chinese this is a bold thought label, a normal-weight separator dot, and a normal-weight "lasted N seconds" text.
- English duration is shown directly as `N seconds`, without adding `for` or `took`; for example `Thought · 2 seconds`.
- When tokens arrive on the same line, the current text node updates directly; only non-empty newline boundaries use the same vertical roll and summary queue as Explore. When reasoning completes, it switches immediately to the existing `Thought · duration` completion summary and clears pending content.
- After the user expands it, the full thought continues to stream and follows the existing newline, wrapping, and stick-to-bottom rules; the collapsed state's `whitespace-nowrap` must not affect expanded content.
- The user can still manually expand a completed thought to view its content.
- Expanded thought content shows edge masks only when vertical scrolling actually occurs; at the top it shows only the bottom fade, in the middle it shows top and bottom fades, and at the bottom it shows only the top fade.
- Expanded thought content follows the bottom by default; after the user actively scrolls up away from the bottom, stick-to-bottom pauses, and resumes when the user returns to the bottom.
- When `open` is controlled, the externally passed state is respected; the component is responsible only for syncing elapsed time and delayed content unmounting.

## Streaming Summary State and Regression (XSG03)

`QueuedSummaryContent` manages only the playback state of summary identity switches. When the current summary key is unchanged, the body, secondary content, and trailing count are derived from the current input and are not copied token by token into React state in an effect; with animation off, grouped preview, and reduced motion, the input is shown directly. The reason is that continuous synchronous projection commits plus content copying inside effects keep leaving pending updates and trigger React #185.

```text
Content update with the same key → show the latest input directly, keep the same text node, do not replay vertical animation
New key → current item + two pending items → 300ms switch + 500ms dwell
Animation off / reduced motion → release playback state and timers → show the latest input directly
```

When the thinking block is a flex summary child it may shrink and must not let the default minimum width stretch the internal streaming viewport. Horizontal overflow detection calls the state setter only when the boolean value changes; the equality check goes before dispatch, and an updater returning the old value must not be committed token by token.

Animation snapshots save only committed input; when the current item later leaves the input position, it still retains its last committed body and count. A same-key content update for a waiting item replaces the original snapshot; when the queue is full, the next item is kept and only the last insertable item is replaced. Turning animation back on after turning it off must not restore the old queue or flash back old body text; after the component unmounts, timers no longer advance.

Browser regression uses production React, the real `ReasoningTrigger`, and continuous grouping, covering 200 consecutive synchronous updates, independent and double-layer summaries, same-key text-node retention, non-empty newline/summary key switches, pending-item refresh/bounded queues, off/on/reduced motion, completion state, and unmount cleanup. Desktop and phone sizes, light and dark themes, and Chinese and English share this contract; this regression verifies presentation only and does not treat synthetic updates as real remote-control network replay.

## Compatibility

This change affects only UI-layer thought / reasoning presentation and does not modify the PixCode Protocol, message snapshots, desktop continuous, or mobile replayable semantics. Mobile Web and desktop consume the same message parts and share the default-collapsed and single-line in-place streaming summary rules.
