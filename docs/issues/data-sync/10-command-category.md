# 10: Order classification

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Users can push their User class custom commands to a remote end in the data synchronisation window and see a line in the overview.

- The source of this aircraft is `~/.pixcode/commands` and `~/.agents/commands`, when the two are combined, the same name `.pixcode` Priority. Uniquely write results to remote ends `~/.pixcode/commands`.
- Commands aligned by relative path (e.g., `/git/commit`) The sub-director structure remains the same as in the original document.
- (a) The order to ban the machine remains disabled after being pushed to a remote end; Keeps a remote enabler while updating an existing command.
- Remotely Same Command is located in `~/.agents/commands` , the item cannot be synchronized and the reasons are explained.

**Blocked by:** [01: config.json Writing for Strengthening](01-harden-user-config-writers.md),[09: Sub-Intelligence Classification and New Synchronization Channel](09-subagent-category-sync-channel.md)

## Acceptance criteria

- [x] Achieves commands classory in the new simultaneous channel 09.
- [x] Source `~/.pixcode/commands` and `~/.agents/commands` Merged (regressive scanning, skipping) `.` to start with the entry. Merge rules and CLI Run-time consistency: on the same name `.pixcode` Priority. The list of the target end is merged according to the same rule.
- [x] All commands are integrated into the remote `~/.pixcode/commands`.
- [x] ♪ To get it off ♪ `.md` , the relative path after which is `/git/commit`; Copy the byte of the document as it is, without saving the interface through the form.
- [x] Enables the overlaying to be based on absolute file paths: New entry conversion target end paths and source status; Updates the target end state of the entry. Writing `config.json` Use 01 to reinforce the writing path.
- [x] Remotely Same Command is located in `~/.agents/commands` , the general rule for the coverage is marked as not synchronized and the reason is stated. Other orders are not affected and this classification is not completely disabled.
- [x] Push back and refresh the slash commands.
- [x] It's all in Chinese and English.
- [x] The test is completed and the code is changed.

## Verification

- Seam 1: Merger of nested directories commands, two source directories and `.pixcode` Prefer, enable overwrite conversion (with Windows source to) POSIX Targets, update target status, remote end of name item in `.agents` only this item is disabled.
- Seam 3: Send a disabled command from a subdirectorial and a command from `~/.agents/commands` Commands, far away. `~/.pixcode/commands` Claim file and disabled status.
