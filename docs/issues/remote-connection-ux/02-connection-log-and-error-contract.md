# 02 — Connection logs and wrong compacts

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked on: ** None, can start immediately.

** Conduct to be delivered:**

- ** Log is clean and readable**: During the connection, the log that the user sees contains only the content of the connection and is dissensitized.
- ** Failed to do so **: When the connection is rejected, timed out, the host is not available, the interface gives a Chinese error within a reasonable time and does not stop at "being connected".
- \*\* The log can still be checked after the failure: even if the wizard is turned off after the failure, the last connected or updated log of the device can be viewed on the device card on which the page is set.

The contract section of the corresponding parent specification, "Connect error classification", and the section "Connect logs and operations logs".

Scope:

- ** Forward range**: only logs actively reported in connection with the water stream are forwarded in the context of the connection progress. The peripheral logs that appear from other services in the same variable context do not enter the user ' s visible logs, such as setting the complete setup printed during the service writing configuration.
- ** De-sensitized**: unified removal of local absolute path, token, documented reference and equipment marking. The attached log of feedback uses the same filtered results.
- **Log level**: wait for user confirmation of installation to be recorded as information and not as error.
- ** Error code contract**: Extension error code collection.
  - Coverage of these situations: denial of connection or non-attendability, time overruns, unavailability of host, change of main secret key (when reliably identifiable), download failure, upload failure, pre-check failure, installation failure, remote space or lack of privileges, user cancellation, unknown.
  - Share type and schema sync to update while running.
  - `AggregateError` Takes the wrong code for the inner layer.
  - When the message is empty or unrecognized, the message is classified as "unknown". Most responses cannot be discarded because the schema verification failed.
- ** Error file transition**: new error code first access existing error document mapping, both in Chinese and English. Full display of classifications by [03](./03-presentation-model-states-and-glossary.md) Take over.
- ** Recent Operations Log**: The Service Level maintains the last connected or updated Operations Log for each device and adds a new query interface. Logs are kept only in the memory of this operation, with an upper limit on the number of lines, and equipment is separated from each other. Sets the page device card to provide an entry to the "Look at the Recent Log".

Acceptance and acceptance criteria:

- [x] **Logs are not leaked**: Throughout the process of connecting to the test containers, user visible logs and feedback attachments do not appear for settings, local project paths, connection files and equipment identifiers. The main process/host compact level test is required. E2E I'm not sure if I'm going to be able to do that.
- [x] ** Waiting for confirmation to not be shown as error**: When waiting for installation confirmation, the log level is info, and the interface does not show as red error.
- [x] ** Denys the connection to no longer hang up**: connect to an unoccupied port, show "unable to connect to the host" in 5 seconds.
  - Use it. `AggregateError`, empty message failed to perform a contract-level test, asserting that the classified error code is not empty, and that the host response can be verified by schema.
- [x] ** Timeout and Host not available**: each returns the corresponding error code and Chinese case; UI returns the generic file in case of an unknown error code.
- [x] **Sync at both ends**: share type and schema sync extension at run time, and verification results are consistent on App side and host side.
- [x] ** Checkable log after failure**: after turning off the wizard, the last connected or updated log of the device can still be seen on the set-up device card; The logs of multiple devices do not interfere. Service level testing and component testing are required.
- [x] ** Update of fact files**: paragraphs on connection logs, error codes, operation logs in remote main chain fact files are changed to the latest behavior.
- [x] **Run-checked**:`pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. SSH E2E After all is adopted, local submission.

## Validation records (2026-09-27)

- A two-axis review of norms/specifications has been achieved and adopted; The auto-reconnected lock-in, identity-replacement log-strength disturbances identified by the evaluation were repaired and returned.
- `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed` Adopted; A total of 251 related single files were adopted, covering and/or late output, 100 line ceilings per device, identity change, Host Schema and re-opening of components. Int 's stock warning is not processed by extension.
- Real. SSH Packaging authentication: retest after error password, initials, directory selection, full log filter, and unoccupied port failed in Chinese in 5 seconds, feedback prefilled, final round 2/2 passed (artifact) `remote-log-contract-20260927-verified`). Deep theme, 1400/480 px screenshots have been checked; 480px is a desktop response validation that does not equate to a mobile phone replayable live machine. Add RDUX-LOG Keep pending, no automatic manual correction.
- ** Full validation limit**: application of implement skills `pnpm test:unit` Full run unmodified module failed and workker hung up and stopped after more than 15 minutes. Unrecovered `packages/services/test/repoSnapshotUploadTransport.test.ts:133` Two failures: `ReferenceError: mode is not defined`, HEAD The baseline has the same code; `autoUpdaterReadyState.test.ts` Yes. threads/forks Operating alone for long periods of time. The promissory notes did not modify the modules; Users are explicitly authorized to submit locally when they are aware of these limitations.
- A new global content inspection pass; Overall audit due to baseline D19/I74/I75 Quoted, existing statistics and generated documents failed. Add a fixture check and E2E Type checked through.
