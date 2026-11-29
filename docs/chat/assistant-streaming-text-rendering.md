# Assistant Streaming Text Rendering (current facts)

Assistant body text comes from the V4 `assistantText` row. The CLI reducer produces row deltas; after `ConversationProjectionStore` applies them, `ConversationRowView` hands the current complete `row.text` to `MessageResponse`/Streamdown for rendering.

There is currently no old `useTaskStreamEvents` 50ms batch and no UI-maintained word-by-word reveal queue. Cadence is decided by authoritative delta arrival and React rendering; the terminal state must match the snapshot's row text character for character.

```text
CLI text event -> ProductProjection row delta -> SessionDataLayer
  -> ConversationProjectionStore -> ConversationRowView -> MessageResponse
```

When optimizing the streaming experience, the UI must not generate a second body copy or use timers to rewrite the final text; batching must preserve seq, rowId, and snapshot/delta convergence semantics.

## Computation boundaries for long-conversation streaming updates

Text appends must keep current reasoning / assistantText visible updates. The message projection remains the sole body source,
with no reveal queue, delayed batching, or second message state added.

- Plugin display adjudication computes the most recent turns in order of first appearance per turn; deduplication and superseded-tool lookup must not form nested full scans as history grows.
- Navigation previews keep the existing whitespace normalization, paragraph cap, character cap, and ellipsis semantics. Only a prefix sufficient to determine the preview is scanned; every append must not process all historical body text first and then truncate.
- When sharing is off, no share turns or summaries are built; after opening, they build from the current authoritative snapshot and then keep responding to updates. Navigation query and share product turn identity semantics stay unchanged, and the share catalog groups once per turn.
- Desktop continuous and mobile replayable use the same pure derivation logic; theme, language, scroll-following, and share-selection behavior stay unchanged.

```text
row delta → authoritative projection → timeline / current text
                           ├→ bounded navigation preview + linear plugin adjudication
                           └→ catalog built when sharing opens
```

## Invariants for per-frame derivation cost

The desktop continuous profile's `flushWindowMs` is 30ms (`packages/shared/src/pixcode-protocol-v4/core.ts`),
and adjacent deltas with the same `(rowId, path)` are already merged server-side by `coalesceConversationDeltas`.
The renderer therefore receives one append roughly 33 frames/second, and **the renderer does not throttle a second time**.

Architecturally, history is already frozen: `advanceConversationRowsPartition` reuses the history array reference when only the tail turn changes,
virtual history turns' memos bail out wholesale, and the streaming turn stays in normal document flow as the live tail
(`ConversationTimeline.tsx`, not entering virtualizer height measurement). Cost concentrates inside the live turn and is unrelated to historical turn count.

Therefore, per-frame derivation inside the live turn must hold three rules:

- **Pure appends must not recompute the stabilized prefix.** `row.text` grows by appending; the test is `next.startsWith(prev)`.
  Derivations that linearly scan the full text (code comment projection, code range lookup, image merging, formula normalization, citation projection)
  must reuse the previous result when the prefix is unchanged and process only the incremental tail. Only non-prefix changes (snapshot backfill, session switch)
  may recompute the whole segment, and then the body must not be clipped by old progress.
- **Derivations consumed only at terminal state do not enter streaming frames.** Results read only at turn end
  or on user trigger, such as copy text, code comment cards, and file summaries, must not be computed frame by frame during `isRunning`.
- **Context values provided to the live turn subtree must be referentially stable.** A context change bypasses all downstream memo
  bailouts, and an inline object literal makes the whole subtree re-render with streaming frames. Values change identity only on semantic change.

`renderStreaming` entering `messageComponents`' memo dependencies is **deliberate**, not pollution:
it decides `enableSyntaxHighlighting` and `renderMermaid`, turning highlighting off during streaming and on after completion.
The whole-message re-parse at the flip instant is the known cost of this semantics; eliminating it requires moving the highlighting switch
from the components closure to context, not simply deleting it from the dependencies.

Regression covers sustained thinking and body appends under long history, final text consistency, navigation previews, and the share switch.
Performance evidence must record loaded line counts, data shape, build, platform, and message cadence; React Scan is used for update reasons,
and same-scenario profiles with Scan off are used for time comparisons. Component fixtures cannot replace full app-path evidence.
