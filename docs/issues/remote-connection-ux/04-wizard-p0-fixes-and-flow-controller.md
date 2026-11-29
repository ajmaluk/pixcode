# 04 — Wizard bleeding and process controller extraction

Status: needs-triage

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked on: ** None, can start immediately.

** Conduct to be delivered:**

First fix the problems of the connection wizards that can jam users:

- ** The saved password** is missing: the main button is changed to "additional password", click back to the form and give the password box a focus.
- ** Targeted equipment is online**: users are explicitly informed that "the existing connection has been directly used" and that no supporting documentation for this new input is kept.
- ** When connecting**: the main button is replaced by "Unconnected" and can be clicked.
- **WSL Connect to Docker**: Stage file is no longer shown SSH The statement.
- ** Users cancel **: no more displays as errors.

The process of the wizard is then drawn into a testable controller, subject to the same behaviour, including the intent of the entrance, the waiting point, the closing and closing of the collection and the fate of the result. This triple-screen redo[10](./10-three-screen-wizard-and-selection.md),[11](./11-connecting-and-directory-screens.md) It'll be easier to change.

Scope:

- ** Wizard P0 Impairment**:
  - A time "retry" without proof will fail again and again.
  - The target equipment was re-used silently when it was online, without any indication.
  - The main button can never be clicked while connecting.
  - WSL Show when connected to Docker SSH I'm going to have to take a look at this.
  - The interface is displayed in a red error panel after the user cancels the installation.
- ** Preformed**:
  - The process controller was removed and all observed behaviour remained unchanged.
  - The current wizard test is asserted by intercepting subcomponents, and the process covered this time is rewritten to pass. DOM and the service-port assertion behavior test.

Acceptance and acceptance criteria:

- [x] ** Lack of supporting documentation**: The main button displays "additional passwords" and clicks back to the form and focuses on the password box, and does not recur in the inevitable failure loop. Require Wizard Tests and E2E Overwrite.
- [x] ** Target device is online**: When a new connection is manually created, if the target is an online device, show that the device has passed `<Connection description>` connection, the existing connection has been used directly" and no proof of this new input is kept. Need to test the coverage.
- [x] **In connection**: Main button is "Unconnected" and available; Automatically enters the next step when the connection is successful.
- [x] ** Phase paper**: SSH, WSL And the Docker three connections have their own syllables, both in Chinese and English.
- [x] ** Active cancellation**: The interface displays " canceled" instead of the wrong panel after the user cancels installation or unconnection.
- [x] ** Pre-restructuring**: Once the process controller has been removed, the same examples of behaviour before and after the rewriting can be passed; Newly written tests no longer intercept subcomponents props.
- [x] ** Updated specification**: "Repeated on-line" in UX specification. The remaining defects were marked with a regression test.
- [x] **Run-checked**:`pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. SSH E2E After all is adopted, local submission.

Receiving and Inspection Records (2026-09-27): `pnpm typecheck`, `pnpm lint`, `pnpm architecture:check --changed`, `pnpm --filter @pixcode/desktop typecheck:e2e` Adopted; `pnpm test:unit --retry=1` Full mass 2,028 files, 18,628 tested passed (both 14 tested skip), final process end change and additional wizard DOM 34 Example certification. SSH CONN-01/02, CONN-03, CONN-06/07 Three specs running through, artifact see [SSH P0 Schedule](../../testing/ssh-remote-p0-e2e-plan.md#rdux-04-wizard-return). The Standards / Spec two-axis review has no unresolved items; New E2E Keep pending, not yet artificially correct.

## 2026-10-20 New Form omits the online reuse reminder

This round shall be reopened; The above ticking and acceptance records are 2026-09-27, which does not mean that the current entrance has passed. Only business issues are recorded as required by the user, and business realization is not modified.

staging `52cd1bc1d3`, Run `r3-server-pending-52cd-b-pending-wizardcredentials`:

1. Save True SSH Device, remove password values and retain references after completely withdrawing from the old process.
2. Select the saved device from the list, Connect and Browse, and the password box automatically focuses; Could not close temporary folder:%s
3. Adds the same online target manually and fills in another password. 16:44:02.549 Starts the connection, 16:44:02.577 renderer attachment ready, Host still has only one physical connection, and the page returns the list of the selected online device.
4. From 16:44:02.578 submitted for return, 30 seconds of continuous observation, no hint of "direct use of existing connections" occurs, CONN-07 Failure. Failed videos and runtime logs are in the above-mentioned run directory; The original hint was not reduced.

a The wheel failed only because of testing to find old device cards in a blank new form and is already available `openSSHSourceDirectory` Amendments; b The problem was only revealed when the actual flow of the wheel was restored. We can't put this failure in the old renderer attachment. We can't. CONN-06 It's adopted as a whole.

\_Other Organiser[Process controller](../../../packages/ui/src/remote-connection-flow/index.ts) It's... `addingDevice` Shows settings; Clear the new entrance. `pendingCompletionIntentRef`. Only old. `selectionStep.onNewConnection` ♪ will set ♪ `announceReusedConnection=true`, Current Classification Form `settingsStep.onKindChange` And the submission path did not add the sign. [Root](../../../packages/ui/src/root/useRemoteWorkspaceHistory.ts) \_Other Organiser `reusedConnectionTarget && feedback.announceReusedConnection`. This means that the hint is missing from the new entrance; The returned object was not directly captured during this round and no proof of the preservation of the boundary was claimed on that basis.

```mermaid
sequenceDiagram
    participant U as new connection form
    participant F as connection process
    participant H as Host
    participant R as Root prompt
    U->>F: Add the same online target
    Note over F: The new entry does not set announceReusedConnection
    F->>H: connect
    H-->>F: Connection successful, reuse existing connection
    F-->>U: Return to project form
    Note over R: Prompt access control lacks feedback flag
```

Follow-up repairs should retain the intent to re-use the hint at the current new entry and verify the hint with the actual current entry and do not overwhelm the original document without using the password. The test may not be greenened by re-accepting silent re-use or clicking on the decommissioned selection screen.
