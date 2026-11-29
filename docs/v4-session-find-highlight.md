# V4 Session Find Highlight

This document records the product semantics and implementation boundaries of search highlighting in the V4 conversation area. This capability covers two entry points:

- The "Conversation" scope in the task find box opened with `Cmd/Ctrl+F`.
- The temporary highlight after jumping from a conversation result searched and selected in Command Center.

## Product Semantics

- In the first version, searchable content only includes `userInput.text` and `assistantText.text`; it does not search tool, reasoning, timeline marker, or text inside folded areas.
- Matching is case-insensitive plain text search and does not support regular expressions; matches within the same text node do not overlap.
- The V4 timeline uses virtual scrolling, and counts are based on the data index of loaded projection rows; visual highlighting only applies to the currently mounted DOM.
- Search automatically fetches earlier history, but only up to a local window of `1200` projection rows. When the limit is exceeded, only the count for the currently loaded range is updated, with no extra status copy shown.
- In split view, only the focused pane consumes the Cmd/Ctrl+F search state and reports counts; non-focused panes do not draw highlights and do not overwrite the global count.
- When a session is `running` or `prewarming`, historical fetching does not start and results are not rearranged in real time with streaming deltas; after the current turn stabilizes, results are recalculated and highlighting resumes.
- When background fetching of old history inserts more results ahead of the current match, the current highlight is anchored by `rowId + row kind + match index within the row` and does not jump to a different match.

## State Flow

```text
Cmd/Ctrl+F
  -> App conversationFindQuery / activeIndex
  -> focused V4 SessionPane
  -> ConversationTimeline builds a data-level match index
  -> report count / rebased activeIndex
  -> virtualizer.scrollToIndex(unitIndex)
  -> mounted row DOM
  -> CSS Highlight base + active ranges
```

```text
Command Center result
  -> App searchResultHighlightRequest
  -> Shell filters by taskId + workspaceKey
  -> target focused/primary V4 timeline
  -> snippet/query locates the match
  -> virtualizer scroll + temporary CSS Highlight
  -> clean up after 3000ms and call onSearchResultHighlightDone(requestId)
```

## Implementation Boundaries

- No new app/agent protocol is added; the existing `rowsRange` / `loadOlder` are reused.
- CSS uses `--color-find-highlight` and `--color-find-highlight-active`, with no new color tokens added.
- When the CSS Highlight API is unavailable, counting and scrolling capabilities are retained, and no `<mark>` fallback is implemented.
- Command Center jump highlighting does not open the Cmd/Ctrl+F find box and does not write to `conversationFindQuery`.
