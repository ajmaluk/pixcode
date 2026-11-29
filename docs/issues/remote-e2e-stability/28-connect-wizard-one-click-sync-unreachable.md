# Connection Wizard 'One-Key Sync 'entry is not available in the current process

Status: needs-triage

DataSync [14](../data-sync/14-route-legacy-sync-entries.md) Change the connection wizard 's "Sync with one key" down to open the data sync bullet window. This was achieved when the project entrance, the set entrance and the input frame entry were entered into the equipment management or the project editor after the connection had been completed, without entering the catalogue step, so normal processes could not reach the button. The entrance is so far only single. `remoteConnectionDialogContentLayout.test.ts` Overwrite, no. E2E.

Pending:

- Delete the entry; or
- Lets a connection process re-enter the directory step and adds E2E.

This entry is maintained during the current period (data synchronisation MR) and is consistent with the other 5 entry points.
