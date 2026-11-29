# Tool Inline Diff

> **Current status**: V4 tool row passed `ToolCallBlocks` Rendering, chat inline diff with light high-light previews; Full Diff Viewer still retains full diff rendering capability.

## Background

The file modification class in the chat area shows only parameters and original output before you can see the actual diff.

This time, we'll make a minimum version:

- Handle Only `edit` / `patch` A type of tool that generates a watch preview
- Rendered directly in the tool card
- Use light-weight, walk-up high-lightened diff to avoid mounting large Shadow on chat mainline DOM
- Keep View Diff button as a bottom entrance

## Current Achieved

The entrance is here. `packages/ui/src/ToolCallBlocks/renderers/edit.tsx` and `packages/ui/src/ToolCallBlocks/renderers/EditInlineDiffContent.tsx`:

- Pass. `getToolCallCodePreview()` Determines whether the current tool can be generated `patch` Preview
- Yeah. `opencode` This one. `edit` Tool, prioritize. `raw.content` The standard in there. `diff` block
- Normal Tool call first render a compact fold line of " State + Tool Title + Optional Summary ", with the default not to expand the original content
- Run-time states with shimmer status file, end-state over / Focus before displaying an open arrow on the right
- Hit. `patch` , expand content use `HighlightedLightweightDiffPreview`; No extra display of parameters and raw JSON Output
- The Diff button is still maintained, but will not appear until the user point has been opened tol call

## Known Borders

- Current consumption of data compatible with old snapshots/provider in a structured fashion; Compatible extrapolations are still only on the UI display level
- Supported diff only, not supported side-by-side
- Deal only with current `codeViewer` Visible Patch/ before-after Structure
- Tool call the summary is currently only from `input` String / `command` / `path` / `prompt` Derived, not yet overwhelming utility fields

## Follow-up could be extended

- Add diff structured type to `@pixcode/shared`
- Serviceces Layer Unified Parsing PixCode Standard `toolContent`
- Increase side-by-side diff and localization follow-along
