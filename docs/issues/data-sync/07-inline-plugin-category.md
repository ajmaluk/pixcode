# 07: Inline Plugin Classification

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Add "plug-in" classification and corresponding overview line to the Data Synchronization Window, with a promissory note first covering the inline plugin, the machine `plugins.dirs` in which you register a list of plugins.

- Press `name@inline` Alignment, comparison Plugin Manifest version and catalogue content.
- New: Write to Remote `~/.pixcode/plugins` and register to the far end `plugins.dirs`.
- Update: Atom replacement plugin directory, keep remote `data/`, enabled status and options.
- Backwards, skills, commands, MCP , and the plugin management list is updated immediately.

**Blocked by:** [04: Tracer: Data Synchronization Pages and Skills Transfer](04-data-sync-page-skill-push.md)

## Acceptance criteria

- [x] Plugin Synchronization Service Extension by Unified Shape, inline plugin `list` Back pluginId, Plugin Manifest version, light signatures, enabler status, and whether or not to synchronize and cause.
- [x] Alignment Key As `name@inline`(translation of lowercase); The directory name only indicates the location and is not used as a basis for alignment.
- [x] Exclude during Export `data/`. Save it for updates, change names and keep backups; Target end. `data/`, the active status and options remain unchanged.
- [x] Far `plugins.dirs` Plugin with the same name in it if pointed to a remote end `~/.pixcode/plugins` A directory other than that (e.g., checkout under development), which cannot be updated and for which reason.
- [x] Options for creating new security subsets only synchronized: configured, non-sensitive, non-file / directory type, type matching remote schema; Enables the status to be processed according to the common rules.
- [x] When the plugin directory contains a soft chain or exceeds the 50MB limit, the item is shown as unsync, and the reason is stated.
- [x] Writing to Remote `plugins.dirs` . Backscroll a directory already written when you fail.
- [x] Post-repeated using the current refreshing logic: refreshing skills, slash companies, MCP, and send a plugin management notice.
- [x] It's all in Chinese and English.
- [x] The test is completed and the code is changed.

## Verification

- Seam 1: Update when version is newer, content is not visible at the same time, updates `data/` / Enable status / options to keep, external directory not renewable, soft chain and limit, and roll back when writing failed.
- Seam 2: The row status of the plugin classification, the changes in the version display and the reasons why it cannot be synchronized.
- Seam 3: Push an inline plugin to assert the plugin directory and `plugins.dirs`; Change this version of the machine and then forward it to the end of the line. `data/` No change.
