# Model Trajectory Viewer

> For the E2E behavior catalog and coverage status, see
> [`docs/testing/model-trajectory-e2e-coverage-matrix.md`](./testing/model-trajectory-e2e-coverage-matrix.md).

Add "View call trajectory" to the task context menu / Header more menu, visualizing in the right sidebar, professionally and readably,
the full model-call process of a task/session: distinguishing system / user / assistant / tool roles and
showing each call's model, token usage, duration, finishReason, tool call inputs and tool results, error stacks, and more.

## Data sources

- `~/.pixcode/cli/debug` (development) and `~/.pixcode/cli/rollout` (production, keeping at most the 3 most recent session files)
  containing `model-io-*.jsonl`.
- Written to disk by `apps/pixcode-cli/packages/adapters/src/model/runner-debug.ts`, with filenames like
  `model-io-<sanitizedSessionId>.jsonl`. One session corresponds to only one JSONL file; the first record saves the complete
  `request.messages`, and later model calls save only the message delta added relative to the previous record, avoiding gradient repetition of the complete context.
  Each record carries `sessionId` / `turnId` / `traceId` / `querySource`, `request` (messages / toolNames),
  `response` (text / reasoningText / toolCalls / usage / finishReason), and `error`. The AI SDK's returned
  `response.reasoning` must have its text extracted in reasoning-block order before writing to disk and joined with blank lines into
  `response.reasoningText`; line breaks inside blocks stay unchanged. With no valid reasoning text the field is omitted, avoiding a manufactured empty "reasoning process" row.
  `querySource` and `model.role` distinguish sources such as main-session requests, title generation, compact, and subagents;
  when old logs lack `querySource`, the service layer compatibly recognizes known title-generation prompts.
- A TOOL message's `content` in actual model-io is usually a string, while `toolCallId` / `toolName` sit at the message top level;
  when the service layer normalizes it into a `tool-result` it must retain those top-level association fields together and cannot map only the output, otherwise the UI cannot associate and display the tool call ID.
- The write pipeline must be bounded: writing model-io after a model request completes is a diagnostic side path on the agent main flow, and synchronously reading and expanding the entire historical JSONL to append
  a new record is prohibited. A long session once wrote a single production rollout file to the 1GB scale, and the old implementation ran
  `readFileSync(filePath, "utf8")` and per-line `JSON.parse` / expand before every write, possibly triggering a
  native crash during UTF-8 conversion or V8 string allocation, causing the agent child process to exit directly before ordinary JS logs could reach disk.
- The new implementation judges deltas only from the previous request summary held in-process; on process restart, cache absence, history mismatch, or the file exceeding the production hard cap, it writes the current request's
  bounded baseline (keeping only the most recent tail messages when necessary) and continues appending deltas after that baseline. Production rollout is a "recent bounded trajectory"
  and does not promise unlimited complete replay; development debug retains more raw fields but likewise cannot read back the entire history file at write time.
- The PixCode Agent treats `taskId` as `sessionId` (see the many `sessionId: params.taskId` in `pixcodeTaskServiceAdapter`),
  so the trajectory reads only `model-io-<sanitizedTaskId>.jsonl` and matches precisely by `record.sessionId === taskId`.
  Only the PixCode Agent (glm) writes model-io to disk.
- The read pipeline must likewise be bounded and asynchronous: the Host reads in blocks from the file tail, scanning at most 32 MiB and keeping only the most recent `limit`
  records; it must not synchronously load the entire JSONL with `readFileSync + split`. If the scan start falls in the middle of a record, that residual line is discarded;
  when the file is unreadable it degrades to an empty result. Development logs record scanned bytes and duration, easing localization of abnormally large files while avoiding high-frequency diagnostic information entering production logs.

## Layering and key files

Service layer (the host side reads disk, desktop reads locally and mobile remote control reads the remote host, and the UI consumes only structured results):

- `packages/services/src/session/pixcodeTaskService.ts`: adds the `PixCodeModelTrajectory*` types and
  `IPixCodeTaskService.getModelTrajectory({ taskId, limit })`.
