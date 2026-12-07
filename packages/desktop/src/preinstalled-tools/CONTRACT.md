# Native pre-installed tool process

- Main only reads and assembles the catalog, manages the utilityProcess life cycle and message forwarding, and does not save the tool status.
- Host calculates fixed `bin/` based on publishing identity and injects AVAILABLE, does not receive catalog, and does not wait for preparation.
- `process.ts` verifies initialization and commands; `coordinator.ts` has global automatic preinstallation settings, owner table and unique serial preparation queue.
- `installation.ts` has one owner per tool, which owns the record, status and preparation/deletion ownership of the tool. The directory is located at `tools/<toolId>/`.

```text
Command {type, toolId} → coordinator → owner[toolId] accept/join existing operations
                                 └→ Serial queue → Installation transaction → Installation record atomic release → Derived entry
owner full projection → coordinator {autoInstallEnabled, tools[]} → Main → preload → UI
```

- The tool entry is revoked by each owner during initialization. After success, the old version is cleaned up and the valid record entry is rebuilt; if it fails, the directory is retained and marked as entryOutOfSync. The coordinator only cleans up unowned files, and then reclaims directories that have been moved out of the catalog; no entries are retained if there are no valid records. When the manifest is unavailable (`tools` is null) the coordinator has no owner and does not clean up unowned files or recycle directories.
- The catalog sequence determines both the status/card and the automatic preparation sequence. There are 15 built-in resources for five tools, selected by the platform on which the resource is declared; platforms with no resources provided have no targets. The default download base address is `https://cdn-zcode.z.ai/zcode/preinstalled-tools` (the legacy asset CDN; the `pixcode.uthakkan.in` site domain does not host the archives), and override variables still support ordered candidates.
- The queue only runs one installation transaction, and the next one is not run until the cleanup is completed. `queued` is displayed when queuing; repeated requests to join the same flight.
- Canceling a queued item only removes the item; canceling an active item only aborts the item. Turning off automatic preinstallation does not cancel the queue.
- To delete, first accept the ownership of this tool and wait for the preparation of the tool to be accepted; withdraw the entry, check the occupancy, delete the record, and delete all versions. The entrance is restored when it is occupied or cannot be confirmed.
- Set multiplexing settings service write queue, push only after success; do not maintain optimistic acceptance status. Command receipts must not overwrite UI snapshots.
- Each time you prepare to create a new network policy snapshot and connection pool, candidates share this snapshot and try again to read proxy/noProxy/CA next time. Each candidate is downloaded from zero, checksum > interrupted > network; ENOSPC always takes precedence.
- Streaming tar.gz decompression rejects out-of-bound paths/links and unsupported entries, preserving execution permissions and legitimate links. Only required files in catalog are checked; archived identity files are moved to package checking.
- The installation transaction is first moved to the final version directory, then press entries to generate a private check entry, and merge stdout/stderr to verify all runtimeChecks. Check that the temporary directory is not exposed to the public bin. POSIX checks run in separate process groups and end the entire group on timeout or cancellation; Windows only ends the shim. The check directory is cleaned only after stdio is closed.
- Optional rewrite After checking the necessary files and before moving into the final directory, execute:`staging → text/Binary prefix rewriting → Only re-sign the rewritten ones Mach-O → final directory run check → Atomic release`. Original binary Place zero padding in NUL At the end of the string, keep the path suffix and total number of bytes; press UTF-8 Bytes determine that the path is too long and report it unsupported. of each file IO Same as re-signing flight cancellation signal.
- Installation record atomic rename is the only publishing point. There is no await between the final cancellation check and the release of admission; the admission has been released and settled first. Post-release cleanup failures do not revoke valid records.
- The progress of the old flight does not cover the new operation; the retryable status will be pushed after cleaning and ownership are released.
- Initialization directory/setting failures remain in the worker as retryable failures and do not form a restart loop. The worker reports that it unexpectedly exits after initialized and then repulses, clears staging and checks records, but does not automatically download; exiting before initialized is regarded as a startup failure and will not be repulsed, and the query and command end with an error.

- 04: Each owner derives installed from a valid installation record; target changes are only queued to prepare new resources, and the entry continues to point to the old version before atomic release. Only when the app is actually started will the tools for recycling non-recorded versions and moving out of the catalog be checked based on occupancy; when the worker is restarted, only the entry will be rebuilt and staging will be cleaned up.

- Each tool uses a switch and the coordinator saves the disabled ID list serially; the owner's release, deletion and switch share the entry write queue, and downloads do not occupy this queue. If the setting fails to be saved, the entry or push switch value will not be changed.

- The saved set of disabled IDs is the only fact for the switch, the owner snapshot reads it directly and does not cache the second copy of agentEnabled. Initialization, release, switch, and retry share a single tool alignment function, and set/clear independent entryOutOfSync; records or settings will not be rolled back on failure. sync-entries does not download or change settings, and will abort immediately if deletion of the exit entry fails.
- binary-dir-prefix is ​​explicitly selected by the recipe on a file-by-file basis; the installer invokes the shared-byte-only algorithm, filling the directory prefix slot with / and maintaining the suffix offset. It shares overlong logs, unsupported errors and rewritten Mach-O transactions with the original binary, and does not branch by tool identity.
