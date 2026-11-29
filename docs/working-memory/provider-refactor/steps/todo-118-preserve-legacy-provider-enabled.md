# Todo 118: Provider migration keeps users from activating state for the first time

> state: 2026-09-11 has achieved its first import fix, a targeted test and local review have been passed; account cannot be disabled joint acceptance with Todo 117, and the entire final acceptance is still pending. The user's real configuration is not changed.

> The latest ruling: Cancel all of the old disable of the built-in account provider, no longer allowing disable; no longer waiting to distinguish its disable from the user or the system generated. Manual Key Provider maintains disabled capability, and template creates is not the same as an in-built account. The current accountwrite/parsing constraints are assumed by Todo 117, which is responsible for the first migration.

## Confirmed issues

`origin/staging_backup` is the old-form base line. The old configuration save Provider outer layer `enabled`, and the reader can read it correctly from the outer layer or the old `pixcode.enabled`. The current `importLegacyPersonalProviderConfig()` create the new Provider rule without copying the field, while the public Resolver uses `rule.enabled?? true`.

```text
The old configuration enabled=false
  → Readers are retained false
  → Importing Missed enabled
  → New rule enabled The lack of
  → Resolver defaultenable
```

The actual importer and Resolver have been called to verify offline memory: the old values of the custom provider are `false`, `true` respectively. When the default is enabled, the importresult is enabled and the parsing result is true. It is not a fake UI display, nor does it require special models or complex operations to trigger.

The following entry points:

- `packages/services/src/model-provider/legacyPixCodeConfigProviderReader.ts`
- `packages/services/src/model-provider/legacyPersonalProviderConfigImporter.ts`
- `packages/provider/src/resolver.ts`
- `packages/services/test/legacyPersonalProviderConfigImporter.test.ts`
- `packages/services/test/legacyProviderUpgrade.test.ts`

## Restoration of scope and boundaries

1. Custom Provider: retains the old boot intent and writes the specified `enabled` to the new **Provider rule outer layer**, which is the same layer as `providerId`, without writing it into `config` or modelrule. false,true is preserved as it was, and the missing remains missing; no changes to the Resolver's unified default behavior.
2. Do not turn Provider disable into a separate disablemodel, do not clear Key, model member, history selection, and do not affect the execution of a fixed run. No change in account domain, plan or rights.
3. Old built-in account status: no import enabled = false, no longer distinguishing between user disable or system disable due to login, connection, privilege failure. Account Provider is reconstructed according to current configuration, and still complies with connection, rights, credential and model execution requirements; not mandatory execution.
4. The old `builtin:account-provider / builtin:pixcode` API identity along Todo 35 only moved the Key, without rescuing the established boundaries of the old enabled, without extending the identity migration with this project. After migration, the manual Key instance can still be activated by the user; other manual instances of creating preset templates do not apply to account disablerule.
5. This item first corrects the first import. New manual key configuration that has completed migration cannot be automatically covered from the old file: new and old enabled inconsistencies may include active changes after migration. The account enabled = false by Todo 117's new unified semantics makes it non-reproducible, without re-running migration or re-reading old files. The remedy provided by the Migration Handling Provider is not automatically implemented in this section.
6. The original old configuration is retained, not covered, not duplicated; the old field is read back when not running new. thinkinglevelmigration omission is also corrected by Todo 121 and is not included in this item.

## Acceptance and Review

- [ ] The test is distinguishable: the old custom provider is false/true/missing, the old file is read, the import, the new format is saved, the rest is read and the Resolver is expected.
- [ ] Using an offline fixture with a valid Key positioning and complete model configuration, false unrelease is possible for the model to be executed; true and default are still bound by conditions such as public configuration integrity, and are not allowed to release execution eligibility.
- [ ] The old outer layer is enabled with the read priority of the old extension field, veriy the new field is in the rule outer layer, Schema is acceptable; the original configuration content remains the same.
- [ ] Verify the built-in API/account branch: the old API only moved the Key; the old account disable not imported, and no system disabledReason is blocked. The Verify account with Todo 117 is not disable, and the manual Key and model are not affected.
- [ ] Keep the first import limit: no repeat import when a new configuration exists, and no user activation after upgrading.
- [ ] check and update the expected of the old migration test; testinput enabled=false has been enabled but has not been activated, and cannot continue as evidence of the act's passing.
- [ ] The batch completed the relevant single-test, typecheck, lint, architectural check and complete review; record running veriy and untest restrictions. Current does not execute product regression at the documentary stage alone.

The first time the migration keeps the manual provider activated, the built-in account canceldisable, the remedies of the already migration manual users are not within range and do not replace each other. The user will no longer have to decide on the identity of the user.

## Implementation and Review of this Round

Importers are enabled only in the custom branch write explicit outer layer, missing remains missing; the built-in identity branch remains unchanged. The parametric case of Resolver has been duplicated and three testfile 20 items have been passed after the fix; the external layer has been covered with the extension field priority, the new version is read over, the active reboot after the upgrade is stopped, the import is not repeated, the old file bytes remain unchanged from the actual Registry release. The root typecheck, lint, 0 errors, 41 has warnings, architecture, and 0 violations.

Local review is not introduced when running, old field reads, data corrections, key/model level reset or identity guess. Todo 117 combined batch has veriyaccountceldisable and qualification check not loosened; first migration adds with/unlawful system DisabledReason and enabled but missing Key cannot execute assert passing. The code required for the list has been covered with offline links, and the entire batch is finally delivered and reviewed. The full batch record is [Execution of accounts](./provider-stabilization-20260911-execution.md).
