# Set the unlocated item "Show in Sidebar"

Status: done

## 2026-11: Acceptance and inspection scope adjustment

The requirement for the current confirmation is to exit the settings page and return to the original task area without the requirement that the sidebar be automatically expanded, scrolled or accurately focused. Use the example to check the exit of the settings page and the restoration of the original remote working area, while still retaining the device editing, Spope, removal confirmation and disconnect check. Product specification synchronized.[Equipment set-up contract](../../architecture/remote-device-connection-ux-spec.md#menus-and-collapsing). The operational evidence of the behavior of the previous focus below is retained as a block item to be corrected.

## Revert and run-time evidence

`conversation-session-remote-settings-safeguards.test.ts` In reality. SSH Enter the device settings after connecting, edit the device information, go through the Chinese, Chinese, deep and shallow themes and narrow windows, and then click " Show in the sidebar ". The old expectation was to return to the main interface and focus on the remote project; The actual sidebar is still folded and the focus is on `body`, the project did not get a focus.

2026-11-10 Recapitulated twice: `local-docker-20261110103911-959e83` and `local-docker-20261110104055-4e31e0`. Second time. `failed-sidebar-focus.json` Old record `[data-remote-project-identity]` Number of nodes 0, current `[data-project-workspace-identity]` Node exists, identity matches are not focused. `failed-sidebar-focus.png` Also confirm that the sidebar is folded. The follow-up removal confirmation and disconnect check has not yet been implemented.

## Reasons identified and scope of rehabilitation

Old `SettingsPage` It's... `onShowInSidebar` Find Removed `data-remote-project-identity` and... `ProjectNode` Now provided `data-project-workspace-identity`. No target points were reached by the recall, so subsequent scrolls and focuss were not implemented. The folded sidebar left by the narrow window check was also not extended to the return workspace.

Delete invalid under current contract DOM Query and its `requestAnimationFrame` Rewind, retain exit settings and workspace activation. No more sidebars to expand, scroll or focus. This one's not. SSH Dependence is missing.

```text
Old process: Exit settings → Activate workspace → Query the old project DOM in the next frame → No nodes, no positioning performed
Current process: Exit settings → Activate workspace (the sidebar expanded state does not participate in this process)
```

Formal usage of acceptances `conversation-session/remote/configuration/conversation-session-remote-settings-safeguards.test.ts`, the validation settings page exits, the original remote working area is interactive and continues to be edited, scop, removed confirmations and disconnected checks.

## 2026-11 Revision certification

When the old position is removed and the current source code is recreated, it is strictly segregated. `local-docker-20261111025816-4dcd49` And default playback `local-docker-20261111030225-87d4b8` Both 2/2 passed, no skipping, no retry. Cover the return to the workspace and subsequent removal confirmation, disconnect; The inspection of the Chinese and English languages, the underlying themes and the narrow desktop layout continues to pass. Operating Environments macOS Electron Connection Independent Linux SSH Container, not added Windows/Linux Desktop running evidence. Device management settings are shown only in Disktop, Web and mobile by `isSettingsSectionAvailable` Excluded.
