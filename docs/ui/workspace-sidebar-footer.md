# Workspace Sidebar Footer

## Objective

The unified workspace sidebar interacts with the account area at the bottom of the sidebar of Settings to avoid inconsistencies between the two entrances.

## Current behaviour

- When not logged in, the header area and the file are shown as `Login`, the click opens the login window directly.
- When login takes place, the header area displays the current user name and no longer uses the header area as an entry point for login.
- Copy that host. `update-ready` Set button will show one on the left side after the event `Update` button.
- Sets the button to open a unified drop-down menu containing language, themes, and login/exit login.
- Reuses the same fouter component at the bottom of the sidebar of Settings, but does not repeat the Settings entry in the menu.
- Coding Plan `Usage Remaining` Do not appear again in the Footer header menu:
  - The fouter header menu only keeps the operational entry for account numbers, preferences, upgrades/renewal fees and login/exit.
  - The upgrade/renewal entrance is always shown; Default entry when the current context cannot resolve programnder PixCode Coding Plan.
  - The remaining amount details are kept on the Usage page and chat input box context float to avoid the same information forming a duplicate entry in the header menu.
  - The package Budge will be displayed only at the top of the expanded account menu, by the user name; The trigger entry at the bottom of the sidebar shows only the header and user name. Budge does not itself open the remaining panel.

## User ID display and copy

- Click on the bottom of the sidebar to open the menu with the top account information when login: left image, first line user name and subsequent hologram, second line "ID: {id} and independent copy icon buttons immediately following; Then you can use the old menus of partitioning lines, themes, etc. At the bottom, no separate copy ID menu entries are kept. The food package re-uses the status of interest and bayge, without a valid package, without showing, without adding a request or status. The menu menu meal identification uses a light border, a transparent background colour and general word weights; Two rows of account area without extra space, with a 6px upper and lower inner margin.
- id usage `text-ui-sm` Font number and secondary text colour, both in Chinese and English ID: {id}, no tag background; id text clicks do not trigger copy, only the next icon buttons are copied, which supports mouse, touch screen and keyboard activation, and the suspension hint "Click copy user ID". Copy buttons are by default transparent, displaying the background colour only when the focus is visible on the hover or keyboard, and keeping the original click area. Long user name and ID single line omitted, and the copy value is always full ID.
- Headers, usernames and IDs are reused for footer `user`, no additional account number data requested or durable ID requested. Hide the entire account number at the head and its separation line when it is not login; ID is empty only for ID rows.
- Copy Reuse Browser Clipboard API, consistent with the existing UI copy operation: Click the copy button to write to the clipboard to hint "User ID copied" after success; Do not use or write to fail by hinting " copy failed, try again" and do not miss the success.
- Chinese and English, desktops and mobile phones PixCode Light and PixCode Dark has consistent behaviour.
- Receiving and inspection: Only icon button copying, clicking ID does not copy, package with user name, complete ID copying, long ID cut-off but complete copying, keyboard activation, unlogged/ empty ID hiding, clipboard rejection and failure to use tips.
- Browser candidate: `packages/ui/test/browser/manual-review/pending/sidebar-user-id.test.mjs`(real fouter component, account number and platform data used fixture; This post is part of our special coverage Global Voices 2011.

## Achieved position

- Account area components: `packages/ui/src/WorkspaceSidebarFooter.tsx`
- Settings Sidebar mounted: `packages/ui/src/SettingsPage.tsx`
- The entrance to the bomb window is passed through: `packages/ui/src/Root.tsx`
- Usage display: `packages/ui/src/WorkspaceSidebarFooterUsageSummary.tsx`
