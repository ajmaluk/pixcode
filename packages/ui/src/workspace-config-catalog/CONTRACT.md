# Configure directory table

The project service has roots, Catalog read-only projects and remote entries that remain, deduplication by workspace identity/path, and does not infer catalog members from the tab or old settings collection. Tasks are not read, projects/Agents/connections are not created, and the root configurability of the tab is not opened.

Verify Host membership and portal ID before and after the request, and discard late remote results after deletion/re-addition. The UI only holds the read results and loading status; the state:projects notification triggers rereading. A read failure does not inherit the configuration target of another Host.

`useConfigWorkspaceTargets` returns `{ targets, loaded }`; loaded only belongs to the current services. Before the directory is returned, empty targets cannot be regarded as the project has been deleted and the navigation intention is discarded; the return decision is made based on the current result after successful or failed completion.

Desktop remote configuration reuses an existing Source settings attachment; it is only requested when the remote is selected and has no logical attachment. The phone continues to use the trusted shared-host workspace attachment and cannot use it to request Source settings or start a standalone host. Configuration hooks are separate from conversation hooks, which do not have access to configuration-specific service collections.

The module relies on the existing UI tab type, workspace hooks, configuration attachment store and logger; these are adaptation entries and do not add new directory fact sources.
