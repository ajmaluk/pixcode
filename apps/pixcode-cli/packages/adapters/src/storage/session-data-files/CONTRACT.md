# cli-session-data-files

CLI adapter for locating, measuring, and deleting data files by session and directory under the storage root, for use by `v4/storage/sessionData/*`. For specifications, see `docs/superpowers/specs/2026-10-24-project-management.md` "Completely Deleting Data".

Invariants:

- Session file location: `cli/{artifacts,exec,agents,sessions}/<sid>` and `cli/{debug,rollout}/model-io-<sid>.jsonl`. The session ID only accepts `[A-Za-z0-9_-]`, the rest are rejected (`session-data.invalid-session-id`), and the ID cannot be used to escape from the storage root.
- The memory directory is located by the caller-injected `memoryRoot` (same function as CLI memory parsing), and its parent directory is deleted; the parent directory must be a direct subdirectory of `memories/projects`, otherwise it is rejected (`session-data.memory-outside-storage`).
- Use lstat for measurement, which only counts ordinary files and does not follow symbolic links; if the path does not exist, press 0. remove first measures and then deletes, and returns the size before deletion, so repeated deletion is idempotent.
