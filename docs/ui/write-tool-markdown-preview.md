# Write Tool Markdown Preview

> **Current status**: V4 tool row by unified `ToolCallBlocks` The text component achieves the preview.

`write` / `create` / `save` Class tools display a preview of the document in the card details if the target file extension is `.md`, which will be rendered directly by the Markdown text; Other text files continue to use code blocks to highlight them.

## Interactive rules

- Markdown Preview for Retrieving Chat Messages `MessageResponse` Rendering capabilities to support titles, lists, code blocks and links.
- The relative link to the file in the working area will continue to be opened by Code Viewer.
- The preview area maintains a fixed maximum height and scroll container to avoid long document openings of tool cards.

## Reach the portal.

- `packages/ui/src/ToolCallBlocks/ToolCallBody.tsx` It's... `InlineCodeContent`
- `packages/ui/src/lib/codeViewer.ts` It's... `inferCodeLanguage`
