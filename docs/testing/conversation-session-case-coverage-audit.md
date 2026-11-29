# Conversation Session Case Coverage Audit

Objective: To change the number and coverage of session area case from "Manual Oral Statistics" to repeatable mechanical checks to avoid occurrence. "WDIO Runs green, but there's still an uncovered case in the formalized catalog.

Associated documents:

- Main path catalog:[conversation-session-case-catalog.md](../conversation-session-case-catalog.md)
- Main path overlay matrix:[conversation-session-e2e-coverage-matrix.md](./conversation-session-e2e-coverage-matrix.md)
- External environment failure:[conversation-session-environment-fault-catalog.md](./conversation-session-environment-fault-catalog.md)
- External environmental failure overlay matrix:[conversation-session-fault-e2e-coverage-matrix.md](./conversation-session-fault-e2e-coverage-matrix.md)
- Backlog:[conversation-session-decision-backlog.md](./conversation-session-decision-backlog.md)
- Pending decision E2E Road map:[conversation-session-decision-e2e-roadmap.md](./conversation-session-decision-e2e-roadmap.md)
- Review queue to be decided:[conversation-session-decision-review-queue.md](./conversation-session-decision-review-queue.md)
- Next set of reports to be decided[conversation-session-next-decision-review.md](./conversation-session-next-decision-review.md)
- The response template for the next product decision:[conversation-session-next-decision-answer-template.md](./conversation-session-next-decision-answer-template.md)
- Draft product decision response:[conversation-session-decision-answers.md](./conversation-session-decision-answers.md)
- Product decision response status:[conversation-session-decision-answers-status.md](./conversation-session-decision-answers-status.md)
- Product Decision Rewriting Scheme:[conversation-session-decision-backfill-plan.md](./conversation-session-decision-backfill-plan.md)
- Workflow sheet for product decision-making:[conversation-session-decision-workflow-board.md](./conversation-session-decision-workflow-board.md)

## Mechanical caliber

Script:`scripts/audit-conversation-session-case-coverage.mjs`

Operating boundary: the audit was used for E2E case plan, turn and overwhelm the inventory with a visible execution, without default `pnpm test` / `verify:pre-push`. The reason for this is that it validates catalog, coverage matrix, roadmap and instant statistics that generate Markdown; These documents were once. E2E The change process is often updated in stages, and the inclusion of a normal single test would subject each submission to a strict process door.

Command:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check
```

Doors closed:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --require-complete
pnpm audit:conversation-session-complete
```

Normal `--check` (b) Proof of consistency in the statistical calibration between the catalog, the overlay matrix, the backlog, the worksheet, the draft answers and the documents generated; It can be maintained in the "salary product decision-making" phase. `--require-complete` And that's the end of the door: as long as there's more. `undefined` / `decision-needed` Product case, missing accessed case, or decision roadmap still stands `blocked-by-product-decision` The order must fail.

Markdown queue generated for product-by-product review:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --review-queue-md
```

Generates only the next report:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --review-next-md
```

Only create specified case or queue first N:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --review-queue-md --review-case F09
node scripts/audit-conversation-session-case-coverage.mjs --check --review-queue-md --review-limit 3
```

Generate a template for the answer to be filled in directly by the product, defaulting on the next report:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --answer-template-md
node scripts/audit-conversation-session-case-coverage.mjs --check --answer-template-md --review-case F09
```

Check which cases are filled out and which answers are missing:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --answers-status-md
```

Generate a completed case return plan:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --backfill-plan-md
node scripts/audit-conversation-session-case-coverage.mjs --check --backfill-patch-md
node scripts/audit-conversation-session-case-coverage.mjs --check --backfill-json
```

