# live-config-watch

For complete specifications, see `docs/mcp-async-tool-catalog-cache.md` "Configuration" and `docs/skills-live-catalog.md` "Listening Scope".

Intent: Open sessions follow disk configuration changes, and the number of listeners has nothing to do with the number of plug-ins and skills. The MCP configuration source and Skill real-time directory share this set, and each only writes the loader.

Invariants:

- The loader reads in full each time, and registers the files it reads or relies on (missing ones are also registered) and directories that only look at direct subdirectories; it commits only when the results are adopted.
- The anchor point is the nearest existing directory. If it is missing, it will only search upward within the boundary; depth 0 does not monitor outside the boundary.
- File events only invalidate entries, reread serially after 300 ms tail debounce; read again after the newly bound watcher is ready. No polling, no timeout required to determine status. The only exception is the monitoring establishment: a binding (stating anchor points one by one and waiting for the watcher to be ready/error reporting) shares a total deadline of 1 second (`WATCH_BIND_TIMEOUT_MS`). The anchor point that times out is to break the circuit, stop listening and record a warn; the configuration content is still determined by full disk reading.
- If the watcher with the same anchor point and the same identity (`dev:ino`, overlay file, directory list) fails twice, it will stop monitoring and record a warn; errors before and after being ready are counted. Only file events received by a watcher that has experienced a disk read submission will clear the count. Try again after identity change or entry reconstruction. Stopping monitoring does not affect flush: it will still be reread in full.
- Binding timeout circuit break: the same anchor point is stat only once in a binding, and multiple targets that share it reuse the same result; the anchor point whose stat times out stops monitoring with the timeout mark, and subsequent bindings will no longer stat it; the anchor point whose watcher is not ready before the deadline or reports an error stops monitoring according to the current identity; the anchor point that has not been processed in this round after the deadline: the anchor point that is already monitoring retains the original watcher, and the next round stat is as usual, and the rest are directly disconnected. If the circuit is broken, rebinding will not be scheduled and it will not be cleared. The status will follow the entry. Try again after the entry is rebuilt.
- Callers with the same key in the same process share one entry; flush first when reusing; close the watcher when the last view is released.
- The plug-in list only monitors submission points (installation records, bundled shards, configuration files) and inline plug-in files. The cache and official plug-in directories are read-only and not monitored.
