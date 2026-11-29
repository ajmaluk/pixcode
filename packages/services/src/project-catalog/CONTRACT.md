# Optional project directory

The project and the local entry are still written exclusively by the original Host service. This module assembles a candidate set through two read-only ports, which is shared by the configuration directory and execution definition; it does not own cache, tab, connection or task.

Verify membershipId and entry ID before and after reading the entry. Late returns that are offline, removed, or re-added after removal cannot be added to the results; remote read failures will not be treated as local projects. When there is no remote directory port, only the current owner is read. Empty roots are reserved for prepareSession initialization on commit; soft-deleted items do not provide new candidates.

The selection ID uses the complete 2-tuple of Host and project ID, projects cannot be merged by cwd. This ID does not participate in the workspace identity, execution path, or database key. Directory results do not change the attachment and owner semantics of desktop continuous / mobile replayable.
