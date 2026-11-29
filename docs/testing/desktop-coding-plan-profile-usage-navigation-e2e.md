# Desktop Profile Usage Navigation E2E

## Scope

The head of the menu. `usage statistics` The entry is for a page navigation portal, which must cover the context of two pages:

- Workspace sidebar header menu.
- Sets the page sidebar footer header menu.

This group case only validates navigation syntax, not coding Plan Equity, size or Team Plan Data. The data class assertion stays in Team. Plan / Coding Plan Special purpose E2E Medium.

## Cases

| Case         | Prefix                                                                               | Operation                                             | Expectations                                                                      |
| ------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| ECR-usage-01 | Desktop Default Workspace Opened                                                     | Click on the workspace header menu `usage statistics` | Open Settings Page, and select `usage` Division                                   |
| ECR-usage-02 | The desktop default workspace has been opened; Current Page Setup `general` Division | Click on the settings header menu `usage statistics`  | Still stop setting pages and switch to `usage` partition, do not return workspace |

## Test Placement

These two case `packages/desktop/test/e2e/infrastructure/smoke/e2ecase-regression.test.ts`, with the default workspace prefix. Test by sharing test id with the Current Visible Header menu and `usage statistics` Menu entry to avoid hidden workspaces left on settings pages DOM Impact assertion.
