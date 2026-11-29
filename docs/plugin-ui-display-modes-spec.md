# MCP UI Registered Display Modes and Open Card

`availableDisplayModes` is the display capability declared by a page during the MCP Apps handshake. The host shows only modes supported by both sides. A tool row's `preferredDisplayMode: fullscreen` specifies sidebar display: as long as the page supports fullscreen, the conversation always shows an open card and does not render inline; closing the sidebar does not return to inline either. Older pages that do not declare capabilities follow the same rule. If a page supports only inline, inline is still used according to the registered capability.

| Page declaration        | Entry in conversation                          | Sidebar                                             |
| ----------------------- | ---------------------------------------------- | --------------------------------------------------- |
| Not declared            | Keeps inline / fullscreen                      | Can open                                            |
| `inline`                | Inline page, no sidebar button                 | Does not auto-open; does not accept switch requests |
| `fullscreen`            | Plugin open card, no inline page or pin button | Opens when the card button is clicked               |
| `inline, fullscreen`    | Keeps the inline page                          | Can open; returns to inline after closing           |
| Empty set or only `pip` | Ordinary tool record                           | Does not provide unsupported entries                |

The undeclared and dual-mode behavior in the table applies to tool rows that do not specify fullscreen; after fullscreen is specified, those two categories also provide only a sidebar entry. `showInline` or manual pinning cannot override that choice. The surface sidebar reads the display choice from the last successful result in the existing feed; failed or incomplete calls do not change it.

A page declaration can only be learned after the handshake. Therefore, the first launch uses an existing inert background surface to complete the handshake; before capabilities are known, the guest is not shown and the fullscreen auto-open preference is not consumed. It starts after the resource result arrives; initialization errors can still be retried. Undeclared modes remain compatible with older pages.

```text
Successful tool result -> unique page owner starts in background -> initialized / capabilities
                                         ├─ inline available -> inline anchor
                                         └─ fullscreen available -> card button / first preference -> sidebar anchor
fullscreen registration or tool row specifies fullscreen -> close sidebar -> open card; same guest stays alive
Remount historical tool row -> read same owner; consumed auto-open is not executed again
```

Display constraints are also used for guest anchor selection, switchable modes in hostContext, and page requests. A page registered only for fullscreen stays fullscreen when it requests inline and does not close the sidebar; a page registered only for inline stays inline when it requests fullscreen. Page capabilities belong to the existing page owner and are not stored as another copy in React. Identity, generation, tool-result routing, and the continuous/replayable boundary keep their existing ownership.

Hiding inline, closing the sidebar, and switching conversations only change the display anchor; they do not call reload / suspend / destroy, create a new WebView, or reread resources or repeat the handshake. The same guest is retained in the background, and plugin in-memory state and asynchronous execution continue; reopening the sidebar reuses that instance. Regression tests also assert that guest ID, startup count, resource read count, internal React state, and background execution remain unchanged.

The open card uses the existing PluginIcon: the plugin icon on the left; the plugin name and "Open in sidebar / Already open in sidebar" in the middle; and a sidebar icon and "Open" button on the right. The name and icon reuse the session catalog projection; when missing, the plugin short name and a generic plugin icon are shown. File names, page counts, or progress are not inferred from arbitrary tool parameters. Closing the sidebar, returning to the conversation, and expanding history do not restore inline for fullscreen-only pages. Long names are truncated while action buttons remain; semantic tokens, light/dark themes, and Chinese/English text are used.

Web, mobile, and remote workspaces continue to use ordinary tool records when MCP guests are unsupported and do not add sandbox capabilities.

Verification: extend the real Electron timeline `mcp-apps-host-e2e.mjs --rows-only` to cover hiding before handshake, fullscreen-only manual open/close/request inline/remount/new call, inline-only rejection of fullscreen, undeclared and dual-mode compatibility, and failure and cancellation gates. Targeted unit tests cover mode intersection, side-effect-free requests, and session icon projection; `--managed-only` regresses Web/remote fallback and page retention. The controlled Electron evidence here does not represent Windows/Linux or real mobile-device verification.
