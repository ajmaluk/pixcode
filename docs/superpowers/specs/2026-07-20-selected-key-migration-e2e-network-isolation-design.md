# SelectedKey Migration E2E Network Isolation Design

## Issues and objectives

`conversation-session-model-provider-selected-key-migration.test.ts` It's... I32～I34 Authentication Local `modelProviderFamilySelectedKeys` Start migration, but WDIO Default fixture will write `oauth:active_provider=zai`, Z. AI Access token and `pixcodejwttoken`. Apply reloading and therefore enter Outlook to restore refreshing and to use false `e2e-oauth-token` Please be true. Z. AI provider, API Key interface with equity.

The goal of this restoration is to... I32～I34 Not dependent on external networks at all, while maintaining real App loads and local settings migration links. A remote-level symmetrical re-enactment after the OAuth recovery is covered by the existing UI single-measured stand-alone, and is not repeated in the three migration cases.

## Selected scenarios

Yes. selectedKey Migration spec adds a visible start-up certificate policy:

- Keep `auth_token`, compatible with the universal still reading of legacy token E2E Auxiliary links.
- Do Not Write `oauth:active_provider`.
- Do Not Write `oauth:zai:access_token`, Outlook userinfo or `pixcodejwttoken`.
- Continues to use the existing make settings, Moder program and play fixure.

Select the logical extraction of a pure function without side effects by WDIO `seedE2EStartupState()` Call. The unit test is a direct assertion. selectedKey The results of the migration spec do not contain any triggers to restore refresh or Plan Support for network requests.

## Start Sequence

Before repair:

```text
fake active OAuth session
  -> restoreCachedSession
  -> refreshCodingPlanApiKey(Z.AI Coding + Start)
  ->Real provider/API Key/rights request
  -> Press selectedKey again to refresh
  -> local selectedKey migration
```

After repair:

```text
fake local settings/providers + legacy auth_token
  -> restoreCachedSession: active provider does not exist
  -> Skip OAuth provider family refresh
  -> local selectedKey migration
  -> I32/I33/I34 read setting.json assertion
```

## Status Grouping & Croping

| Group                                                        | Processing        | Reason                                                                                   |
| ------------------------------------------------------------ | ----------------- | ---------------------------------------------------------------------------------------- |
| Local mode/selectedKey Conflict + no active Oouth            | Reservations      | I32～I34 Minimum product syntax                                                          |
| Local Migration+ Z. AI Outlook Recovery Success              | Cut the branches. | OAuth Restore refresh already `rootOAuthCallbackHandling.test.ts` Overwrite              |
| Local Migration + Real Z. AI Network success/failure/timeout | Cut the branches. | and selectedKey Migration algorithms are irrelevant and introduce external uncertainties |
| entire/ malformation                                         | Reservations      | Separately I33/I34 Core Borders                                                          |

## Code and range of tests

- Adds a pure function to help: construct the default or network-isolated credentials fixture.
- WDIO Start the seed instead of the helpper; The default for other specs is compatible.
- A single check first validates current realization and creates an activated OAuth certificate, and then helps to get it through.
- Run I32～I34 Objectives E2E confirmation that the example is completed and not present in the running log `model-provider.refreshCodingPlanApiKey` Or real. `billing/balance` Request.
- Compulsory for execution of project `pnpm typecheck` and `pnpm lint`.

## Non-target

- Do not modify the OAuth, provider to refresh, retry or overtime logic.
- Do not shorten the real network request timeout.
- Not complete for the migration spec HTTP mock server.
- Do not change desktop desktops, remote replayable, workspace information or Agent Runtime syntax.
