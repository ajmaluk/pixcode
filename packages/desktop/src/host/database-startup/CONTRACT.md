# Host database startup

Host Worker is the only executor of app library startup preparation. The host updates the startup status after validating progress/done/failed frames; input only carries the database path.

First read the old settings, then call the startup entry migration and maintenance index of project-storage. After completion, send done. If it fails, the structured errors and the submitted migration facts will be retained. All exit paths close the MessagePort. This order prevents empty settings from being accounted for first and then being unable to restore the old project seed.

The build product is still host/tasksStorageWorker.js, and cancellation, timeout, and process generation are still the responsibility of the host's original manager; historical SQL, checksums, or attachments are not changed.
