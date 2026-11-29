# Desktop settings and cold startup after changes in data directories failed

Status: done

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, patch 09. Batch `r3-server-20261011150809016-2aeaba` It's... `desktopauthority` Failed in 203.1 seconds.

When a remote project is activated, the hardware acceleration, browser certificate policy and the in-house data directory are changed by setting a real page and are restarted as soon as you are saved. Checked before restart: desktop fields write only to the machine, and the source archive is checked back-to-back; The source desktop field is not contaminated, this machine canary has been copied to the new data directory. `settings-authority.json` Save the successful facts of these stages.

The new Main does not enter the main interface, but shows " Unable to complete startup preparation / Data preparation process unexpectedly exits or connects interrupted". Database Launch Attempt `6bae681b-502c-4a44-9231-634811d33575` After 2692ms `status=failed, errorCode=transport_closed` End; Post log log after `Storage preparation failed: transport_closed`. Portable space still exceeds 128 GB.

```text
Remote project activation → Desktop settings and data directory saving, canary copy successful
  → Exit the old process normally → Start the new Main/Host
  → Data preparation Worker connection is closed → Start failure page
```

This is not a default item waiting for error: this round is waiting only for the operator main interface, and the failure page continues to be displayed. The only reason for placing Worker out is not yet available, nor can it be assumed that only one of the data catalogues or hardware accelerations will result from this combination of scenes. The current business code has not been changed; The final assertion to read the new configuration after restarting has not arrived.

Evidence: above batches `desktopauthority` It's... `settings-authority.json`, failed video and Desktop log.

## 2026-10-12 Continued positioning (unmodified business delivery)

Putting an accident in a stack `host/index.js:2:458` Compare to the same version that has not been rebuilt, test bookle, position `prepareSessionStorage` the Worker exit branch. So the exit is **CLI Worker**, no. `prepareHostStorage` task index library; External `transport_closed` Could not close temporary folder:%s The branch only received. storagePrepared, normally exit without prior error; Failure to receive completed frames or unusual exits can cause the current error. The current code should be emptyed directly. The history log does not save original CLI Error with exit code.

Read only the accident log and call the real build entrance to the same business version in the quarantine temporary directory: Task Index Worker uses a copy of the old directory database that was maintained, and the default directory and custom directory returns doe, exit 0; CLI The session library Worker returns both directory layouts using Node and Electron Node runtime, respectively, in the visible temporary database path storagePrepared, exit 0, stderr is empty. These probes do not repeat the complete setup to save and cold startup, nor do they use the new directory database that has been cleaned up by the old example, so they can only narrow down the check and not exclude database status, physical environment or other start-up input problems when copying.

Next effective check: retain a store path after the new directory database copy has been reconciled before the original group scene is restarted, collect CLI Worker's stderr, exit code and final control frame, which are then compared with the individual data catalogue changes. Hardware acceleration, certification policy and data reproduction were not identified as the sole root causes; This round does not change these realizations.

## 2026-10-12 Worker Testimony and Confirmed Causes

This round is diagnostic only and does not modify the start-up of business. Batch `r3-server-20261012012923737-60d156` It's... `desktopauthority` 205.4 Seconds after failure; Business build is the same as issue 11. Specialized testing `storage-worker-diagnostics.mjs` Pass. E2E Preload bystand Worker, without replacing storage access, frame control, exit code or resumption process; Stderr reserves a maximum of 64 KiB, only 0600 files of this article.

| Time                               | Exit Code | stderr                                                                     | Last control frame      |
| ---------------------------------- | --------- | -------------------------------------------------------------------------- | ----------------------- |
| Before changing the data directory | 0         | Empty                                                                      | startup/storagePrepared |
| Save & & Cold After Rebooting      | 1         | `--cwd path is not accessible: <new-data-root>/.pixcode/workspace/default` | None                    |

Check the file system when the failed page still exists: new data root and `.pixcode` exists, but... `.pixcode/workspace` and `default` No subdirectories exist. This is the lack of a start-up catalogue, not the observed database damage or hardware acceleration failure.

```text
The remote project is lastActiveWorkspace + new data root
  → copyDataDirectory only copies .pixcode/v2
  → resolveStartupWindowBootstrap remote activity branch returns {}, the local default cwd is not created
  → Main still sets default under the new root as agentSpawnFallbackCwd
  → Host has no local warmup targets, select this cwd to prepare the session library
  → CLI --cwd verification failed, exit 1, storagePath has not been sent yet
  → Host discards stderr, presenting as transport_closed
```

