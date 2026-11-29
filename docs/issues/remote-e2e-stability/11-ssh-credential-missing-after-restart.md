# SSH Saved connection missing after cold restart

Status: done

## Current evidence

- Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test build; Batch `r3-server-20261011104332183-3a0c00`,`boundary` 90.1 seconds after failure.
- Enter real from the new connection on the settings page SSH Wizard, enter the code for this container, finish the package and create the project A/B. The first continuous operation indicates that the second project is not duplicated after the closure. `remoteBoundaryOnboardingVersion=2`.
- Restart help with the existing security to fully exit and reuse the old process userData. The original item can be restored from the snapshot after restart, and the directory is selected from the device portal 'no available ' SSH Password or private key certificate, please return configuration to add.
- Reservations HOME There's still one source, one Connection Profile, still password critical, but... `credentials.json` - It's zero. Setup, Item and Onboarding Status Retain, Not All HOME Reset.
- Run logs are recorded once before the first directory operation after restart `credential.delete`. Follow-up check and read-only probe confirm the workspace historical projection overwhelming the path of the Profile certificate. See the following section.

## Genesis.

Batch `r3-server-20261011105317614-4a6780` Same case record: Before restart passwordRefs=1, presentRefs=1; There's still after failure. passwordRefs= 1, but presentRefs=0. Therefore, it was not initially unsaved and the loss occurred during the resumption period.

Keep the remote history in the settings with the root status()`remote:ssh:...`), its target quotes `connection-profile:*:password`. Restore to canonical `remote:server:*` \_Other Organiser

```text
Old route history references Profile secret
  → buildRemoteWorkspaceSessionMutation changes projection to server identity
  → The new snapshot correctly removes the credential ref that the Renderer does not own.
  → Difference cleanup adds old Profile ref to credentialKeysToDelete
  → Renderer calls credential.delete, leaving a dangling reference to the formal Profile
```

For Current Real `buildRemoteWorkspaceSessionMutation` Read-only probe for synthesis input: the old entry is `remote:ssh:127.0.0.1:2222:dev:/work`, password ref `connection-profile:fixture-profile:password` The new identity is the same as the target of the server idity. Back `deletesProfileOwnedCredential=true`, `saveCount=0`,`entryCount=1`. The probe didn't call for long. API Nor has the supporting documentation been modified.

Current `preservesRollbackCredential` Only protect old `remote-workspace:remote:*` key; Profile owner's key is not protected. The certificate service itself used document-locked reading and rewrite, and no evidence of old cache coverage within the process was found. The restoration should restore sole ownership of the source file, rather than supplementing the password in the case.

## Intended and impact

Officially saved SSH The connection should be re-enabled after normal cold re-entry. The current need to enter a password again to block the directory selection once it is restarted also prevents the second half of the boundary description " restart without repetition " from continuing to verify.

List of evidence:`packages/desktop/.e2e-artifacts/r3-server-20261011104332183-3a0c00-boundary/`, including `boundary-ack.json`,`test-results.ndjson` and video and desktop logs; Failed HOME Saved by runner. Tests have added credential before and after restarts, citing existential read-only diagnostics, without recording passwords or key text.

The current round does not modify the business code and does not conceal the failure by filling in the supporting evidence, automatically retrying or deleting the recovery assertion.

with operational baselines, test patches 07 `project-order` The connection was also blocked after the cold start. A read-only probe in operation confirms that both lines are offline and 1 is retained in the settings SSH passwordCredentialKey, but the key does not exist in the actual certificate (passwordRefs=1, presentRefs=0). This is not a drag step failure; The sorting assertion after disconnect/upline has not yet arrived. The evidence comes from a batch. `r3-server-20261011125749338-152f05`, does not consider this case as sorted back through.

Same amount `recov` The old source cold start-up phase has been successful; Then Main Log First Record `credential.delete OK`, Project Connecting Manual in about 4 seconds `Connection Profile requires interactive credentials`. The failure of the second half of this example is therefore based on direct evidence and is not classified as "more than seven days without recovery".

## 2026-10-12 Causes of repair and return

