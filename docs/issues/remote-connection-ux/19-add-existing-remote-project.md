# 19: Add an existing remote item

Status: done

**Parent:** [#15 — Project creation separated from remote connection management](15-project-device-selection-and-connection-management.md)

**What to build:** When a new list selects a remote device, the user can browse and add the original item by adding an existing item to the device and continue to access its mission on this machine. This path is clearly separated from the new project and the new project draft is retained on return.

**Blocked by:** [#18 — Direct creation of items and selection of existing devices](18-direct-project-creation-and-device-selection.md). The promissory note requires the complete path of the form, the equipment selected and the visible connection within the project.

**Spec coverage:** Q9; RDUX15-15, RDUX15-16, and overwrite RDUX15-07 18/20 offline branch for connectivity, waiting and failure. RDUX15-23 24/25 Covers the interactive boundary of the list with the platform.

## Acceptance criteria

- [x] After selecting a remote device, the list provides a secondary entry to the source folder area for "Adding an existing item on this device..."; No new project name or directory is required first.
- [x] Click to enter the list of existing items of the device in the same bullet window. Offline equipment is connected within the current project process and the intention to select an existing item is retained; Continues the list after the completion of the supporting, installing or retesting, without entering the new item or setting an additional page.
- [x] When the user selects the item in the list, only the entry point of the project is registered and the user is able to continue to access his or her original task; Do not call a new item to simulate the addition of an existing item.
- [x] Maintaining different project identities and options for different items with equipment in the same catalogue; Repeated additions to the same item do not result in duplicates of the machine portal. The existing syntax of the new homogeneity item is not replaced by an automatic reuse.
- [x] When returning from the list, the name, device and selected directory is restored to the original draft; list to load, fail, cancel and retry without overwhelming or submitting the draft.
- [x] The old long end can be browsed and added only if it supports reading of existing items; Read-only capability is not misreported as non-item-free, and unsupported start-up operations are not allowed.
- [x] The list requests that the equipment be replaced, the process cancelled or the original intent invalidated before returning, and that the old result should not replace the list of new equipment, add items or trigger navigation; The cancellation will release only this resource, without prejudice to shared connections.
- [x] (a) The existing project is clearly opened/reconnected and the original project identity and directory is retained and not considered as another new draft; The history of the project and the attribution of tasks are not moved or deleted.
- [x] Keyboard selection, return focus, empty/ error, long names and paths are available in Chinese and English, current shallow themes and narrow windows, and Web/ Cellulars adhere to the original Host capability.
- [x] (b) Completing the test and completing the end-to-end identification determination below and de-certifying it; The alternative access and the useless connection are removed only after the port has been relocated and no user has been identified.

## Verification

- (a) Preparing items with a real remote end for an existing task, reading the original task after adding it to the new form, asserting the number of projects IDs, the attribution of the task and the number of entry points to the machine; Repeated additions also require an assertion, rather than merely checking the name of the item.
- Preparation of read-only capabilities, verification of selection, deweighting and capability barriers, for different items in the directory and for the old remote end; Continuation of existing project service contracts and E2E Organization.
- Delay the existing list of items or connection results, release them after cancellation or change of target, and verify that the old results have no side effects; Checks all original values when returning the draft.
- Implementation through type check, Lint, architecture door-bar, impact single, corresponding to Desktop E2E, and the applicable shared UI/cell phone regression and visual screening; Recording the actual remote end of the evidentiary boundary with read-only compatible validation.

## Scope and handoff

- Do not add new items by routing, moving remotely or re-input logic. Only the interface between the entrance and the interface will be adjusted and the existing remote project search and in-house registration capacity will be used.
- The backstage of the process continues with the visible recovery by [#22](22-background-connection-and-explicit-resume.md) Access; The return, cancellation and late arrival protection of the front desk must be fully available.

## Comments

2026-10-12: Complete existing project entrances and de-borders at the front desk by Q9. ProjectEditor retains the same creation draft, RemoteProjectList reads only the selected device and selects it after the obvious projectId Registration portals; The path to the creation of the old connection portal is still maintained through compatible packagings. Read only the old end to verify in UI and project service contracts: readable, optional, registerable, limited in creation.

Authentication: Root `pnpm typecheck`,`pnpm lint` 208 with warning, 0 error, structural doors, E2E Type with fixture check through. Promissory Notes `--files` 661 testing documents, Vitest Main Group 657 documentation/6367 and Node audit passed; A total of 24 contracts were approved for the old end/project storage and access. Creates/ settings return/cancellation and starts a re-entry of 93 priority items of document 5 after #20.

Real. SSH Desktop E2E 1/1 Adoption of: original items and tasks ID/Attribution, same directory of two items, double-add back entry ID/The same number, the return of the draft, the cancellation of the late list and the continuation of the original list after the offline visible connection are asserted. Evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20261012110913073-p90850-7427869e2d36d636/`. Central English checked x PixCode Light/Dark × 1440/480px 8 group screenshot. Geometric regression first detects the default grid line high 48px does not allow 65px text (scrollTop= 0), replace the line-by-line boundary assertion with the full cut-off; Evidence of failure is kept in `desktop-e2e-20261012110708521-p87877-215c3ab6cbef90b0`.

Evidentiary boundary: real SSH Use the current runtime; The old version of the binary is not run separately, and compatibility branches are validated by existing legacy service fixture and UI testing. WSL Keep with cell phones as required by users TODO, does not mark it as adopted. New E2E Still manual-review/pending, is not corrected or included in CI.
