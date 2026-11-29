# Markdown Inline Code Token

Markdown inline code uses the dedicated background token `--color-markdown-inline-code`.

## Design constraints

- `--color-markdown-inline-code` maps to `--color-tag`, expressing a lightweight pill tag without rising to the card level.
- Inline code text continues to inherit the Markdown body `--color-foreground`, preserving reading continuity.
- Code blocks do not use this token; they remain controlled by the CodeBlock / CodeViewer code theme.
- `font-mono` uses a cross-platform CJK-safe font stack: Latin characters prefer the system monospace font; Simplified Chinese on Windows falls back preferentially to `Microsoft YaHei UI` / `Microsoft YaHei`, on macOS to `PingFang SC`, and on Linux to `Noto Sans CJK SC`. Chinese must not fall directly to the Songti chosen by generic `monospace`.
- CodeViewer / DiffViewer must reuse the same font stack via `--diffs-font-family: var(--font-mono)` and must not keep the `@pierre/diffs` built-in fallback, which lacks a CJK sans-serif font.

## Implementation locations

- The token is defined in `packages/ui/src/styles.css`.
- Markdown inline code is rendered in `packages/ui/src/components/ai-elements/message.tsx`.
- The font mapping for Markdown code blocks, file previews, and full diffs is in `packages/ui/src/components/ui/code-viewer.tsx` and `packages/ui/src/components/ui/diff-viewer.tsx`.
