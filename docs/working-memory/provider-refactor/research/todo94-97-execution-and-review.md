# Todo 94 97 Record of execution and review

> 2026-09-09: 95 C is completed; 96 is the Subagent display completed by Todo 99; 97 Wiki is the landing disk migration completed; subsequent 98 editions and keyboard minor revisions have been completed. All of the above development entry points have been completed, with the remaining verification only following in [Todo102](../steps/todo-102-verification-debt-closeout.md). The following are the time-to-time history records, the three pending decisions pending the implementation of the current target and the current state. `2c1addd3d8` `9cd1ae31dd` `a5fb82ec4a`

## Scope and enforcement restrictions

- Target start: 2026-09-08; baseline `00c5fa2e66`, branch `provider-refactor-e2e-recovery`, freshness check is started.
- The following is the order of the 94 → 95 → 96 → 97. Each test, implementation, verification, and subsequent step-by-step review needs and Provider/Selection abstract.
- Small blockages of accounts, continue independent work; the boundaries of new product semantics or protocols need to be clearly decided, not expanded on their own.
- Finally, the current branch was pushed, reviewed the last two days Todo/commit, and the Pro was promoted to run E 2 E.
- The new version of the website is available for download on the Internet. The remaining unsubmitted source code, test, document modification reservations are not included as a result of this round.

## The first round of progress and evidence (history snapshot, current conclusions see page head)

| project                                                                     | state                                                                                      | Treatment and evidence                                                                                                                        | Verify / Judgment                                                                                                                                                                      |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 94 Wiki Unified output limit                                                | Implementation and completion of the review                                                | 15 file / 160 single test passed; Pro two official Electron E 2 E passed; delete private budget full link                                     | Mobile real attachment / Windows non-virtual replacement, not possible with Pro via                                                                                                    |
| 95 reasoning map                                                            | A/B implementation and review completed                                                    | 340 Provider/Option Map Single Passage Pro newlevel real request, white list and smart configuration regression passed                        | The C closelevel renaming will affect the Personal configuration that only covers Map, the single-row request decision has not been implemented, not even the entire project completed |
| 96 Offline Selection migration                                              | Core implementation and review, protocol items to be decided                               | Root workspace 438 bar, Agent 73 bar, Pro two real interactions E 2 E through                                                                 | Clearly, the Host of Subagent's Resolve Protocol is pending a decision not to complete the core as a complete project.                                                                 |
| 97 Subagent original field migration and field audits throughout the region | The central implementation, the extension of regression, the decision on the entire domain | User directory native migration, shared formal codec, built-in JSON single-import; Pro 4 item passed; see todo 97 -selection-storage-audit.md | Wiki read not write disk and conflict with the principle of migration once and for all, pending judgment; mobile phone/real SSH unverified                                             |
| Final audit and push                                                        | Verified section pushed; target not completed                                              | todo 88 - 97 - final-quality-review.md Submit/contract recorddiscovery, repair and uncovered; a0f686fc38 has moved the current branch         | Three judgments remain unanswered and the target has not been met                                                                                                                      |

## The Todo 94 designed the shutter

```text
Wiki selection / The first is the production of settings.
    -> target Workspace of generateText
    -> Wiki Target analyzed Model maxOutputTokens LimitOriginal transmission value
    -> Option Map -> The real thing API request
```

- Catalog, Page, tool cycle and compression final use this link together without calculating the budget themselves. Following up to ModelFactory confirm it intends not to bind output values, so keep the existing interface from the target View read Limit and explicitly input from the ModelClient; instead of changing Factory, no newdefault value analyzer.
- Cutting is still failure, normal maxRetries and deadline retaining; delete additional rescue sequences.
- The old generation Options.maxOutputTokens read is ignored, normal write is not carried, and no batch rewrite history is made.
- The overlapping test already supports the name change to JsonSchemaOutput; this round is not revoked or acknowledged.
- `BUILTIN_MODEL_PROVIDER_IDS.zai`: Running value undefined, possibly false; change the name of the test provider.
- The first round of ModelClient's red light fixed the old budget of the 16384 / 8192 directory; the new assert requires two paths to use the test model 32000 Limit as originally approved by the 12 clause.

