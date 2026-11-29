# Streaming Markdown Reveal (Current Facts)

The streaming visual effect for Assistant body text: **character-by-character / word-by-word reveal** (by character for Chinese/Japanese, by word for Latin text). The body-text source of truth remains `ConversationSnapshot.rows`,
and the rendering entry point is `packages/ui/src/v4/ConversationRowView.tsx` → `MessageResponse`
(`packages/ui/src/components/ai-elements/message.tsx`).

## The Only Hard Constraint: Do Not Generate a Second Copy of the Body Text

From 2026-05 to 2026-07, three generations were built (`useStreamingTextReveal` → `streaming-markdown-animation`
→ `typewriterController` + `Intl.Segmenter`), all withdrawn, and one generation's auto-follow fix was reverted the same day.
All three generations failed on the same thing: they maintained a `visibleText` that grew over time.

```
visibleText grows step by step
   → element height grows frame by frame
   → continuously triggers ResizeObserver
   → collides with virtual-scroll height-measurement compensation and bottom-follow decisions
   → scroll position is repeatedly rewritten
Also: non-prefix changes during snapshot backfill swallow the beginning; switching sessions replays the whole segment.
```

So the dividing point of the current generation is: **the text in the DOM is complete from the first frame; only opacity changes.**

|                                   | Historical three generations | Current              |
| --------------------------------- | ---------------------------- | -------------------- |
| DOM text                          | Grows step by step           | Complete at once     |
| Element height                    | Grows frame by frame         | Constant             |
| Virtual-scroll height measurement | Continuously disturbed       | Does not participate |
| copy / search / recovery          | May be truncated             | Always complete      |

`opacity: 0` does not affect `innerText` (only `display:none` / `visibility:hidden` do),
so an E2E that "waits for completion → reads the full text → asserts" is unaffected by the animation.

## Why Not Use Streamdown's Built-In Animation

Streamdown 2.5's `animated` + `isAnimating` wraps each word in `<span data-sd-animate>`,
but the animation rules are in `streamdown/styles.css`, which this project has never imported, so spans are generated yet no rule consumes them.
Adding the stylesheet would not work either: when the completed state goes through `static`, its `prevContentLength` is always 0,
the fixed 40ms stagger has no cap, so the end of 1000 words becomes visible only after 40 seconds; and it cannot adaptively adjust speed.

## Implementation

One rehype plugin, appended to the end of `messageRehypePlugins` only when `streaming === true`.
The completed state and historical messages go through `static`, with no plugin and no spans.

### One Plugin Instance per Message, and Function Names Must Be Unique

The plugin is stateful: each message's `MessageResponse` holds its own progress and reveal clock with `useRef`,
and the plugin function reads and writes it through a closure. Streamdown's unified processor cache is module-level (one copy shared by the whole App,
LRU 100 entries), and its key is composed from the rehype / remark plugin function `name`, ignoring the function reference.

Bugfix (2026-11-06): plugin instances were originally all named `streamingRevealRehypePlugin`. After the first streaming message built a processor,
every subsequent streaming message hit the same cache and received the first message's plugin instance and its already-ended state
(`incremental = false`), so all characters were treated as `settled` and appeared directly. The symptom was that after App startup only the first message
had animation, and all later turns and sessions had none. Now each instance is named with an incrementing sequence number (`streamingRevealRehypePlugin$N`),
consistent with Streamdown's own animation plugin (`rehypeAnimate$N`). The cost is one more processor in the cache per streaming message,
bounded by the LRU limit. This depends on a Streamdown cache rule not written in its documentation, so **when upgrading streamdown, SWR01 must be rerun**;
its second-turn case will fail when instances are shared again.

### Segmentation Units

- `Intl.Segmenter` at `word` granularity, with a module-level cached instance; when there is no Segmenter, fall back to
  `/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu`.