Synchronising "%s"

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --answers-path /tmp/conversation-session-decision-answers.md --backfill-plan-md
node scripts/audit-conversation-session-case-coverage.mjs --check --answers-path /tmp/conversation-session-decision-answers.md --backfill-patch-md
node scripts/audit-conversation-session-case-coverage.mjs --check --answers-path /tmp/conversation-session-decision-answers.md --backfill-json
node scripts/audit-conversation-session-case-coverage.mjs --check --answers-path /tmp/conversation-session-decision-answers.md --require-backfill-clean
```

`--answers-path` Replace only the source of the product answers read in this audit, which is suitable for not polluting the real world [conversation-session-decision-answers.md](./conversation-session-decision-answers.md) . If you want to replay a case after you have completed. `--backfill-plan-md`,`--backfill-patch-md` and `--backfill-json` This is the first time that the project has been published in the United States. `--backfill-plan-md` Start by case, `--backfill-patch-md` By document, `--backfill-json` To follow-up automated consumption. Rewrite plans include ready case, product conclusions, source status, roadmap status, recommendations E2E Spec and four-step backwriting actions. Each ready case carries precision: `worksheetTargets` It's the protocol line. `sourceTargets` It's a case line for catalog / coverage matrix. `roadmapTarget` Pointing to decision E2E I don't know. `e2eTarget` Point to the recommendation spec; taget will carry the current `line` and `current` value, as a pre-automatic patch pre-action anchor. The replacement Markdown table target will be in JSON Load `expectedLine` and `replacementLine`: the former is the whole line of the current document, the latter is the whole line preview after the product conclusions have been entered, and subsequent automatic backfill must be matched `expectedLine` Replace, and avoid overwhelming the simultaneous changes. `--backfill-json` It's gonna add extra output to the file. `patchPlan`, group all the replacement lines to `files[].replacements` to create or update E2E Spec Focus to `files[].createOrUpdate`, facilitate subsequent automatic backfilling or generating diff; `--backfill-patch-md` ..and put the same one. `patchPlan` Renders a table that can be manually reviewed. Real answers default: as long as some case has filled out the answer but worksheet / source cover, the answer is not written back. `--check` It's a failure, it's a failure. Custom `--answers-path` Defaults are only previewed and do not trigger the failure unless visible add `--require-backfill-clean`. When using custom keys path, scripts do not check whether the generated Markdown in the repository is status, as the generated document is based only on canonical answers files.

Generate a working flow panel that combines answer draft / worksheet / source cover / roadmap:

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --workflow-board-md
```

## V4 mechanical boundaries

History `A-J` (a) The statistical answer for the coverage is "what evidence of automation of the product case"; The V4 format answer "Is there a complete, stand-alone contract for spec in the current default form directory?"Two sets of statistics are independent of each other: `covered`, pending evidence will not enter the current number of missions.

Reusable inspectr `scripts/lib/conversation-session-formal-admission.mjs`. It's just... `packages/desktop/test/e2e/conversation-session/*.test.ts` It's... direct-root Spec entry formal door prohibition; `manual-review/**` Recursive statistics are pending, but the legacy helper does not fail to keep the door shut:

```text
conversation-session/*.test.ts
        |
        v
legacy + manifest + provider/file path + request ledger audit
        |
        +--> admitted ----------> formalAdmission.formal.admitted
        |
        +--> rejected ----------> --check nonzero + exact file/reason

conversation-session/manual-review/**/*.test.ts
        |
        +--> pending inventory --> do not enter admitted/rejected
```

Every one direct-root Formal spec must satisfy:

1. TypeScript AST Can't get a precise pointer in it. `helpers/conversation-session.js` It's... `ImportDeclaration`, callee for identifier `prepareConversationE2E` It's... `CallExpression`. The old Import in the document string will not be misreported and the real call in the document string will still be discovered; parenthesized, non-null,`as`, type assertion,`satisfies` When transparent wrapper returns to unwrap first. Audits don't just ban everything. `TID_CHAT_*`; V4 still valid tool/history/toolbar/summary test id.
2. Please. case-local All of them exist; Manifest is version 1, and `caseName`,`spec` It is important to point back precisely to the current form of spec.
3. I'm gonna have to say it. case-local provider fixture. Provider path must have no relative path and contact at desk DeepSeek fixture root; Static file fixure also has to be containable in disktop fixture root, absolute or `..` Path directly denied. Compares root with existing path `realpath`, so that symlink inside root cannot escape outside; The non-existent path continues to report missing. Run-time file provider provides non-empty only at the same time `path`,`description`and `source` belong to `created-by-spec` / `created-by-helper` / `created-by-provider-tool` Only when there is an exemption from inspection.
4. `providerRequestPolicy: "none"` It's just for the air. `requests`; In the middle of a week, we'll have to go back to work, and then we'll have to go back to work. source/kind Yes. `synthetic` The request must be free. `syntheticReason`. The opposite is also true: case-local Sixture and requests must be visible when empty `none`) cannot be treated as pure UI.
5. - Yes, yes, yes. Every one must be empty. `id` and object `match` / `response` / `metadata`, metadata must be declared in full. kind/source/timing policy.
6. I'm gonna need to get it over with. case-local fixture reQuest id, keep the same array order, and match exactly item by item `kind`,`source`,`timingPolicy`,`syntheticReason`. Additional common request only from canonical `upstream/common.json` And fixture `metadata.kind=common`; Other provider/other-case Fixture cannot pretend to be common, and will refuse.

Focused inspect test for real temporary directories and real JSON/File Parsing:

```bash
node --test scripts/test/conversation-session-formal-admission*.test.mjs
```