### Todo 94 verify with second review

- The final relevant single test: `pnpm exec vitest run packages/services/test/repoWiki packages/ui/test/repoWiki packages/shared/test/repoWiki.test.ts --reporter=dot --silent`, 15 file / 160 article was passed. It covers two types of requests: multiple modellimits, tool cycles/static regression/compression final, old Wiki/Draft read without disk write and normal saveremove old budget, interrupt normal retry, cancel and timeout.
- Pro isolates directory `/tmp/pixcode-todo94-97.qBney3`, source for the baseline HEAD + current source code difference; no modification of the original Pro workspace or user data. Depending on downloads encountered SSH keystroke errors, unlocked or changed credential; rebuild current desktop source code, reusing existing isolation warehouses entirely with SHA 256 lock file.
- Pro official E 2 E:generation-settings,generation-products-wiki Two passes are made. The proof directory: `packages/desktop/.e2e-artifacts/desktop-e2e-20260908161324585-p92955-4b3566c99ee6dd7f` (within the above Pro isolation directory). The first run generated the case still click single disabled level menu, the current UI is fixed, due to test outdated failure; the adjustment to veriy is run again after the fixed value, without changing the product reasoning behavior.
- Second revision: directory/copy/failure page refresh/autorefresh is no longer available for Wiki budget coverage; ModelConfig takes Limit from target view, ModelClient is defaulted, and ultimately Model validation and Option Map remain unchanged. No Factory default value, Provider specification, remote sync or model change in execution.
- UI delete the two entry points and bilingual cases in the shared components, without new style; it cannot be claimed that the mobile phone's host, Windows or real providerrequest have been verified. E 2 E uses the L 2 mock, the actual API field is still responsible for the existing Map contract test.
- The submit scope excludes original supports JsonSchemaOutput renaming and other unsubmited changes; specific commits are tracked by the corresponding Todo 94 submit and the Git history of this execution record.

## Todo 95 A/B Implementation and Review

- Red light: First fix the old 19 special expression and the full rule position; the original configuration equivalent test passed, requeststestfailure missing from three API sub-types. The configuration was then modified, revision 10 → 11, to avoid the same content as the revision.
- `pnpm exec vitest run packages/provider-node/test packages/provider/test packages/model-option-map --reporter=dot --silent`: 24 file / 340 article was passed. The exclusive legal input is a step-by-step comparison of the final JSON; two basic bodies separate the test blank field and the existing field, budget, and null, to prevent omissions from being written to delete. The illegal value is public validationreject, Map is not responsible for the highest ranking.
- The old integrity testassert expression contains `"effort": "max"`, which is no longer applicable to transmission; it is converted to compile the execution of the asserts as a corresponding request, rather than reducing the existence of strings.
- Pro: `desktop-e2e-20260908162732756-p93660-3b18fc076970b932`'s C 91 - 04 ↓ SC 90 - 01 was passed ↓ The new case: Two cards in the WebDriver setValue empty resulted in the inline editor leaving; after the confirmput had entered edit mode and the keyboard was completely replaced, the `desktop-e2e-20260908163135228-p95033-03a4490e97708607` passed and captured the actual Model request. It's not about loosening Map or bypassing save.
- New pending case `provider-reasoning-fallback.test.ts`: True add unknown model, only write values=[high];Personal map is still missing, the network contains four sets of high fields, prototype numbers, original probe Prompt, output 5000 (already with auxiliary call budget), no thinking budget, configuration not rewritten by testrequest. The government has not been able to provide a real quota; it has been subject to manual review and is not good at translating.
- Mechanical control of differences: The new and old built-in JSON are exactly the same after removing revision and reasoning map. The exclusive Rule domain, API/site/template/provider matching, priority, modelcapability, maxOutputTokens Map are all unchanged; Runtime is unchanged.
- True semantics changes only in the bottom line: when a known model is included under an API without a dedicated Map, it goes from `{}` to an explicit closefield; this is a confirmed B boundary, not claiming all compatible APIs to be intact. Map-only user, fixed configurationcontinue is covered by the original Overlay authority.
- C Unimplemented: Asked to delay the closelevel renaming or continue design source compatible; unanswered, keep off/nothink, native none unmoving. You can't do A/B to cover up C.
- Todo 96 explicitly accessed Subagent: Recommended that the Agent parse and freeze the public getView of the Host before the subtask is commissioned, not change the configuration, not return the parent model; strict protocol extension is required, for user decision.

