# User community portal configuration

> Todo103: Maintains the records of scheduled conduct and historical acceptances of status; History is not counted for this adoption. This consolidation evidence is recorded in another file. todo103-staging-integration-ledger.mdunchanged Provider/Selection Boundary.

Help menu 'User Community' portal is aligned with the Platform 'Question Feedback 'from the current endpoint `client/configs.data.configs.feedbackUrl` (a) Reading; Internal `config/default.json` Use as default value.

## Configure Format

```json
{
  "feedback_url": "https://example.com/feedback",
  "community_urls": {
    "zh-CN": "https://example.com/zh-community",
    "en-US": "https://example.com/en-community"
  }
}
```

## Parsing rules

- Current language is: `zh-CN`: Read remote in turn `zh-CN` Internal `zh-CN`
- Current language is: `en-US`: Read remote in turn `en-US` Internal `en-US`
- Current language is neither remote nor built-in: UI does not show user community portals

There are no backslides between languages to avoid Chinese users entering Discord or English users entering flying books.

```text
switch language
   |
   v
Click user community
   |
   +--> Remote current language --> Built-in current language --> No entry displayed
                              |
                              v
                           open entrance
```

## Current Default Entry

- `zh-CN` The default entry is for flybooks with good friends links: `https://applink.feishu.cn/client/chat/chatter/add_by_link?link_token=47ag983c-8fcb-4d6d-814b-5395193a712c&qr_code=true`
- `en-US` Use Discord for default entry to invite links: `https://discord.gg/z9aBcQXZQ3`

As a result, users of the Chinese interface enter the flying book community and users of the English interface enter Discord; Do not show the entrance when the corresponding language is not configured.

## Achieved position

- Shared parsing: `packages/shared/src/remoteAppConfig.ts`
- Disktop platform parsing and local configuration back: `packages/desktop/src/main/desktopCommandHandlers.ts`
- Web Platform Parsing: `packages/web/src/communityUrl.ts`
- Help menu display: `packages/ui/src/WorkspaceHelpMenuButton.tsx`

## 2026-09: Migration to client/configs

A new version helps configure the current endpoint to read the same `GET /api/v1/client/configs`, carry the existing `app_version` and `platform` Parameters, Strictly Verify `code=0` Post Read `data.configs.feedbackUrl`. Organisation `community_urls`,`feedback_url` and `feedback_use_external_form`. Old CDN File reserved for old version client, built-in `config/default.json` Keeps, Desktop continues with package release, and Web continues with package import.

```text
Visibility check/click entry
          |
   Platform injects HTTP requests (no-store, 10 second timeout)
          |
   Current endpoint + version + platform in-memory cache (1 hour/concurrent merge)
          |
   code=0 → feedbackUrl → parse by field
          |
   Remote valid value → Built-in default value in the same language → Hide community / Do not open the non-address form
```

Public Reader does not write disks HTTP cache, localStorage Or a database. The help configuration is an open request, without user recognition; Cache By Full Request URL Segregation, failure. The endpoint cannot be written to the new endpoint cache during the request. Fields are missing, invalid type, empty links are returned; Boolean false is a valid overwhelm value. If `data.configs.feedbackUrl` itself is missing or `null`, treat it as an empty remote config and fall back to the built-in values; do not fail envelope validation or log a parse error for a configuration the local defaults can satisfy. (a) The desktop primary help menu and command panel continue to select the internal bullet window or external form by clicking on the switch; The behaviour of asking-point menus, Windows own menus to open the built-in form directly remains the same. The platform feedback action for Web still opens the external address.

Web uses the same deployment endpoint configuration as the existing Outlook / relay, without adding remote controls RPC, Host or Agent, do not change the desktop relationship/ web remote replayable session link.

Validation: single-scale coverage for envelope, field and language retreat, false coverage, HTTP/JSON/Overtime failed, merged, TTL and endpoint; Interactiveally verify the coverage of extra-community links and platform feedback actions. typecheck, lint to execute, keep running to request evidence. Projects that are not implemented across the system and mobile phones are to be indicated at the time of delivery.

Run-time validation: not accepted by the service `platform=web`(HTTP 400 / code 3001); Web omit option platform, officially endpoint returns HTTP 200 / code 0. Desktop follows platform-arch.

### This validation results

- A total of 36 public resolution/cachel, Web resolution and desktop configuration sheets were passed.
- `pnpm typecheck` and `pnpm lint` Through (lint only the warehouse has warning).
- macOS Electron HC-01 Adopted: run-time mock new interface, community extralink, no-store Request options, false do not open external forms, switch the endpoint and true open the specified feedback form.
- Windows/Linux (a) Not implemented with mobile browsers; Web is currently authenticating by requesting the analysis of the numeric and real interfaces. Cross-domain custom Web endpoint still requires service-level permission CORS, otherwise use the built-in default as agreed.
- First time E2E Parallel to typecheck out/host (b) The product is covered by risk; Host is normal after a separate rebuild. The interactive assertions await actual out-chain calls to avoid misdirecting the orders to complete what is considered a walk-through.

### Old CDN Chain cleaning.

New edition no longer export old CDN Address Constant and Version URL Construct functions; Deletes the corresponding obsolete single measurement. Reservations `remoteAppConfig.ts` . The field resolution function and its test. Internal `config/default.json` Content and Desktop/Web The method of packing remains the same; HC-01～HC-05(8 case) continue to cover the new links.
