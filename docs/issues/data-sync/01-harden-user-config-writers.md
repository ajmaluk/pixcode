# 01: config.json Writing for Strengthening

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Users when setting page changes to command enabler, hook or skill enabler, and migration wizard import MCP and plugin directories if `config.json` Damaged, failed and sent a clear reminder that the file will not be written back as an empty configuration and washed away MCP, and other configurations. When the document is normal, only the field under your responsibility is changed and the atomic replacement is replaced by the latest reading before writing. Sets the existing saving behaviour and results of the page to remain unchanged. This is the path on which all subsequent synchronized ticket overwrites are written.

**Blocked by:** None (can start immediately).

## Acceptance criteria

- [x] Commands, hooks, skills are written to user level `config.json` , the file exists but JSON Invalid return error with the byte of the file unchanged; Sets the page to follow the existing failure feedback.
- [x] Migration import (%1)`packages/services/src/settings-sync/settingsSyncService.ts`, Write MCP and `plugins.dirs` It's the same thing. `updateJsonObjectFile`: return error and byte no change when the file is damaged; Reread it before writing, changing only its own fields, replacing atoms.
- [x] normal creation of a file when it does not exist; Writes files normally when they are empty.
- [x] Read the latest on the disk before writing; Final document, other fields for which the author is responsible (MCP, plugins, other classifications) remain as they are.
- [x] Writing atom replacement with temporary files; Writing failed without leaving a half-stop file.
- [x] No new cross-process locks, no more retrying or time-lapseing.
- [x] The restoration office used a Chinese note to indicate the root cause (the failure to read was considered an empty object, resulting in the document as a whole being covered) and the manner in which it was repaired.
- [x] The test is completed and the code is changed.

## Verification

- Temporary service level single-scale measurements HOME(a) Damaged files are refused writing and bytes are unchanged; Three places are written and other fields are kept separately; Writes the last two fields of the two categories in turn.
- Service level monometry: damage to migration import `config.json` , which is rejected and bytes the same; Keeps other fields while the document is normal.
- Command, hook, skill setting page and migration wizard with existing single measurements E2E Pass.

## Comments

- 2026-10-16 Supplementary repairs (Preparation)decisions.md Article 16: Migration import `settingsSyncService` Write `config.json`(MCP `mcp.servers` Plugin `plugins.dirs` I'm going to use it. `updateJsonObjectFile` User and project levels `config.json` This is the path. The item was marked as unsuccessful in the event of file damage and bytes were unchanged; Delete this input plugin directory when plugin registration fails, and avoid retrying and retrying. targetExists.
