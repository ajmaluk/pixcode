# App Single Decommission Specification

## Decision and scope

2026-10-26: App will no longer maintain separate business line measurements. Delete desktops, UIs, servicees, sharing protocols, Web, Provider, RPC Businesses in Clint, Server and Source Server test/spec Files, including unregistered tests and modules by source contract.test.ts. This time, the test was decommissioned by attribution and was not declared to be of value by item. The code does not change the behaviour of the product when it runs.

Reservations Agent CLI(apps/pixcode-cli), CUA producer(packages/pixcode-cua, Desktop E2E, browser acceptance, Android device acceptance, and build, publish, structure, database, E2E Engineering tests such as tools. The project test is judged by the target, not because it's located packages/desktop/test Just delete. ProjectVitest files are registered using a visible list and re-use is prohibited packages/\*/test business monometer wildcard.

## Implementation portal

- Remove App's test, test: unit, test: unit: affected, test: coverage Orders; Project affected Selector restricted to the project item.
- Retain independence test: engineering(Vitest Project Inspection)test: architecture, db: schema: check, CLI/CUA Your own test commands and existing ones. E2E The entrance. RootVitest Configuration only registered project tests and CUA.
- Root `pnpm typecheck` Inclusion `packages/desktop/tsconfig.renderer-services.json`, check whether Renderer's remote service assembly meets the shared interface; The project re-certification document was indeed covered by the root order and its project references. The narrow project does not claim to cover the entire Renderer, which is still being run by `tsconfig.renderer.json` Individual inspection.
- pre-push Clear, non-deleted target for reserved workspace to HEAD (a) Commit, Lint, Schema, structural inspection and impact engineering tests; Do not select or execute App Monometric.
- Exceptions: Targeted sampling of privacy or safe boundaries, which can be automatically executed as a path-based MR CI job (no entry) pre-push, and not on the Vitast list, e. g. `test:auto-update-source-security`,`test:project-token-retry-after`. `test:agent-crash-diagnostic`(`.gitlab/ci/23-agent-crash-diagnostic.yml`) Run `packages/desktop/test/agent-crash-diagnostic.node.test.ts`: Agent Exiting diagnosis and reporting ARMS Former stderr cover; 0xE00008 cannot be generated from real processes on Linux, but only samples pure functions. The architecture and engineering tests continue to receive push ref information and use the real Git baseline; Note labels are removed to the committee first. The project chooses to follow the Vitest official dependency map and selects only the engineering project; (a) The explicit reporting of non-implementation when the selection is not related or complete, and the full selection still skips the established rules and does not claim that the test passed on this basis; Active Full Use test: engineering.
- Removes the application of App for single measurements only lint-staged Connect, coverage configuration and disable the CI single measure job. Vitast and its repairs are still being built, CLI or CUA Use, keep.

## Structure and development rules

The required file for managed module should read module.ts, contract.ts, contract.example.ts, CONTRACT.md. (a) Structure checks to continue to verify the size of module dependence, layers, open access, circulation and source code; Do not require or generate automatically contract.test.ts. The generator shall not delete existing tests; CLI/CUA The rules for independent testing remain in force.

App behavioral change first update spec, then use existing E2E, the browser accepts or repeats the time scene validation; Interactive changes must still be maintained E2E. Creates new entries without deletions E2E, and don't automatically mark the original monometric cover. E2E Overwrite. Changes in the engineering tools are effected by modifying their re-entry tests.

## Sharing of resources and covering of evidence

Delete test-specific helper, mock, snapshot, check the reserved consumer before relying on and configuration. E2E Use shared/test/fixtures/fake-relay-v2, UI browser and workflow folders continue to be kept; Same protection. CLI/CUA Quote, build resources and package reports.

Overriding the matrix and functional spectrometry only states the existing authentication evidence. Old spec, historical running records and unit-test-review The App single detector path in the account book is pre-decommission evidence and does not mean that the coverage is still available; History is used for example and not rewrite through the record. The existing automated index, precise path white list, radmap and derivative statistics read by the machine must simultaneously remove evidence of decommissioning; The only evidence of decommissioning is clearly recorded as missing / ready-to-write, does not continue to declare a party / implemented. Reservations CLI/CUA The evidence confirms attribution by a complete path and cannot be marked as decommissioned because the same name App file has been deleted. Evidence of decommissioning in the current overlay matrix is used everywhere `retired:Original path` Marks, not only top descriptions; Only the state of the evidence of decommissioning should read unit-retired /missing, mixed evidence retains its actual residual coverage. Overwrites the audit scan of the body of all coverable matrix, any length aliases and status lines, without limiting the length of the main path ID for decommissioning.

## Receiving and Inspection

1. (a) Record the starting point, and the fixed business delete the list and the project retention list; Inspection CLI/CUA/E2E , and the document was not deleted or rewritten when the product was running.
2. Let's verify that the architecture check is not required. contract.test.ts, the generator no longer generates it, and still refuses to have modules without other compact files.
3. Verifying import, file resource, configuration and command for retention tests; Clearing invalid implementation portals and test dependencies.
4. Execute typecheck, lint, architecture: check - Changed, format change check, schema check and affected engineering test. The list does not contain the App business test, but the list of the Vitast registrations is not available. E2E The kits are still subject to type inspection; Changes made E2E Run a match on the connection. E2E.
5. Retention of test failure or limited environment is so stated that the absence of test is not optional. The necessary check is after local commit.

Historical document-by-document quality review rules and clean-up records can be found in the Git history of this document; Stops using the old rule to request the restoration of App Monometric.
