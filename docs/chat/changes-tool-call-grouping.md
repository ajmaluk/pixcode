> Retired: the conversation tool aggregation capability has been removed. For current behavior see [Tool Display Rendering](../ui/tool-display-rendering.md). The text below keeps only design history.

# Changes Tool Call Grouping

## Release status

The feature is implemented with the user setting off by default. Settings' "Group file changes" persists as the app-level
`toolGroupingChangesEnabled`; when missing, `ENABLE_CHANGES_TOOL_CALL_GROUPING=false` is the fallback. When off, the production UI
keeps consecutive raw Write/Edit/ApplyPatch tool rows. The Changes renderer, responsive summary, and focused tests remain,
with no new session, protocol, or runtime state.

## Goal

Consecutive file-writing `ToolCallRow`s aggregate in the conversation UI into one `Changes` parent group. The parent group is only a shared
renderer display node, adding no protocol, runtime, persistence, or replayable state; the original Write/Edit/ApplyPatch
remain as children keeping complete diffs, errors, and snapshot field notices.

## State and timing

```text
Write/Edit ── Write/Edit ── Write/Edit ── visible non-file-write row
     └──────── Changes: in_progress ────────┘
                                             └─ Changes: completed
```

- Parent running state is decided only by visible stage boundaries: `in_progress` when it is the last visible chunk of a running work segment, otherwise `completed`.
- Children's running/completed/failed/stopped do not decide parent state in reverse; errors show only on the corresponding child.
- Hidden non-first reasoning is not a boundary; visible reasoning, Explore, Terminal, Agent, body text, and other visible
  tools all end the current Changes.
- The parent key/tool id anchors to the first real file-write row; adding children must not rebuild the parent component or lose expanded state.

## Summary contract

| Parent state | Expanded state | Summary                                                                                            |
| ------------ | -------------- | -------------------------------------------------------------------------------------------------- |
| In progress  | Collapsed      | `Changes · N files · Editing/Writing <file chip> <diff count>`; latest snapshot scrolls vertically |
| In progress  | Expanded       | `Changes · N files`                                                                                |
| Completed    | Expanded       | `Changes · N files`                                                                                |
| Completed    | Collapsed      | Multiple files: `Changes · N files · <file chips>`; single file: `Changes · <file chip>`           |

When a running Write/Edit has entered the group but streaming JSON has not yet provided a parseable file path, the parent summary shows
`Changes · N tools`, where N is the current group's child count. This stage must not show dangling separators or `0 files`; expanded,
the original children remain even if file paths have not arrived and only `Writing`/`Editing` can show temporarily. After paths arrive, the parent summary switches
to the normal file summary.

- File counts deduplicate by normalized full path, ordered by first appearance; when a single Edit carries multiple file summaries, flatten first, then deduplicate with the other children.
- When the completed collapsed state has only one unique file, `1 file ·` is omitted and the file chip shows directly; this is the single-file summary's simplification exception.
- The completed collapsed state first renders the full file chip list, then keeps as many leading chips as the summary's actual available width allows,
  showing the remainder as `+N`; `ResizeObserver` recomputes on desktop window, sidebar, or mobile layout width changes, restoring
  more files when widened. The container must not produce horizontal overflow. Chips reuse existing file icons, tooltips, and code-preview click behavior.
- The running collapsed state uses the latest child with a file summary; the action is decided by that child's operation semantics.
- The running state's `N files` deduplicates in realtime by currently parsed paths; action, filename, path, and diff count belong to the same dynamic
  content level, separated only by ordinary spacing, with no further `·` inserted. `·` separates only Changes, the file total, and dynamic content.
- The running scroll snapshot must also save that child's diff count. After the file summary switches, diff numbers flip independently at the same
  snapshot's tail; they cannot display the next child's statistics early or mount the final value only after the child completes.
- While the parent group is expanded, child Write/Edit diff counts must keep their first streaming-statistics entrance animation; grouping must not degrade the running process into static final statistics after completion because of
  delayed child mounting.
- Expanding immediately stops the parent summary animation and shows the unique file count; the current action is expressed by the child summaries below.
- At minimum window width, if the remaining width cannot fit one file chip, the completed state shows only `+N`; E2E verifies the sum of visible and hidden file counts, first-appearance order, and recovery after widening, without assuming narrow windows necessarily show the first file.
- The Changes parent group fixedly uses a 16px pencil icon; while running it stays static and does not switch to a loading spinner.
- File-chip filenames shared by Edit and Changes use `text-foreground-subtle`; relative directories continue using the lower `text-foreground-subtlest`.

## Multi-end boundaries

Grouping consumes only the same rows finally projected by desktop continuous or web-remote replayable and does not change transport,
snapshot, gap, queue, or owner semantics. The shared renderer serves desktop and mobile Web alike; narrow screens protect layout through `min-w-0`,
truncation, and fixed chip caps.
