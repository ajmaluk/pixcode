# 02: Cellular end is off-limits to synchronous channels.

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Cell phone remote access to host shared attachment, unable to call skills, MCP, the synchronized method of the plugin synchronous channel. The end of the cell phone was not synchronized, but now the import method is RPC The layer is still free, and UI's hiding is not enough to stop writing. The settings page and remote sync of the desktop end are not affected.

**Blocked by:** None (can start immediately).

## Acceptance criteria

- [x] Cell phone. `web-remote-replayable` Attachment. RPC The white list no longer contains skills, plugins, synchronous channels; Use the existing timeout error of the unexposed channel when calling.
- [x] MCP Synchronization channel maintained on the white list of cell phones, release by method: release only `loadMcpFromUserDirectory`,`saveMcpToUserDirectory`,`listWorkspaceMcpServerStatuses`(cell phone) MCP Sets the page in use; Other methods (including subsequent additions) return `feature_disabled`.
- [x] Desktop `desktop-continuous` The entire method of accessing these three corridors is still normal.
- [x] The White List Policy Service explains the reason in Chinese: the mobile phone does not synchronize UI, and hiding on the UI level is not enough to prevent writing; MCP Channels are configured, so they are released.
- [x] Do not change the stream, snapshot, queue and identity boundaries of the cell phone.
- [x] Synchronize the white list if the runtime boundary or remote control document contains the white list (only after checking) `docs/remote/data-sync.md` The white list is described.
- [x] The test is completed and the code is changed.

## Verification

- Host Single Measure (continue existing attachment) RPC White List Test: Cell phone call skills, plug-in channels are denied, and mobile phone calls are denied. MCP Synchronization Method Return `feature_disabled`, three configuration methods are available; Desktop attachment is all available.
- The mobile phone is remotely controlled by the existing regression order.
