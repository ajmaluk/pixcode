# Todo 161: CLI old config.json first migration maintains outputlimit

state: 2026-10-14 has been approved for re-transport, production repair based on the latest staging; 61's directed regression and necessary static check have been passed; currentverifyrecord see end section. 9 Monthly Results are preserved as historical evidence.

## Background and conclusions of the investigation

The evaluation team still uses the old `config.json` definitions Provider and modeloutputlimit under the CLI configurationdirectory, and needs to retain this value when first importing a new Provider configuration.

- The default source is `~/.pixcode/cli/config.json`, which is positioned by `getDefaultConfigPath()`; the existing `legacyCliUserConfigFilePath` injected entry point of Standalone remains available.
- [Old-form parser](../../../../apps/pixcode-cli/packages/bootstrap/src/app/legacy-cli-model-config.ts) has already adopted the `maxOutputTokens`, `limit.output` and `options` models.
- [CLI importers](../../../../apps/pixcode-cli/packages/bootstrap/src/app/legacy-cli-personal-provider-config-importer.ts) members project only to `contextWindow`, and createmodelrule also skips contextless members, causing outputlimit loss.
- [The old configuration test](../../../../apps/pixcode-cli/packages/adapters/tests/config.test.ts) records are prioritized as `limit.output` → `options.max_tokens` → model top level `maxOutputTokens`.
- [currentimporttest](../../../../apps/pixcode-cli/packages/bootstrap/tests/legacy-cli-personal-provider-config-importer.test.ts) still has an assert of outputlimit bias in migration history model options, which needs to be adjusted according to this ruling.

2026-09-16 is running a CLI importtest when investigating, 13 is subject to 5 failure, which mainly involves tests still in the old sequential structure assert; this is evidence of pre-modification, not the result of this correction. Current machines do not have the default old configuration file, have not verified the actual sample of the evaluation team, and do not save Key or complete user configuration. 8

## Confirmed scope of field agreement

1. Only modify **Standalone CLI's old configuration for the first time import**, and input to the old user file `provider.<providerId>.models.<modelId>`. Filter the existing Provider ID, source, delete items and repeat member rules.
2. The outputlimit is `limit.output` → `options.max_tokens` → `maxOutputTokens`, which is a valid positive integer, and the write corresponds to the new modelrule `config.optionSpecs.maxOutputTokens.max`. It does not materialise the entire Built-in model configuration, does not copy API parameter mapping or arbitrary options; map continue is provided by the existing configuration synthesis chain.
3. Models with only output limits and no `contextWindow` must also generate a rule; both are kept at the same time. Both maintain existing behavior when missing, and the outputfield does not write default value when missing.
4. The illegal values do not enter the new configuration, maintaining the input validation boundary of the existing parser; clarify the priorities of the test legitimate candidate and the processing of illegal options values, without the use of implicit numerical conversion to accept strings or subnumbers.
5. **Migration users are not processed\*\*** The official Personal configuration is a direct read behavior that does not replace, overwrite, add migration versions or tags, or continue to read old files when it exists. The evaluation of whether the output limit is restarted after modification in the old file is still subject to this first import limit.
6. `legacyPersonalProviderConfigImporter` does not change the desktop, and does not import the output values in the old Store, project configuration or environment variables of the desktop. Keep the original CLI file and write it in duplicate.
7. The `options.extra_body.max_tokens`, `max_completion_tokens`, etc. are not extended to additional compatible fields, and do not change the reasoning level, account, defaultselection or other migrationsemantics; this item only implements the three outputlimit fields confirmed this time.

The only persistence owner of [Todo33](todo-33-personal-provider-config-file-cutover.md) along the migration and execution sequence:

```text
Standalone Provider Runtime
  → Personal Repository Check the official file
      ├─ It's already: read official configuration, end old fileimport
      └─ Not available: Check in the lock → CLI Legacy Importer Read old config.json
                 → Mining context / output The rare rule
                 → Atomic saving Personal configuration → Registry Synthesis → Normal model request
```

This rule replaces the CLI importtest outputlimit not to migrate the expected; not to extend the compatible range of desktop or already migrated users.

## Implementation and Acceptance

- [x] The current migration specification is synchronized to the final agreement before implementation; the history record is maintained to avoid describing the old phase as current behavior.
- [x] Pre-add regression: three fields are migration, prioritizing when they exist, only output, context and output are co-existing, output is missing, and the unlawful values are filtered, delete and repeat model are filtered; the old implementation will lose value, and the CLI importer will be modified.
- [x] Fix the importtestfile's obsolete sequentialized assert, prioritizing the assertcurrent formal rule and field; no sequential modification assert will be extended to other product semantics changes.
- [x] Using the temporary CLI configurationdirectory and offline Provider fixture, cover the old fileread → First Import → Official Filesave with Re-read → Registry synthesis; assert explicit output values are retained; API maps are still inherited; the old file content remains unchanged.
- [x] When the official configuration is in place, change the old fileoutput value and restart, and confirm that no reimport is made; this item does not promise to continue reading the evaluation of the old configuration.
- [x] The local scripted Provider captures the actual CLI model request, proving the migration value to the corresponding API output budget field; verifies the request with no JSON savesuccess, no real Key or paid model.
- [x] Run the affected test, typecheck, lint, architecture check and self-assess according to the CLI rule; clearly distinguish between failures, current results and unverified items. Testcommand can start with `pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/legacy-cli-personal-provider-config-importer.test.ts` and cannot be verified using root monometry instead of CLI.

