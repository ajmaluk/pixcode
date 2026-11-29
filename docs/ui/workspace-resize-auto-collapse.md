# Workspace Resize Auto Collapse

## Background

Workspace The main interface consists of the left sidesidebar, chat conversion, bottom term and right side pane. When users shrink the desktop window, review is the core area that was squeezed first, and therefore automatically closes the policy to `ResizablePanel(id="conversation")` The actual width is judged.

## Policy

- Only responding to a user trigger `window.resize` Non-enabled conversation itself `ResizeObserver`, to avoid being locked back by strategy when the user manually opens the panel.
- Read the actual width of the conversation panel after each window resize, not directly used `window.innerWidth`.
- When right side pane opened and conversion width is less than `480px` , automatically close the side pane.
- When left sidebar opened and conversion is less than `360px` , automatically close the sidebar.
- (b) Auto-recycling only triggers when it becomes narrower; Window zooming does not automatically restore, and the user opens it manually through an existing button or shortcut.
- The side pane automatically closes only hidden containers and does not close tabs to avoid loss of panel contents such as browsers, Git, preview etc.

## Compatible borders

- The desktop and Web desktop end are reused to listen to the same conversion panel.
- The cell phone is currently using independent overlay / mobile shell, without relying on the desktop column policy.
- The strategy remains unchanged. PixCode Session / task realtime stream, not relevant `desktop-continuous` and `web-remote-replayable` The transmission boundary.