- `packages/services/src/pixcode-agent/modelTrajectory.ts`: asynchronously and boundedly reads the tail of the session's single file, restores delta messages,
  normalizes messages / parts / toolCalls / usage, sorts by `startedAt`, and keeps the most recent N beyond `limit` (default 200).
- `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`: implements `getModelTrajectory`.

UI layer:

- Call content shows no `INPUT` / `OUTPUT` large section titles; input message rows and the `ASSISTANT` output title are arranged directly in data order, reducing information-free vertical hierarchy.

- Entry: `TaskActionMenuContent.tsx` adds a "View call trajectory" item, wired through `TaskListItemContextMenu` →
  `TaskListItem` (task list) and `WorkspaceHeaderSections` (Header).
- Bridging: the `store/modelTrajectoryStore.ts` singleton store + `hooks/useModelTrajectoryOpenBridge.ts`.
  Deep inside the menu, an "open trajectory" request is issued through the store; the target workspace's `useAppPanels` subscribes and, after matching by `workspaceKey`,
  opens the sidebar tab, avoiding threading callbacks through the whole task-list tree and avoiding multi-workspace instances opening into each other.
- Sidebar tab: `lib/workspaceSidePane.ts` adds the `model-trajectory` tab type and `openModelTrajectorySidePane`;
  `app-shell/AnimatedSidePanePanel.tsx` renders `ModelTrajectoryPane`;
  `app-shell/SidePaneTabTrigger.tsx` / `SidePaneTabOverview.tsx` add the icon and title.
- View: `ModelTrajectoryPane.tsx` + `ModelTrajectoryPaneParts.tsx`, with data through `hooks/useModelTrajectory.ts`.
  The trajectory content area uses a native vertical scroll container, not Radix `ScrollArea`; this avoids its internally auto-inserted
  `min-width: 100%; display: table` content wrapper causing long trajectory content to participate in abnormal width calculations.
- The Side Pane's `ResizablePanel` shell must use `!overflow-hidden` to override the inline `overflow:auto` injected by `react-resizable-panels` and must not let the panel shell and tab content form vertical scrolling simultaneously; each tab holds its own content scroll area, and the call trajectory scrolls only through `ModelTrajectoryPane`'s native `overflow-y-auto` container.

## Presentation model

Each model-io record is "one model call". The view organizes the trajectory in time order into
an **input (user / tool results) → output (assistant text / reasoning / tool calls)** pipeline:

