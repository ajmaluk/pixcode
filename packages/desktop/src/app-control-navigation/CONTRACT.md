#App explicit session navigation bridge

The Desktop Transport Adapter for SCT03 implements Host AppControlNavigationPort. AppControlService is responsible for project authorization and target resolution; this module only associates requests, trusted windows, renderer generation, cancellation and receipts, and does not hold session facts or accepted queues.

Host sends the request via the existing parentPort, and Main resolves a unique window from the current BrowserWindow registry by explicit uiTarget; the trusted Host→window binding is used by default. Explicit targets that do not exist do not fall back to the current window, and the receipt sender is bound by the real IPC connection. Renderer registers the ability after the original task navigation hook has been mounted. Unloading, reloading (main frame navigation submission), renderer process exit, window closing or Host exit will invalidate in-transit requests; navigation intercepted by the navigation guard is not submitted, and the registration will not be invalidated. The unregistered UI immediately returns unavailable. The phone does not register this IPC capability and does not receive desktop navigation.

```text
AppControlService → Host bridge → Main window bridge → platform → original navigation owner
                         ↑             ↑                         ↓
                   scope / abort generation guard ← actual navigation submission acknowledgment
```

Sending an event does not mean opened. Only real navigation receipts that match the request and the current generation can be returned to opened; the Host re-verifies the trusted connection when closing. To cancel sending an undo event for the same request, the renderer must recheck the signal on an asynchronous boundary. All pending associations are removed upon completion or teardown, with no retries, persistent caching, or business timeout inference.

## SCT07 read-only source parsing

As per [App Control Specification 3.1](../../../../docs/architecture/pixcode-app-control-design.md#31-Cross-project read-only discovery fix 2026-10-23), the Host entry injects a read-only resolver into `createLocalServices.resolveAppControlDiscoverySource`. Project entry filtering and text/write operation authorization are still responsible for the service layer; this module only parses existing online sources and proves the connection generation of this read.

- Read `windowRemoteConnectionRegistry.getOnlineSource` first; when there is no online registration source, match the hostId according to the existing manager status, and then call `getOnlineConnection`. No manager is initialized, no connection is made, no agent is started, no identity binding or `resolveWorkspace` is called.
- Only the current Server is allowed to explicitly declare `virtualProjects: true`. Even if the registered source is compatible with `IProjectService`, it cannot replace the capability declaration; if it is not supported, an error with `code: source_unsupported` will be thrown. Offline, no project agents, or generational lapses are handled by source unavailability.
- `projects` only exposes the `readTree` contract, uses the original project proxy directly, and retains the source hostId and workspaceIdentity of projects and tasks. Identities must not be overridden via `bindRemoteProjectIdentities`.
- The registered handle may not change when reconnecting. When parsing, capture handle, services and `physicalOwner()`; `assertCurrent` rechecks the three and online capabilities. The manager fallback captures `ManagedSourceServerConnection` and re-verifies that the current objects are strictly equal. The caller calls `assertCurrent` after an asynchronous read, rejecting late results from disconnections or substitutions.

```text
Already have an online registration source ─ priority ─┐
There is already a manager online connection ──┴→ Capture generation → Original readTree → assertCurrent → Discovery results
                                                        └→ Disconnection/Replacement: Reject
```

This parser has no cache, persistent state, retries, or navigation events; desktop and mobile continue to use the original session tool result channel.
