# Gen UI Unified Style

## Targets and borders

Here. DESIGN.md Target regulation, App raw components are size and state references. Only modify the thematic projection of Gen UI and the visualize base resources; Do not modify App raw component or third party MCP App Standard Projection. The existing Snippets continue to be available, independent HTML Export and Inline Sharing Bases CSS.

## Style Compacts

- The body, buttons, forms use the host-main document level; h1/h2/h3–h6 Use body +4/+2/+0; Auxiliary text - 2, tooltip -1, line code -2. Chart author labels keep the minimum readability limit for content.
- Round corner uses independence sm/md/lg/xl Token (default 4/6/8/12px), not pro rata. card/widget Start with xl, nested by level lg/md/sm; Normal wrapper does not add a layer. The control is in xl or in a parent container with no rounded corners, in lg it is in md, in md/sm medium.
- Card Use card/card-border; The control Primary uses App Primary, links and charts to keep a separate brand colour. Normal button selects the selected surface without changing to brand colour.
- btn defaults to outline; primary/secondary/ghost Use corresponding semantic colours. Default Minimum 28px, xs/sm/lg Minimum height is 20/24/32px; Disabled opability is 0.5. Size variants use tight line heights, which allow for growth with the number and content; The text boundary must remain on the button inside, and cannot be reduced to a fixed height. Returns to cover 14/18px characters, adjacent buttons, borders and visible focus contour.
- Normal input/select High 36px; Tight. sm/xs It's 28/24 px. Use input background, input-border/hover/focused And sexused background, placeholder uses a three-tier perspective. Textarea Minimum 64px, Padding 8px, retention of original vertical adjustment capability.
- Checkbox 16px, support checked/indeterminate; Switch 32×18px, thumb 16px. Semi-over maintains a background and contrast mark, without applying unselected over. Use the ring border when independently exporting the host missing for Focused token, ensuring that the focus is different from the over. Range preserves existing primary behaviour and geometry, uniform colour and disabled; Do not introduce a new Slider realization.
- Keep keyboard visible focus, original self-enabled behavior, coarse-pointer . The 44px goal and minimum 16px pre-scaling rule. The menu is completely identical to this one.

## Unique Source Synchronizes Theme

```text
App styles.css → Gen UI-specific variable mapping → Existing HostContext → guest root CSS variables
                                                   ↓
                                      visualize.css → author HTML control
Independent export: same visualize.css → light/dark default
```

Use the symbol/tangular angle MCP Standard variables; Use special colours `pixcode/genUiStyles` HostContext extension, certified by shared scheme as Gen UI CSS Variable keys and string values. SDK standard variable objects are strictly enumerated and are not allowed to be inserted into them. Adds a new variable to the Gen UI projection only. Theme/ Font Switch repeats the existing root attribute observation and HostContext path without adding cache, timmer or status source. Do not modify size protocols, sandbox registration, workspace education, desktop continuous or mobile phone replayable links; The cell phone is currently unsupported when Gen UI Sandbox is not available, and the narrow screen and touch rules remain valid at the content level.

## Authentication

### Expand the rounded cut for preview

Loading state displays rotational looding icons and " Loading... " (English Language...), use of text text-ui-base, the icon hides the assistive technology. Offline, error level does not show load icons. Expands the left side of the toolbar to show the existing DialogTitle, with content headings, and default headings are only accessible, and do not show " interactive views ". Headers single-line omitted and provided complete Title, retain Dialog aria-labelledby (a) Linkages; Right-hand operation buttons are kept accessible, and no changes are made to the App Native Component or the Inline Toolbar.

Expand content use top-layer Popover, outer Dialog overflow-hidden Can't cut it. Gen UI preview anchor must inherit the left-to-right lower corner of Dialog, with the existing carrier synchronizing the circle angle and self-help overflow-hidden; The top is attached to the toolbar, and the angles are maintained. When the Tweak panel is displayed, the bottom of the content is connected to the panel and the angle is maintained. Close the panel and restore the bottom corner without rebuilding webview. Returns the example after checking the quadrilateral, cut and panel switches of the carrier in the real Electron. App Native Dialog and shared carrier behaviour remains unchanged.

- Map single measure: special control token, full character/tangular, font changes, missing item fallback; Standard MCP The projection remains unchanged.
- Real Electron returns: deep theme, 390/11000px, changed font Embedded wrapper does not change the corner level; button variant, input focus/hover/disabled, checkbox checked/indeterminate I don't know what I'm talking about. Exports the default style independently.
- Both. Gen UI. E2E Check for magnification/recycling, reproduction, interaction, altitude and scrolling.
- @alchitecure, typecheck, Lint, resource-hash consistency with fit testes.

macOS For the current operating environment, Windows/Linux The system still determines the appearance of the original self menu, which needs to be supplemented by visual acceptance on the corresponding platform.

## This time, we're checking the evidence.

A total of 16 individual subject/agreement/assembly/resource measurements; Independently export three of the vendor tests. Real Electron returns to cover the above theme, font, width and control state; Focus Style by Active frame CDP Compulsively false, touch styles are validated by independently exported touch simulations of frame, and are not equal to real machine acceptances. Existing amplification, reproduction, height, status retention and offline export regressions are run using the same tests. \_Other Organiser Windows/Linux Live machine, cell phone, Web Gen UI support or log-in account production validation.
