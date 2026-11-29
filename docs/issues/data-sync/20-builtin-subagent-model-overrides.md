# 20: Model overlays for the transfer of built-in smarts

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** Users are embedded on this setup page `general-purpose` / `Explore` After the model was selected, the remote device was still using its own. `agents-state.json` The choice of this machine is not pushed through. In the "sub-intelligence" classification of the data synchronized bullet window, the enclosed built-in intelligence is listed as an entry, placed in the same list as the user sub-intelligence, following the existing line status, ticking and push-off process.

**Blocked by:** [09: Sub-Intelligence Classification and New Synchronization Channel](09-subagent-category-sync-channel.md)

## Decision (2026-11-02, confirmation with user)

1. Do only built-in intelligence. Plugin smart body model overlays are not synchronized.
2. Do not check if there's a match at the remote end Provider, model and reasoning slots, with the user sub-intelligence frontmatter `model` Same.
3. This machine does not list the rows and does not remove remote overlays when inheriting the default (sending never delete entries unique to the remote end).
4. Far `agents-state.json` This time, the two writers (set the page sub-intelligence service, sync import) do not stop and are recorded as known limitations.
5. Do not group, inline with user sub-intelligence. The Difference line shows the current model at the far end.

## Acceptance criteria

- [x] This machine is covered and not at the far end: the act is "send" and the default check is made; It says that the behavior is "incorporated, model... reasoned...."
- [x] The two ends are different: the act is "discrepancies" and the default is not ticked; This post is part of our special coverage Global Voices 2011.
- [x] Both ends cover the same "sync" and cannot be ticked. This machine inherits the default: do not list.
- [x] Send only to the far end. `builtInModelSelectionOverrides` , the selected item, `disabledAgentIds`, plugin overwrite, unknown fields remain as they are.
- [x] This machine is cleared and reloaded: the line disappears and the remote cover remains unchanged.
- [x] List Loaded Post-Face Overwrite modified: Send Back `conflict`, don't write.
- [x] The case was completed in Russian, China and Japan.

## Verification

- E2E: DSYNC-09-03 / 09-04(`conversation-session-remote-data-sync-subagent-push.test.ts`) overwhelms the state of the line, conflicts, damage to the status file and field retention; DSYNC-09-05(`conversation-session-remote-data-sync-builtin-subagent-runtime.test.ts`) Override the uploading remote already has a model for the next round of AskExplore. Docker remote runner.

## Comments

- 2026-11-02 Validation: macOS(Apple Silicon) Docker remote runnerlinux/arm64 Packaging, remote package reconstructed)DSYNC-09-01/02/03 Pass. Work. `packages/desktop/.e2e-artifacts/local-docker-20261102081334-c79be1`.
- 2026-11-02 Full certification of: DSYNC-09-01~05 through; Source Cutback `8ac9fccc501` 09-03/04/05 Failed. Returns: p0 synchronised with 12 data remotely pass; scope-by-device(DSYNC-15)HEAD The failure of the first two of the 12 " Opening the remote sub-intelligence editing form" at 15-01, followed by 10 adoptions, the baseline 3 adoptions, and the absence of a failed sample with a diagnostic log, the cause of the failure remains undetermined; r3-subagent R3A-TASK-06 Yes. HEAD It has nothing to do with the fact that the baseline has failed (the "no details entry for the cold-started atomic session"), and it has nothing to do with the promissory note. Light / Dark / Chinese / English screenshot check passed.
- Observation (not processed): Existing `migrateSubagentStateFile` Yes. `builtInModelSelectionOverrides` Key Order with Explore, general-purpose The entire status document is rewritten when the inconsistency is not in place (the content remains unchanged).
