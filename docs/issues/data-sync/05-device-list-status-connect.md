# 05: Complete state of equipment list and connection

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** The list of devices on the Data Synchronization Page covers all synchronized devices known to the machine. Unconnected devices show grey spots, "unconnected" and "connected" buttons. Devices that need to be installed, upgraded, identified or entered are also shown as "unconnected + connections". Click Connect to open the Connection Wizard. The device line displays "Conngiting..." during connection; When the connection is successful, go back to the data sync page, and the button becomes "Sync"; The failure is back to the "connection". Displays the red dots, the "Last Sync failed" and the "Retry" of the outline style when the device is online but last failed or partially failed, clicking on the HotSync window. Show empty state and "connect to remote device" buttons when no device is available, and open the existing connection wizard. No equipment has been installed, and no equipment has been decommissioned for all connections.

**Blocked by:** [04: Tracer: Data Synchronization Pages and Skills Transfer](04-data-sync-page-skill-push.md)

## Acceptance criteria

- [x] Device line status points, text files, buttons are done strictly by applying the device status table of spec: online success, never synchronized online, online sync failure, connection in progress, offline / connection failure/ pending.
- [x] To be processed (to be installed / to be upgraded / to be identified / missing document) is shown as grey spot, "unconnected" and "connected". Installation, upgrade, identification and proof entry are processed by the Connect Wizard, and the data sync pages are not separately processed.
- [x] Connect opens an existing connection wizard, executes a device level connection, does not open the project, does not create the project, and does not add a connection link.
- [x] Connect Wizard `returnTarget` Add `data-sync`.(a) To import it when it is open from the data sync page; When you connect successfully, you return to the DataSync page without jumping to the Remote Device page.
- [x] Connection status is taken only from Source Server management snapshot and not to save the connection status on the page; Can not delete folder:%s: No such folder
- [x] The last sync failed only from the device sync status of 04. `partial` and `failed` Shows as failed.
- [x] The empty "Connect remote device" opens the Connection Wizard in the device management mode and it is not possible to use the device to access the connection wizard. `returnTarget` Same thing. `data-sync`; Returns the data sync page after success, and the new device appears in the list.
- [x] Device Filter: Show only `installState` is installed and at least one is not decommissioned (`lifecycleState` No, it's not. `retired`(i) Connexion Profile equipment; dev-only The Server Company does not show.
- [x] Transfer method and target address from Connection Profile; When a device is multiple, follow `getRemoteDevicePresentationInput` the selection rules.
- [x] Full English and Chinese; All status points are recognized under the underlying theme.
- [x] The test is completed and the code is changed.

## Verification

- Seam 2: Injected into different management snapshots and equipment synchronization, asserting 5 devices lines, display of pending devices, availability of buttons, empty status and filtering rules (uninstalled, Profile all decommissioned, dev-only Direct company; Connect and Empty Status buttons to `returnTarget: 'data-sync'` Opens the connection wizard.
- Seam 3 (in-house Docker remote runner): Offline / Restoring operation to get the device offline (container restart backend unchanged); When restored, "connect" at the Data Synchronization Page Point, connected in the Connection Wizard, claiming that back to the Data Synchronization Page, the device line became "synchronous" and eventually opened the bullet window.