`conversation-session-formal-admission-audit.test.mjs` Yes spawn actual audit CLI, Pertify JSON/text Output, accuracy with nonnzo output. It's using controlled environment variables. `PIXCODE_CONVERSATION_SESSION_FORMAL_ADMISSION_ROOT` Only synthetic root; This variable inherits Node test runner only in subprocesses `NODE_TEST_CONTEXT` , set separately `NODE_ENV=test` by test-only Wrong exit. Catalog, coverable matrix and all other docs root still fixed to read the real repository, without changing the real form directory.

`--json` Yes. `formalAdmission` The output is complete. Stable statistical field in `formalAdmission.counts`:

```json
{
  "formalAdmitted": 29,
  "formalRejected": 0,
  "pending": 92,
  "missingManifest": 0,
  "missingFixture": 0,
  "legacyHarness": 89,
  "legacyHarnessFormal": 0,
  "legacyHarnessPending": 89
}
```

Rejected entry in `formalAdmission.formal.rejected[]`. Each contains repo-relative `specPath`, `caseName` and `reasons[]`; Each reasoned schema is `{ code, message, specPath, subjectPath }`. And so... `--check` /Stabilize with reason code and precision spec/manifest/fixture Path failed, not just aggregate numbers.

`--check` This is where the failure will be:

- direct-root Formal spec was rejected by the admission agent, including legacy helper, human/ case-local Fixture missing or identity error, loss of declaration path, violation of policy / synthetic reason, or human best with case-local fixture does not exactly agree on the order of id / metadata.

- `A-J` The main path case is missing or more between the catalog and the coverage matrix.
- Catalog `accepted` Case does not have a covered state in coverage matrix.
- Catalog `undefined` Case miswritten in coverage matrix `undefined`.
- Coverage matrix `covered` / `failing` / `partial` Case does not have an automated abbreviation, or an abbreviation is not defined in the test abbreviation table.
- The spec file in the test abbreviation table does not exist or does not state any `it(...)` / `test(...)`.
- The referenced spec file contains `describe.skip`,`it.skip`,`test.skip`,`describe.only`,`it.only`,`test.only`.
- `undefined` Case filled out an automated abbreviation, resulting in a claim that appears to be stable.
- The "Current Statistics" table for coverage matrix is not consistent with the actual case table.
- The "Current Statistics" table for environment value data log does not match the actual fault table.
- Fault cover matrix lacks or more products from environment social datalog.
- Fault coverage matrix `covered` / `failing` / `partial` Fault case does not have an automated abbreviation, or the abbreviation is not defined in the fault " Test abbreviations " table.
- Fault coverage matrix `decision-needed` An automated abbreviation has been filled in by the non-fix case, resulting in a claim that appears to have been stabilized.
- Spec file does not exist, does not state any `it(...)` / `test(...)`, or contains skip/only.
- The "Current Statistics" table for value cover matrix does not match the actual value over the table.
- `C01-C03` Elias didn't match the main path. `F09/G11/G12` These undefined case.
- The current list is not complete. `undefined` / `decision-needed` Product case, or retain case no longer pending decision-making.
- The "Current Statistics" table for the dictum backlog does not match the actual case group for decision-making.
- decision E2E Roadmap does not provide a complete list of all currently outstanding `covered` # The case, still kept # `covered` or unknown case, the status is not in the permitted assembly, or there is a lack of suggestion spec / fixure/ view.
- decision E2E /fault coverage matrix, e. g. coverage still `decision-needed` But radmap writes `ready-to-write`, or coverage already is `missing` But still, radmap writes `blocked-by-product-decision`.
- decision E2E The "Current Statistics" table for radmap does not match the actual radmap case table.
- Three decision worksheet does not fully cover all current cases to be decided, or worksheet retains those that no longer remain to be decided.
- Three decisions working against the current 49 protocol issues pending decision case, not a complete list of 49 protocol issues `answered` / `unanswered`, or the table "Current statistics" is not consistent with the actual protocol.
- The protocol is missing `Need confirmation`,`Summary of candidate answers/Verify keywords` or `write back target`, which leads to a number only, not a direct entry to the product confirmation.
- Protocol `Status=answered` But... `Product Conclusion` Still empty/ `TBD` / `To be confirmed` / `Awaiting product confirmation`.
- Protocol `Status=unanswered` But it's filled out. `Product Conclusion`, leading to inconsistent product conclusions and status.
- Question number does not exist in the definition answer list or appears repeatedly in the same question.
- (b) The definition answer line must be reserved for at least 49 current protocol lines; I've got a place but I don't know what to say. `placeholder-only` It's not going to get in without a real presence. `missing`.
- One of the cases in the bulletin answer power draft has been filled out, but is still unwritten; This would prevent the "products have answered, but the cover is still in the blocked" default. Custom `--answers-path` Only visible `--require-backfill-clean` , and then the same door block is enabled.
- One case of the discion worksheet already all `answered` Source datalog / coverage matrix still stops `undefined` / `decision-needed`. This means that the product conclusions have entered the worksheet but have not been completed.
- The case collection of decision studies does not match the decision log. Only if all the protocol questions of a case `answered` And clear. `Product Conclusion` When it's ready; Otherwise keep blocked.
- The current blocked case, and `--json` The output contains each unanimed question text, candidate answers/validation of keywords, and the return target. It is not a product conclusion, but simply a repetition of the next order of issues and the content of the review.
- The result of scripts does not match the current script output, or the file is missing. This will avoid the possibility that the document given to the product review will remain in the old version after the base caliber is updated.
- `--require-complete` When opened, the command will fail if the merged and re-introduced product case is still to be decided/ automated, or if the merged case does not have a stable cover. This door is restricted for final acceptance, not normal. `--check` It's passed to replace.

