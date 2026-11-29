# Hang back to available remote sessions after directory permissions have been withdrawn

Status: done

## Projected

Desktop SSH The guide's "single directory lapses" requires that only the item fails when the directory does not exist, becomes a file or the current account has no access to it, and suggests that the directory is not available; Equipment and other projects could still be restored. Do not automatically recreate directories or remove history.

## Current evidence

- Operational baseline:`a13999a28927f629d0c64080a5096cf8b4f23bae` Server Build, Independent Linux SSH Objective.
- case:`conversation-session-ssh-remote-directory-resilience.test.ts`,`R3_DIRECTORY_FAILURE_CASE=denied`.
- Batch:`r3-server-20261009170002590-cabde7`, Mission `directory-denied`.
- Step: Open with device A/B/C, save the truth A/B Dialogue; Cut back to B, active disconnect; Replace A with A `000`; Reconnect B.
- Results: B/C Restored, A's `remoteSessionId` Still not empty and does not keep a disconnect status as 'dirs not available'. The original assertion failed when it was verified that A was not available and did not relax the assertion.
- Static basis: `prepareRemoteWorkspaceIdentity` Call remote only `FileService.stat` And check the type of directory. Linux does not prove that the current account number can go through or read its contents successfully against the directory itself, so the check does not cover the case where the leaf directory is revoked.

## Operational identity review (2026-10-10)

- Batch `r3-server-20261009221305938-a3e800`, Mission `directory-denied`.
- `directory-resilience.json` Records SSH User UID For 1000, Core `/proc/<pid>/status` Real / effective / saved / filessystem UID 1000 each; Not root running.
- The same. SSH User to Aces `test -r` / `test -x` Yes. `INACCESSIBLE`,`ls` Yes. `READ_DENIED`.
- After reconnecting B, A's `remoteSessionId` It remains empty, and the same behaviour is observed in the second run-off of independent targets. B maintains the active path, A is not isolated in an unusable directory. The actual refusal to hang back with the session excludes errors caused by the test account privileges in the same case description.

## Pending items for the original regression wheel

Business repairs require checking the accessibility of directories and restoring door-to-door connections, not just catalogues themselves `stat` Successfully recognized available. This mandate does not modify operations. The failure assertion remains as it is and can be followed by the same independent failure case review.

This round is only recorded as required and the business logic is not changed. Recovering permissions has been completed by case finally; All failures occurred in the case of the independent target.

## Root rehabilitation (2026-10-10)

Evidence of a return to the original instalment is retained in the preceding paragraphs. Repair based on `5516284630ccff3552f37466266de270af661188`, the relevant business code for this version is the same as the original test baseline.

Host's `prepareRemoteWorkspaceIdentity` Change to an existing remote `FileService.readdir` Read `Table of contents/.`. Catalogue metadata are readable and not representative of the contents of the directory; End `/.` Also require that the destination directory be read-only. `0400` empty directories are normal `readdir(Table of contents)` Let go. The identity was tied to a successful check and the path checked did not change the identity of the original project. The error continues to be mapped to the original directory without error and only fails the project; Do Not Add RPC, does not require updates, does not require directories to be written.

Return to cover real `000`,`0400`,`0100` Manual/automated recovery under permission, isolation from other items of equipment, retry after restoration of permission, and readable and extensive but unwritten `0500` Table of contents.(b) The claim of restoration of 6 rights before the restoration failed; Retrieved Single Orientation Measure 32 Passed with Real File RPC And protection of late outcomes after cancellation.

Final validation:

- `pnpm test:unit:affected --base 5516284630ccff3552f37466266de270af661188`: 405 Vitast files, 4911 examples and 28 Node audits were adopted.
- Root type checks, E2E Type check, Lint, structure check, fixture check and change file format check passed; lint keeps 81 already-made warnings.
- macOS Electron Independent Linux SSH packagings,`R3_DIRECTORY_FAILURE_CASE=denied`: `desktop-e2e-20261010-directory-fix-denied-serial` 1/1 Adopted. Not root UID 1000 actually unreadable/peripheral A; A keeps and session is empty, B/C Get a new session; The directory is not available as a hint, re-trying in situ after restoration of permission, renewal of the original mission and sentry retention are all approved. `directory-resilience.json`, screenshot, run logs and source/build summary saved at this run-off `.e2e-artifacts` Down.
- Previous Round `desktop-e2e-20261010-directory-fix-denied` While in parallel with the impact-singing, the package is waiting for Server ready time, but has not yet entered access failure; Logs also record this machine `ps` Start timed out. Keep proof of failure and use the same repair construction, new HOME and new SSH Targets are reruned and the first wheel is not recorded as adopted or deleted.
- The first round of construction is recorded as `fresh-stable`; Rerun alone follows the construction, as originally recorded `unverified-reused-build`. Two additional rounds of summary of 5286 products have been cross-checked and the source code summary of the first round of access module is consistent with the current restoration documentation; Verify result saved as runback `source-reuse-verification.json`, the original build state is not rewritten.

Full Round E2E Only rerun the failed permission variant; Delete/transform file from original complete E2E Recording and current round of authentic file systems/RPC Single control. No original Windows, mobile phone replay whole links or Linux desktop hosts have been re-certified; No manual correction or CI access done.