Restoring Start `bc61ed5cc95264464937121788277bd40714566b` The operational boundaries are consistent with the above-mentioned version of the incident. `remoteWorkspaceHistory` The clean-up collector used the word "key" as the word "key" in history; This harmonization will only be collected `remote-workspace:` It's on its own. The passwords and private key passwords for Profile are continued to be managed by Source Directory, and they are not removed from any reference, volume tailoring or visible history removal that has been successfully projected. No new retesting, rewriting of passwords, copying of certificates or modification of the time series for restoration of connections; Legacy retreats to protect and history to clean up the reservation on its own.

Retrieval of pre-refilling real modules: successful rekey, volume cutting, visible removal of three failed before repair, all returned the intent of the Profile password and private key password deletion; Failed to resume cross-check through. After the document has been repaired, 28 items were adopted, together with 41 items of Source Directory, and 69 items were adopted. Existing E2E Add pre- and post-restart references to existivity Hard assertion still requires real readout of directories after restart to succeed without recording key or password text.

(b) Repair to prevent subsequent error or omission; The documents that had been deleted from the old version could not be restored in a vacuum and still needed to be preserved through the existing authentication portal. Rollback only involves historical clean-up, helper, and rollback will re-expose the risk of error and omission.

### Validation results and remaining obstructions

Status of implementation: implemented; Verified status: Partially verified, associated cold start-up return failed and not automatically submitted.

- Type check, Lint (207 with warnings, 0 error), architecture (0 integration), format change and diff check passed; bondy's canonical fixture check passed.
- 397 VITEST files and 4 Node test files for affected tests. The Vital Batch 4465 passes and 1 entry inventory list checks more than 30 seconds; The same code-directed rerun file 11 passes (1.47 seconds) without changing time or expectations. Node script 34 adopted; 41 other passes. Don't write the first batch as green.
- Remote Batch `r3-server-20261012003650390-d1994e`: 6 fully implemented, **1 PASS / 5 FAIL**. Business product re-constructed, entered as the starting point commit plus this unsubmitted patch; Full source list SHA-256: `86911f42edffb5a382f780bb6b469367606753e8cfcda3ec34fb920b7cf97724`.

| Example       | Result             | This round of evidence.                                                                                                                                               |
| ------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| recov         | PASS 176.5 seconds | 8 days ago the cold link recovery and subsequent manual connection was completed and no longer hampered by lack of supporting documentation                           |
| boundary      | FAIL 326.6 seconds | The password reference/real presence before and at the end of the restart is 1/1; Waiting for A workspace to resume failed, following the statement of non-attendance |
| mixed         | FAIL 404.6 seconds | The password for running the probe is still 1/1; Cold startup only A, not completed B                                                                                 |
| coldreconnect | FAIL 242.3 seconds | Waiting for the ace after cold startup identity/session Depression failed, activity still B                                                                           |
| project-order | FAIL 234.4 seconds | The password for running the probe is still 1/1; The original project has failed to resume and the subsequent sequence has asserted that it did not arrive            |
| rdux14        | FAIL 220.0 seconds | The password for running the probe is still 1/1; Unset Expired A First Restore failed, not based on which 7-day filters exist                                         |

Remaining failure continues[Workspace rehabilitation issues 15](15-cold-start-open-workspace-siblings.md), cannot be covered by continuing writing passwords or adding a new retry. This round does not modify the chain of restoration, nor does it claim that all 29 historical failures have been resolved. The evidence on this plane is in `packages/desktop/.e2e-artifacts/issue11-20261012/`:`summary.json`, `case-evidence.json` With the 25th of the quarantine probe output. The queue is over and the test containers and queue locks have been recovered.

## 2026-10-12 Final validation completed

Question 15 Due to review finding that the old cold start-up claim is in conflict with the new version F5, amended acceptance and acceptance, approval `r3-server-20261012012923737-60d156` It's... boundary/mixed/coldreconnect/project-order/rdux14 All PASS; There are no additional changes to the business logic. before, after and at the end of a restart, a password quote, a physical presence, a real directory after a restart is read successfully; Before, recov was built under the same operation. PASS. The new certificate return and the source Directory test passed, the affected test passed with the required code check, and the application and validation of this item was completed. Previous section 1 PASS / 5 FAIL It is the historical result of the amendment of the outdated acceptance and is no longer a remaining impediment to this item.