## The process recording of Todo 96 is not yet complete)

- The first group shared identity/Bot test: 5 file/37 article passed; the old string retains the explicit identity, model and level even when the candidate is empty. delete BotsRepo migration in context and readMigrationAccountAccess on Host, without affecting the actual connection settings migration/OAuth.
- Automation/Wiki: Remove the injected feedback for migration only and convert it to storage + static conversion; the relevant 2 file / 76 article will be run again via the following full amount: Keep new fields prioritized, SQL NULL and JSON null distinguished, CAS, old files not rewritten.
- Session: First complete the real SQLite restoretest, and recover the three original intent to be lost (deleted Provider, deleted model, default level) After the 12 article was corrected, Runtime still only binding Registry verifysuccess selection, restoreresult returns save intent.
- The Session Store has removed the migration parsing reset and retained transaction/CAS; the old asyncaccount is waiting for the test to be changed to an offline import, concurrency idempotency and new selection priority test with no account interface.
- knip The unused item in the entire archive checkreport is not deleted according to this batch;dep:refs gives a reference to the protocol symbols in the host, but misses the independent Agent workspace, and uses additional rg to track Agent import, protocol strings and tests to avoid misdeleted.

### Todo 96 Core Verify and Second Trial

- The root workspace 28 file / 438 is used by: Bot group, Subagents, Automation Repo, Wiki selection, PixCodeAgentService, shared identity, Account resolver, Host sending, Draft control. Agent 6 file / 73 article is used by: real SQLite migration, App/Protocol restore, Subagent initialization and cold restore. The first time Agent test hit old adapters dist, rebuilt contracts/adapters and ran again without changing the assert to cover up the old build.
- `pnpm typecheck`, `pnpm lint` and Agent bootstrap typecheck are passed; Lint 41 warns / 0 error. Finally, Cleanup has an unused item alternative, which does not claim to be a complete zero-box warning.
- delete `session/resolveLegacyModelProvider` RPCs for old migration, Host installation back-up and Agent insertion; real account connection migration/OAuth query is not active. The protocol restoretest covers continuous/replayable at the same time, and theassertrestore does not send the migration RPC.
- The bot menu was originally across Workspace, but the global cache will show the model of the other host after the target view failure; delete the cache and local path, the original permanent selection remains unchanged, and read back normally after the targetrestore. Regression test explicitly save real Bot context after covering different remote identities of the same path, and cannot pretend to switch successfully with unpersistence test context.
- Pro `desktop-e2e-20260908170825961-p95934-accbbb3745ff04c4`: SR 87 - 01 ↓ SR 87 - 06 / SM 96 - 02 / 05 Two passes have been passed. The latter implanted the old SQLite selection after the Electron stop was isolated; the current Team does not affect its fixed move to Individual, the actual request for Run now uses Team/high, the original intent for the task and the old roll rows remain. The case is pending pending.
- Second trial: No new storage version; no history-message modification; selection is being performed; no pre-send sync; no ticket is being sent. Runtime ultimately retains Registry validation, but is no longer intended to be deleted from restoreresult. Automations pre-migration calls, Repo ensureReady actually guarantees offline migration is complete.
- Remains: The executive side of the public parsing protocol for the explicit Subagent; Markdown current memory import will be replaced by the Todo 97 user directory native migration, not completing this transition state as a final one. The real SSH and mobile phones have not been tested.

## Todo 97 Core Implementation and Secondary Trial

