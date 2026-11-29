# Mermaid rendering

## Scope

- Fenced code blocks marked `mermaid` / `mmd` in chat messages, Markdown previews, and tool output render as Mermaid diagrams; plain-text code blocks without a language mark whose first line is clearly Mermaid diagram syntax also render automatically.
- The right-side code viewer also displays diagrams directly when it recognizes `.mmd` / `.mermaid` files.

## Implementation

- Language recognition uniformly goes through `packages/ui/src/lib/mermaidLanguage.ts`, avoiding hand-written judgments at different entry points.
- The diagram rendering component is `packages/ui/src/components/ai-elements/mermaid-block.tsx`, using `@streamdown/mermaid`'s Mermaid instance and reading current theme tokens to generate Mermaid `themeVariables`.
- Mermaid rendering executes serially through a module-level queue, avoiding multiple diagrams initializing Mermaid's global configuration simultaneously and overwriting each other's themes.

## Enlarged preview

- The Mermaid diagram rendering entry sits in the code block header action area, to the left of the copy button, always shown on desktop and mobile; the button is disabled while the diagram has not finished rendering. Clicking the entry or double-clicking the diagram area opens the preview dialog.
- The preview dialog is carried by a general diagram preview component: near-fullscreen Dialog on desktop, filling the available viewport on mobile. The dialog shows only the rendered SVG, does not reinterpret Markdown, and does not change streaming message boundaries.
- After the preview opens, it defaults to zoom-to-fit by the dialog's visible area and the SVG's visible graphic bounds; small diagrams also enlarge within the zoom cap, and Mermaid's outer background canvas does not participate in fit. The toolbar provides zoom in, zoom out, a zoom-ratio menu (zoom to 50% / 100% / 200%, zoom to fit, reset zoom), and close; shortcuts support `Esc` to close and `+` / `-` to zoom.
- The preview viewport supports mouse-drag panning, wheel panning, and pointer-position zoom. macOS trackpad pinch appears in the browser as `ctrlKey` wheel events, which the dialog interprets as zoom centered on the current pointer; ordinary two-finger scrolling remains panning.
- Mobile Web supports single-finger drag panning and two-finger pinch zoom through Pointer Events. All gestures are taken over only in the dialog content area, avoiding effects on the chat list, remote-control replayable message recovery, and the desktop continuous main path.
- Diagram themes continue reusing the current Mermaid themeVariables, and the preview container uses design tokens such as `--color-popover` / `--color-border` / `--color-foreground`, compatible with light, dark, and PixCode themes.

## Streaming boundaries

While a chat message is still streaming, `mermaid` code blocks keep source display first; after the message completes they switch to diagram rendering. This avoids unclosed or partial Mermaid source repeatedly triggering render errors during streaming updates.

## Mermaid code block SVG styles

Diagrams continue to display as inline SVG from `packages/ui/src/components/ai-elements/mermaid-block.tsx`; `code-block.tsx` removes the outer base plate and language title only in the Mermaid rendering branch.

- Diagrams use SVG text labels; default nodes and edge labels use existing surface, border, and foreground colors, and connectors stay thin lines. Text reuses the host sans-serif font and body size tier.
- The diagram area and outer code block have no independent background, border, or rounded base plate and blend directly into the message body; no language name or file icon is shown, and copy and enlarge entries stay on the right. Ordinary code blocks and streaming source display keep their original titles and base plates.
- Colors and shapes explicitly specified in the source are preserved.
- Diagrams shrink to the code block's available width, keeping proportions and selectable text; Chinese text, multiple lines, and narrow screens produce no horizontal overflow outside the code block. Large diagrams can be read with the existing enlarged preview.
- Existing copy, enlarged preview, streaming boundaries, render queue, and error fallback are preserved.
- No changes to global themes, theme sync, Gen UI, or visualize; no new theme layer, rendering framework, cache, or layout engine.

Acceptance uses flowcharts, sequence diagrams, and explicit color/shape samples in light/dark themes at desktop/mobile widths; it checks SVG text, edge labels, dimensions, source fallback, and the existing enlarged preview. Submission happens only after run evidence and code checks complete.
