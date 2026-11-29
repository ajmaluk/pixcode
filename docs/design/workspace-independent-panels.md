# Workspace Independent Panel Layout

## Goal

Desktop and wide-screen Web keep the sidebar, splitting the conversation and Side Pane that originally shared one frame into independent panels; the window root background and sidebar keep their original semantics.

Workspace layout platform radii: Windows `rounded-md` (default 6px), macOS Sequoia and earlier 6px, Tahoe 26+ 12px, unknown macOS versions temporarily 6px; Linux and Web `xl` (12px). The Windows settings page synchronously uses 6px.

SPT-E2E-000's radius-token acceptance distinguishes Side Pane states: when expanded it checks only the Side Pane frame's `rounded-md` / `rounded-l-md`, while the conversation frame keeps its independent panel radius through `--workspace-panel-radius`; after collapsing it checks the conversation frame's chrome token. Both states check actual computed radii, avoiding misjudging the expanded state's dynamic variable as a missing token.

## Platform Outer-Edge Dimensions (2026-10-09, Superseding Historical Dimensions Below)

- Windows workspace right, bottom, and top extra spacing and the left whitespace after Sidebar collapse are all 6px; Linux retains 4px for all, with the main panel radius retaining 12px.
- The Windows settings page synchronously uses 6px right, bottom, and top whitespace and 6px radii; no spacing is added on the left where navigation meets content. macOS, Web, and phone keep existing rules.
- New tasks, conversations, plugins, and Automations reuse the shared workspace boundary, with terminal and Side Pane radii synchronized; between conversation and Side Pane is a 3px drag hot zone, while Sidebar and Terminal retain 4px.
- Drag indicator lines retain 2px, foreground-subtlest/50, along-edge extension, and existing show/hide rules. Sidebar indicator endpoints inset by platform outer-edge whitespace plus radius: 12px on Windows, 16px on Linux.
- SPT-E2E-000 verifies platform dimensions, collapsed left whitespace, and dragging; UP-00 verifies the settings page; platform-function unit tests cover Linux, unknown Windows capability, and ordinary and maximized windows.

The macOS version must be queried through `IPlatformService.getDesktopWindowChromeState` with subscription to window-state events, then passed by `useAppChromeState` into workspace radius calculation. The previous hook excluded macOS, sending all macOS down the unknown-version 6px branch; desktop platforms share the existing query/event revision anti-overwrite mechanism, and Web does not query desktop state. Regression tests must run the real hook, verifying Sequoia/Tahoe radii after async query and subscription cleanup, not merely inject a version into the radius function.

```text
Window / Sidebar / transparent body layout
                  + conversation frame ---+ 3px + side frame --------+
                  | WorkspaceHeader       |     | Side Pane tab bar  |
                  | conversation          |     | preview/browser    |
                  +-----------------------+     |                    |
                  | 4px resize handle     |     |                    |
                  + terminal frame -------+     |                    |
                  | terminal (optional)   |     |                    |
                  +-----------------------+     +--------------------+
```

- The conversation and bottom terminal each use independent `bg-background`, `rounded-xl`, and `border-border` frames, with WorkspaceHeader inside the conversation frame; when the terminal is closed, the conversation fills the left column.
- The macOS window root background uses `bg-background-alt`; Windows, Linux, and Web continue using `bg-background-win-alt`.
- The Side Pane's launcher/tab bar/content share an independent `bg-background` frame, with the two panels aligned at top and bottom.
- Internal panels default to `xl` radii and weak `border-border` borders; the side against the Windows system outer edge continues following existing native corner / maximized rules. Layout frames do not count toward content radius hierarchy.
- A 3px transparent gap remains between conversation and Side Pane, carrying the resize handle; the 2px indicator line is strictly centered between the two panel boundaries (0.5px on each side), reusing the handle's flex centering with no fixed left offset; closing the Side Pane retains no gap and the conversation refills.
- Workspace Sidebar and Terminal retain 4px transparent drag hot zones; Side Pane uses 3px; the indicator line is 2px wide in the third-level text color `foreground-subtlest/50` (further reduced to 50% opacity over the theme color). Hidden by default; shown on hover, keyboard focus, and dragging. The indicator line uses no mask; vertical lines again extend along panel height and horizontal lines along panel width, with both ends inset by panel radius and rounded endpoints; drag, spacing, and phone-hiding rules are unchanged.