- The first call shows the complete starting context (system + initial user).
- Later main-session calls show only the non-assistant messages added relative to the previous record (the assistant is presented by the previous record's Output), avoiding repeated history flooding.
- Sidecar requests such as title generation, compact, and prompt enhance show their own complete prompts and do not apply the main-session delta.
- The header summarizes the call count, total tokens, and models used; each call card's one-line Header shows the source, finishReason, in/out tokens, duration, and time.
- Each call card's header shows a source badge (such as "Main session", "Title generation", "Context compaction", "Subagent").
- Source titles and finish reason pills must, beyond localized display copy, respectively expose the stable
  `data-trajectory-source-kind` / `data-trajectory-query-source` and
  `data-trajectory-finish-reason` semantic attributes. E2E uses these attributes to verify trajectory projection and must not treat English display copy
  as a functional contract; internationalized copy is verified by representative assertions with explicitly fixed locales.

## Compact layout and interaction

- The trajectory uses a single-column call log without multi-layer cards: each call consists of a one-line summary and on-demand expanded details, with calls separated only by
  independent `h-px bg-border` separators and no border on the container; the list sets no four-sided outer padding, and separators sit directly against the panel edges.
- The panel Header and each call's summary Header both use `px-3 py-2`, keeping the index, title, labels, and metadata compact with consistent whitespace.
- Call summaries use a one-line structure: the left is "index + source title + semantic finish reason pill", and the right is arranged as
  `IN {inputTokens} · OUT {outputTokens} · duration · time`, right-aligned. Each call no longer repeats a model pill or attempt;
  the model set stays in the panel overview Header. The source title and finish reason pill must be adjacent, with the remaining flexible blank space between the pill and the right-side metrics;
  on a narrow sidebar the source title truncates first while the right-side metrics stay complete.
- Call sources use `text-ui-sm font-medium text-foreground`; semantic finish reasons use
  `bg-tag border-border text-ui-xs` pills, and indexes and right-side metadata use `text-ui-xs`.
- Indexes use a `size-5` row box centered horizontally and vertically, aligned with the title and pill rather than centering with a two-line summary as a whole.
- Each call's summary row sticks to the top while trajectory content scrolls, using a translucent `surface` background, lightweight background blur, and a `border-border/50` bottom line, ensuring the title stays clearly legible as payloads scroll beneath it.
- Each call's IN / OUT large levels always stay expanded, with no whole-call collapse interaction; only concrete messages and payloads keep second-level folding.
- The panel Header action area provides a single "Expand all / Collapse all" toggle button to the left of "Open source directory", shown only when trajectory records exist. The icon reuses the Task List's `Maximize2 / Minimize2` with `size-3.5 text-foreground`. All message rows initialize expanded by default, so the initial action is collapse all, and after triggering, the button's action switches to expand all; each batch action synchronously overrides all current message rows by incrementing the command version. A single row can still toggle independently without rewriting the batch button's next action in reverse. The default state is initialized directly from the shared command and in-row lazy state, without triggering a second update through per-row `useEffect`.
- To the left of "Expand all / Collapse all" is a custom expand menu. The menu lists six content types in System, User, Reasoning, Assistant, Tool Call, Tool Result order, with an `sm` Switch on the right expressing that type's target expansion state; clicking the whole row or the Switch updates only that type, and the menu stays open for continuous configuration. Expand all/collapse all synchronously updates all six switches. Type commands and the global command share a monotonically increasing version, and a later command overrides the corresponding type's old single-row overrides; types not hit by this type command keep their original state. The menu and all copy must be internationalized.

```text
Header toggle
    ├─ expand all   -> command(open=true, version+1)  ┐
    └─ collapse all -> command(open=false, version+1) ┴─ row render reads the latest command directly

row trigger -> local override(open, current command version) -> only that row changes
next header command(version+1) -> supersedes every older local override
```

Batch commands must not be synced by each row's `useEffect` into local `open` state, otherwise N messages would append N state writes and a second commit round after the Context update. Each row should compare the batch command version with the local override version during render and directly derive this render's `open`; a single-row operation records the current command version, and the next higher-version batch command naturally overrides it.

- Expanded content is sectioned by `IN` / `OUT`. System, user, tool, assistant, reasoning, and tool call/result messages all default to expanded, consistent with the Header's initial "Collapse all" action; clicking a single row collapses it in place to a one-line preview, and expanding again directly shows the full text, reasoning process, tool input, or tool result, with no second-level folding nested inside the expanded content.
- The call content area's outer layer uses `p-2 gap-y-2`, uniformly providing 8px padding on all sides and 8px spacing between adjacent large groups; INPUT / OUTPUT each serve as independent large-group cards using `overflow-hidden rounded-lg border border-card-border`, with no margin or background color of their own. Message rows are arranged continuously inside the card, with layout controlled by each section and message row itself.
- The `INPUT / OUTPUT` sections each show an independent title row using `h-8 px-3 bg-surface text-ui-sm font-mono uppercase text-foreground`, set apart in hierarchy from the message zebra striping's `bg-surface/30`. Titles show no left color line or decorative icon and set no `mt-*` or `mb-*`; both groups use the same neutral styling, expressing only the request/output grouping and not participating in message-row zebra striping.
- No gap is set between adjacent message rows; independent `col-span-full h-px bg-border/50` separator elements are inserted between the INPUT / OUTPUT title and the first message and between adjacent messages, without using the message rows' own borders.
- The whole trajectory list shares one outermost `max-content minmax(0, 1fr) auto` three-column grid; every Call Card, call content area, input area, output area, and message row inherits the same "role / content / action" column tracks through `subgrid`, like a table whose first column width is decided by the longest localized role label in the whole list. The grid uses `gap-x-2`, tightening the content-to-Chevron spacing to 8px; role labels additionally use `pr-1`, keeping the visual role-to-content spacing at 12px. Different Call Cards or Input / Assistant outputs must not compute role column widths separately, and a fixed-width role column must not create large blank areas after short Chinese labels. The content column must stay `minmax(0, 1fr)`, ensuring long summaries still shrink and truncate normally.
- The shared action column's width is determined only by the Chevron; the action column uses `-ml-1 mr-1`, tightening the visible spacing from content or the tool ID pill to the Chevron from 8px to 4px without changing the role-to-content column spacing. The expanded-state copy button uses `absolute right-full mr-1` to sit left of the Chevron without widening the shared action column. Expanded-state metadata uses `mr-7` to precisely reserve "24px button + 4px spacing", avoiding the copy icon covering the date-time; collapsed rows keep no such space. Every row's Chevron always aligns to the same right edge, with no empty slot left to the arrow's right.
- The title row's action column keeps only the Chevron; when any row expands or collapses, other rows' summaries, labels, and Chevrons must not jump horizontally.
- The `tool` role in model input displays as `Tool result` in English and as the Chinese equivalent of "Tool result", clearly distinguished from `Tool call` and its Chinese equivalent in assistant output.
- Chinese role copy uses full semantic names: system is the equivalent of "System prompt", user is "User message", and assistant plain text is "Assistant message"; short labels equivalent to "System / User / Assistant" that are easily confused with groupings or product identity are not used.
- The tool name pill sets no maximum width and does not truncate; it must display in full. A tool call ID removes the leading `call_` prefix when displayed in the UI, while the underlying message data keeps the original ID. When space is insufficient, the summary is compressed first, and the tool call ID pill may still truncate to protect narrow sidebars and mobile Web layouts.
- Collapsed Tool Result and Tool Call rows explicitly show a content-adaptive-width data-direction label before the summary: Tool Result uses `OUTPUT` (the Chinese equivalent of "output") and Tool Call uses `INPUT` (the Chinese equivalent of "input"). The direction label uses `text-ui-sm` with the primary text color and shrinks to its actual text width, followed at standard compact spacing by a right-arrow icon in tertiary text color, then the secondary-level summary; fixed widths must not create empty slots between short Chinese labels and the arrow. After expansion, the summary and right arrow hide together, the direction label is retained, and it is not repeated in the expanded body.
- The content area's section titles, role labels, message previews, body text, reasoning, and tool content uniformly use `text-ui-sm`; the call summary Header's index, pills, and metadata continue using `text-ui-xs`.
- If a Tool Result's output is `{ type: "error-text", value: string }`, the collapsed summary and expanded body must use `value` directly and must not serialize the error wrapper object into JSON. The collapsed summary continues folding consecutive whitespace, and the expanded body keeps the error text's original line breaks.
- When a Tool Result's output or a Tool Call's input is `error-text`, the collapsed row shows `CircleAlertIcon` before INPUT / OUTPUT, with the icon and direction label in the destructive error color; ordinary tool payloads show no such state. An expanded error payload is wrapped in a borderless `rounded-lg bg-destructive/10` error container with destructive text color; tool name, call ID, copy, and overflow-expansion behavior are unchanged. A string TOOL message's top-level `isError` / `is_error` in normalized model-io must be restored as `{ type: "error-text", value: content }` and must not lose the error state during service-layer mapping.
- System, user, and tool reuse the same transparent message layout filling the available width. A system collapsed summary takes the first non-empty line; user, assistant plain-message, and reasoning collapsed summaries read the complete text and fold consecutive whitespace such as line breaks into single spaces; a tool collapsed summary takes the complete content of `tool-result.output` and compresses it to one line the same way, without using the tool name in place of the summary. Each summary truncates within one line, with a Chevron at the far right; a tool summary's right side additionally shows `toolName` and `toolCallId` in two independent outline pills in order, hiding only the corresponding pill when a single field is missing. When expanded, the header hides the summary, the direction right arrow, and the `toolName` and `toolCallId` pills, keeps the direction label, and shows "this call's duration · full date-time"; the tool name and ID pills move to the first row at the top of the expanded content, with the payload starting on the next row. The full ISO datetime is retained through a hover tooltip. What is shown here is the model-io call-level `durationMs` / `startedAt`, not a single message's own duration or time. The Chevron button container uses `size-5` and the icon `size-3`. An expanded row shows an `icon-sm ghost` copy button left of the Chevron, hidden when collapsed; copying uses the original complete data. In the expanded body, system / user show the complete message and tool shows the complete payload, without repeating "Tool result/Tool call" titles. Body text displays as ordinary content inside the container, without card background, rounded corners, or margins; by default it uses `max-h-64 overflow-hidden` with no internal scrolling allowed. When content exceeds 256px, a 72px CSS mask fade is added at the bottom, with an `sm outline` "Expand" capsule floating horizontally centered at `bottom-3 left-1/2`; that pill uses `bg-surface/90` as the fallback without backdrop-filter and switches to a `bg-surface/70 backdrop-blur-md` frosted-glass background when supported. Overflowing body text uses `pb-14` to reserve space so the body's last line keeps standard spacing from the floating button; with no overflow action it uses only `pb-2`. After expansion the maximum height and mask are removed and the centered button switches to "Collapse"; expansion affects only the current message, and collapsing the message row restores the height-limited state.
- Assistant output no longer uses an `ASSISTANT` group title or nested surface cards. The reasoning process, assistant messages, and each assistant tool call render directly as independent shared-Grid message rows, using the same one-line summaries, whole-row expansion, overflow truncation, and floating-capsule actions as system / user / tool result. A collapsed assistant tool call serializes `toolCall.input` into a compressed one-line summary and shows the tool name and tool call ID in two independent outline pills, avoiding duplication between the summary and tool-name labels; when expanded it shows the complete formatted input parameters only in transparent, wrappable body styling, without repeating an "input" title, a tool-call title, a background card, or rounded corners.
- The collapsed rows of `INPUT > TOOL` and `OUTPUT > ASSISTANT > Tool` already carry the tool name (Assistant Tool also carries the ID), so the expanded area must not re-render a "Tool result/Tool call + tool name + ID" title and keeps only the Output or Input payload card.
- The Chevron at a message summary's right uses `ml-1.5`, keeping 6px of control spacing from the tool tag or message preview.
- The expanded card's outer layer uses `p-3`, uniformly keeping 12px spacing on all sides.
- After the left vertical line is removed, titles, message rows, and expanded body text restore 12px left padding: titles and body text use `px-3`, message trigger areas use `pl-3` with right-side space controlled by the independent action column; expanded body text uses `pt-0 pb-14` or `pt-0 pb-2` by overflow state. Expanded body text and tool payloads execute `trim()` only at display time, removing leading/trailing whitespace while keeping internal line breaks; copying still uses the untrimmed original data.
- Message role rows such as system / user / assistant uniformly use `min-h-8` (minimum 32px), with the left role label and right content each vertically centered within the first row; expanded or multi-line content may grow naturally.
- Colors strictly use `DESIGN.md` semantic tokens: main background `background`, expanded state `selected`,
  content layers `surface` / `card`, separators `border` / `card-border`, with `destructive` used only for real error states.
- A model-call-level `record.error` displays after the corresponding Call Card's INPUT / OUTPUT, using a `rounded-lg`, borderless `bg-destructive/10` translucent error background; the left uses `CircleAlertIcon` (`size-4 text-destructive`) aligned with the title's first row, the error name and message use `text-destructive`, and the stack uses the same color at a weakened level. The error block must not use an outline or an ordinary surface background.
- Roles are distinguished mainly by compact text labels, without laying different large-area background colors for system / user / assistant / tool.
- Message rows show no left vertical line; SYSTEM uses the secondary text color `text-foreground-subtle`, USER uses the `--color-trajectory-user` blue, ASSISTANT uses the `--color-trajectory-assistant` teal, the reasoning process uses the `--color-trajectory-reasoning` purple, TOOL CALL uses the `--color-trajectory-tool-call` amber, and TOOL RESULT uses the `--color-trajectory-tool-result` cyan-blue. Colored role labels uniformly use their dedicated token at `/80`; the five dedicated tokens must each define default Light, Dark, PixCode Light, and PixCode Dark values and must not borrow success, warning, or destructive status colors. The reasoning process continues reusing USER's whole-row summary, click-to-expand, body height limit, copy, and "Expand/Collapse" structure, without an independent card.
- All input and output message rows within the same Call Card draw zebra striping with a continuous sequence, with no recounting between Input and Assistant output. The first row stays transparent and alternate rows use `bg-surface/30`; expanded content inherits its message row's background, call Headers and separators do not participate in alternation, and message rows add no hover background or color transition.
- Narrow sidebars and mobile Web keep the single-column structure; technical payloads must wrap and must not widen the panel, and floating-capsule actions may stay compact at narrow widths.

## Long-list virtualization

### Content search

- The Header action area provides a search button to the left of "Custom expand"; clicking it shows an inline search bar below the call statistics, containing an input box, `current/total`, previous, next, and a close button. Opening focuses the input box; Enter goes forward, Shift+Enter backward, and Escape closes, without overriding the app-global `Cmd/Ctrl+F`.
- Search indexes only the currently loaded trajectory projection within the UI, adding no server API, RPC, protocol field, or persistence. The scope includes system, user, reasoning, assistant body text, Tool Call input, Tool Result output, tool names, and visible IDs with the `call_` prefix removed; time, tokens, models, and role labels do not participate. Matching is case-insensitive literal search, with consecutive whitespace in the query and body uniformly treated as single spaces while original offsets are retained for highlighting.
- Ordinary mounted hits use `--color-find-highlight` and the current hit uses `--color-find-highlight-active`. If the current hit lies in a collapsed message or a height-limited body area, the search reveal state must temporarily force-expand the message and the complete body; that state must not be written into the user's expansion overrides, and after switching results, clearing, or closing search the pre-search state is restored, with content the user originally expanded manually unchanged.
- Virtual-list locating happens in two stages: first call the virtualizer by `callIndex` to locate and mount the Call, then, in the frame after the search reveal expands and remeasures height, locate the concrete text Range. Locate requests are deduplicated by a stable match key, avoiding repeated scrolling from ResizeObserver or virtual-row remounts. Previous/next wrap around at the ends; a truncated trajectory searches only currently loaded records and keeps showing the existing truncation prompt.

- The trajectory is virtualized by Call Card (one model call) with dynamic heights, without splitting the INPUT / OUTPUT and message rows inside a card. The scroll container remains the panel's existing native `overflow-y-auto` container.
- Virtual items use actual DOM height measurement, and height changes from expanding, collapsing, or "Show all" must be remeasured; a small amount of overscan is kept above and below, avoiding white flashes during fast scrolling.
- The outer virtual canvas continues providing the shared three-column Grid. An invisible zero-height role-label measurement row participates in the first column's `max-content` width calculation, ensuring that when the mounted virtual-item count changes, the SYSTEM / USER / ASSISTANT / TOOL content columns do not jump horizontally.
- A single message's expansion state must be saved by a stable message key outside the Call Card; after a virtual item leaves the viewport, unmounts, and remounts, it still restores its pre-leaving state. Batch expansion commands still override old single-row state through the shared command version, and no row may sync a second time with an effect.

```text
native scroll viewport
        │ scrollTop / viewport height
        ▼
Call Card virtualizer ── overscan ──> visible Call Cards only
        │                              │
        │ dynamic measurement          └─ INPUT / OUTPUT / message rows
        └─ total canvas height

row toggle ──> keyed expansion state ──> survives Call Card unmount/remount
bulk toggle ─> command(version + 1) ────> supersedes older keyed state
```

## Multi-device

- Disk reading is centralized in the service layer; desktop reads the local `~/.pixcode/cli`, and mobile remote control reads the same-named directory on the remote host through RPC.
- The entry is available on both desktop and mobile Web (not hidden on mobile); with no records, an empty-state prompt is given.
