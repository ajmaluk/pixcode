# CodeViewer @pierre/diffs Rendering

`packages/ui/src/components/ui/code-viewer.tsx` is now reimplemented according to the `@pierre/diffs` code file model:

- Use `FileContents` to express preview files: `name`, `contents`, `lang`, `cacheKey`
- Use the `File` component from `@pierre/diffs/react` for rendering
- Only retain code preview-related parameters: language, highlight toggle, line numbers, wrapping, theme, and font size

The old hand-written Shiki/grid implementation has been removed, and the current CodeViewer is directly carried by the `File` component from `@pierre/diffs/react` for code lines, line numbers, and annotation rendering.

Markdown code blocks use CodeViewer for read-only code display and do not support comments.