- Latin text is segmented by word. Segments containing Han characters, hiragana, or katakana are further split by code point into single characters: ICU dictionary segmentation would cut
  "decision" and "decision" into one chunk, with two characters appearing together and no character-by-character typewriter feel.
- Skip text under `pre` / `svg` / `math`: code-block highlighting is asynchronous, and character-by-character reveal would fight the highlighting.
  That text still counts toward offsets, and prefix comparison stays consistent with rendering order.
- Inline code (a `code` not inside `pre`) counts the whole element as one unit: `data-pixcode-reveal` and the delay are written directly on
  `<code>`, the inline code renderer passes attributes through, and background and text fade in together on schedule. It cannot be skipped, otherwise it is fully bright as soon as it mounts
  while characters to its left are still fading in, making inline code look like it appears first. Inline math is still `code.math-inline` at this point
  and is then replaced wholesale by rehype-katex (ordered after this plugin), counting only toward offsets and not scheduled.
- List bullets and numbers are `li::marker` pseudo-elements, not text nodes, and cannot be wrapped in a span. The plugin writes `data-pixcode-reveal-marker` on a newly mounted `li`,
  taking the delay from the schedule of that `li`'s first unit, so the bullet and first character fade in together; see "CSS" below.
- Known boundary: while inline code is still growing during streaming, new characters appear directly after its background is shown; blockquote left borders, table borders,
  dividers, and task-list checkboxes appear directly on element mount and do not participate in scheduling.

### Wrap Every Unit in a Span

During streaming, every non-whitespace unit inside a block is wrapped in a span, and pure whitespace is retained as a text node:

```html
<span data-pixcode-reveal="settled">Has</span>
<span data-pixcode-reveal="new" style="--pixcode-reveal-delay:12.0ms">New</span>
```

Only new units cannot be wrapped. `hast-util-to-jsx-runtime` generates React keys by "tag name + sibling index"
(`span-0`, `span-1`, ...). When only new units are wrapped, the `span-0` a new unit receives in the next frame is exactly the previous frame's old unit DOM element;
React changes only the text, and the new unit does not restart its fade-in. After everything is wrapped, when body text is purely appended, old units' span positions do not change and
their DOM is retained; new units appear at the end, receive new keys, and are necessarily newly mounted elements.

Cost: during streaming, every unit of the whole message gets one span, and after Chinese is split by character the span count is about twice the by-word count.
After the completed state switches to `static`, the whole markdown tree is rebuilt and all spans disappear.

### Progress Recorded per Block

Streamdown renders by block in `streaming` mode, and each block runs rehype separately with its own content;
the tree the plugin receives is only one block. So progress cannot be a single length for the whole message:

- The plugin records the current block's rendered text (`pending`).
- To determine the already-revealed length: take the longest common prefix with the most recently committed block texts (`committed`, at most 16 entries).
  Only old versions count: the tail remaining after the common prefix in the old text is at most 8 characters, and the tail contains only whitespace and punctuation.
  The next version of the same block rewrites only trailing whitespace and punctuation (trailing whitespace trimmed, remend completion);
  if the tail contains words, it is another passage that happens to start with the same words and does not count as progress.
- At commit time, delete overwritten old versions using the same rule; deletion cannot be by strict prefix only.
- Bugfix (2026-11-05): initially it required only that "the old text, except for its last 8 characters, is a prefix of the current text". An old text shorter than 8 characters
  satisfied any common prefix: the first frame of an ordered list, `\nList item three\n`, was treated as a new version of an old unordered-list entry `\nList item one\n`
  (common prefix `\nlist item`), and the three characters "list item" and the number appeared directly without fade-in; adjacent short headings "Step 1"
  and "Step 2" behaved the same. That old entry should have been deleted when the unordered list became `\nList item one revealClock\n`, but at commit time
  deletion was by strict prefix only, so after the trailing newline was rewritten it could not be deleted. The rule errs strict rather than loose: when something is misjudged as "not an old version", mounted unit
  keys do not change and do not replay, only occupying a few more schedule slots; when misjudged as "an old version", new units appear directly.
