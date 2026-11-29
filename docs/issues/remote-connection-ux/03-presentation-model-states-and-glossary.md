# 03 — Remote connection demonstration models, 5 states and terms

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked in:** [02 — Connection logs and wrong compacts](./02-connection-log-and-error-contract.md). The error classification of the promissory note should cover all errors set in 02.

** Conduct to be delivered:**

- ** Consistent with all services**: The same equipment is in the sidebar, header of the session, detailed card, set-up page, wizard and task line, with the same colour, script and master operation in the state.
- ** There are only 5 states**: the user needs to know only 5 states: connected, connected, unconnected, needed to process, connected failed.
- ** Active disconnection is not a failure**: a neutral "unconnected" is displayed when the user has initiated disconnection.
- ** There is a need to address the next step**: all of the following are shown as "needs to be addressed" and given the corresponding operation: need to be updated, need to be installed, need to identify new equipment, need to have additional passwords.
- ** When the machine is old and pointed to the desktop end**: When the desktop version of the machine is old, the user is directed to update the desktop end.
- ** There are no more engineering terms**: no more engineering terms on interface.

The sections of the `telelink demonstration model' `connecting error classification' `terminology and script' `design system' in the corresponding parent specification.

Scope:

- ** Demonstration model**: New UI layer pure function module to provide two access points: status map and error classification. The rules for input, output and determination are father-specific.
  - It replaces the three existing state maps, as well as the existing error profile maps.
  - All consumption interfaces are migrated to presentation models, but the current layout is maintained without rearrangement. The layout rework is done by 10-13.
- ** Design system**: add "in progress" semantic colour. Connecting is no longer on loan. SSH Type colour or amber colour.
- **Defectional repair**:
  - Two circles appear in the connection.
  - "Auto-recovery. n/3"To be visible on the interface, it can't just be written in aria-label Lee.
  - The main operation should be "update the desktop side" when this machine is old, and the "connection" button should not be hidden by error.
  - Equipment that needs to be installed and updated is no longer shown as "offline".
- ** Terminology**
  - Clear all remote-related Chinese and English cases by parent-specific glossary.
  - Set partition to "telescope".
  - The text in the "change" and migration reports has been rewritten into words that users can read.
- ** Cross-module specification consolidation**:
  - Yes. [Remote device connection UX specification](../../architecture/remote-device-connection-ux-spec.md) enters a status map, a glossary, an error list and an acceptance scene.
  - Add a label to the old paragraph of the specification that has been replaced.
  - Update [Remote main link reading portal](../../remote/README.md) - The index.
  - Update [DESIGN.md](../../../DESIGN.md) and [Token Promise](../../../DESIGN.md).
  - Yes. [R3 open issues](../../architecture/r3-source-server-remote-open-issues.md) The following topic in the parent-specific "outside" is registered.

Acceptance and acceptance criteria:

- [x] ** Status mapping test**: Cover all input combinations listed in the parent specification with table-driven tests, asserting visible status, short text, semantic colour, icon and master operation.
- [x] **Error classification test** overwrites:
  - (b) All error codes, and the unknown background;
  - (b) The textual variants of the various connections;
  - "Replace the remote download" SSH This post is part of our special coverage Global Voices 2011.
- [x] ** All interfaces read only presentation models**: sidebars, session heads, detailed cards, settings cards, guides, task lines and navigational status points are only read from presentation models and all old maps are deleted. Each interface is tested for components, and it is asserted that it is the output of the model.
- [x] ** Active disconnect**: The sidebar and settings page display neutral "unconnected" after active disconnect. Use it. E2E Overwrite.
- [x] ** To be updated**:
  - Show "need to process... need to update".
  - When the desktop of this machine is past the old, the main operation is "update the desktop side".
  - Recovering test written before repair.
- [x] ** Launch of silent reconnection**: only one circle per project line; The automatic recovery progress is visible on the interface.
- [x] ** Design token**: "In progress" semantics for writing design specifications and token documents. Expands the remote UI token compliance test and allows it to pass.
- [x] ** Disable word scanning**: add a new test to scan the relevant Chinese and English language packages remotely to confirm that no use of the banned words listed in the parent specification has occurred. All new and rewritten texts must be fully English-language.
- [x] **Specifics synchronized with examples**: cross-module specifications are completed and all links are available; Press [E2E Workstream](../../../.agents/skills/e2e-case-lifecycle/SKILL.md) Synchronizes the case directories.
- [x] **Run-checked**: `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. E2E After all is adopted, local submission.

## Validation records (2026-09-27)

- Harmonize the five-state classification to the UI pure function presentation module; The original device is entered separately from the item display error, and the action-related connection is restored to the actual state of creation. Sidebar, session header, details card, setup card, wizard, task label, navigational model read.
- The two-axis review of the Norms/Specifics was reviewed and adopted. The questions of operational distribution in the evaluation, the selection of fault connections, the restoration of the fact of the project and the localization of the error coverage all returned.
- `pnpm typecheck`,`pnpm lint`(stock alert only)`pnpm architecture:check --changed`Desktop E2E Type checked through. Eventually affected returns 95 documents, 755 passed, including existing mobile phones replayable/Single separation/restoration measurement; There is no real cell phone verification.
- Real. SSH All three examples were adopted: RDUX-STATE Active disconnection, neutral colour; SSH-P0-CONN-01/02 Retry after error password and select the package/director; RDUX-LOG Could not close temporary folder:%s artifact:`packages/desktop/.e2e-artifacts/rdux03-verified-final`. English, Chinese, English light/dark, 1400,900 px desktop screenshots have been checked; Adds an example to keep sending, without automatic manual correction.
- Synchronizes case datalog, coverage matrix and remote server execution queues; Add the fixture check. Corrected already. SSH Tests the initialization to judge the competition of the guide page in front of the front screen, and the old assertions of the telemetry test after the 02 wrong code is extended.
- ** Full volume limitation**: full quantity measurement required by Implement has been implemented and 18,586 were adopted; The modification after the original assertion and evaluation of the promissory note was fully validated by the eventual return of the affected State. The remaining baseline failure is `packages/services/test/repoSnapshotUploadTransport.test.ts:133` Two. `ReferenceError: mode is not defined`– Rerun alone still fails; Document and HEAD All of them. `8738440a41e8e19f98a31918a54b7cc61ee8ce6b`, promissory note unmodified. The upload memory threshold that appears on the full volume failed to run independently.
- When the users are aware of the failure of both baselines, they have clearly authorized the recording of exceptions and the local submission of changes to promissory notes; The baseline failure was not included in the recovery of the promissory notes.
