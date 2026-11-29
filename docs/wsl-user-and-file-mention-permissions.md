# WSL User and File Mention Permissions

## Background

A WSL remote workspace starts the remote host and agent through `wsl.exe`. WSL does not require SSH password authentication, but each command still runs under some Linux user identity. By default, PixCode uses that distro's default user.

The file mention `@` menu recursively builds a candidate list from the workspace root. Linux directory listing requires directory read/execute permissions; when a subdirectory was created by root or another user and is unreadable by the current user, `readdir` returns `EACCES` / `EPERM`.

## Design

- WSL connections support an optional `user` field. An empty value means continuing to use the distro default user; filling in `root` starts the WSL host / agent / terminal chain as root.
- Empty `user` is the old-version-compatible default-user semantics; it cannot generate a new workspace identity or make historical WSL connections take a brand-new deployment path because of the added user selection.
- WSL `user` participates in remote workspace identity, avoiding the default user and root user sharing sessions, caches, queues, or persistence keys when connecting to the same path.
- When WSL `user` is non-empty, only displayable ordinary strings are allowed: reject control characters, colons, slashes, and backslashes, and limit length, avoiding invalid usernames failing only at the connection stage and avoiding pollution of identity and log labels.
- Development-state remote assets `mock-cdn` is only an offline cache; when the current version cache does not exist, it must fall back to CDN/cache, avoiding WSL reconnects to old addresses being misjudged as connection failures because of missing local packages.
- The connection UI shows a warning for the root user, indicating that files created later may belong to root. This warning does not block connection.
- When the file mention index encounters a single unreadable or vanished directory, it skips that directory and continues showing the remaining accessible files. An unreadable directory should not make the entire `@` menu fail.
- Remote workspace prompt attachments are first uploaded from the host side to the remote user's private directory `~/.pixcode/tmp/prompt-attachments/<trace>/<random>/...`, then host paths in the prompt are rewritten to remote paths. Before upload, the directory is chmodded to `700`; after upload, files are chmodded to `600`, avoiding long-text pastes, images, or local cache attachments landing in public `/tmp` and being read by other users on the same machine.
- The current version does not automatically delete remote prompt attachment directories at task end: these files are under the current remote user's `~/.pixcode/tmp`, making them convenient to continue reading during retries/recovery within the same session. If automatic cleanup is introduced later, it must bind to task/session lifecycle and delete only this trace's random private directory, recording only a warn on failure.

## Non-Goals

- Do not automatically sudo or silently elevate privileges in the `@` menu.
- Do not add a password field for WSL user; `wsl.exe --user` requires the target Linux user to already exist and itself does not consume a password.
- Do not change the realtime boundary between desktop `desktop-continuous` and mobile `/remote` `web-remote-replayable`.
- Do not automatically clean up historical attachment directories already written to `/tmp/pixcode-prompt-attachments` in this fix; old directories need manual handling by the user or a later migration script.

## Verification Points

- WSL default-user connections still do not carry `--user`.
- WSL custom-user connections carry `--user <user>`.
- WSL root connections can establish an independent workspace identity.
- Invalid WSL usernames (such as containing `/`, `:`, control characters, or overlong) are rejected at the UI and schema layers.
- The `@` file index does not interrupt when encountering `EACCES` / `EPERM` / `ENOENT` subdirectories.
- Before remote prompt attachment upload, a remote private directory is created and tightened to `700`; after upload, files are tightened to `600`, and the remote path contains an unpredictable random segment.
