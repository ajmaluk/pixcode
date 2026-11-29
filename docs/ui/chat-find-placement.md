# Chat Find Placement

`Cmd/Ctrl+F` Opens the search box for the current chat area instead of the global window title area control.

The search box should be rendered within the visual boundaries of the workspace conversion panel, above the chat content and horizontally centered. Desktop end directly mounted on reviewpanel; Web Remotely mounted via shell stand-alone cat overlay slots to keep the floats following chat content areas, but not as chat body DOM The descendants of the world. This way the desktop end is expanding the sidebar, Git/Browser Side pane, terminal bar, still follows chat bars, and the cellular end does not occupy the global navigation or window button area.

Find Status Still By `App` Unanimously hold, continue to drive chat body high and file high. `TaskFindDialog` Only enter, range switch and result navigator, without adding a trans-runtime state or changing the message link with webremote replayable.

The icon button in the search box must provide a tooltip. The result navigation button should show tooltip even if it is disabled without result, avoiding the invisible meaning of the pure icon control. Toltip for the search range switch button uses the fixed file "toggle search range sessions/files" button for itself `aria-label` Still expresses the range to which the next click will be taken.

## Cellular Web Override drawer level

Phone. Web. Open it. Git/Browser When side pane is covered, the bottom chat surface is set to `inert` and `aria-hidden`. The isolation is the established safe boundary against which the masked control, model selection, etc., continues to respond to the click, and cannot be removed or relaxed for the search function.

`TaskFindDialog` It has to be. `WebRemoteControlMobileShell` Independence `chatOverlay` The slot load. The slot and chat surface, side pane overlay, not chat surface `inert` / `aria-hidden` Inheritance, and use a level higher than that of a drawer mask. When you reach the file range, the input box, the previous/next, range switch and the off button must remain focused and clickable; Reuse the example of the same component and local when cutting back to the session range query/scope state, which cannot be remounted by moving components between chat tree and drawer tree.

The following options are not used:

- Remove chat surface `inert`: Recovers the masked control penetrating, disrupts the existing interactive separation of the movement end.
- Move components between chat tree and side tree by search range: will introduce scope externalization and remounting of components, increasing the risk of loss of query, focus and navigational versions.

Move Side DOM Return must prove that the search overlay is located `inert` Chat outside the surface, and keep interactive controls after opening side pane. Desktop pending E2E Continue to prove true sessions/Git rolling to centre; Without independence E2E Desktop case is not presented as a mobile-to-end certificate before the infrastructure.

## Escape Priority

Chat placement uses window bubble-stage listening to complete Escape closed semantics. The wire must be checked first. `event.defaultPrevented`: the search box is kept open when the active embedded float or control is already consumed; Only unprocessed Escape is called by the search box `preventDefault()` And off. The test must cover both processes and unprocessed paths.

## Results Navigator

The search status must distinguish between " currently selected hit " and " user newly launched navigation once ". The query word and hit index describe the current selection; An independent, one-way-incremental version of the navigation request describes whether the user is again requesting location. We can't just use it. `(query, activeIndex)` To judge whether a scroll is needed, because the last, next, the next, the next, the last, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next, the next. `Enter` and `Shift+Enter` The same index will be rounded.

The following entrances shall be in uniform:

- Click on the previous or next result.
- Press in search input box `ArrowUp`,`ArrowDown`,`Enter` or `Shift+Enter`.
- The main session text and file changes the search range.

When the user rolls out of the current hit, even if the target index is unchanged, any result navigator must reroll the hit to the centre of the view. (b) Continue to rotate during multiple hits according to the existing circular order; Zero hit buttons and keyboard navigation portals are disabled and no new version of the navigation request is generated.

Navigation request version only belongs to the local UI state of the host, not entered session/task Runtime, protocol, snapshot, queue or protracted. The main session text and the document change to each other to maintain the independent version and avoid a rolling of the session when the range is switched. Text Highlight Hook Keep DOM Weighting, but the new user navigator must break through the same `(query, activeIndex, matchCount)` Scrolls to go heavy.

Desktopend is the same as mobile webend `TaskFindDialog` and high-profile hook, so interactive semantics are consistent; Change doesn't touch. `desktop-continuous` and `web-remote-replayable` The news is that the border has been restored.

Desktop Playback Through case-local Provider Returns the body text, which is searched after authentic V4 submission and message projection. No old message may be called to history; The rolling observation uses the V4 timeline own rolling packagings.
