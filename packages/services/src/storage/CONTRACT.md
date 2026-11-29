# storage module contract

The server side of the settings page "Data and Statistics → Storage Management": scan the local `.pixcode` data root, aggregate by category, and clean by category. spec see `docs/settings-storage-management.md`.

Invariants that types and tests cannot express:

- There is at most one running job at the same time; `startScan` implicitly cancels the old job, and `cancelScan(jobId)` is no-op for non-current jobs.
- same job Internal progress snapshot `bytes` only increase but not decrease;`status` can only start from `scanning` arrive `complete | cancelled | failed`.
- `clean` only deletes paths that the catalog explicitly matches and passes `cleanPlan` verification; the protected whitelist will not be deleted in any category; failures will be recorded in `failures` path by path, and no overall exception will be thrown.
- `entries` are only aggregated to the next level of the rule hit path, and there is an upper limit on the number; the snapshot size has nothing to do with the total number of files.
- The data root comes from the injected `RootsResolverPort` (desktop passes `homedir()` and `getDataBaseDir()`). Environment variables and setting files are not read in the module.
- Only the desktop side; does not enter the task realtime link, and does not distinguish between `desktop-continuous` / `web-remote-replayable`.

- `preinstalled-tools` belongs to the independent `preinstalledTools` category, with cleanability of none; its deletion only belongs to the preinstalled tool process.
