# CUA Tool App Identity Summary

## Goal

When the Agent has already observed an App's identity through `list_apps` and a later call explicitly carries a PID, the CUA tool summary shows the target App's name and icon from the start of execution, reducing the recognition cost of consecutive CUA operations.

## Identity Source in the node_repl Era (2026-09-17)

After Computer Use was folded into the `node_repl` JS surface, the only model-visible tool name is `mcp__node_repl__js`. The `mcp__computer-use__*` tool-name criteria that the "Source of Truth and Timing" and "CUA Tool Call Group" sections below depend on are all invalidated and now hold only for **historical session replay**. New sessions project according to this section.

```text
Helper application_info / capture
        |
        v
producer unified wrapper attaches _meta["pixcode.cua/app-associations-v1"].primary
  { appKey, displayName?, icon? }
        |
        v  broker response (invisible to the sandbox)
node-repl-host main-thread CUA broker — the only trusted recording point (this call's ledger)
        |
        v  trusted slot of the run result
node_repl tool result _meta["pixcode/nodeReplCuaApp"] = { appKey, displayName? }
        |
        v
Core display `node_repl_images.app`
        |
        v
Node REPL tool card leading icon -> IPlatformService.getApplicationIcon(locator)
```

- **Trust boundary**: Identity may only be recorded into this call's ledger by the node-repl-host main thread's CUA broker when it receives the runtime result ([node_repl call ledger](../../apps/pixcode-cli/docs/design/v2/tool/20-node-repl-call-ledger.md)). It was originally recorded by the bridge inside the Worker, but a cell could forge it through `worker_threads` by impersonating the Worker's result messages, so the recording point was moved out of the Worker. Both `nodeRepl.setResponseMeta` and `nodeRepl.emitStructuredResult` hang on model-visible sandbox globals, so any `pixcode.cua/app-associations-v1` arriving through those two channels is **discarded** and must not participate in display (the same existing handling as `pixcode/nodeReplBrowserScreenshotContentIndices`). The `pixcode/nodeReplCuaApp` key written by the host itself is the only key Core consumes.
- **Multiple calls in one cell**: The last CUA method that produces a `primary` wins, consistent with the existing last-write-wins semantics of `_meta`. `request_access` and `stop_computer_control` declare `none`, and `list_apps` declares `items`; none of the three produces a `primary`, so none of them overwrites the preceding identity.
- **Icon resolution**: `appKey` derives a locator by prefix — `darwin:` → `darwin-bundle-id`, `windows-aumid:` → `windows-aumid`, `windows-exe:` → `windows-executable-path`. `linux-exe:` has no corresponding locator and falls back to the generic Node REPL icon, as with Web/phone remote control. The inline `icon` PNG in the producer `_meta` is **not projected**: the session protocol does not carry data URLs (see "Protocol and Display" below), and the same app's icon would otherwise repeat dozens of times across a long session.
- **Out of scope for this change**: The `app` name does not enter the summary line (the `js` `title` already describes this action in the model's words; appending the App name again would duplicate it); the `items` of `list_apps` are not projected (there is no per-item list card under node_repl); CUA Group grouping still holds only for historical sessions.

## Source of Truth and Timing

> This section and "CUA Tool Call Group" dispatch on `mcp__computer-use__*` tool names and hold only for historical session replay; for new sessions, see the section above.

```text
list_apps #1 success ── snapshot #1 ── pid tool ── pid tool
list_apps #2 success ── snapshot #2 ── pid tool ── ...
```

- The snapshot scope is the ordered event stream of a single task; it must not be reused across tasks/sessions.
- Only a successful official CUA `list_apps` result replaces the snapshot wholesale; a failed result keeps the old snapshot.
- When a later official CUA tool is scheduled, first look up the current snapshot by the `app_ref.pid` already present in the input; if there is no PID, look up by exact `bundle_id` equality. `name` is not a lookup key.
- `app_ref` / equivalent AppRef positions accept both structured objects and JSON strings parseable into objects, consistent with the CUA execution layer's input normalization; invalid strings do not participate in matching.
- Do not reverse-lookup from `state_id`, do not implicitly call `list_apps` for the summary, and do not guess the App for global operations such as screenshots or waits.
- Cold recovery rebuilds the snapshot from the same event log; continuous and replayable consume the same `ToolCallRow` facts.

## Protocol and Display

`ToolCallRow` may optionally carry:

```ts
cuaApp?: {
  pid: number;
  name: string;
  bundleId?: string;
};
```

Display identity prefers the App in the same tool's completion result, then the `cuaApp` frozen at scheduled time, and finally falls back to `Computer Use`. On a successful match it shows `App Icon + App Name + Action`; the icon is resolved asynchronously by the platform service via `bundleId`, and no data URL is written into the session protocol. When the platform does not support it, there is no bundle id, or icon loading fails, the CUA Icon is kept but the App name is still shown.

### Element Action Target Label

- Action target tags uniformly use `text-ui-sm`, as secondary compact information to the App/action body text.
- After `left_click`, `right_click`, and `type` complete, prefer the readable name of the target element in the result state as the summary tag.
- If the target element itself has only a numeric placeholder name identical to its index, read the consecutive text nodes after it in the result state's flat element list, up to the next actionable element, and combine them into a label. For example, the three text nodes following `[59] 59 (pressable)` are joined into a single combined label.
- This read must stop at the next `pressable` or `editable` element and must not splice unrelated text across search results; when no reliable text can be obtained, keep falling back to the element index.
- When the final fallback is a pure numeric index, the summary tag must show the localized `Element #57` form rather than exposing a bare `57`; readable element names that were already resolved stay unchanged.

### Expansion Timing

- All CUA tools in the `pending` / `running` stage show only the summary, offer no expansion entry point, and do not respond to an upper-level `forceOpen`.
- Only after a tool enters a completed state may it expand under the existing detail rules; a failed screenshot with no image data does not render a screenshot item.

## CUA Tool Call Group

The CUA Group is a V4 renderer-only display projection, but the response attribution that grouping needs is a protocol fact. V4 `ReasoningRow`, `AssistantTextRow`, and `ToolCallRow` point through the optional `assistantResponseId` to the runtime's existing `assistantMessageId`; desktop continuous and phone replayable deterministically construct Groups from the same ordered row facts.

```text
Assistant response start
                 ── create a stable ResponseEnvelope; body streams normally
response contains only official CUA
                 ── reasoning + message + CUA join or continue the active Group
response contains a non-CUA tool
                 ── close the old Group; message/non-CUA go outside, CUA starts a new Group
response has no tool ── message goes outside; close the Group when the response/turn completes
unclassified reasoning / message
                 ── displayed outside; does not itself close the Group
marker / status  ── displayed outside; does not itself close the Group
turn / work segment / user boundary
                 ── force-close the Group
```

- A single official CUA also forms a Group; third-party MCPs with the same name do not participate.
- A Group's stable identity and position anchor to the first Assistant response containing official CUA, keyed by its `assistantResponseId`, no longer anchored to a tool call. Only a tool-only response uses its first CUA as the visual fallback.
- At response start, reasoning and body text always stream in place; no CUA Group is created, closed, or suspended. Only after the same response's official CUA arrives are the reasoning, body text, and container removed from outside and moved into the Group as a whole.
- When a non-CUA tool arrives, the body text stays outside and the old Group closes; only when the response completes with still no tool is it confirmed text-only and the old Group closed. Unclassified streaming messages do not enter the scrolling summary.
- After a response is confirmed as pure CUA, the external Assistant render item must be deleted wholesale, including the RowShell, spacing, and actions container; when the Group expands, the same row renders a complete message container inside — moving only the body text and leaving an empty shell is not allowed.
- History chunks in the outer flow projection must also pass through the inner visibility and tool-grouping projections; if the projection leaves no renderable items, no `CollapsibleContent`, padding, or work-items container may be created. This guarantees that when CUA consumes a message or a running tool is classified late, no empty history structure capable of occupying spacing is left outside the Group.
- `request_access`, `list_apps`, and the other official `mcp__computer-use__*` tools are treated alike. Third-party MCPs with the same name are handled as non-CUA tools. Markers and todo/status neither join nor actively close a Group.
- When an old snapshot lacks `assistantResponseId`, only CUA tools are aggregated; adjacent reasoning/messages are not guessed, preserving a compatible degradation.
- Both active Groups and closed Groups allow the user to expand all CUA children by click or keyboard; an active Group still ignores an upper-level `forceOpen` to avoid passive auto-expansion while running, but the manual expansion entry point is no longer disabled.
- Expanded details use an internal scrolling viewport with a fixed maximum height; on first expansion, when a child is appended, or when the detail height changes, it always scrolls to the bottom so the latest CUA event stays visible without pushing the outer conversation to grow indefinitely.
- The internal scrolling viewport reuses Thinking's conditional top/bottom edge masks: the 24px fade shows only when hidden content remains in that direction, and is removed on that side when scrolled to the top or bottom; light and dark themes use the same opacity semantics.
- The running collapsed summary is `<scrolling content> · N events[, M messages]`; on completion it converges to a fixed `<CUA Icon> Computer Use · N events, M messages` and no longer keeps the last App/action content. In the completed state the product name always follows the locale, and the message count is shown including `M=0`. `N` counts the currently visible reasoning, CUA, and Assistant messages inside the Group; reasoning hidden by "show thinking" is not counted, and the first reasoning still follows the global visibility contract. `M` counts only Assistant messages; singular/plural and quantifier forms go through i18n. The separator dot and counts are not spliced with space characters but rendered as independent layout nodes.
- The completed-state CUA Icon goes through the ordinary tool summary's leading icon slot, with the same color as other tool icons, `text-foreground-subtlest`; the completed state no longer passes through the scrolling summary container, avoiding extra spacing stacked between the product name and the separator dot by an empty primary slot. Running-state App/CUA icons still belong to the scrolling content and do not participate in the text gradient.
- Scrolling content projects only terminal-state CUA: with no App identity it shows `CUA Icon + Computer Use + Action`; with identity it shows `App Icon + App Name + Action`. Assistant messages do not enter the scrolling candidates and do not trigger scrolling animation; they still count toward events/messages and show their body text in the expanded timeline in a secondary text color without repeating an icon. An App icon failure falls back only the icon, never losing the App name.
- Dynamic action copy in CUA summaries must use declared English/Chinese locale keys. `key` and `hold_key` show the localized action plus a combo-key tag when the input contains a combo key; `list_windows` shows a localized window count when the count can be parsed from the completion result, and no render path may leak a message id to the user.
- The Group summary's App/CUA icon uniformly goes into a `shrink-0 size-4 flex items-center justify-center [&_svg]:size-4` container: the CUA fallback SVG stays `size-4`; a real App Icon explicitly receives `size-5` from `CuaAppSummaryIcon` at Group projection time, without using a parent descendant selector to override its default `size-4`. Neither participates in text compression; `gap-2` is used between the icon container and the scrolling text.
- Child CUA tools in an expanded Group likewise receive App Icon `size-5` through an explicit render context; the child tool renderer also adds a fixed `shrink-0 size-4 flex items-center justify-center` parent container for the icon, so the 20px App Icon displays centered in a 16px slot. Ordinary standalone CUA tools still use the default `size-4` without that extra container; neither uses a CSS descendant selector to override image size.
- When the virtual parent node is `in_progress`, the App name and action in the scrolling summary use the CUA-specific legacy fast wide light band: `1s / 200% / 40%–60% weak band / 0.5s delay`. Icons, separators, counts, and failure states do not participate in the animation; under reduced-motion, scrolling and the gradient are disabled.
- Scrolling items consume only terminal-state CUA children: `success / error / cancelled` map through the legacy adapter to `completed / failed / stopped` respectively. Assistant message streaming, completion, or failure states produce no scrolling key; other active CUA and messages do not overwrite the previous terminal tool summary.
- Business failures are terminal and enter the scrolling queue, but long errors appear only in tooltips and details.
- Scrolling reuses Explore's live-update playback semantics; cold recovery directly shows the last terminal item without replaying historical animation.
- Expanded details display mixed in the original response/part order: reasoning reuses the existing collapsible Reasoning component and visibility rules, but because the Group already provides the parent boundary, expanded child thinking does not repeat the left guide line and left indent; CUA reuses the existing tool details; Assistant messages use an icon-less lightweight body row without the final body text's copy/fork/retry/preview actions.
- The main turn flow and the history/background-result compatibility work-item path must pass the complete `events` to the same CUA Group renderer. The compatibility path cannot pass only the virtual parent node, or its Assistant messages would disappear from the expanded timeline after being consumed by the outer projection.
- The "raw data" in CUA child tool details must show the complete `toolCall` JSON rather than splitting out only input/output; `toolId`, tool name, status, `raw.display`, `v4Status`, and streaming metadata are facts needed for troubleshooting. The complete data sits in a second-level disclosure, collapsed by default, so as not to affect the readability of ordinary details.
- A Group does not cross user input, turn, work segment, workspace, or session boundaries.

## Compatibility and Failure Semantics

- Old snapshots without `cuaApp` keep the existing summary.
- On Linux, `bundle_id` may be empty while the name remains usable; on Windows, `bundle_id` may be an AUMID.
- A PID between two explicit `list_apps` calls is treated as the most recent fact the Agent observed; system changes do not trigger an implicit refresh.
- Third-party MCPs must not receive the official CUA identity projection even if their tool names are similar.
