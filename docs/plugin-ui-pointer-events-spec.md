# Plugin Page Carrier Click-Through Fix

## Cause and Rule

After a handshake timeout, the webview has been removed, but the sidebar carrier container still retains its overlay area and `pointer-events: auto`; the empty container blocks the host reload button.

The shared page carrier is responsible only for positioning and always uses `pointer-events: none`; the webview inside it explicitly uses `pointer-events: auto`. No new lifecycle state, timer, or error branch is added.

```text
With webview: mouse -> webview -> plugin content
Without webview: mouse passes through empty container -> host reload button
```

MCP Apps and Gen UI share this carrier, so inline, sidebar, and popover previews all follow the same click rule. Existing anchor migration, instance cleanup, handshake time limits, and reload flow remain unchanged.

## Display Boundary for Keep-Alive Sidebar

Plugin pages are mounted in an independent floating layer under body and cannot inherit host sidebar opacity, clipping, or ancestor page hidden state. Locking width when collapsed and retaining DOM when switching tabs make the anchor still connected and sized; geometric intersection alone cannot determine whether it should display.

The sole source of display state is the host: workspace visible, chat main view, sidebar expanded, and current tab must all hold simultaneously. `WorkspaceShellLayout` projects page visibility, `AnimatedSidePanePanel` merges the current tab, and it is passed along `PluginUiSidePane` -> model -> view -> card. The card synchronously unbinds hidden anchors in a layout effect, without waiting for animation or observer callbacks, and does not delete tabs or instance owners.

```text
Workspace visible ∧ chat page ∧ sidebar expanded ∧ current tab -> bind display anchor
Any condition off -> synchronously unbind -> inert background surface -> same guest keeps running
Conditions restored -> rebind -> same guest and in-memory edit state display again
```

The non-zero-size background surface after hiding follows the [background execution contract](plugin-ui-background-execution.md); it does not pause or recycle MCP pages because of hiding and does not require plugins to report private state. Redisplay does not repeat the handshake.

## Verification

- In real Electron, use a test page that fails to start to trigger a 15-second handshake timeout; after waiting for webview removal, click the host reload button with the mouse; it triggers only one callback and rebuilds one runtime instance.
- For normal pages, host hit testing must land on the webview; confirm plugin buttons and input boxes are operable through Chromium mouse and keyboard events.
- After switching inline, sidebar, and popover previews, interaction remains possible with the same guest retained.
- In real Electron, use the mouse to collapse the sidebar, switch tabs, leave the chat page, and switch workspaces. Retain real card DOM and assert that the background surface is not hit-testable, is inert, and the page is no longer visible; two-frame work still completes, edit state and guest identity are retained, recovery is interactive, and no new registration is added. Cover light/dark themes.
- An initially hidden sidebar does not bind anchors; page hidden state for both desktop and mobile shells is passed to the sidebar. Web/remote capability fallback continues to be verified.
- Do not use DOM `.click()` as a substitute for mouse hit testing. The faulty page is a controlled fixture and does not represent that the original user plugin's startup problem is also fixed.
- No layout, theme, copy, or platform capability changes; Web/mobile/remote unsupported fallback remains as-is, and continuous/replayable message semantics are not modified. Runtime evidence is based on the actual execution platform.

Regression entries: `node packages/desktop/scripts/mcp-apps-host-e2e.mjs --managed-only` (timeout reload and lifecycle) and `--storage-only` (real guest interaction in inline, sidebar, and preview).