- Retain `workspace-body-layout`, `conversation-column`, `browser`, and the conversation/terminal existing persistence keys, minimum widths, dragging, and explicit close boundaries. The Side Pane does not unmount on toggle or main-view switching, and Browser Guest screenshot hosting keeps its original path.
- Windows/Linux window controls belong to the rightmost Header's inline action group: carried by WorkspaceHeader when the Side Pane is closed and by the Side Header/empty-state top when open; no independent floating layer or native window-control placeholder is retained.
- Blank areas of the desktop Side Pane tab bar support window dragging; tabs and buttons exclude window drag while retaining tab sorting, switching, closing, and menu operations. Web and phone overlay panels do not enable window-drag regions.
- When collapsed, WorkspaceHeader shows the expand button; when expanded, that button moves to the Side Header's right side, with the empty state retaining the same collapse entry. Existing toggles and shortcuts are reused, and the phone overlay panel continues using the drawer close entry.
- Side Header tab overview, new-tab button, and tab items uniformly use ghost style. Tabs default to the header background, use `bg-hover` on hover and `bg-selected` when selected, neither showing an outline border; the close button is absolutely positioned, occupying no title space and adding no background mask, and drag previews show no border either, retaining keyboard focus indication.
- The tab close button shows only when selected, hovered, or keyboard focus is inside the tab; when hidden it receives no mouse clicks; icon and text go into independent item-content, with overflow faded by mask only and no ellipsis; when the close button shows, only the fade region shifts left, with content width and position unchanged. Touch users first select the tab, then operate the close button.
- A selected tab keeps `bg-selected` on hover and does not switch to `bg-hover`.
- WorkspaceHeader and Side Header divider lines use `border-border/50`; a new-task draft's WorkspaceHeader always uses a transparent divider, including when the Side Pane is expanded.
- An existing task's WorkspaceHeader shows a ghost workspace icon button before the name: Folder for local, Cloud for cloud/remote, following existing workspace identity judgment. The workspace capsule and branch-switch entry after the name are removed; on hover, keyboard focus, or touch tap of the icon, it shows the workspace name (including the existing remote host identifier) and current branch. Detached HEAD uses existing localized copy, and non-Git workspaces show no branch. New-task drafts still show no such context entry. Workspace identity, connections, task menus, and other branch-switch entries are unchanged.
- The WorkspaceHeader workspace-information popover reuses `ControlHintTooltip`'s default 2px offset and Tooltip's `rounded-lg` radius, without separately overriding distance or radius.
- The Side Header tab list uses `gap-1` (4px), and the overflow width budget uses the same spacing.
- Bottom terminal tabs have no leading icon and use `pl-2` (8px) left padding.
- Bottom terminal tabs likewise use ghost: selected background unchanged on hover, content faded by mask; the close button participates in ordinary flex layout, showing only when selected, hovered, or focus-within, retaining its placeholder when hidden, with the mask not shifting left by display state. Tab spacing is 4px, width follows content up to a 144px maximum, with no fixed or minimum width set. The "Terminal" title remains as-is, and shell names use ordinary auxiliary text without pill background, radius, or padding.
- New tasks, ordinary conversations, plugins, and Automations all use the same main-panel boundary without creating a second business state.
- Phone remote control keeps the single-column/overlay drawer path with no extra dual-panel spacing; responsive contraction must not squeeze out the input area or cause horizontal scrolling.

- Windows verification passed: SPT-E2E-000 `desktop-e2e-20261009070445229-p20968-57b667c6addfb7fa`; UP-00 `desktop-e2e-20261009070918592-p12424-e7971ff15e21066b`. 65 related unit tests passed with 1 pre-existing skip; typecheck, typecheck:e2e, lint, and architecture checks passed. Linux/macOS real-device, phone real-browser, and plugin/Automations page-by-page visuals remain to be filled in; existing platform and phone layout unit tests pass.

## Desktop Drag Indicator Line Color (2026-10-09)

