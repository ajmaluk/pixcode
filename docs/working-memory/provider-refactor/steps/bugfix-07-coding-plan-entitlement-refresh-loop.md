# Bugfix 07: Coding Plan Rights refreshtrigger Provider settings page render dead cycle

> State: Finished
>
> The date of the event is 2026-08-28
>
> Source: macOS Provider Settings React #185 (Maximum update depth exceeded)

## 1. The problem is

After the user enters the Coding Plan / Team Plan in the modelsettings, the entire Provider settings area may be replaced by the Scoped Error Boundary with the React # 185 error page. The production components are located in `ModelProviderSection`, with no SQLite, model request or `reasoningLevel` call chain.

This is not a database damage, nor is it a result of `reasoningLevel -> variant`'s persistence mapping. `ControlHintTooltip` appears at the top of the component bar because the refresh button in the Provider settings layout uses the component; independent reproductions of the same Tooltip/Select structure do not form a loop.

## 2. Root cause

After the family rights rearrangement, `useProviderFamilyEntitlements` returns a new normal object each time it is rendered; `useCodingPlanEntitlements`'s final `useMemo` also depended on the entire `zaiFamily`, `account-providerFamily` object, and thus the equation rights and benefits of the same value lose the reference stability.

Provider Navigation is projected by the Right-to-Way Results. The rights-holder will recreate the navigation object and `selectedNavItem` with each change. The planaccessrefresh effect depends on the entire `selectedNavItem`, so the loading/snapshot of the same plan is displayed and the update error is reopened to the user.

```text
Family Hook Every time a new object returns
        |
        v
The right to return to the object is always a result of the interest
        |
        v
Navigation Re-projection selectedNavItem
        |
        v
planaccess effect I'm going to go again. refresh
        |
        v
Rights setState I'm going to go again. render
        |
        `------------------------> React #185
```

The common interest Hook will still generate an equivalent state object during the life of the freshness window, which will increase the error dependence, but not the root cause; this bugfix does not use the common setState defense to mask the Provider settings page's errorriggersemantics.

## 3. The Principle of Repair

### 3.1 Family's rights result is stable in real life

- The return object of `useProviderFamilyEntitlements` is based on the actual provider id, fingerprint, enabled and four privilege resultfields;
- The family result and `useCodingPlanEntitlements` ultimately remain reference stable when input and rights facts remain unchanged;
- Keeping the Family unified, do not return to account providers.

### 3.2 Planaccessrefresh only responds to selection identity changes

```text
selectedPlanKey: null -> plan A  --> Refresh one.
selectedPlanKey: plan A -> plan A --> It's not refreshing.
plan A of loading/snapshot Changes  --> It's not refreshing.
selectedPlanKey: plan A -> plan B --> Refresh one.
```

- effect relies solely on `selectedPlanKey` and the stable refresh function;
- The entire `selectedNavItem` does not rely on variable fields containing quotas, states, Provider projections, etc.;
- No increase in maximum refresh, bulk locks, timers or exception swallows.

## 4. Test

The first step is to write the failures test and then make a correction:

- The same as Provider Settings View and Equivalent Connection Selection, the Rights Hook returns the reference unchanged when the render is renewed.
- When Coding Plan is first selected, trigger an access refresh;
- The same plan object is not triggered again when it is re-projected, rights loading/snapshot update;
- When you switch to a Team Plan or another Family, you should refresh the Coding Plan again.
- The API Key / Personal Provider does not triggerplan access rights refresh;
- Existing PixCode, account provider, Start Plan, Team Plan, and testcontinue are accepted as a cached status.

## 5. Finished the standard

- The Provider settings page no longer appears on React #185, which is triggered by Plan Rights Refresh;
- planaccessrefreshsemantics changes the hashing from hashing objects to hashing from hashing capsules to hashing selection;
- Family has a stable reference to the Hook return value after reconstructing;
- Do not modify SQLite, `reasoningLevel`, Provider Registry or model execution chain;
- The UI-oriented test, `pnpm typecheck`, `pnpm lint` and format check are passed;
- The Individual/Team Plan page of the account provider/PixCode is no longer crashed when macOS is running.

## 6. Implementing the result

- Family Rights Hook now only generates new references when the actual Provider, access identity or rights change.
- planaccessrefresh from the entire navigation object closure to the stable `selectedPlanKey`;
- API Key / Personal Provider does not triggerplan access refresh, and the same plan quota and loading update does not refresh repeatedly;
- Keeping Family Unified Arrangement, Provider Registry, SQLite and `reasoningLevel` both bounded, without adding to the loop frequency access or exception baseline;
- The 4 testfile is a 242 test bar, and the roots `pnpm typecheck` and `pnpm lint` are passed;
- The full single measurement is done through the 12,717 clause; other existing failures of the 2 clause, located in the macOS notarize script and the SessionPane draft prewarm admission respectively, intersect with the current Provider's right to change the unfilled or call chain with the benefit of Hook;
- The `pnpm fmt:check` is still blocked by the existing Electron fiddle HTML grammar and the GB 2312 fixture, and the modified file is checked separately via the format.
- `CTP-02` E 2 E is good at covering the opensettings page and switching Team Plan; the native production build is approved, but Linux lacks `xvfb-run`, the Chrome session is pulled out before the execution case, and the veriy runtime for macOS is still required in the environment that allows desktop applications to be started.
