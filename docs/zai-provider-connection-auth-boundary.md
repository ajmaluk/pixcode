# PixCode / account provider Provider Family Domain Boundary

> **Historical implementation note, replaced by Provider Refactor's Provider Group, Account Overlay, and Access Config.** `AppSettings.providerFamilyDomain`, `ModelProviderService`, and the Registry filtering chain in this document are no longer the current Provider source of truth. See the current design at `docs/working-memory/provider-refactor/design/`.

The mutual-exclusion boundary for PixCode's built-in PixCode / account provider model providers is determined by the provider family domain after the user connects successfully. OAuth login state still records the current login provider, but it is no longer the sole source of truth for the model provider runtime domain.

## Source of Truth

- The current model provider runtime domain uses `AppSettings.providerFamilyDomain`, with values `"zai"` or `"account-provider"`.
- `providerFamilyDomain` is written only after OAuth login succeeds or an API Key is saved successfully in WelcomeScreen.
- `providerFamilyDomainMigrated` marks whether old data has already been migrated, preventing old `oauth:active_provider` from automatically restoring it after the user logs out.
- The current App OAuth login provider continues to use `oauth:active_provider`, representing only authentication facts.
- The PixCode login mirror uses `oauth:zai:*`, where `pixcodejwttoken` is the JWT for the PixCode Start Plan runtime.
- The account provider login mirror uses `oauth:account-provider:*`.
- An independent provider connection is no longer used as the source of truth.

## Mutual-Exclusion Rules

- When `providerFamilyDomain` is not selected, WelcomeScreen shows PixCode and account provider connection entries.
- When `providerFamilyDomain === "zai"`, the PixCode group is available, and the account provider group is system-disabled and filtered from the provider registry.
- When `providerFamilyDomain === "account-provider"`, the account provider group is available, and the PixCode group is system-disabled and filtered from the provider registry.
- Switching to another provider family takes effect only after OAuth login succeeds or an API Key is saved successfully; cancellation or failure does not change the current domain.
- ModelProviderService clears derived apiKeys for non-current domains and writes `systemDisabledReason: "oauth_provider_inactive"`. That reason keeps its historical name; its current meaning is that the provider family is inactive.
- Unlink for PixCode / account provider providers is equivalent to App logout for the corresponding active provider; there is no longer an independent provider connection unlink interface.
- PixCode logout also clears derived apiKey / availability for `builtin:pixcode-coding-plan` and `builtin:pixcode-start-plan`; account provider logout clears `builtin:account-provider-coding-plan`.
- When logging out/unlinking the current `providerFamilyDomain` or deleting the last available credential in the current domain, clear `providerFamilyDomain` and update `providerFamilyDomainUpdatedAt`. `providerFamilyDomainMigrated` remains true.

## Runtime Projection

- The Provider registry syncs only the PixCode / account provider group corresponding to the current `providerFamilyDomain`.
- PixCode Start Plan projects `pixcodejwttoken` into the registry only when `providerFamilyDomain === "zai"`.
- Coding Plan key refresh should occur only after login or explicit Connect; ordinary preset metadata sync does not restore old keys across providers.

## Data Migration

- If `providerFamilyDomain` already exists, do not overwrite the user's choice.
- If `providerFamilyDomain` does not exist and `providerFamilyDomainMigrated !== true`, perform a one-time migration from old state at startup:
  - When `oauth:active_provider` is `"zai"` or `"account-provider"`, write the same domain.
  - When there is no active provider but only one family has locally available credentials, write that family.
  - When both sides have credentials or neither side has credentials, do not write a domain; wait for WelcomeScreen to let the user choose.
- Regardless of whether inference succeeds, write `providerFamilyDomainMigrated = true` to avoid repeated migration later.
