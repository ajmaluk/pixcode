# 11: Hook Classification

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Users can push User-class hooks to a remote end in the data synchronised bullet window and see a line in the overview.

- Each hook is defined as a line display of events, matcher and complete commands that give the user a clear idea of what will be executed at a remote end.
- Only the selected definition is combined into the remote configuration, while other hooks and other configurations already exist at the remote end remain unchanged.
- The remote hook switch will only be opened and not shut down.

**Blocked by:** [01: config.json Writing for Strengthening](01-harden-user-config-writers.md),[09: Sub-Intelligence Classification and New Synchronization Channel](09-subagent-category-sync-channel.md)

```text
Alignment key = event + matcher + type + command (process type plus args, command type plus shell)
Content hash = normalized result of the remaining fields (timeout, async, status copy, transparent transmission field); enabled does not participate
Only difference is enabled → synchronized; create a new source with enabled, overwrite and retain the target enabled
The command has been changed → treated as a new item
```

## Acceptance criteria

- [x] Achieves the hooks case in the new synchronous channel 09.
- [x] Read user level only `config.json` Medium `hooks`;`~/.agents/settings.json`,`~/.claude/settings.json`. Read-only sources are not listed.
- [x] (a) Alignment of key and content Hashi is calculated according to the above rules; Key is the same and the content is not the same, showing 'different 's content'.
- [x] For each article defined `enabled` (a) Be processed in accordance with the general rules of active status: do not participate in the content of Hashi; Bring the source when you're new. `enabled`; Replace the rest of the field with the source while overriding, and keep the target end `enabled`.
- [x] Only merge to write `events[event]` with the same grouping as the mass; Other hooks, other matger groups and other configuration fields remain as they are. Reverts 01-enhanced rigorous reading and atom writing, without moving the settings page save interface.
- [x] Root `enabled`: The target is only opened when the source is open, and the target is never changed from open to closed.
- [x] (a) A full command is shown in the line description; Do not display warning boxes by draft.
- [x] Do not synchronize the working area trust records.
- [x] It's all in Chinese and English.
- [x] The test is completed and the code is changed.

## Verification

- Seam 1: Merge, retain other fields, root level by matger group `enabled` It's only on, it's changed and it's new. It's only missing. `enabled` Finds as synchronized and overwhelms the back end `enabled` No change, read-only sources are not listed, and a corrupt configuration is refused to write.
- Seam 3: Push a PostTooluse hook to assert the merger results in the remote configuration and confirm that the remote hook is still present.

## Comments

- 2026-10-16 Known limits (in thousands of United States dollars)decisions.md Article 22: Root level `enabled` The remote master switch will be opened only if there is a writing entry in this delivery; All definitions are consistent and cannot be opened through the bullet window. Written spec "Forther Notes. Known Limits" without adding UI.