- Sharing the official Markdown codec with Node filemigration; Host, Independent Agent, user directory, project/plugin, and write-in. delete full profile memory identity conversion, Markdown intermediate read and Host repeat parser.
- Install JSON to import and drop to the disk and then formally read the new map; the new value is empty/bad/missing level and cannot be resurrected from rolling back the old map.
- The following is a list of the most common types of storage devices. The thought level confirm of a session entry is staging a pre-release writing method that moves it from a normal codec to a SQLite migrationentry point; the history message shows the decoder is saved, not to be confused with currentselectionrestore. [Audit sheet](todo97-selection-storage-audit.md)
- The 61 file/ 900 article, and the 17 file/ 201 article, are used to extend regression through. Secondary add custom: Provider ID code red light, after modification share 3 file/ 25 article was adopted. The root typecheck/lint, Agent bootstrap typecheck is passed.
- Pro `desktop-e2e-20260908172422561-p96860-3f1d8f499a4468d5`: SE 3 articles + I 20 together pass the 4 article, save the product and verify the actual childrequest respectively; the final source code is repeatedly run by `desktop-e2e-20260908173630157-p97784-4db43b3562850f6d` and the same 4 article passes.
- Small block continuue notebook: Wiki Old fileread does not write to disk with 97 once disc disc disc disc conflict, has requested a ruling; not authorized to write to disk. The first is the use of a mobile phone. The unreleased middle mode is not opposite to migration, and the off-peak ticket exception is unchanged.

## Final combined regression and recent quality review

- [The first is the "Too 88 97 Quality Review".](todo88-97-final-quality-review.md) is out of the box, and the two new fields of the second discovery, which contained the round itself, are overcompatible; they are compressed with negative to test. 13 file/ 184 article and Wiki UI 5 file/ 25 article are passed, root typecheck/lint is passed through the 39 warning/ 0 error. The file changes have been saved, and only two unused items are used in this cleanup round.
- Recent settings/account additions 29 file/420 article, connection migration and option additions 6 file/62 article are passed; groups have overlapping, non-aggregated numbers.
- Pro `desktop-e2e-20260908173912732-p98589-498cb410db57162d`: 13 is a real remote jump; 1 is a real remote jump; `desktop-e2e-20260908174309069-p99900-5e27de7ecbaf9767` is a 20: two Wikis, a Probe, an API subset, a Subagent I, 5, and 5 / is a.
- 94 `a56dc32c26`, 95 A/B `9b0f11e996`, 96 core `dd38abe9fb`, 97 core `0c32ba2b59` has been submitted. Subsequent secondary hearings and postponed results see corresponding commit/final reply; not to be written as execution pending judgment.

### Push and submit version add-ons

- `a0f686fc38` after the second hearing patch, normal `git push origin HEAD:provider-refactor-e2e-recovery` success. The direct/related single-pass of the pre-push lint and 103 changefiletrigger without bypassing the hook; the actual remote moves from `7cd5f57462` forward to `a0f686fc38`.
- The original workspace 7 overlapping source/testfile user has unsubmited modification, unmixed submission. In Pro isolation copy, replace this 7 file with the HEADversion, and run the Wiki, old Providerimport, protocoltest, 11 file/ 198 sections, to avoid relying on unsubmitted changes to green.
- There was no push to 2, with subsequent staging or release web; no cell phone/real SSH skip items or pending manual review as completed. The 95 C, 96 protocol, 97 Wiki, and the three judgments are to continue.

### SA 97 - 09 performs side-supplementing

- In Agent `packages/bootstrap/tests/subagents.test.ts`, the user/project/plugin controls in the same round of loading are complemented: three of the same old Provider configuration, two consecutive real loader executions, the Provider part of the user file that modifies the model only, the project/plugin file bytes and the explicit old identity unchanged. This does not imply that the plugin will not migrate by statistical calling only; this does not imply that the subtask actually requestverify.
- The two files 9 were passed by the Agent initialization/loader; the root `pnpm typecheck`, `pnpm lint` (39 warning/ 0 error) and the Agent bootstrap typecheck were passed again. This time, the scope of the decision was only strengthened to protect the test, not to change the behavior of the product, and not to exceed the three limits of the decision-making process.
