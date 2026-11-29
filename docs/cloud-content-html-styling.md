# Public Content Description HTML Styling

2026-09-11. Only extends HTML attributes for `description.format=html`; it does not change the interface structure, outer description.style, Hero ZIP, polling, or reporting.

```text
Server content -> inert template -> tag filtering / class merging / style validation -> React nodes
```

The only rendering entry is CloudDialogDescription, with no new asynchronous state; desktop/Web share it, and continuous/replayable communication is not modified.

## class

No runtime allowlist is set, and unknown class names are retained; the server convention is to use Tailwind. Existing cn(tag default classes, cloud classes) merges conflicts. Only CSS already bundled with the App takes effect; no dynamic compiler runs and no remote CSS is loaded. The @source inline in styles.css only ensures that common utility classes in current templates are stably bundled and is not used to filter delivered classes.

class can use bundled layout/positioning classes, so this capability is intended only for content maintained by a trusted server and does not claim that HTML styling is safely isolated. Importance and selector priority still follow CSS.

## inline style

Parse complete declarations through CSSStyleDeclaration on an unmounted element, then filter by property and value to generate React CSSProperties; invalid declarations are discarded individually. Arbitrary variable definitions, resource URLs, escaped values, !important, and positioning/size/layer/transform/animation are prohibited.

| Property                                                           | Accepted values                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| color / background-color / text-decoration-color                   | Browser-recognized colors, currentColor; exact var(--color-foreground), foreground-subtle, foreground-subtlest, foreground-inverse, primary, primary-foreground, secondary, brand, icon-blue, success, warning, destructive, popover, surface, background corresponding tokens, with no fallback |
| font-size                                                          | Exact var(--text-ui-xl/lg/base/caption/sm/xs); arbitrary font sizes are not opened                                                                                                                                                                                                               |
| font-weight / font-style                                           | 1..1000, normal/bold/bolder/lighter; normal/italic/oblique                                                                                                                                                                                                                                       |
| line-height                                                        | normal or a unitless number from 1..3                                                                                                                                                                                                                                                            |
| text-align                                                         | start/end/left/right/center/justify                                                                                                                                                                                                                                                              |
| white-space                                                        | normal/nowrap/pre/pre-wrap/pre-line/break-spaces                                                                                                                                                                                                                                                 |
| overflow-wrap / word-break                                         | normal/break-word/anywhere; normal/break-all/keep-all/break-word                                                                                                                                                                                                                                 |
| text-decoration / text-decoration-line / text-decoration-style     | Legal combinations of none/underline/overline/line-through and solid/double/dotted/dashed/wavy; color and thickness use independent properties                                                                                                                                                   |
| text-decoration-thickness / text-underline-offset / letter-spacing | 0..32px, 0..2rem/em, or unit zero; also accepts auto/from-font or normal (by property)                                                                                                                                                                                                           |
| margin / padding and top/right/bottom/left                         | 1..4 non-negative finite lengths, each 0..32px or 0..2rem/em; reject percentages, auto, calc                                                                                                                                                                                                     |

Default tag styles continue the old implementation, and allowed inline styles override classes according to normal CSS priority. Safe tags, link host callbacks, and plain-text fallback for exceeding 20,000 characters/32 levels remain unchanged; plain_text/markdown do not interpret HTML.

## Acceptance

Test first, then implement: complete user class examples, unknown class retention, class conflicts with default styles, inline style priority, safe-value rejection, event/tag/link regression, link styles without callback, and old content regression. App E2E delivers HTML through isolated HTTP to verify real computed styles and unchanged close reporting; narrow-screen and light/dark theme checks are not equivalent to real mobile/each-system devices.

Verification record: 50 unit tests in 4 files passed; 13 macOS isolated App E2E tests passed, run `desktop-e2e-20260911073714355-p21756-b72a79ab40f8cbad`. New cases verify cloud class date font weight 600/dashed underline/no wrap, inline style override, unknown class retention, dangerous positioning removal, light/dark theme colors, no horizontal overflow after content width converges to 358px, and cancel only on close. Run screenshots were checked. typecheck, E2E typecheck, and architecture checks passed; lint had 0 errors/46 existing warnings. Windows/Linux/mobile real devices, real server delivery, and a full Web build were not executed; arbitrary Tailwind classes are not claimed to be dynamically generatable.
