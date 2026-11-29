# Sidebar Coding Plan Upgrade Entry

## Background

The sidebar avatar menu retains the Coding Plan upgrade entry, allowing users to stably enter the plan purchase/renewal flow from the account menu. The entry no longer depends on quota / remaining / subscription snapshots to decide whether to display, avoiding the entry disappearing when not logged in, using an ordinary API Key, or when plan status is temporarily unavailable.

## Visibility

The "Upgrade" menu item is always displayed in the avatar menu. It is no longer hidden because of the following states:

- Not logged in or OAuth recovering.
- The current model is not Coding Plan.
- The Coding Plan provider is unavailable, not configured, or entitlement is loading.
- Entitlement returns `no_plan` / `unavailable` / an existing plan / Team / Enterprise / Max.

## Behavior

Clicking "Upgrade" directly calls the existing `CodingPlanUpgradeDialog`:

- If the current context can resolve an account providers Coding Plan provider, open the corresponding provider.
- If a provider cannot be resolved, open PixCode Coding Plan by default.
- If the current entitlement can be identified as Max, the copy still displays renew; otherwise it displays upgrade.
