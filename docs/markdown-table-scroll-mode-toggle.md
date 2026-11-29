# Markdown table scroll mode toggle

## Background

Markdown tables now use a virtual horizontal scrollbar to hide the native scrollbar, and support borrowing space to the left for the table scroll area and extending it rightward to the chat root's available boundary. Enhanced scrolling suits very wide tables, but ordinary tables occupying extra horizontal space by default would change the reading rhythm.

## Goals

- Tables compute borrowable horizontal space from the nearest `data-markdown-table-layout-root` message content root node; the old `chat-view` selector serves only as a compatibility path.
- Every markdown table has an independent horizontal scroll mode toggle.
- The table root container explicitly sets `my-0`, overriding block-level margins the Markdown typography context may inject.
- Enhanced scrolling is off by default, but the virtual scrollbar is still retained.
- With enhanced scrolling off, the scroll slot width is computed from the `data-markdown-table-frame` width, with no borrowing to the left and no extension to the right.
- With enhanced scrolling on, the existing extension logic is reused: the scroll slot width is `frameRect.width + rightDistance - rightInset`, left borrowing is allowed, and the content max width is supplemented by the left-borrowed width.
- The long-table sticky scrollbar rules remain unchanged: it sticks to the bottom only when the table's own height exceeds 80% of the vertical visible area, and continues to avoid the bottom input area/panel.
- V4 virtual rows are positioned through `transform`, and the browser's native `position: sticky` cannot take effect relative to the timeline; the long-table scrollbar must compute vertical compensation from the timeline's visible bottom edge and the actual `data-v4-composer-dock` height, and limit the compensation within the current table's top and bottom boundaries. The old ChatView continues to be compatible with `--chat-bottom-dock-height`.
- `data-markdown-table-virtual-scroll-sticky` is the stable semantic contract for sticky mode; E2E must read this state and combine it with post-scroll geometry to verify sticking, and must not judge by `getComputedStyle().position`, because the V4 implementation deliberately uses `relative + translateY`.
- The "short tables do not stick, long tables stick" comparison must be executed in a fixed, sufficiently tall window, avoiding a short table also exceeding `80%` of the visible height because the test window is too short, which would make the case actually verify the wrong precondition; when the target size exceeds the current display work area, E2E must converge to the work area limit and cannot wait for a window size the operating system will not accept.
- When the virtual scrollbar switches back to visible because horizontal overflow appears, the vertical timeline listeners and geometry observation must be rebound; it cannot rely only on the sticky mode state.
- The V4 composer dock may grow dynamically due to the input box, attachments, or panels; sticky compensation must directly observe the dock size and rebind observation when the dock node is conditionally mounted/replaced.
- The `data-v4-back-to-bottom-anchor` floating button that appears when the timeline leaves the bottom also belongs to the bottom avoidance area; sticky compensation needs to additionally deduct the button height and an `8px` gap, and button mount/unmount must trigger recalculation.
- Within a single round of geometry measurement, the virtual scrollbar's visibility must be decided only by the stable floating-point layout slot width, and must not switch to reading the DOM track width after conditional mounting.
- Horizontal overflow state changes may only toggle the virtual scrollbar's visibility and interaction state, and must not mount/unmount nodes or change vertical placeholder space, lest they disturb the V4 timeline's `scrollHeight` / `scrollTop`, bottom-follow state, or session scroll memory.
- The V4 composer fade mask must be mounted on the timeline full-width message mask layer; body column width, centering, and horizontal panel offset are borne by `data-v4-timeline-virtual-history` and the live tail respectively. The mask layer cannot reuse the body column's `max-width`, otherwise the parts of enhanced mode extending beyond the body column on both sides would be clipped by the CSS mask.

## Interaction

When the outer sidebar or window continuously changes width, the table and virtual scrollbar follow the current layout without stacking a 200ms catch-up transition for each intermediate width. When the user actively toggles enhanced scroll mode, the 200ms ease-out size transition is retained. Both use the same geometry and scroll-position owner; the animation must not affect copying, downloading, previewing, sticky avoidance, or the horizontal scroll range.

The toolbar adds a mode button to the right of the "Preview table" button:

- Shown only when the table overflows horizontally at the ordinary frame width, and enhanced mode can provide extra visible width or left-borrow space.
- When off, the button means expanding the table scroll area.
- When on, the button means retracting to the ordinary table scroll area.
- The mode affects only the current table instance, not other tables.
- After being turned on, the button stays visible for the user to retract; after retracting, if enhanced mode yields no benefit at the current size, the button hides.
- The virtual horizontal scrollbar node is always mounted and retains fixed vertical placeholder space; with no horizontal overflow it only switches to invisible and non-interactive, and the node cannot be unmounted. With horizontal overflow, it still shows only after hovering the current `data-markdown-table-frame`, avoiding occupying visual attention during normal reading.
- When clicking to expand or retract, only content max-width changes without left borrowing use a lightweight transition; once left borrowing occurs, both the content layer's displacement and max width take effect immediately, avoiding the table sliding left or stretching to fill width. The virtual scrollbar slot width still uses a lightweight transition; when the system has reduced motion enabled, the transition is cancelled.

## Calculation

The V4 timeline scroll viewport must be marked `data-markdown-table-layout-root="true"`. That mark expresses only the horizontal layout boundary tables may extend to and carries no session-state semantics. The root node provides responsive safe margins through `--markdown-table-layout-left-inset` / `--markdown-table-layout-right-inset`; when a Conversation turn map exists, the left margin must at least cover its `48px` occupied width, and the right margin stays at desktop `16px` and mobile Web `8px`. Tables must not mistake the centered message content column for the extension boundary.

Ordinary mode:

- `scrollbarWidth = frameRect.width`
- `viewportMaxWidth = frameRect.width`
- `maxViewportLeftOffset = 0`
- `viewportLeftOffset = 0`
- `virtualScrollLeft = realScrollLeft`
- `virtualScrollMax = tableWidth - scrollbarWidth`

Precision invariants:

- `scrollbarWidth` retains the subpixel precision of `getBoundingClientRect()`, and the same value is written to the CSS width and the `virtualScrollMax` calculation.
- The existing `virtualScrollMax > 1px` display threshold is followed; the fix neither expands nor shrinks the product semantics of horizontal overflow.
- The DOM track's actual width participates only in thumb ratio and visual position calculation, and must not in reverse decide whether the track itself is mounted.

Enhanced mode:

- `scrollbarWidth = frameRect.width + rightDistance - rightInset`
- `viewportMaxWidth = scrollbarWidth`
- `maxViewportLeftOffset = max(0, frameRect.left - rootRect.left - leftInset)`
- `viewportLeftOffset = min(virtualScrollLeft, maxViewportLeftOffset)`
- `virtualScrollLeft = viewportLeftOffset + realScrollLeft`
- `virtualScrollMax = tableWidth - scrollbarWidth`
