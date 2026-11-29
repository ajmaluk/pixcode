# Provider branch joined staging: 2026-09-12

## Target and boundaries

- `provider-stabilization-20260911`, formerly `2fece1a06e`; `75021ca5b5` of fixed source `origin/staging` (new submission of 8)
- Regular merge keeps both sides' history, does not re-create source submissions, does not use our/their entire file; does not release applications or online Provider configuration.
- Todo 133 / 141 keeps the Draft; not changing the request security validation, account sync, database emigration, running model or mobile phone restore protocol incidentally.

## Source Decision and Double Review

| The source                               | Behavior and treatment                                                                                                | Interaction and Conclusions with this Branch                                                                         |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `6de4b30fa6`                             | Crashpad Notes and V 8 OOM summary; complete                                                                          | Main Diagnostic boundaries, not changing Provider or sessionstate                                                    |
| `1a01204a8b`                             | Diff/code high brightness unified using WASM engine; complete preservation                                            | Worker is consistent with the entry point all over the main thread, without modifying the modeleditor                |
| `c8b578f771`                             | The number of bullet points for each overattachment; complete retention                                               | Composer shared with Sharedefaultselection, but attachment scope and model/model draft are independent of each other |
| `ff0f3a5274`                             | The macOS development package retains the relative symbol links, upgrade cache fingerprints; the complete retains the | No changes to the formal packages, model configurations and data directories                                         |
| `df72056924`                             | The official MCP credential validity log is weighted by hourly barrel; complete reservation                           | Only affecting diagnosis, not changing authentication and rights judgement, modelrequest security validation         |
| `75021ca5b5`, `eb71ba51c2`, `6121d8ba48` | Source mergesubmit; retaining the true history                                                                        | File differences The above functional group is permissible and not replicated                                        |

No obvious conflict, no file changes on either side; source 20 file is preserved in the candidate's original form. Reverse verification: This branch Header/security validation, modeleditors, Start visual markers, reasoning blank drafts, first sharefaultselection, and directory changes are all retained. The configurations submit and the share context_refs link in `SessionPane` / `ConversationComposer` were not rewritten by the merger.

## The first is the "M.R. impact" add-on.

- In the functional graph `codeSeeds`, the current branch diff is scanned and read as follows: hit modelcapability,Provider settings,share sequence, and model IO/history reasoning node in the same runner file.
- must-inspect:settings page → editdraft → Personal configuration;shareresult → Independent Composer draft → Existing Submission;Builtin → Registry → Hitting View; performing environment Header → Model Adapter → requesting security validation
- should-inspect: public model exports such as shared model selection, validation of the registry, title/connectiontest etc. The following is a list of the most commonly used methods for running history messages, queue and ticket.
- owner/drop: edit is temporarily stored as a UI draft, save is still Personal; share only initializes the recipient's independent draft, and sends only submit; capability and model are still in Registry release. The mobile shared-host and desktop continuous/replayable delivery semantics remain the same.
- The file assignment is not business dependent: runner only enters defaultheaders, and does not claim to modify history logic restore/Model IO.
- The following are the differences: AGENTS Visualized rule and Todo 133 / 141 draft only documents; other diff for the above function support spec, i 18 n, single measurement/browser fixture. The diagnosis/diff/attachment/packing/MCP log of staging is a reservation of this integration and does not constitute an additional difference in MR relative to staging.
- The environment has no Codegraph, no automatic callers/impact query; it uses real graph seeds, a jump relationship, precise reading and test calls, and no automatic full-volume scan.
- Graph drift: The old ContextChip node/side and some of the old provider field descriptions are still being maintained separately; this branch has been seeded in the true seeds of the Todo 139 updateshare surface. The merger did not extend the entire chart.

## Verify

- merge candidate targeted monoreference: 12 file, 126 item passed, covering all source monoreference and Composer draft/submit/sharereference, and MCS directory and time.
- `pnpm typecheck`: Passed by.
- `pnpm lint`: By way, the 42 article has a warning, 0 error.
- `pnpm architecture:check --changed`: 0 was violated before and after the merger; `git diff --check` was approved.
- log: `/tmp/staging-merge-20260912-{unit,typecheck,lint}.log`.
- The function verify along the actual evidence of Todo 134 / 135 / 137 / 138 and `todos-136-139-140-review-20260912.md` without running back the cost of writing history.
- The wheel is not running the native Electron, real macOS/SSH/mobile and online model request. Todo 139's public share → Original SessionPane → First RPC joint acceptance is still maintained; there are already ox-alpha domain test baseline failures that are not extended, not written in full green.

## Delivery

The user requested to submit the actual merge, push and create the pixcode-mr workflow to the staging MR; not automatically merge into the MR; not modify the actual user configuration.

## The new rules for the use of the Internet are:

- Forced pre-push full-size single-scale testing has resulted in two failures. The ox-alpha Responses test still requires a single disabled, with the general two-tier conflict resolved with this branch Todo 138; only aligned assert, and complement enabled mapping as high veri, without modifying configuration.
- Memory covers the original case in the file system and is stable: the same inode, the same length of closely adjacent write may retain the same time loop, and the fixture does not ensure observable fileversion changes. The test read is set to a fixed old value before the initial mtime is started, and then updated by the native write natural; still verify the true IO with the service rejects, without sleep, without mocking the final error.
- Memory testing and production implementation are similar to origin/staging. This time, only the test prefix is determined; the same identity/length/time loop content changes may not be able to detect the existing design limitation still exists through stat, without claiming to have been fixed, not extended to the correct hash or lock mechanism.