Sidebar, Side Pane, and bottom terminal uniformly use the `resize-handle` token: sky-500 in light theme and sky-400 in dark theme, covering macOS, Windows, and Linux desktops. Web retains foreground-subtlest/50, and phone-hiding rules are unchanged. Retain 2px thickness, rounded endpoints, along-edge length, and showing on hover, keyboard focus, and dragging, hidden by default. Sidebar and Terminal retain 4px hot zones and Side Pane 3px; drag logic is unchanged. SPT-E2E-000 verifies the three indicator lines' colors, lengths, show/hide, and actual dragging in both themes.

## Compatibility Boundary

Only React layout and styles change, with no protocol/service/Host changes. Desktop `desktop-continuous` and phone `web-remote-replayable` attachment, recovery, and CommandInbox boundaries remain unchanged; workspaceIdentity / remoteSessionId pass through verbatim.

## Linux Aligns with Windows (2026-09-04)

This section supersedes the historical record below in which Linux kept the old layout. The Linux desktop uses the same 4px outer whitespace as Windows, four-corner 5px complete borders, 13px left and 5px top offsets for the top tool group, and 8px Header padding on both sides. Ordinary and maximized windows agree, and Linux does not apply the Windows 10 native outer-corner exception.

Windows/Linux reuse the same inline window-control component: 28px buttons, 16px icons, 2px spacing, close hover destructive; when collapsed it follows WorkspaceHeader's Side Pane toggle, and when expanded it follows the Side Header (including empty state). Linux's old floating window controls and 120px placeholder are deleted, WorkspaceHeader uses the ordinary help entry, and no independent down-arrow is retained. Settings-page window controls follow the menu group as on Windows. macOS, Web, and phone layouts are unchanged; Linux's existing frameless and DesktopCommand/state events continue to be reused.

Acceptance follows SPT-E2E-000/007, with Windows/Linux both executing expand/collapse, layout-dimension, and native window-control operation assertions; platform unit tests cover Linux and Web/macOS isolation. A Windows environment cannot substitute for real Linux window-manager verification, and the submission record must state pending items explicitly.

## Acceptance

- macOS Sequoia (15) and earlier workspace panels use 6px radii; Tahoe (26) and higher use 12px. Unknown versions first use 6px. Conversation, Side Pane, and bottom Terminal share that version choice. Existing Windows, Linux, and Web radii are unchanged.

- The settings-page main content panel uses 5px radii on Windows, consistent with the Windows main workspace; macOS and Linux temporarily keep the existing 12px. Radii apply only to the content panel with 4px outer whitespace and do not change the window's native outer edge.
- The settings-page Sidebar grows 4px over its original size: 68px compact width, 268px desktop width. No extra spacing is added between Sidebar and main content, and the content frame's left side keeps its original connection method.

- The settings page on Windows/Linux removes the independent caption down-arrow and reuses macOS's question-mark help entry; the question mark and inline window controls form one right-side action group, with window-control behavior, close hover, and 8px right margin unchanged. macOS continues using native window controls, and Web continues showing only the question mark.

- The settings-page main content frame uniformly uses 4px outer padding on macOS, Windows, and Linux desktops: retaining the existing 0px spacing on the side adjacent to left navigation and carrying the content panel with 4px top drag whitespace; Web adds no desktop frame whitespace. This unifies only large-structure margins and does not change the settings content area's own padding.

- Side Header and WorkspaceHeader uniformly use 8px left/right padding: tab-overview left, window-control action-group right, and launcher empty state agree, with button sizes and internal tab spacing unchanged.
- The career-onboarding page's Windows/Linux window controls align with Workspace and Settings: the 48px title region counts 4px outer whitespace and a 1px border, with controls 15px from the window top and 13px from the right. The same CSS geometry holds across light/dark themes and window-size changes; macOS and phone Web do not show that self-drawn window-control group.

- Windows self-drawn window controls use ordinary flex layout immediately following the Side Pane toggle, reusing its `icon-md` size, default radius, and 2px spacing, with close hover staying red. When the Side Pane is collapsed they belong to WorkspaceHeader, and when expanded to the Side Header (including launcher empty state); no absolute-positioned overlay is used and no extra native caption blank is reserved for them. Settings-page window controls follow its existing menu action group.

- Windows main and settings windows use app-drawn window controls: 28px buttons, 16px icons, 5px radii, 4px spacing, close hover in destructive color. Maximized shows the restore icon, reusing DesktopCommand and window-state events. Main-window control centers align with the Header, native titleBarOverlay is not enabled; on zoom, self-drawn controls and reservations scale synchronously in CSS pixels. macOS/Linux are unchanged. The Windows native maximize-button hover Snap Layout menu is not a self-drawn-button capability.

