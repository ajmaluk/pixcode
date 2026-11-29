# Coding Plan Upgrade Entry Decoupling

## Background

Historically, after multiple entries clicked "Upgrade Coding Plan", they would jump to the Model Provider settings page and then use upgrade fields on the Model Provider target to make `ModelProviderSection` select the corresponding provider and expand the purchase panel. This binds the purchase flow to the model configuration page's navigation state, causing external upgrade entries to depend on the provider family's selected key, connection-method fallback, and settings-page hydration timing.

## Goal

- The "Upgrade Coding Plan" entry is uniformly carried by a UI-level dialog capability and is not mounted on external jump intent in `SettingsPage`, `App`, workspace shell, or `ModelProviderSection`.
- The upgrade entry no longer uses `codingPlanUpgrade*` settings intent; the entry component directly calls `useCodingPlanUpgradeDialog().openCodingPlanUpgrade(target)`.
- Old Model Provider / Settings upgrade jump fields retain no compatibility; upgrade behavior must be invoked directly by the actual entry.
- The Model Provider settings page continues to be responsible only for provider configuration, connection-method switching, and status-card display; Subscribe / Upgrade inside a status card is only a local entry and does not serve as the host for external entries.
- External entries no longer open Settings; after the upgrade panel closes, the user naturally remains in the current workspace.

## Interaction Chain

Unified entry:

```text
Sidebar / Chat quota / Input toolbar / Settings model provider status card
  -> useCodingPlanUpgradeDialog().openCodingPlanUpgrade({ providerId })
  -> CodingPlanUpgradeDialog
```

## Implementation Constraints

- `SettingsPage` does not recognize `codingPlanUpgradeProviderId` / `codingPlanUpgradeReturnTarget` / `codingPlanUpgradeFunnelContext` as upgrade entries.
- `ModelProviderSection` receives only ordinary `modelProviderId` positioning intent and no longer receives upgrade purchase intent.
- The independent upgrade host uses the provider id to resolve the OAuth provider, product-source provider, current plan state, and purchase token state.
- When Start Plan opens upgrade, the product list must map to the paid Coding Plan provider in the same family.
- After purchase completes, refresh the provider list and entitlement state to avoid Settings / Usage still showing the old plan after the panel closes.
- Workspace external entries must not switch to Settings in order to open the upgrade panel; the entry only calls the dialog capability, and after closing it naturally remains in the current context.
- Subscribe / Upgrade on Settings-internal status cards directly calls the dialog capability, does not hold purchase dialog state, and does not pass purchase dialog props upward.

## Todo103 Integration Boundaries

- Retain staging's direction of deleting the native purchase panel and uniformly using the official website WebView; native SKU selection, payment polling, and dedicated telemetry are no longer restored as client features.
- Retain product-source resolution still in use, enterprise tier display, entry telemetry, and purchase-completion refresh; Start upgrade points to a specific Individual Provider in the same domain and does not restore the old Coding Plan identity.
- The settings page uses ProviderSettingsView and Personal write interfaces; template creation, dynamic model editing/sorting, and manual switching of invalid connections do not regress because the purchase UI was deleted.
- When a Team status card initiates upgrade, it still specifies the team audience; ordinary status cards default to personal. Team keys passed in by existing specific team purchase entries continue to be retained. Deleting the native panel must not silently change Team upgrade into a personal purchase.
- Verify jointly by entry, purchase host, and completion refresh; native-component-specific tests retire with the corresponding feature, while tests still used by current entries continue to be retained.
- Full-connection plan statistics reuse the root Environment's ProviderSettingsView and plan read-only queries, do not read old Provider.apiKey, and do not require current/executable. Start and specific Individual are queried separately, Team uses existing authenticated pricing; a first Settings read failure is not released as an empty list, and retry still loads only data.
