# 01 — Re-enable and open after the UI page has been disabled and cancelled and is still in error

Status: needs-triage

## phenomena

1. Opens the UI panel in the session, then turns off the label. The page is left behind by the window level owner, still running.
2. Disables this plugin in plugin management (both User and current projects).
3. Re-enable the plugin and open the same panel from the market or plugin management.

Panel Display MCP App conformity is no longer available and "try again" buttons, and sandboxes do not shake hands. The user point "tried again" will be restored.

```mermaid
sequenceDiagram
  participant UI as panel page (renderer)
  participant Agent
  UI->>UI: Close the tag and the page remains in the registry (running)
  Note over Agent: Disable plug-in → plug-in reload, MCP connection failure
  Agent->>UI: pluginUi.instanceClosed
  UI->>UI: onInstanceClosed → suspend + closeInstance, phase=error
  Note over UI,Agent: Re-enable the plugin
  UI->>UI: Open the same surface key, usePluginUiHost reads the same error page
  UI->>UI: ensure() returns directly when encountering phase=error without rebuilding
```

## Evidence

- Agent:`apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/mcp-ui/protocol.ts` It's... `onMcpAppConnectionInvalidated` Close instance and send `PluginUiInstanceClosed`.
- UI:`packages/ui/src/plugin-ui/adapters/pluginUiManagedPage.ts` It's... `onInstanceClosed` Set Page As `error`, the page is still in registry; `ensure()` Yes, I did. `phase === "error"` Go straight back.`usePluginUiHost` Take this page back with the same surface key.
- Run-time PLM-UI-001 Remote Run `desktop-e2e-20261113093800335-p61934-02894b31e50a6f53`, temporary deposition log deleted:
  - 17:39:12: The page is still running after closing the tab.
  - 17:39:16: After the project is disabled `closeInstance`.
  - 17:39:32: The first frame when reopened is: `lease:true, rows:6, presentation:true, phase:"error"` 60 seconds later. `preparing`.
- Run through after narrow 15d `desktop-e2e-20261113100430717-p85049-e23b805eae0cb952`,15d screenshot also shows 'MCP App conformity is no longer available and "Reload".

## Impact

When a plugin is disabled for the user, a connection error is observed when the panel is opened, and a "try again" must be done manually. does not affect configuration writing, or cold start-up opening.

## Direction of disposal (undetermined)

You need to determine the attribution of the page after the example is withdrawn. There are two directions:

- Removes the page from registry when undoing, and next time you open it.
- Keeps the wrong page, but automatically rebuilds when the user reopens the panel.

Update the UI life cycle spec, change it and PLM-UI-001 The 15d restore the sandbox handshake claim.

## Source

2026-11-13 Refurbish the market switch field of the plugin (`fix/plugin-market-toggle-user-scope`, add PLM-UI-001 15d Steps expose the problem. A baseline is available and not introduced by the branch. The 15d of the branch only asserted that User wrote and panel tags were open, not until the sandbox shook hands.