- A new paragraph's common prefix is about 0, and reveal starts from the first unit.
- Determination looks at a unit's start: a unit whose start is before the progress point is the same element mounted in the previous frame being extended
  (Latin tokens often deliver one word in several segments, and the key by sibling index does not change). `@starting-style`
  does not replay on an already-mounted element, so it is marked `settled` and occupies no schedule slot; extended letters display with its current opacity.

Earlier blocks are frozen by Streamdown's memo and no longer run the plugin, so only the most recent few need to be recorded.

### Incremental Determination (Message Level)

- Only pure appending (`next.startsWith(prev)`) with a single-frame increment of at most 600 characters counts as a live delta.
- On a non-prefix change (snapshot backfill, session switch, model rewrite) or an excessive increment (mid-stream mount, recovery),
  all words of the whole message are marked `settled`, with **no animation**, and the body text is never trimmed by old progress.
- A re-render with unchanged text (other prop changes such as theme) retains the previous determination.
- Known boundary: when a message of at most 600 characters is remounted mid-stream (switching away and back), determination cannot distinguish
  "the first frame of a new message" from "a short message mounted mid-stream", and the whole segment fades in once. Messages over 600 characters are unaffected.

### Commit Timing

```
MessageResponse render (determine incremental, read progress)
  → commit → Streamdown effect: startTransition(update block list)
           → MessageResponse effect: commit the pending recorded by the previous transition
  → transition render: the tail Block runs the plugin, reads committed, writes pending
```

During render, progress is only read; committing is placed in an effect. Text repeatedly pushed by StrictMode double rendering is deduplicated at commit time.
A transition render discarded after interruption may make a few units appear directly without fade-in; this affects only visuals, not body text.

## Rhythm: A Cross-Frame Reveal Clock

Upstream 30ms merging only batches tokens together and does not make output uniform. The model and network are themselves bursty,
and after merging they more easily form blocks. So a real buffer is needed: a cross-frame reveal clock that flattens bursts.

The buffer is expressed only in each unit's `transition-delay`. DOM text remains complete from the first frame,
with no rAF and no timer.

```
State (saved across frames, finalized after commit):
  clock = start time of the last scheduled unit (performance.now timeline)
  rate  = EWMA of arrival speed (units/ms); gap = EWMA of the interval between adjacent batches
          an interval between batches over 300ms is treated as a pause and not updated

count new units arrive this frame, now = scheduling time:
  e         = 1 / rate (estimated as 30ms / count when there is no reference yet)       // arrival interval per unit
  lag       = clamp(max(6 × e, 1.5 × gap), 80, 250)             // target lag: buffer about 6 units
  tail      = max(clock, now)
  available = min(now + 250 − tail, max(now + lag − tail, 15))
  interval  = min(40, available / count)
  start     = max(now, clock + interval)                        // continues after the previous batch
  delay(i)  = start + i × interval − now
  clock     = start + (count − 1) × interval
```

```
Arrival    ▇▇▇▇▇▇▇▇ ··········gap·········· ▇▇▇▇▇
Reveal asks you when it needs your final decision · next batch continues
        ├──────── buffer fills the gap, evenly spaced ────────┤
```

Bugfix: lag was initially fixed at 250ms. One unit is one Chinese character or one English word, and 1 Chinese token is about 1–1.5 characters;
common models produce 30–60 units per second, and fast models exceed 100. As long as output exceeds 25 units per second, the queue stays pinned at the 250ms cap,
and with another 300ms of fade-in, characters on a fast model take about 460ms to reach 90% opacity, looking like rendering cannot keep up.
Now the target lag scales with arrival speed, buffering about 6 units and staying tight no matter how fast output is.

