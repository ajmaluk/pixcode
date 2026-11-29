# Share Header Response Layout at Top of Downpage

## Objective

When sharing the page of the landing, adjusting the browser width between narrow and wide screens, `PixCode`♪ Share the title and go ♪ PixCode Keep moving in the same continuous orbit. The height of the top bar, the header line omitted and the availability of buttons remain stable during the transition period, without any transposition by switching from narrow screen layout to widescreen layout.

## Layout compacts

The top bar uses the full width of the fixed height. The brand, title and continuation button are always mounted and the position is controlled by the same geometry variable:

```text
Narrow screen p=0 Transition p∈(0,1) Wide screen p=1
The content column is arranged inline. The brand/button moves continuously to both sides. The brand/button sticks to the edge of the viewport.
```

`p` Based on the width available for real measurements, no single CSS Breakpoint. On both sides, you judge your own safe space: when the left is gutter enough to accommodate `PixCode`, margin and security space, while the brand is kept at the left anchor of the port of view; Only when the left gutter is insufficient will the brand be recovered from the content bar along the tracks. Right CTA Use the same independent rules. The heading left boundary is inserted between the right-hand security space of the brand and the left edge of the text content bar, and the title right boundary takes a smaller value from the right-hand and the button on the left security space.

The title is always shown in single rows and is used in original ellipsis. Only the width of the header is changed during the window adjustment without changing the height of Header or passing through `display: none` Remount or unmount brand name, title and continuation button.

## Very narrow window protection

Continues to button to keep the whole file and the click area within the narrow screens that the screens are covered. Only when the actual width is less than the minimum security width of the button is applied to a compact button; Keeps the accessable name and the click area in a compact state, by shrinking the file, without removing the button from the layout at once.

## Theme Switching Contracts

Header Left an icon theme button on the right, in "Go" PixCode Before we go on. Shows the theme button only if the read-sharing does not continue the button. button to display the sun or moon icon according to the current decomposition theme, and by `aria-label` and `title` Describes the next move.

- Share Access Prioritize Reading `pixcode-theme` Default without saved preferences `pixcode-light`;`system` Continue to analyze by system preferences.
- Click on the theme button to switch the current parse theme to a visible one `pixcode-light` or `pixcode-dark`, Sync root node theme `pixcode-theme` Endurance value.
- Continue button only `bg-primary text-primary-foreground`: The light theme is black and the dark theme is black.
- Theme buttons participate in right-hand geometry with the continuation button, and cannot be squeezed or hidden under a narrow screen.

## Achieving constraints

- `ResizeObserver` Only update continuous geometric values or CSS Custom attribute, not toggle separation at each width change.
- Use transform or CSS Variable driver position to avoid branding and CTA Re-engage in flex layout and squeeze the title.
- Header Use `text-ui-*`, semantic colours and existing rail smoking; Do not include any font or hard-coding colour.
- Chinese and English CTA Measured with actual inherent width.
- Read-sharing alone leaves the right track empty, but the same geometric calculation is still used for brands and titles.
- This change belongs to the Web Sharing Page layer without changing the sharing protocol, deep chain, Desktop continuous, mobile phone `/remote` or a remote workspace behavior.

## Receiving and Inspection

- No horizontal spills at 320 px, 768 px, 1280 px, 1920 px, 2560 px width.
- When you drag windows from narrow to wide, and from wide to narrow, the brand and CTA (b) a single change in the trans-coordinate; Keep the outer anchor when the counterpart space is still sufficient and only after the space is insufficient start to recover from the contents column.
- Header Centre is stable at heights and verticals, and the title will not be covered CTA, CTA Do not overwrite the title.
- Chinese, English, long titles, short titles, read-only sharing, importable sharing, bright and dark themes are all adopted.
- Open as light when there is no theme preference; Click on the theme button to switch the page, Markdown content and button style simultaneously, and to keep the selection updated.
- `prefers-reduced-motion` No additional slow motion, but geometry is continuously updated.
