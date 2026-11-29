# Agent Tool Call Renderer

`packages/ui` adds an independent `AgentToolCallBlock` for subagent-delegation tools.

Current conventions:

- Identity icons uniformly reuse `WorkflowAgentFace`: conversation rows, run lists, and sub-session tabs use the same agent type and configured color; with no configuration they use the same name-hash color. The aggregate entries in the input box and run summary use a neutral avatar of the same style and do not refer to any specific instance.
- When the conversation summary has no real name yet and no configured color, it uses a `foreground-subtle` neutral gray avatar and a `foreground` body-color title; the generic localized copy "SubAgent" does not participate in name hashing. With a real name, color continues to be taken by name, and an explicit configured color still takes priority. Acceptance covers Chinese and English, desktop/mobile widths, light and dark themes, and the three cases of no identity, real name, and explicit configured color.
- When name and summary are the same, it is shown only once; the waiting state replaces the summary position where the second name would be with "Pending", and removes the trailing status text, ultimately yielding "SubAgent Pending". Other states omit the duplicate summary when there is no independent description. Real descriptions and sub-tool activity summaries still display normally, without changing status or detail entries.
- While the Agent summary is running, only the animated avatar is shown, with no in-progress text; after completion, the row head retains the original avatar and eye, with a static circular check badge overlaid at the bottom-left corner; the badge uses a success-color background, a corresponding foreground-color check, and a background-color outline, without changing the avatar placeholder; the badge stays overlaid outward at the bottom-left corner. The historical folded content container uses 4px left/right padding and 4px bottom padding, offset by corresponding negative margins to cancel layout shift, reserving drawing space for the badge while retaining the overflow-hidden needed for height animation; the main conversation, mobile, and share read-only history stay consistent, with no completion text or duplicate check shown at the end; failure pairs a cross with text, stopped pairs a square with text, waiting retains text; running status follows the avatar animation. Identity color does not change with status. Status takes the existing parent Agent display status and is not inferred complete from sub-tools, animation, or local timers.
- The run list and Progress share a 14px icon column and 8px gap, with title left edges aligned; the avatar is vertically centered in the title first line's 20px line height, and elapsed time is left-aligned with the title.
- Sub-session tab and input-box count-entry avatars are fixed at 14px, simultaneously overriding the avatar's default 20px minimum size; sizes elsewhere retain their original behavior.
- On narrow screens, the description is preferentially compressed with an ellipsis, reserving space for status; the tab avatar expresses identity only and does not infer running status from whether the tab is open.
- Acceptance: when two Agents of the same type are one running and one completed, they can be distinguished without hovering; failure and stopped must not show completion; under desktop/mobile, light/dark themes, and reduced motion, the row-head avatar and completion check remain distinguishable. Configured colors are consistent across conversation, run list, and tabs, and aggregate entries use neutral avatars.

- The summary row shows `agentName + primaryText + status`, no longer numbering subagents
- v4 Agent/Task rows are always single-line summaries, no longer expanding Prompt, output, activity, or sub-tools
- When the row has `rootSessionId + parentSessionId + childSessionId` and an open callback, the summary row is the detail action: clicking or pressing Enter/Space opens a right-side read-only tab on desktop/ordinary Web, and opens the existing right-side drawer on mobile `/remote`
- When the child has not yet been projected or failed before starting, the summary stays static and non-clickable; a child target arriving later only switches it to clickable and does not auto-open details
- `agentName` preferentially takes real agent names such as the paired `subagentRow.subagentType`, `output.agentType`, and `input.subagent_type` / `input.agent_type`, and does not use the protocol implementation name `Agent`
- `subagent_type` uses three-state display: shown immediately when an explicit type is resolved; left blank when `raw.inputPreviewComplete !== true` and no authoritative type has been obtained yet; the real default `general-purpose` is shown only when the input preview is explicitly complete and the type is still omitted
- `primaryText` skips implementation names such as `Agent` / `Task` / `spawn_agent`, preferentially showing nickname, title, description, or agent type
- foreground/background affects only the runtime lifecycle, not the detail entry
- The child tool lifecycle can still be mirrored to the parent runtime with `source: "subagent"` for compatible consumers and diagnostics, but the parent V4 ProductProjection must not materialize these mirrors into `ToolCallRow`; otherwise the child's Read/Bash would be misdrawn as main's own tool calls. The child session topic continues to materialize the complete tool history, and desktop `desktop-continuous` and mobile `web-remote-replayable` use the same isolation rule
- The parent session retains only Agent/Task summaries, subagent running status, background work, and blocking interactions with `origin.kind: "subagent"`; waiting for a foreground child still belongs to the main turn's real running state and does not depend on child tool rows to sustain it
- The child's current `snapshot.control.lastError` is shown in the read-only details, without adding a parent-row inline fallback, timeline row, or persistence field
- `Task` is a Claude Code historical compatibility alias and uses the same renderer as `Agent`; Workflow is not within this rule
- The `Explore` semantics are not reused, and the generic `ToolCallBody` is not used

Match conditions:

- `raw._meta.claudeCode.toolName === "Agent"`
- `raw._meta.pixcode.toolName === "Agent"`
- `raw._meta.pixcode.toolName === "spawn_agent"` / `raw.name === "spawn_agent"` / `kind === "spawn_agent"` (Codex)
- `kind === "think"` and `title === "Agent"` (GLM/PixCode Agent)
- Or `kind === "think"` and `input.subagent_type` exists

## Streaming type display boundary

`inputText` is incremental JSON. Partial JSON not yet containing `subagent_type` cannot be equated with the model omitting that field;
otherwise the first `tool_input_start` frame would briefly show `general-purpose`, then jump when the real type arrives later.

```text
tool_input_start / row.inputText increment
                 |
                 v
       +----------------------+
       | Authoritative/explicit type already present?   |
       +----------------------+
          | yes             | no
          v                v
      Show real type   inputPreviewComplete === true ?
                         | yes                  | no
                         v                     v
                 Show general-purpose        Leave blank

After subagentRow.subagentType arrives --------------------> show that authoritative type
```

This retains the Agent tool's runtime semantics of "when complete input omits `subagent_type`, it defaults to `general-purpose`",
only delaying the UI fallback; whether the field will still arrive must not be guessed by scanning a partial-JSON allowlist.
