# Gen UI Inline Content Altitude and Scrollbar

## Behaviour

Gen UI root document hides the original scrollbar in unison and does not reserve width for the scrollbar. It only works on `html` and `body`, do not modify the scroll area within the author component, or pass `overflow: hidden` Disables the entire page. (b) Normal inner content is open to physical content and scrolled by external session; Upon reaching the current 10000 px ceiling or entering the zoom view, maintain the original content access capability and no new hints or display mode.

## Measurement and ownership

```text
Content size / root child node / viewport width change
  → guest merges to the next animation frame and reads the content geometry (does not write the root node height)
  → Existing ui/notifications/size-changed
  → Gen UI page owner updates inline height
  → Browser layout; equivalent changes driven only by viewport height are not reported again
```

- Guest is the only source of content measurement; Replace SDK Automatic altimeters, with two sets of observer not kept in parallel.
- Excludes root levels script, style, tooltip. A content node combines its boundaries with scrollHeight; Using the bottommost content boundary for multiple root nodes; The plain text is used in Range. Body up and down pading only once.
- ResizeObserver observes body and content nodes; (a) UpdateObserver root observation collections; Reese handles visual changes. Removes the node to cancel the observation, the page unmounts without the observation and cancels the frame to be executed.
- At the same width, content increments are fully equal to the non-receipt when the volume of the volume increases is considered to be high, avoiding vh/ percentage heights which are constantly increasing with the host adjustment. The host remained in position at the zoom and was remeasured after closing.
- The root scrollbar hidden style is integrated into the sandbox document and the author's clips need not be modified; MCP App and independence HTML Export is not affected by this style.

## Evidence of problems and boundaries

When the label cuts from the short content to the chart, the gest spills first and the host is subsequently raised; Actual scrollHeight and clientHeight The scroll distance is equal to 0, and the root scrollbar may still retain 15 px width. . Recover an overflow to clear the state, but switch the label again. Old SDK The measurements will temporarily set html altitude. max-content; The new measurements are only reading content geometry, avoiding the measurement of the introduction of layout changes.

Realize only related to desktop plugin-sandbox Display layer, maintain the existing size protocol, host height upper limit, and magnify logic. The current Gen UI registration requires desktop Sandbox; Do Not Add Web/Cell phones are rendering the road. The narrow screen is reordered using the same measurement logic. No theme colour, file, platform branch or session stream changes, desktop desktop continuous maintains the original boundary with mobile phone replayable, remote workspace route.

## Return Matrix

Existing `node packages/desktop/scripts/gen-ui-e2e.mjs` Adds the real Electron for example:

| scene                                                                            | The assertion.                                                                                      |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Short labels, platinum, fractional pixel heights. SVG Charts, multiple switching | Packagings are increased/constricted in a timely manner, complete and root scroll bars are not wide |
| Desktop width and 390px narrow screen, deep-soft theme                           | Reordered for correct height and no horizontal spills                                               |
| Embedded content additions, deletions, root levels tooltip                       | Content update height, tooltip does not support text                                                |
| Mouse Sends Real Wheel inside the Chart                                          | Scroll Sessions on the Outer Layer, scrollY Hold on 0                                               |
| Zoom in/ close up                                                                | The same guest reservation, position and height measurement after collection                        |
| Root node measurement process                                                    | Do Not Modify html.style.height; No continuous dimension feedback                                   |
| vh depends on height                                                             | Host size upgrades do not produce unlimited growth.                                                 |
| Height exceeding 10000px                                                         | The existing ceiling and content are still available for rolling access, removed and scaled down    |

The protocol assembly unit check root style is located after the author's contents and does not inject MCP document.