## Current baseline

This is not a definition of product, but a baseline against statistical drift:

| Indicators                                                    | Current value [p] |
| ------------------------------------------------------------- | ----------------: |
| Main Path A-J case                                            |               163 |
| Main path                                                     |               163 |
| Main path undefined                                           |                 0 |
| Main path covered                                             |               113 |
| Automation of abbreviations                                   |                93 |
| Spec cited by coverage matrix                                 |                62 |
| spec with test declaration                                    |                93 |
| referenced spec skip/only                                     |                 0 |
| Add External Fault                                            |                37 |
| External malfunctions, lias                                   |                 3 |
| Infra case                                                    |                 4 |
| Fault Overwrite Matrix                                        |                40 |
| Fault Overwrite Matrix covered                                |                 0 |
| Fault Overwrite Matrix decision-needed                        |                37 |
| Fault Overwrite Matrix                                        |                 3 |
| It's up to you to decide.                                     |                37 |
| Pending decision E2E roadmap row                              |                87 |
| Pending decision E2E roadmap expected row                     |                87 |
| Pending decision E2E roadmap blocked-by-product-decision      |                37 |
| Pending decision E2E roadmap ready-to-write                   |                29 |
| Pending decision E2E roadmap implemented                      |                21 |
| Decision worksheets overwrite row                             |                37 |
| Total number of agreements                                    |                37 |
| Protocold                                                     |                 0 |
| Protocol Question Unanswered                                  |                37 |
| Answer draft row                                              |                37 |
| Answer draft answered                                         |                 0 |
| Answer draft pending placeholder                              |                37 |
| Answer draft missing question row                             |                 0 |
| Answer draft ready-to-backfill case                           |                 0 |
| Answer draft placeholder-only case                            |                37 |
| Answer draft partial case                                     |                 0 |
| Answer draft missing case                                     |                 0 |
| Backfill workflow draft-ready case                            |                 0 |
| Backfill workflow worksheet-ready case                        |                 0 |
| Backfill workflow source-backfill-needed case                 |                 0 |
| Decision workflow board case                                  |                37 |
| Decision-making                                               |                 0 |
| Blocked case                                                  |                37 |
| Review queue case                                             |                37 |
| Review queue next                                             |     N01, N02, N03 |
| Generated Markdown doc                                        |                 6 |
| Generated Markdown stale                                      |                 0 |
| Generated Markdown missing                                    |                 0 |
| Compact P0 protocol                                           |                 0 |
| Network/SSE Protocol                                          |                16 |
| Recovery/Isolation Protocol                                   |                21 |
| Merge to reset                                                |               200 |
| Merge to overwrite                                            |               113 |
| Merge and delete pending product decision-making / automation |                87 |
| Completion gate required                                      |                no |
| Completion gate coverage complete                             |                no |
| Completion gate covered                                       |           113/200 |
| Completion gate decision-needed                               |                37 |

When adding a syntax to the product, you must first enter the catalog and then report a new gap to this audit; Correspond E2E or the matrix of coverage is updated after product decisions have been completed. As long as a certain case cannot write a steady assertion, it must appear at the same time in the decision backlog, to facilitate product review and cutting.

## App Single decommissioned evidence examination

Audits scanned simultaneously `docs/testing/*coverage*matrix*.md` The main text, any length, automate aliases and status lines. App Businesssheets must be marked by place `retired:Original path`; The only entries that can be kept with evidence of decommissioning are the ones that can't be maintained. `unit`,`covered`,`covered-unit` or `partial`. The top description cannot replace the place-by-place update. CLI, CUA Browser acceptance, desktop E2E (b) Tests in the project list continue to be used as evidence in force; planned E2E The path is still planned and is not miscalculated for lack of documents for decommissioning. The original check of the main path maintains. Return order: `node --test scripts/test/retired-app-unit-evidence.test.mjs scripts/test/conversation-session-formal-admission-audit.test.mjs`.