- Windows Header terminal/Side Pane buttons use the same compact style as macOS, without Windows caption's 48px full-height click background and zero spacing; system minimize/maximize/close button reservations remain independently retained.

- The Windows left top tool group uses 12px horizontal padding plus a 1px left margin, for an actual 13px left margin, shifted 5px right from before; vertical alignment and Linux/macOS positioning are unchanged.

- The Windows left top tool group is offset overall by 4px outer whitespace + 1px panel border, aligning with the main workspace 48px Header centerline; this applies with the sidebar expanded or collapsed, and macOS/Linux/Web original positioning is unchanged.

- After removing the Windows Header independent down-arrow, the action area restores shared `p-2` with 8px right padding; the `pr-0` set for the old caption menu is no longer retained. The system window-button region reservation remains independently retained.

- Windows WorkspaceHeader shares the ordinary action area with macOS, removing the independent caption down-arrow menu and divider placeholder to the terminal's right; the standard help entry and system window-button reservation are retained. Linux and settings-page menu entries are unchanged.

- Windows ordinary and maximized windows' conversation, terminal, and Side Pane uniformly use `rounded-md` (6px) layout radii and complete 1px borders: panels have outer whitespace (dimensions per the platform rules at the start of this document) and no longer directly bear the system window outer edge. Unknown capability uses the same defaults; Windows 10's existing outer right-angle rule is temporarily retained, and macOS uses Sequoia 6px / Tahoe 12px by version.

- Windows and macOS main workspaces uniformly retain 4px top, right, and bottom outer padding; after sidebar collapse the left likewise retains 4px. Sidebar drag-line endpoints synchronously count this whitespace layer. Linux, Web, and phone layouts keep original rules, and the Windows caption control region remains reserved under original rules.

- Expanded Side Pane: the Header belongs to the conversation panel, and the two panels have independent radii and backgrounds; top/bottom difference <= 1px, panel spacing 3px.
- Closed Side Pane: the left panel restores its original width; repeated expansion loses no tabs, terminal content, or conversations.

- Both themes separately verify backgrounds and borders; existing phone remote-control and Windows/Linux caption unit tests pass.
- Run related unit tests, Electron E2E, typecheck, and lint, recording independent platform visual verifications that cannot be completed.

## Verification Results

- 2026-09-10 original length restored: indicator lines extend along panel edges, inset by radius, retaining foreground-subtlest/50 with no mask. Windows Electron SPT-E2E-000 timed out on hover in the first round and passed on retest of the same build (`desktop-e2e-20260910-034045-447`), covering length, light/dark themes, and dragging. typecheck, typecheck:e2e, and lint passed (44 pre-existing warnings). Other platforms were not real-device retested.

- 2026-09-10 fixed-length handle: indicator lines changed to centered 48px, retaining 2px thickness and foreground-subtlest/50, with the mask removed. Windows Electron SPT-E2E-000 verified fixed length, no mask, show/hide, and real dragging in light/dark themes (`desktop-e2e-20260910-033653-782`); typecheck, typecheck:e2e, and lint passed (44 pre-existing warnings). Other platforms were not real-device retested.

- 2026-09-10 fade line reduced to foreground-subtlest/50: Windows Electron SPT-E2E-000 ultimately passed (`desktop-e2e-20260910-033454-339`). The first round corrected a test false report from a reference node missing a Tailwind utility, the second timed out on hover, and rerunning the same build passed. typecheck, typecheck:e2e, and lint passed (44 pre-existing warnings); other platforms were not real-device retested.

- 2026-09-10 fade line switched to the third-level color foreground-subtlest: Windows Electron SPT-E2E-000 passed, run ID `desktop-e2e-20260910-032826-700`; typecheck, typecheck:e2e, and lint passed (44 pre-existing warnings). Fade, dragging, and show/hide behavior are unchanged; other platforms were not real-device retested.