Bugfix: the first lag-adaptive version also scaled fade-in duration together (`clamp(8 × e, 120, 300)`). A real model measured
about 150 units per second (a reply of about 510 units streamed in 3.4 seconds), so durations were all pressed to the 120ms floor:
under ease-out, 30ms reached 38% and 90ms reached 91%, each character had only 2–3 frames in transition, and to the eye there was no animation;
all models were affected. "Whether fade-in can be seen" depends only on how many frames a single character spends in transition and is unrelated to output speed,
so fade-in duration is fixed at 300ms and only lag scales.

Scheduling simulation (30ms per frame, per-frame arrivals jittered ±50%; visible transition frames = frames where a single character is below 90% opacity):

| Units/sec | To 90% opacity | Simultaneously translucent units | Visible transition frames |
| --------: | -------------: | -------------------------------: | ------------------------: |
|        60 |          318ms |                               20 |                         7 |
|       150 |          290ms |                               45 |                         7 |
|       300 |          289ms |                               89 |                         7 |

Comparison: with lag fixed at 250ms, 150 units per second takes 460ms; when duration is also adaptive it is 157ms, but visible transition is only 2 frames.

- Slow output (slower than one unit per 40ms): the interval takes the 40ms cap, characters are individually discernible, and lag approaches 0.
- Fast output: target lag shrinks to about the arrival time of 6 units (at least 80ms); fade-in is always 300ms.
- When the queue already exceeds target lag, each batch is spread over at least 15ms and gradually falls back, without starting all at once.
- `1.5 × gap` ensures lag can cover the gap between batches: when mobile replayable runs at one frame per 150ms, lag is no less than the frame interval,
  and there is no "one batch finishes, stops, next batch" discontinuity.
- A burst immediately after a pause: the previous batch is scheduled only up to before the lag cap, and the next batch still has time to spread out rather than being squeezed into a block.
  A burst is scheduled at the pre-pause speed: a whole sentence after a pause on a fast model spreads within about 80ms, more compact than a slow model; this is an intentional trade-off.
- The 250ms hard cap also caps cumulative delay for a large single-frame batch: Streamdown's built-in animation has no cap, so 1000 words × 40ms
  = the end becomes visible only after 40 seconds.

Fade-in duration uniformly takes `:root`'s `--pixcode-reveal-duration` (300ms) and is not written on units; scheduling writes only delays.

Scheduling timing:

- When multiple blocks have new units in the same render round, later blocks continue scheduling after earlier ones (`pendingSchedules`).
- When the same block content renders again before commit (a transition interrupted and restarted), the already-scheduled timing is reused;
  otherwise it would schedule again after itself and double the delay.
- Committing and progress are placed together in MessageResponse's effect; see the commit timing above.

Known costs:

- **When a reply ends, a tail that has not yet had its turn appears directly.** After `streaming` becomes false, it switches to `static` and rebuilds, and spans disappear.
  Tail length equals the lag at that time: near 0 for slow models, about 80ms for fast models, and at most 250ms. Eliminating it would require the UI to wait for the animation to finish
  before switching to static, i.e. synchronizing state with time, which is not adopted.
- **Scheduling has a small deviation.** Delay is computed from scheduling time, while transition is computed from the first style calculation after mount;
  Streamdown block updates go through `startTransition`, and the time between the two is not fixed.
- A unit becomes `settled` in the next frame during its delay period, and `--pixcode-reveal-delay` is removed. Under the CSS Transitions
  specification, an already-created transition (including its delay phase) is unaffected by later delay changes; SWR01 verifies this by measurement.
- If E2E proves interruption during delay, or rhythm jitter is visible to the eye, switch to rAF: write only visual markers without going through React state,
  compute progress from elapsed time, and catch up directly when returning from a background window.

## CSS

