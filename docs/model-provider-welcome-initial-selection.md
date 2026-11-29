# Model Provider Welcome Initial Selection Strategy

## Background

WelcomeScreen carries both account OAuth login and API Key configuration entries. The user intent of the two entry types differs:

- OAuth login means the user wants to use account plan entitlements.
- The API Key entry means the user wants to configure an API Key of the same brand.

The connection method is written to family mode / selected key and affects which group of models under the same family the input-box model menu displays, so initialization can happen only under explicit entry intent.

The Model Provider settings page's left navigation is responsible only for selecting a provider family or custom provider. Start Plan / Coding Plan / Team Plan / API Key are connection methods within the same family and should be switched through the "connection method" menu in the right-side detail area. A WelcomeScreen entry needs to decide both the left-side family and the right-side connection method; provider, personal plan entitlements, Experience Plan (Start Plan) fallback entitlements, and team plan results after login are refreshed asynchronously, so selecting on the first frame of entering the settings page would mis-select API Key or Personal Plan (Coding Plan).

## Rules

WelcomeScreen does not wait for plan queries to complete and keeps the existing rhythm of entering the app. It only writes a one-time initial selection intent, consumed by the Model Provider settings page.

### Navigation and connection-method layering

- The left side navigation shows only provider families / custom providers:
  - PixCode
  - account provider
  - Other Built-in providers
  - Custom providers
- The right-side "connection method" menu shows the switchable connection methods within the same family:
  - Individual Plan / Personal Plan (personal)
  - Team Plan (team, shown item by item according to the team plans obtained)
  - API Key
- Start Plan / Experience Plan is not shown as a logged-out connection method; it enters the connection-method menu only after login confirms an Experience Plan entitlement exists and there is no personal/team plan entitlement.
- Multiple team Coding Plans do not generate multiple side navigation entries; they appear only as multiple options in the right-side connection-method menu.
- After the side navigation selects a family, the right-side details render the corresponding Plan Card or API Key form according to the current family's connection-method selection.

### OAuth login entry

After the user selects PixCode or account provider OAuth login through WelcomeScreen, the Model Provider settings page first selects the corresponding family's side navigation entry, then waits within the same family until the connection-method state is decidable, selecting once by the following priority:

1. Personal Plan (Coding Plan, personal): has a personal Coding Plan entitlement.
2. Team Plan (Coding Plan, team): the first team item in the team plan retrieval results.
3. Experience Plan (Start Plan): has an Experience Plan entitlement.
4. Personal Plan (Coding Plan, personal): with no entitlements at all, still falls back to the personal Coding entry.

Complete state matrix:

| Start | Personal Coding | Team Coding | `modelProviderFamilySelectedKeys[family]` after login |
| ----- | --------------- | ----------- | ----------------------------------------------------- |
| Yes   | Yes             | Yes         | Personal Coding                                       |
| Yes   | Yes             | No          | Personal Coding                                       |
| Yes   | No              | Yes         | Team Coding                                           |
| Yes   | No              | No          | Start                                                 |
| No    | Yes             | Yes         | Personal Coding                                       |
| No    | Yes             | No          | Personal Coding                                       |
| No    | No              | Yes         | Team Coding                                           |
| No    | No              | No          | Personal Coding fallback                              |

When multiple team plans are simultaneously available, the first team with `subscribed === true` in backend return order is used; when that team has multiple projects, `teamProjects[0]` is used, and with no project ID it falls back in order to the product-level `projectId` and `"0"`, ensuring a stable selected key.

The Experience Plan (Start Plan) query depends on the Personal Plan (Coding Plan) result. Only after confirming the Personal Plan has no entitlement, the Team Plan is unavailable or has been determined, and the Experience Plan fallback query has completed is the Experience Plan considered decidable.

The settings page no longer owns independent connection-method initialization write-back logic. When the settings page reopens or a Team Plan returns asynchronously, the historical `modelProviderFamilySelectedKeys[family]` must be preferentially restored; only when the user manually switches the connection method on the settings page does the settings page write new `modelProviderFamilyModes[family]` and `modelProviderFamilySelectedKeys[family]`.

Automatic connection-method updates after reconnection are uniformly handled by the Root OAuth callback. OAuth jumps to the unified login entry, and the settings page may stay mounted, move to the background, or be unmounted and remounted; therefore the background selected-key refresh after successful login must land in shared settings rather than depending on whether the settings page is mounted.

After a successful OAuth callback, the Root must also make a best effort in the background to refresh the current account's connection-method settings. After the callback chain completes the provider key refresh, it should read the latest provider, personal Coding/Start entitlements, and account provider Team pricing, and write `modelProviderFamilyModes[family]` and `modelProviderFamilySelectedKeys[family]` by the same priority. Failure of that background write must not roll back the login state, but must be logged; the settings page only reads the historical selected key after the write and no longer consumes the initial selection intent for a second overwrite.

### API Key entry

After the user selects PixCode or account provider through WelcomeScreen's API Key entry, the Model Provider settings page selects the same family's side navigation entry and directly selects API Key in the right-side connection methods, unaffected by Experience Plan, Personal Plan, or Team Plan entitlements.

API Key login requires only writing `modelProviderFamilyModes[family] = "apiKey"`; once the input box and settings page see API Key mode, they display directly by the same family's API Key entry, without depending on the OAuth selected key.

## Boundaries

- The initial selection intent is consumed only once; after consumption, subsequent entitlement refreshes no longer seize the user's manual selection.
- Ordinarily opening the settings page does not write a WelcomeScreen initial selection intent and continues to follow the existing selection, saved family mode, and fallback behavior; the right-side connection method must not be reselected by plan-entitlement priority.
- Entry intent is limited to the current family and does not select across account providers.