- 2026-09-10 secondary-color fade line: Windows Electron SPT-E2E-000 passed, covering the three handles' secondary color, gradient mask, default hiding, hover/drag-state showing, real dragging, and light/dark themes. Run ID `desktop-e2e-20260910-032455-191`. 17 unit tests passed with 1 pre-existing skip; typecheck, typecheck:e2e, and lint passed (44 pre-existing warnings). macOS/Linux and phone real devices were not retested.

- 2026-09-10 handle indicator lines removed: Windows Electron SPT-E2E-000 passed, with the three transparent hot zones showing no indicator lines in hover, drag state, or light/dark themes, while real resizing remained effective. 17 related unit tests passed with 1 pre-existing skip; typecheck, typecheck:e2e, and lint passed (44 pre-existing warnings). macOS/Linux and phone real devices were not retested.

- 2026-09-10 handle sky color scheme: sky-500 light, sky-400 dark, with no extra opacity reduction. Windows Electron SPT-E2E-000 passed, covering the three handles' dimensions, real dragging, and light/dark color assertions; run ID `desktop-e2e-20260910-031310-945`. 16 related unit tests, typecheck, typecheck:e2e, and lint passed (44 pre-existing warnings). macOS/Linux and phone real devices were not retested.

- 2026-09-10 Sequoia radius fix: 20 version-recognition and radius unit tests passed; typecheck, typecheck:e2e, and lint passed (44 pre-existing warnings). Windows Electron went 6/8 in the first round (tab hover and minimize timing failures) and 8/8 on retest of the same renderer build, run ID `desktop-e2e-20260910-030905-004`. Sequoia/Tahoe native window appearance still needs macOS real-device verification.

- 2026-09-10 handle third-level text color: Windows Electron SPT-E2E-000 through 007 passed 8/8, covering the three handles' dragging and PixCode light/dark colors; related unit tests 14 passed with 1 pre-existing skip. typecheck, typecheck:e2e, and lint passed (46 pre-existing warnings). macOS/Linux and phone real devices were not run; the change involves only shared indicator-line color, with phone-hiding rules unchanged.

- 2026-09-07 E2E completion: all three handles verify 4px hot zones, 2px `bg-foreground` indicator lines, default hiding, hover/drag-state showing, and real dimension changes; the settings-page Sidebar desktop width of 268px is also verified. Testing found and fixed the Terminal drag-state indicator line disappearing after the pointer left the hot zone. Workspace E2E 7/7, Settings E2E 5/5, and related unit tests 47/47 passed; run IDs `desktop-e2e-20260907065558567-p30371-3b85b0c85fbbae83` and `desktop-e2e-20260907065702167-p33040-7fa462d329a4436b` respectively.
- 2026-09-07 Windows settings-page radius alignment: the main content panel uses 5px, macOS/Linux keep 12px. 14 related unit tests, 4 Windows Electron settings-page E2E, typecheck, and lint passed (44 pre-existing warnings, 0 errors); E2E run ID `desktop-e2e-20260907034259243-p15484-0c781c55b70b3943`.

- 2026-09-07 settings-page caption entry alignment: Windows/Linux delete the old down-arrow and native overlay dynamic placeholder, reusing macOS's question-mark help entry and forming a 134px action area with the three inline window controls. 15 related unit tests, 4 Windows Electron settings-page E2E, typecheck, and lint passed (44 pre-existing warnings, 0 errors); E2E run ID `desktop-e2e-20260907033146942-p24568-0c3e36ba64f67d99`.

- 2026-09-07 settings-page desktop frame alignment: macOS, Windows, and Linux main content frames uniformly use 4px outer padding, Web keeps 0px; 22 related unit tests, typecheck, and lint passed (41 pre-existing warnings, 0 errors). The current environment did not independently execute Linux/macOS visual verification.

- 2026-09-04 Linux aligns with Windows: 60 related unit tests passed; 8 Windows Electron interaction regressions passed, run ID `desktop-e2e-20260904131942845-p10384-c7851f1c1af7bbc7`, covering shared window-control real minimize/close, maximize/restore, and panel expand/collapse. typecheck and lint passed (41 pre-existing warnings, 0 errors). The Linux branch is included in the same E2E assertions, but the current Windows environment did not execute real Linux/X11/Wayland window-manager verification; macOS and phone had no independent visual retest.

