# Todo 94: Wiki remove manual maximum output settings, unified using the model Limit

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: Implementation, review, local validation with Pro official Electron E 2 E completed; 2026-09-08. The phone/Windows test is still on the books. The following is a list of the most common types of data processing: Users have confirmed: complete unification of the model Limit; delete manual max output; Catalog/Page independent budget; officially halve and increase budget with special retry. Keeping the interception testing and normal failure retry. 2026-09-09 storage decision adds: Users request to retain the previously released old field for practical rolling; normal save retains the original maxOutputTokens of the old Wiki/Draft, but the new version no longer uses or generates this preference. The first is the [Todo104 §6.18](./todo-104-pre-release-schema-review.md) (m 2 original Todo 99). This is a modified code; the original implementation record does not indicate that the add-on is complete. [94 97 performing record](../research/todo94-97-execution-and-review.md)

## 1. Current facts and issues

- `RepoWikiPane.tsx` provides output budget selection in unproduced cards and in the existing Wiki toolbar; the option is 16,384 / 32,768 / 65,536.
- `repoWikiStore.ts` save `maxOutputTokens` and touched state; share the Generate / RegenerateFailedPages parameter and `generationOptions` also carry the value.
- `repoWikiService.ts` will use the selected budget for Catalog, and Page will use half of it; automatic refresh, failure pages will be aligned along the old generating settings.
- `repoWikiLimits.ts` also has a default budget for Catalog 16,384 / Page 8,192 and a rescue retry for budget improvements after the cut.
- `repoWikiProviderRegistryModelConfig.ts` has been derived from the model configuration of the target host. This is the limit of `type: limit`, not another numerical field called `limit`. `optionSpecs.maxOutputTokens.max`
- Therefore, removing controls alone cannot complete the request: the old save value and the back-end default budget will still limit the request.

## 2: Final decision

| project                                          | Decision/planning                                                                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manual output budget entry point                 | Remove; ungenerated; re-generate the entry point consistency, desktop and web sharing behavior                                                    |
| Wiki independent output budget state             | No more maintaining, submitting or saving; remove corresponding touched, type, constant, text and useless helper                                  |
| The actual request limit                         | Limit with targetmodelcurrent effective configuration; with unified Model validation and Option Map, without handwriting the providerrequestfield |
| Catalogue / Page Fixed budget and halving        | delete; directory and text use model Limit directly, excluding the Wiki's private output budget                                                   |
| Special retry for budget increase after cutbacks | delete; no longer raise the budget or grant an additional budget rescue retry, no higher budget can be raised with the full Limit                 |
| Output interrupt detection                       | Save content after the limit is reached                                                                                                           |
| The average failure retreat, the timeout         | Keep original semantics and do not retry the system using this                                                                                    |
| The number of pages in the directory             | Keep in mind, they're not the biggest outputsetting models                                                                                        |

The limit indicates the maximum output allowed, without requiring the model to be filled; a larger limit may make a single response longer, and cannot be completely consistent with the time and cost of the commitment.

## 3. The only source of fact and the boundary of old data

```text
Wiki The analysis is ModelSelection + target Host modelconfiguration
                       |
                       v
             Model requested Limit
                       |
                       v
           Unity Model validation / Option Map
                       |
                       v
                 providerrequest

Old Wiki / Draft The Hands maxOutputTokens -- No more in the new request
```

- Do not prefer Personal Provider Config write Wiki, do not modify the user model configuration, do not extend the model's own limit.
- The old Wiki/Draft is still readable; the history manual budget is ignored, not because the old field exists. Save the field, do not copy history files, and do not create new data versions.
- First generate, re-generate, fail page patch, task end automatic refresh are all covered; check whether the old Selection can carry the option, to avoid the remaining values from other paths being covered again.
- No dynamic change of model or mandatory remotesync is added to the production process; the existing model is frozen, the boundaries of target host and workspaceIdentity are replicated.
- When implemented, first confirm that the Unified Requestentry Point can use Limit when the option is missing, and use it as a priority; no model default value can be parsed to delete Wiki settingsnew.

## 4. Effects and execution order

| Levels                     | Check and change                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI / draft                 | RepoWikiPane, repoWikiStore; delete controls, state, replenish and submit parameters; cleanup of binary language cases and exclusive test ID references |
| Shared contracts / storage | shared/repo-wiki.ts,repoWikiStorage;remove new requests and manual budget in new records, old recordings are ignored                                    |
| Service / request          | repoWikiService,ModelClient,Generator,Catalog/Page Tool Agent,Limits; closed-door covers parameters and paths for generating                            |
| Keeping the border         | Modelselection and Reasoning, generating language/chart/timeout/ordinary retry, workspace isolation, remote attachment and message flow semantics       |

1. The `docs/repo-wiki.md` budget agreement has been confirmed in accordance with section 2, to avoid any new or old regulatory contradictions.
2. First, the test file is replenished and interacted with E 2 E, then deleted; it involves keeping other workers' changes when the test file has been modified.
3. Cleanupreference, update function chart, as appropriate, reviews all generated entry points, and no Wiki private default limits remain.
4. Perform type check, Lint, related single-testing and MacBook Pro E 2 E, recording the submission after the unverify item.

## 5. Acceptance list

- [x] The unproduced cards and the existing Wiki toolbars no longer have the maximum outputselection, and other settings remain the same as the generated actions.
- [x] The actual output limits for Catalog, Page, toolrequest, static regression and compression final all comply with the final decision.
- [x] With different modellimitverifyrequest, no 16 K default, Page halving, old save budget leakage; the API requestfield is still determined by the respective Map.
- [x] delete rescue retry and exclusive constants, states and parameters for budget improvements; do not interrupt additional budget upgrade calls.
- [x] The old record with maxOutputTokens can still be viewed, reproduced, refreshed, and automatically refreshed; the new record no longer has persistence preference.
- [x] Modeloutput interrupts are still considered incomplete; normal failure retry, stop, timeout and page number/tool resource limits do not degrade.
- [ ] Desktop and mobile Web layout, no entry points left in both themes and bilingual cases; remote request configuration using target host.
- [x] record implementation of submit, veriycommand, testresult, review conclusions and any pending decision; not executed cannot be marked as completed.
