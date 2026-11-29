# data-sync

Settings → Data and Statistics → Data synchronization page and its synchronization pop-up window (`docs/remote/data-sync.md`). Only shown on desktop.

- source = native base services; target = device's source-settings attachment (`useSourceSettingsServices`), does not open the workspace tab, does not create a new Host, connection or Agent.
- `domain/compare.ts`: Compare pure functions (hash request, row status, sort, tri-state, batch, device result summary). When batching, the sub-skills follow the top selected parent (`parentKey` chain) and are put into the same batch, with the parent first.
- `app/categories.ts`: Category adapter registry. New category = service implementation `IDataSyncCategoryService` + registration in `DATA_SYNC_CATEGORIES` + copywriting `remoteSync.category.<id>`.
- `app/useDataSyncDialog.ts`: The only owner of the pop-up window status (select, load, push, generation).
- Model providers (read-only, not `IDataSyncCategoryService`): `domain/providers.ts` (Personal Layer provider row, API Key mask, status display state) + `app/useDataSyncProviders.ts` (native `providerSettingsService.getView()` and `providerProvisioningStatusService` lane status/retry) + `ui/DataSyncProvidersPanel.tsx`. Checkboxes and "Push All" are not involved; the only data source for recent results is the Main coordinator's lane.
- `domain/marketplacePlugins.ts` + `app/marketplacePluginSync.ts`: The marketplace plugin arranges the add/install of the plugin management service into the `IDataSyncCategoryService` shape (export is on the source side, import is on the target side), and is combined with the inline plug-in into the "plug-in" category. Both ends read the User scope with their respective Host's home (`systemService.info`) + `configScope: "user"`.

- `ui/DataSyncEntry.tsx` + `domain/entry.ts`: The old synchronization entrances (connection wizard, header, sidebar item menu, skills/MCP/plug-in settings page) open pop-up windows in a unified manner. `resolveDataSyncEntrySourceServerId` resolves the device from the tab's workspace identity (SSH/WSL/Docker; old format returns null), `useDataSyncDeviceOnline` gets the online status of the management snapshot, `useDataSyncEntry().open({ sourceServerId, category, workspace? })` opens the pop-up window and writes the device synchronization status. Only available if the platform provides `requestSourceSettingsAttachment` (desktop).
- `ui/DataSyncDialogProvider.tsx`: hung under the window root, holding the only pop-up window request and minimized state. Send the open command to all portals; restore the same instance when there is a pop-up window. Uninstalling the page does not uninstall the push. The result version (`useDataSyncResultVersion`) is incremented after the device result is written, which is the only signal for a page refresh after the push ends.
- `ui/DataSyncDialogContainer.tsx`: window-level pop-up container (apply for attachment, collect tab); device results are recorded by window-level Provider; version invalidation signal is released after placement, and the data synchronization page and the settings page of `useDataSyncEntry({ onPushFinished })` are re-read according to version changes, regardless of which entrance the pop-up window is opened from.

Invariants:

- The pop-up window binds a connection of the device (generation = `online && targetServices`). During generation change, the push in progress is marked as failed and written to the device synchronization status. Late results are discarded according to the push session identity; reload after re-online.
- It is forbidden to close the pop-up window during push, and there is no global cancellation. The marketplace plug-in can be "stopped" during remote add / install: the pop-up window injects `DataSyncPushControl` through `getService(target, control)`, stops issuing `cancelPluginOperation` and causes the item to fail with "stopped", without affecting other items and push sessions.
- Minimize and only unload the modal content, retaining `DataSyncDialog` and its two status hooks; the status bar in the lower right corner can be restored and will not automatically expand after completion. Generation, push session, classification and check do not change with the display status. Web/mobile entrance is not open; no persistence or background services are added.
- Push is serialized by category; `onPushFinished` is called once after each push (single category or push all), and the device row only reads the last result from the device synchronization status.
- `afterPush` only refreshes the running state and does not belong to the push session: after the classification import is completed, it enters the serial queue in the pop-up window and is executed in the push order. Failure is only recorded in the log. Neither push end nor `onPushFinished` nor the next push wait for it.
- Push will never delete unique remote entries; the yellow "Difference" item is not checked by default, and users can manually check it to overwrite it.

```text
open → list×2 → contentHashes (items at both ends) → compare → check
     → export → checkWriteAccess(15s) → import(createOnly|overwrite, expectedTargetHash)
     → Classification results → Relist (only recalculate the hash of the affected items); afterPush refreshes into the serial queue (no waiting)
     → Push ends → onPushFinished(success|partial|failed)
offline → generation+1 → classification in push failed → disable operation; online → reload
```