## 2026-09-17 Implementation with veriyrecord

Production modification only in CLI Legacy Importer: take a finite positive integer with a confirmed priority, generate a rare rule for the output-only or context/output model; do not change parser, desktop importer, repository lifecycle or persistence Schema. The current configuration specification has been synchronized with the subsequent decision of Todo 35 and the old importtest has been changed to the currentrule structure assert.

- In the 34, the 17 failure, which is a failure to implement without modification, is a failure to correctly execute the output rule; the 40 is passed after modification of the import, field boundaries, defaultselection integration and localrequest integration. The process Registry and model factory call-in test were also run, and 19 was passed, adding 59 to the list.
- The new runtime test starts with the temporary CLI `config.json`, the real Standalone combination root, the Personal file and the Registry, and sends the real SDK request to the local HTTP fixture. `max_tokens`, `max_completion_tokens`, and `max_output_tokens` of the three APIs were all captured in `24000`; the request budget was not specified manually from the test caller. The veriytarget is the output parameter, and does not represent the success of the upstream model generation. 400
- The official file has been deleted; even if the old file is changed to `8000`, the Registry is still `24000`, and the official file bytes remain unchanged. First import also confirms the old file bytes remain unchanged, with no real key or paid model access.
- `pnpm typecheck`, `pnpm lint` (54 warnings / 0 errors) and `pnpm architecture:check --changed` (0 violations) were passed. CLI in architecture policy is a legacy module, which is not guaranteed to be fully functional by blocking access. `pnpm --dir apps/pixcode-cli typecheck` 28
- This time, the local lint, format check, and diff and document link check of the TypeScript file 4 were passed.
- `pnpm --dir apps/pixcode-cli lint` failure: For example, unmodified `contracts/src/workflow/index.ts`, `interfaces/session-store.port.ts`, `interfaces/browser-control.port.ts`, `events/event-reducer.ts`, `model/index.ts` together with 5, `max-lines` error; Bootstrap and `plugins.ts` are both limited superfiles. The above example is unchanged compared to HEAD. The system does not reverse failure by changing the rule or extending it.

Unverified true team configuration, external model success response, Windows/macOS server; this item does not change desktop or mobile interaction. The full CLI lint has not been closed, and does not claim to verify all of the validity; users know of the existing line number error and explicitly request direct commit, this time by submitting authorizations and keeping the failurerecord. Workspace also contains other task changes that have not been modified or included in this section.

## 2026-10-14 Is staging-based re-port

The old repaired submit `bb7f88002c` remained in the old feature branch and did not enter staging. This time, the `5e74234f49` has established an independent repair branch, which only transfers this repair, test and specification, not to other functions of the old branch.

- The output conversion logic follows the original fix; current staging tests have modified the sequencing structure, retaining these assert, and only increasing the output budget expected.
- The actual operation of Discovery `createSqliteSessionStore()` has become async factory; request integrated screening equipment is changed to wait for initialization, production storage and request links remain unchanged.
- Before the production was implemented, the 34 importregression of the 17 object lost output limit failure; the corresponding 6 testfile was passed after the repair, including the regression of the original calling partynew. 61
- The real SDK requests for all three APIs are captured by the local HTTP fixture to `24000`; the official file reads, the old file remains unchanged, the restart and the reimport are still accepted. The fixture returns 400 as a test design for actively terminating a request, not an external model success response.
- Root affected Preview and formal execution are both 0 / 2633; CLI is not part of the root test suite and is covered by the above CLI directed regression. The full scale test was not performed.
- Root lint for `pnpm typecheck` errors / `typecheck` warnings, CLI lint for 30 errors / 0 warnings, and otherwise accepting the number of marches on the original 14 type according to the existing policy. This time, there is no longer a block of lines in the 9. 210 0 68
- `pnpm architecture:check --changed` is used for 0 violations; 4 is a typeScript file that is passed by CLI with its own formatter check, diff, document reference and open source vocabulary check. Veriycurrenttask only, not extended to full test.
- Real-time configuration evaluation, external model success response and Windows/macOS server not verified. The product range is still limited to the first migration of CLI; local branch preparation does not mean that remote staging has been integrated.
