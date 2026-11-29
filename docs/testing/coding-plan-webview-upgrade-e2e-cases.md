# Coding Plan Webview Upgrade E2E Cases

Record Plan The desktop needs to be covered when upgrading the entrance to the official network embedded webview E2E case. Limit scope to desktop local workspace, interface use WDIO case-local mock servicer, do not access real program / Z. AI Package interface.

## Coverage principle

- Each case must have an independent setup, action, asert, and does not consider "opening Webview" as a buyout cover.
- Once you open the upgraded page, you're sure. Windows/Linux Minimize, maximize, close window buttons that are visible and uncovered; macOS Do not show this group of self-draw buttons. The difference between a button command and a closed web page by `overlayWindowControls.test.ts` Come back.
- Webview after payment is completed, App's business syntax is: close upgrade Webview and refresh the current Coding Plan provider.
- Provider Refresh through the currentProviderSettingsService / Account to at least cover after the purchase has been completed `subscription/list` — Query with enterprises; I can't write the account to the personal. Provider Config.
- This group case does not send model requests, does not generate DeepSeek projecter play fixture.
- CPUW-01 From the beginning. Personal/Start Equity, to be parsed through real Account control: Initial customerInfo Provides an organization/ project, controlled mark profile to keep Query Query Query Queue JWT No, no, no, no, no. apiKey Counterfeit account connection. Inventory loading/error The text also covers the starting language of Chinese and English.

## Accepted Cases

Current jurisdiction [PAT Specifications](../model-provider-project-access-token.md) Whichever: Issued after account initialization query/ creation of dedicated Key ID PAT, Copy Secret has been deleted. CPUW-01 Check PAT Request and Copy = 0, complete entry inventory with WebView funnel, refresh/reload without duplicate reporting; CPUW-01/03 It was also asserted that the account numbers were not leaked to Personal Config. Freezing of position of reQuest ledger before completion of purchase, checking only subsequent refilling of interests, and not using the start-up request as evidence of a return purchase; Valid. PAT Reuse is permitted without the requirement of reissuance after purchase.

This example PAT Effective 10 minutes, following the example of Subscription queries issued after purchase PAT; The business directory continues to use the current family of OAuth. The two types of requests are checked separately and do not output the supporting content.

Current returns: 2026-10-14 macOS Electron,`desktop-e2e-tests-only-20261014c` Medium CPUW-01/03 It's all passed (2 passed, 0 failed). Proof of local artifact directory `summary.json`; Not all desktops E2E or Windows/Linux Verifyed.

| Case    | scene                                                                                                           | Setup                                                                                                                                       | Action                                                              | Assertions                                                                                                                                        |
| ------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| CPUW-01 | Webview Notification App Close Upgrade Blast Window and Refresh Current Profile                                 | Login account projecter, currently connected to a person Plan; Local mock support is dedicated to this item, Key ID/PAT And buy the signal. | Headset menu open upgrade Webview, start purchase complete          | Webview closed; Query subscriptions and enterprise packages after completion; Initialize Issuance PAT Copy = 0, Personal Config no account number |
| CPUW-02 | Webview Extralink/ Loading Unusual Do not Reset Old Inline Purchase Panel                                       | mock official web page loaded failed or interface returned system busy                                                                      | Open the upgrade entrance.                                          | App Show usbview shell or load-failure fallback; Do Not Render Old `CodingPlanPurchasePanel` Personal Package Button                              |
| CPUW-03 | PixCode Webview Notification App Close Upgrade Blast Window and Refresh Current Provider and Team Plan products | Login PixCode, webview injects the family Oouth with JWT, do not inject account certificate                                                 | Image menu open upgrade Webview, trigger PixCode Purchase complete. | Webview closed; After completion PixCode Subscriptions and enterprise meals based on documented queries; Personal Config No account ID            |

## Pruned Cases

| Decision | Pruned combinations                            | Reason                                                                                                                                                                                                                 | Representative coverage                                                                                                                                               |
| -------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CPUW-P01 | Z. AI PayPal / Stripe really paid off          | Requires a genuine third-party payment authorization, which cannot be implemented in a stable manner on the desktop CI; App side completed semantics PixCode mock Webview control                                      | CPUW-03 Overwrite PixCode bridge + App close/refresh; Retain modules/component tests within payment modalities                                                        |
| CPUW-P02 | Mobile `/remote` webview completion            | The mobile phone is far from creating an independent network of officials to buy webview; Current Upgrade Webview is a desktop renderer local bomb layer                                                               | CPUW-01 Keep desktop local scope; Remote Environment Provider Runtime owns configuration and Registry independently, without this example to verify cross-Environment |
| CPUW-P03 | Enterprise Team Plan Webview complete purchase | The current official network completes the signal to the App to close/rename semantics to the same as the personal package; It's a business product that needs to be updated. `refreshTeamPlanProducts` Unit Overwrite | `modelProviderCodingPlan.test.ts` Override Team projects; CPUW-01 Overwrite Real IPC                                                                                  |

## Fixture Contract

- WDIO mock servicer responsible for:
  - `/coding-plan`: Simulation officer network embeddeded page.
  - `/api/v2/releases/latest`
  - `/api/v1/client/configs`
  - `/api/biz/customer/getCustomerInfo`
  - `/api/biz/v1/organization/:organizationId/projects/:projectId/api_keys`
  - `/api/biz/v1/organization/:organizationId/projects/:projectId/api_keys/:apiKeyId/access_tokens`
  - `/api/biz/subscription/list`
  - `/api/monitor/usage/quota/limit`
- mock server provided `/__e2e/coding-plan/requests` For the claim of spec.
- `CPUW-01` / `CPUW-03` Use `fast-text` Timing, does not rely on a real flow model request.
- Coding Plan Webview origin is the Vite build term constant. Directed run and default full mass of glob must be started before desktop build shard-owned mock origin; We can't wait until we're working. `beforeSession` I'm just inoculating origin.
- The same full volume can run in turn sold-out, system-busy and refresh-provider. mock origin remains unchanged during the shell life cycle, with each upgrader reset by testing control endpoint before Electron starts `scenario`, purchase status and request ledger; Other workker cannot close launcher-owned server.