- 2026-09-04 Windows inline self-drawn window controls: 8 Windows Electron E2E passed, covering ownership and adjacent 2px spacing after expand/collapse, 28px size, maximize/restore icons, real minimize/close events, and original panel interactions. Run ID `desktop-e2e-20260904125135324-p11372-6864a58ebc85a27d`. Related unit tests, typecheck, and lint passed (41 pre-existing warnings). Windows native hover Snap Layout is not implemented; macOS/Linux/phone keep original paths without independent visual retest. Old windows need restarting to apply frameless creation parameters.

- 2026-09-04 Windows layout radius finally adjusted to 5px: CDP measured all four corners at 5px; 28 unit tests, 7 Windows Electron E2E, typecheck, and lint passed (41 pre-existing warnings).

- 2026-09-04 Windows Header buttons restored to macOS compact style: CDP measured terminal and Side Pane toggle heights at 28px; 10 Header unit tests, 7 Windows Electron E2E, typecheck, and lint passed (41 pre-existing warnings).

- 2026-09-04 Windows top tool group alignment: CDP measured left/right centers at 24px/29px before adjustment and both 29px after; 3 related unit tests, 7 Windows Electron E2E, typecheck, and lint passed (41 pre-existing warnings).

- 2026-09-04 Windows Header right-margin fix: removed the old `pr-0`, CDP measuring restoration from 0px to 8px; 10 Header unit tests, 7 Windows Electron E2E, typecheck, and lint passed (41 pre-existing warnings).

- 2026-09-04 Windows Header independent down-arrow removed: runtime confirmed only ordinary help and terminal operations remain; 33 related unit tests, 7 Windows Electron E2E, typecheck, and lint passed (41 pre-existing warnings).

- 2026-09-04 maximized Side Pane fix: runtime confirmed the old style had 0px radii and only a left 1px border; after the fix, four corners are 6px with 1px on all four sides. 28 unit tests, typecheck, and lint passed; Windows Electron E2E including real maximize/unmaximize passed 7/7, run ID `desktop-e2e-20260904121343959-p7064-eb22b5d3fbfec48a`.

- 2026-09-04 Windows layout radii unified to `rounded-md`: 28 unit tests, typecheck, and lint passed (41 pre-existing warnings); CDP measured conversation and Side Pane four corners all at 6px. Windows Electron E2E went 6/7 the first time with a Tooltip delay assertion failure, then 7/7 rerunning the same build; layout-radius assertions passed both times. macOS, Linux, and phone had no independent visual retest this round.

- 2026-09-04 Windows outer padding aligns with macOS: 23 layout unit tests, 7 Windows Electron E2E, `pnpm typecheck`, and `pnpm lint` passed (41 pre-existing warnings). CDP measured the main panel top at 4px and content right/bottom padding both 4px. E2E run ID: `desktop-e2e-20260904120237923-p17680-a5f5b3aeaa873805`. macOS, Linux, and phone had no independent visual retest this round.

- 2026-09-04 terminal independent frame: 39 related unit tests, 7 Electron E2E, typecheck, and lint passed; E2E verified the terminal outside the conversation frame in the same left column with 4px spacing, and consistent light/dark theme backgrounds across the three panels. Run ID: `desktop-e2e-20260904104922835-p29510-089fd6229a80617c`. Windows native edge logic is retained; Windows/Linux and phone independent visual verification remain to be filled in.
- 2026-09-04: 8 related unit-test files, 51 passed with 1 pre-existing skip. New Header ownership and control-area reservation cases failed first, then passed.
- `pnpm typecheck`, `pnpm --filter @pixcode/desktop typecheck:e2e`, and `pnpm lint` passed; Lint had 41 pre-existing warnings and 0 errors.
- macOS Electron final 4px version: 7/7 passed; run ID `desktop-e2e-20260904084050358-p6937-68e000533efda13e`.
- Runtime verification included: 4px spacing, top/bottom alignment, dual xl frames, Header ownership, real pointer dragging changing width, bottom terminal independent frame, width restoration after closing, tab-bar toggle and zoom interactions, and light/dark background consistency. Both theme screenshots were checked.
- Windows/Linux caption and phone remote-control paths have unit-test coverage but have not executed independent visual E2E on those platforms; the transparent window underlayer in screenshots does not equal the operating system's final composited vibrancy material.

## Current Conversation Recent Activity

