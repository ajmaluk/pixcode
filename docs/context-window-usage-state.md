# Context Window Usage State (Current Facts)

The conversation source of truth for context usage is V4 `ConversationSnapshot.usage`, not the renderer's legacy `taskRuntime`.

```text
CLI usage events -> ProductProjection.usage -> snapshot/delta
  -> SessionDataLayer -> composer toolbar / status UI
```

`V4ComposerToolbar` reads `snapshot.usage.contextWindow` to display usage. The UI does not locally accumulate tokens or assemble usage from the old task stream; after recovery, the snapshot overwrites it.

## Cold Recovery After Compact

Todo123: cold recovery uses the explicit identity from `runtime.getSessionModelSelection() ?? record.restoredModelSelection` to query the Registry read-only; it does not require complete reasoning tiers, create an execution Model, or write back the selection.
The same history load obtains capacity once and delivers the matching usage seed with the load result to projection; no separate cache is set up.
Unknown capacity is null in the internal seed's maxTokens, while the protocol still uses the whole contextWindow=null.
Used tokens are retained; after capacity recovers, usage can be displayed again and cannot fall back to 200,000. Real usage events and new events during recovery take precedence over the old seed; ModelSelected for the same model can update the limit but does not recalculate usage.

```text
Recovery identity -> Registry metadata (once) -> history events + usage seed
                                           |
                                      fill in live events
                                           |
                      continuous / replayable each use their existing delivery path
```

During cold recovery, runtime projection may not yet have usage; the first frame must recover the most recent watermark from active-branch persisted messages and cannot cross a compact summary back to the pre-compact assistant:

```text
active branch tail
  ├─ assistant       -> provider total / input + output
  └─ compact summary -> truePostCompactTokenCount ?? postCompactTokenCount
                                              |
                                              v
                                      cold snapshot usage
```

When runtime `contextUsed > 0`, runtime still takes precedence; only the cold-recovery fallback selects the above watermark in reverse order.
Only a boundary on a persisted user compact summary carrying valid tokens serves as the new watermark; old assistant boundaries or incomplete history continue to use the existing assistant tokens fallback. The boundary watermark does not carry pre-compact request cache, consistent with hot-state `CompactCompleted`.

## Provider Registry Hot Update

After the settings page modifies the current model's `contextWindow`, the provider registry should apply the new capacity to both existing sessions' runtime and V4 conversation projection. The projection update replaces only `snapshot.usage.contextWindow.maxTokens` and retains existing `usedTokens`; it must not wait for the next `ModelComplete` to calibrate.

When the registry clears the current model's explicit `contextWindow`, runtime uses `undefined` to express unknown capacity, and `ModelSelected.contextWindow` uses `null` to express "explicitly cleared". After V4 conversation projection receives `null`, it must clear `snapshot.usage.contextWindow` to `null`; a missing field is only for compatibility with old events and must not be interpreted as clearing. While capacity is unknown, subsequent `ModelComplete` continues accumulating tokens but must not rebuild the window object with `maxTokens: 0`; projection internally retains the latest context usage so it can republish when capacity recovers.

```text
provider registry(contextWindow changed)
  -> active session runtime.updateConfig
  -> ModelSelected(same model + new contextWindow | null)
  -> ProductProjection.usage.contextWindow.maxTokens | null
  -> desktop-continuous / web-remote-replayable publish by their existing delivery boundaries
```

This is a hot update of capability metadata for the same model; it does not produce a model-switch marker or recalculate used tokens.