Liability boundary: `packages/desktop/src/main/startupWorkspace.ts:resolveStartupWindowBootstrap` and `index.ts` It's... `agentSpawnFallbackCwd` Handover, not guaranteed for storage. app-owned cwd exists. `resolvePixCodeAgentSpawnCwd` Keep the original path when the request and the backup directory are not available. CLI The refusal is in line with the road access contract.

Counter-argument and Mint Probe:

- Current real Bootstream + cwd resource input remote active activity selection, new default directory, returns Bootstream=, cwdCreated=false, cwdExists=false; No original source code reworded.
- The same version is real. CLI Bundle, Electron Node runtime, same. argv/Environment/separation database: exit = 1, stderr co-in situ, frames =[] where cwd does not exist; Only after creating this directory exit=0, stderr is empty and received storagePrepared. No hardware acceleration/certificate configurations, database modifications or additional retests were switched.
- The test monitor itself uses real worker authentication: original exit=23 remains unchanged, stderr and last frame is fully preserved.

Determination: Problem established, cause confirmed, repair_ready=true; The original to the end has been reproduced and the border counterfact has been verified. Follow-up repairs are targeted to start the owner to ensure that it is ready for storage in Host. app-owned cwd available; Do not expand to re-establish invalid user project directories. The success of the complete set sequence recovery has not been verified, and the diagnosis is not written as a product case PASS. Evidentiary: Local `packages/desktop/.e2e-artifacts/issue15-20261012/` Medium `worker-cwd-observation.json`,`worker-cwd-counterfactual.jsonl`,`bootstrap-probe.json`, and the above server case `storage-workers/*.json`.

## 2026-10-12 Minimal restoration implementation

Target for rehabilitation `56ca74621f0da771728e310e36d967afd5259c6d`, the root is unchanged because of the relevant code. Main's `resolveStartupWindowBootstrap` Before the remote active branch of the activity with no local active preheating object returns, the step-by-step creation has been deciphered by the data root `conversationWorkspaceDir`, before the directories are ready. The returned navigation/preheat results remain empty, without creating a user ' s remote path, without adding local projects and without capturing a remote focus. Follows the mkdir contract for the initial start and invalid local directory, and the error directly spreads, does not swallow or adds a new retry.

Could not close temporary folder:%s Reruns the original desktopauthority combination scenario (tele-activation, hardware acceleration, certificate policy, data catalogue preservation, complete cold restart). E2E Keeps the source settings uncontaminated and reset to read them, and adds the pre- and post-existing evidence of the default cwd.

Partial validation: Three failed returns of the old and new remote activity settings and directory creation failed before the restoration and passed after the restoration. `startupWorkspace`,`hostDatabaseStartup`,`storagePreparationWorker` Adopted 20 documents; 17 Document 219 adopted. Root type, Lint (207 with warnings, 0 error), architecture (0 integration), fixture and change format check passed. The server scene and the cold-start return were passed as shown in the table below.

### Final Check

Status of implementation: implemented; Verification status: Required certification in the plan. Batch `r3-server-20261012013853643-f32109`, the same test deployment to rebuild the business package; Enter to fix the starting point with this patch, complete source list SHA-256: `8a674355697c004b22a12bbe6e973df9adf75501652f43fbd2d8f01f8810a94a`.

| scene            | Result             | Confirmed conduct                                                                                                                                                                                      |
| ---------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| desktopauthority | PASS 107.7 seconds | Retain the original setup group and restart it fully; The default cwd does not exist before restarting, after restarting; Desktop settings reserved, Source uncontaminated, Canada successfully copied |
| coldreconnect    | PASS 150.0 seconds | Active remote mission cold recovery, opening another project as required, continuation of conversation, closure of automatic reconnection and manual recovery are all passed                           |

Worker Observer records are both rebooting and rebooting exit=0, stderr is empty, last frame is startup/storagePrepared; This contrasts with an unaccessible and uncontrolled frame before repair. No change. CLI Path verification or storage protocol does not expand the directory copy and does not add a new retry. E2E For the Linux server; This is a focus test coverage. macOS Filesystem behavior, do not extrapolate it to original Windows E2E. This is evidence:`packages/desktop/.e2e-artifacts/issue25-fix-20261012/` It's... `summary.json`, `settings-authority.json` and `storage-workers/`. Queue, test containers and locks have been recovered. Rollback will require only the withdrawal of directory preparation for the remote branch of activity; The data in the created directory is removed with the rollback and the original start failure is exposed again.
