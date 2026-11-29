# Workspace recovery entry after a device comes online

The legacy sidebar device-group header and connect-and-chat UI have been replaced by the [flat project navigation](../remote/project-first-remote-navigation-spec.md). A recovery with a directory entry returns to the original project; after a successful manual connection without a directory, the user picks a directory. When credentials, installation, or an upgrade are needed, control hands off to the single wizard while preserving the original intent. Presentation depends only on the [unified five states](remote-device-connection-ux-spec.md); the legacy four states and the pending-to-offline rule are no longer maintained.

## C3 device-online recovery gate

The effective rules for this item are now centralized in [Renderer reattach](../remote/desktop-remote-session-renderer-reattach.md): on Host cold start, silent-connection candidates are chosen by each device's `lastOnlineAt` within the last 7 days; after a device comes online, the Renderer reattaches all open, disconnected, stable-identity projects under that Source in the current window, without filtering again by workspace age or previous connected state. Same-cycle deduplication, terminal close, active disconnect, and late-result boundaries are all maintained by that specification.

The historical RDUX-12/13/14 are the original device-group-header regression numbers and are not equivalent to later UX implementation tickets with the same numbers; the original records are retained, and legacy connect-and-chat assertions must not replace current navigation acceptance. For the original root-cause logs, change list, and test records:

```bash
git show a17a875588b8d66c2bee49236292e174df651363:docs/architecture/remote-device-sidebar-device-level-connect-spec.md
```

This change only consolidates documentation; it does not change the Host gate, data formats, or desktop continuous / mobile replayable semantics.