```css
[data-pixcode-reveal] {
  transition: opacity var(--pixcode-reveal-duration) … var(--pixcode-reveal-delay, 0ms);
}
@starting-style {
  [data-pixcode-reveal="new"] {
    opacity: 0;
  }
}
[data-pixcode-reveal-marker]::marker {
  transition: color var(--pixcode-reveal-duration) … var(--pixcode-reveal-marker-delay, 0ms);
}
@starting-style {
  [data-pixcode-reveal-marker="new"]::marker {
    color: transparent;
  }
}
```

Use transition + `@starting-style`, not `@keyframes`: a word changes from `new` to
`settled` in the next frame (30ms), and when the keyframes selector no longer matches, the animation is immediately removed and fade-in plays for only one frame. A transition runs to completion as long as
`transition-property` still includes opacity; `@starting-style` applies only to an element's first mount,
and `new` on an already-mounted element does not replay. `will-change` is deliberately not added: with one span per unit, promoting compositing layers instead cripples long messages.

List bullets: `::marker` supports only a few properties and opacity is ineffective, so color is changed instead. An Electron 44.7 (Chrome 152)
probe confirmed: color transitions work on `::marker`, changing to `settled` during the delay period does not cancel them, they can override Tailwind's layered
`marker:text-foreground-subtlest`, and color interpolates from transparent without turning black first in between. The marker delay uses a separate
variable name, avoiding the value on `li` being inherited by words in child elements; duration shares `--pixcode-reveal-duration` with body text.

History: in 2026-06, bullet fade-in was done with keyframes on `li::marker` (`b55e915d387`); when the typewriter was rewritten it was
deleted with it (`67a2a559136`), and since then bullets have appeared directly on `li` mount.

## Motion Criteria

`DESIGN.md`'s Motion requires fast, low-drama, and non-decorative. Durations and easings for body text, preview cards, change summaries, and chat loading
are centralized on `:root`:

| Variable                    | Value                           | Use                                                               |
| --------------------------- | ------------------------------- | ----------------------------------------------------------------- |
| `--pixcode-reveal-duration` | 300ms                           | Character-by-character / word-by-word reveal, list bullets        |
| `--pixcode-reveal-ease`     | `ease-out`                      | Character-by-character / word-by-word reveal, list bullets        |
| `--pixcode-enter-duration`  | 260ms                           | Whole-block entry (preview cards, change summaries, loading rows) |
| `--pixcode-enter-ease`      | `cubic-bezier(0.16, 1, 0.3, 1)` | Whole-block entry                                                 |

Character-by-character reveal duration is fixed at 300ms and does not change with output speed; output speed affects only start delay (lag); see "Rhythm".

Whether a single unit's fade-in can be seen depends on how many frames of units remain in transition at any moment, and the curve matters more than duration.
At an upstream 30ms per frame, the number of frames below 90% opacity for each combination is:

| Duration | `cubic-bezier(0.16, 1, 0.3, 1)` | `ease-out` |
| -------- | ------------------------------- | ---------- |
| 180ms    | 2 (69% in the first frame)      | —          |
| 200ms    | 2                               | 4          |
| 300ms    | 3                               | 7          |

A sharp-start curve is near full brightness in the first frame and looks like direct appearance. So character-by-character reveal separately uses 300ms + `ease-out`;
whole-block entry is one-time and retains the sharp-start curve. Whole-block entry was originally 900ms and has converged to 260ms.
All animations are disabled under `prefers-reduced-motion: reduce`.

## Boundaries

Animation can only be a discardable visual layer: it does not change copy, search, recovery, virtual-scroll height measurement, or final row content.
The currently streaming turn stays as a live tail in normal document flow (not entering the virtualizer), which is the animation's only area of effect;
once it overflows into turns that have entered virtual history, the "replay fade-in" and "whole area flashes blank" recorded in SSV05/SSV06 recur.

Acceptance case: `packages/desktop/test/e2e/conversation-session/presentation/manual-review/pending/conversation-session-streaming-word-reveal.test.ts` (SWR01).