Below the information popover's name/path, a clock icon and "Last active 2 minutes ago" display, replacing workspace tasks/active statistics. It uses the current conversation meta's real-time activity.lastActivityAt, reading updatedAt when missing; nothing displays when the time is unknown. While the popover is open, relative time refreshes every minute, with the timer cleaned up on close. The original statistics component and list query are deleted; no services, protocols, or persistence are added.

## Workspace Information Typography

The workspace icon and name share a row, with the path below the name aligned to the name's left edge. The path uses secondary foreground and text-ui-sm; it abbreviates to `~` only when belonging to the home directory of the host where the current workspace resides, showing the original path when home is unavailable. Current-conversation recent activity displays below, with a border-border/50 divider before the branch; non-Git workspaces show neither branch nor divider.

Typography verification: related unit tests 7/7, macOS Electron TTL01–TTL07 7/7, measured path `~/PixCodeProject`; typecheck and lint passed (46 pre-existing warnings). Run record: `desktop-e2e-20260907080616432-p60066-d11800800bd11757`.

- 2026-09-10 MR !2586 CR-01: fixed the macOS window-state query being skipped by a hook guard. Two new real-hook regressions failed first, then passed; 26 related unit tests, typecheck, and lint (44 pre-existing warnings, 0 errors) passed. Windows Electron SPT-E2E-000 passed, run ID desktop-e2e-20260910-040930-907. macOS native visuals and phone real devices were not verified.

- The Workspace Sidebar bottom footer keeps 16px left padding (`pl-4`) and 12px right padding (`pr-3`); top/bottom padding is unchanged. This override is passed only by the Workspace caller, and the Settings-reused footer keeps the default 16px on both sides (`px-4`).

2026-10-09 radius correction: Windows workspace and settings page unify at 6px, retaining 6px outer-edge whitespace, with Sidebar indicator endpoints at 12px. 50 related unit tests passed; Windows SPT-E2E-000 run desktop-e2e-20261009071323579-p14952-58feeab7544382d9 and UP-00 run desktop-e2e-20261009071448683-p19548-4169d17082d86dfb both passed. typecheck, typecheck:e2e, lint, and architecture checks passed.

2026-10-09 indicator-line color verification: Windows dual-theme SPT-E2E-000 passed (desktop-e2e-20261009071748019-p456-09549c1404406786), with 39 related unit tests, typecheck, typecheck:e2e, lint, and architecture checks passing; Linux/macOS real devices remain to be filled in.

## Platform Radius Tokens (2026-10-12)

The 6px panel radii on Windows and older macOS use `rounded-md`, with the Windows non-native-radius path's left side using `rounded-l-md`. The settings page reuses the same token. The 6px in platform radius calculation, drag-indicator insets, and other platform radii are retained; desktop and phone layouts and interactions are unchanged. The Logo base keeps the existing `rounded`. Unit tests verify token selection, and E2E verifies both platform classes and computed radii.

Verification record: 44 related unit tests passed; typecheck, typecheck:e2e, lint (0 errors), and architecture checks passed. A macOS SPT-E2E-000 attempt exited during the ChromeDriver download stage on proxy certificate validation failure with 0 cases executed; Windows/Linux real devices and phone browsers were not executed. This round changes no platform radius calculation or layout events.

Window-control regression boundary: the OccupationOnboarding full-screen guide continues using 4px top/right offsets; the settings page's independent panel positions window controls by Windows 6px and Linux 4px outer-edge whitespace. Both keep the same 1px border compensation, 48px height, and 8px horizontal padding. Old tests wrongly forced the two containers' offsets to be equal; they now check each one's offset and shared dimensions separately, without changing the UI.

## 2026-10-29 Side Pane Spacing Adjustment

The vertical divider region between the conversation panel and Side Pane adjusts from 2px to 3px, retaining slightly more whitespace between the two panels. Current dimensions follow the layout rules above in this document; Sidebar and bottom Terminal divider dimensions are unchanged. No spacing is retained when the Side Pane is closed or full-screen, and the phone stacked layout continues hiding that drag bar.

The Side Pane's 2px indicator line is fixed 1px from the drag bar's left edge, avoiding half-pixel offsets from centering inside a 3px container. The SPT-E2E-000 width assertion synchronously becomes 3px; that E2E was not rerun this round, and old run records do not represent verification of the new assertion.
