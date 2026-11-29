# PixCode Sites Panel

Sites Panel is an official plugin `pixcode-site` Self-attended UI plugin()MCP Apps) for site viewing, deployment logs, phase logs, access statistics and usage, and rename and remove sites (domain name prefixes only) CLI `prefix`by Agent Implementation, panel does not provide access). Deployment itself Agent Pass. Skill + CLI Completed (%1)CLI I'll see you later. [Official Plugin Command Authority](../coding-plan/pixcode-official-plugin-command-auth-spec.md)) Panel does not initiate deployment.

Hosts don't add panels Sites Monocode and share protocol: panel only available MCP Apps capacity, with changes limited to plugin catalogues, official plugin package registration and service-end configuration.

## Structure

```text
Panel page ──readServerResource / callServerTool──▶ Plug-in MCP server ──HTTPS + official identity header──▶ pixcode-server /api/v1/sites/*
```

| Part         | Location                                                                       | Annotations                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP server   | `apps/pixcode-cli/packages/pixcode-site-plugin/src/server` → `dist/server.mjs` | stdio, configuration `auth: {type: "pixcode_official", provider: "jwt_token"}`                                                                                             |
| Panel Page   | `src/ui` → `dist/ui/panel.html`                                                | Resources `ui://pixcode-site/panel.html`Official `@modelcontextprotocol/ext-apps` + React, lucide-react, the script is connected to the page; Visual Sites Panel prototype |
| List         | `.pixcode-plugin/plugin.json`                                                  | `mcpServers.sites`;`ui.surfaces: [{id: "sites", server: "sites", resourceUri: "ui://pixcode-site/panel.html", availability: "session"}]`                                   |
| Build        | `scripts/build.mjs`(esbuild)                                                   | Unused office-runtime It's only used to collect permissions from third parties. `licenses.mjs`                                                                             |
| Registration | `official-plugin-definitions.ts` With three packing lists                      | `componentTypes: ["ui"]`,`requiredSeedPaths` (a) Bring two disstell products; Desktop packages, SEA, dev run-time build-up of registrations, same as documents             |

- ** The model is not visible**: full tool statement `_meta.ui.visibility: ["app"]`, list of tools that do not enter the model; The model is not read. MCP Resources tools; Server does not return `instructions`.
- ** Identity**: Host of every message sent to server `_meta["com.pixcode/official-mcp-auth"]` Attach `{ok: true, headers}` or `{ok: false, reason}`,`resources/read` and `tools/call` All of them. Use it to ask. pixcode-server", without delay, without setting aside, without writing a log; No requests are made when there is no identity. Request origin `resolveRuntimePixCodeEndpointOrigin(process.env)`Check with the host on the official. MCP The target is of the same calibre;`X-PixCode-App-Version` Take desktop-end injections `PIXCODE_APP_VERSION`; Net exports `http.setGlobalProxyFromEnv()` Reads the proxy variable given by the host.
- ** Package**: MCP The path does not support "set options". No coding. Plan \_Other Organiser PixCode JWT (a) The head of the identity, which can be used normally; Selected Plan Received when connection expired or type does not match `official_auth_plan_required`, the panel shows the corresponding status page. CLI The menu mode of the command endpoint is not affected.

## Resources and tools

Reading is a resource. The host's resources on the pages are read only to verify attribution and are not subject to tool approval, so the round of inquiries does not allow for clearance. URI Start with the plugin name, path with REST Unanimously:

| Resources URI                                                           | REST                                                                     |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `pixcode-site://usage`                                                  | `GET /api/v1/sites/usage`                                                |
| `pixcode-site://plans`                                                  | `GET /api/v1/sites/plans`                                                |
| `pixcode-site://sites?cursor=`                                          | `GET /api/v1/sites`                                                      |
| `pixcode-site://sites/{siteId}`                                         | `GET /api/v1/sites/{siteId}`                                             |
| `pixcode-site://sites/{siteId}/cover`                                   | `GET /api/v1/sites/{siteId}/cover`                                       |
| `pixcode-site://sites/{siteId}/analytics?range=`                        | `GET /api/v1/sites/{siteId}/analytics`                                   |
| `pixcode-site://sites/analytics/pv24h?siteIds=`                         | `GET /api/v1/sites/analytics/pv24h`                                      |
| `pixcode-site://sites/{siteId}/deployments?cursor=`                     | `GET /api/v1/sites/{siteId}/deployments`                                 |
| `pixcode-site://sites/{siteId}/deployments/{deploymentId}`              | `GET …/deployments/{deploymentId}`                                       |
| `pixcode-site://sites/{siteId}/deployments/{deploymentId}/logs?offset=` | `GET …/deployments/{deploymentId}/logs`                                  |
| `pixcode-site://commands`                                               | Read Plugin `commands/*.md` Frontmatter and Usage to Generate Menu Items |

The resource content is `application/json`,`data` Original from pixcode-server Response `data`; Return when Failed `{error: {code, reason, logid}}`,`code` Yes. pixcode-server The wrong code.`reason` The reason for the failure to obtain a business response: the reason for the failure of the host's identity is the same as the reason for the failure. `unauthenticated`(HTTP 401, do not try again)`network`,`bad_response`. Resources URI Allow only the path and query parameters of the above table (`cursor`,`limit`,`offset`) Others rejected without exception ()`range` It can only be. `24h` / `7d` / `30d`,`siteIds` Up to 20 site IDs. Service omission when deleting success `data`, server Unanimously return `data: null`.

Writing is a tool that is triggered by a user click:

| Tools            | Parameters         | REST                                           |
| ---------------- | ------------------ | ---------------------------------------------- |
| `rename_site`    | `{siteId, name}`   | `PATCH /api/v1/sites/{siteId}` `{name}`        |
| `set_site_badge` | `{siteId, hidden}` | `PATCH /api/v1/sites/{siteId}` `{badgeHidden}` |
| `delete_site`    | `{siteId}`         | `DELETE /api/v1/sites/{siteId}`                |

Page calls go through the existing host's approval chain: each time a bomb is approved, the user chooses to "always allow" to stop playing. Removed the label. `destructiveHint`; The host is not allowed in the Full Access mode, so the page confirms itself: the deletion is only confirmed if the site name is entered. Offline, backline and deployment are not directly executed in the panel and handed over with menu tips Agent.

## Open with Life Cycle

- The panel can only be opened manually and does not automatically open details once deployed. There are two entrances: the internal entrance to the sidebar "Open Tab" (host writes dead plugins) `pixcode-site@pixcode-plugins-official`See you in front of the Auxiliary Dialogue. `animatedSidePanePanelModel.ts`; It doesn't have to be. `uiPluginRecommendations`, which is repeated in the "Application Plugin"); In addition to the "open UI" of the plugin market. There are no entrances for draft sessions and remote working areas. The Chinese interface is called "Designation" and English is "Designation"Sites".
- Only PixCode Disktop 's local workspace is available. Remote Workspace (Little Workspace)SSH / WSL / Docker, Web and mobile phones are not supported by host tips; These scenes are all we need. CLI Deployment.
- Panel instance isolated by workspace / session. Current Page and Selected Sites `ui/set-widget-state` Saves, toggle and resume after the session, apply restart and return to the list.
- Subject and language reading `hostContext.theme`,`hostContext.locale`, only redraws and does not re-request data.
- Styles are only issued by the host MCP Apps standard variable(s)`hostContext.styles.variables`) private token without the host; A narrow layout is queryed in a container (520 px start title and operation side by side, 600 px in three columns).

## Page

| Page               | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Site List          | Site card: Cover Thumbnail (hidden only when shown in the list, narrower than 340px), name, domain name (not published as "not published "), state. relative time, close to 24 hours PV (hidden when hidden at 420px, not found to show "-"), access button; Search by name and domain; The bottom line is a summary of usage, clicking on usage and limits; New Deployment Part button at the top right corner                                                                                        |
| Site Details       | Bread crumbs, name and change of name (dialogue box), state — release time, "redeployment" part button and "visit site"Could not close temporary folder:%sTab "Overview / Deployment Records / Data Statistics"                                                                                                                                                                                                                                                                                        |
| Overview           | Current online deployment (domain name and copying, release time), access data (nearly 24 hours PV, nearly 7 days PV and visitors, "see more" for statistics), latest deployment, settings (angular switch, display of a package and upgrade when unremovable), hazardous operations (deleting site)                                                                                                                                                                                                   |
| Deployment records | (a) One card per deployment: entitled " Launch time, lower state and size of package ";`isCurrent` This post is part of our special coverage Syria Protests 2011. Do not show deployment ID                                                                                                                                                                                                                                                                                                            |
| Single deployment  | Open under the `Deployment Record' label: Title: Launch time, information typed in state, package, completion time, do not show deployment ID; Four-stage articles; Log Press `offset` (a) Added incremental, bottom-posted, user flipping and suspending and showing "back to the latest"; Supports copying all logs                                                                                                                                                                                  |
| Data statistics    | "nearly 24 hours / close to 7 days / close to 30 days" (default 7 days), "data update x minutes ago"Number of views PVs, independent visitors UVs, average duration of visits, exit rate; PV / UV trend (same axis, suspension showing each barrel); Hot pages, access sources (empty sources show "direct access/ unknown"), devices (pc / mobile / tablet mapping), area PVs and percentages; If you do not have access, you will be able to show "no access data".`partial` Timetip Data Incomplete |
| Remove Site        | Dialogue box: Description of address immediately 404, non-recoverable, unrecoverable for this month; Enter the name of the site before deleting it. Return to list and hint after success                                                                                                                                                                                                                                                                                                              |
| Usage and limit    | (a) Flows, storage, request for three cards: used amount/value and progress bar;(b) Packages; Reasons for the excess are given; Statistical cycle and "data may be delayed" (no exact minutes)                                                                                                                                                                                                                                                                                                         |

Status shows:

- `pending`"Not yet online", with ongoing deployments showing the pace of deployment.
- `online`This post is part of our special coverage "Online". When the latest deployment failed and the online version was available, it also showed that the site was still on line and that the deployment failed.
- `offline`This post is part of our special coverage Syria Protests 2011. The tape. `offlineReason: review_rejected` It shows that "the content was not cleared, modified and redeployed" and does not provide a re-advertisement.
- Angular Mark Switches `Usage.badgeRemovable`Disables the switch at false, prompting the upgrade to close the package;`badgeVisible` This post is part of our special coverage Syria Protests 2011.

Do not do this: page preview in real time, local build log, roll back.

## Menu

Menu entry from `pixcode-site://commands`, do not save a hint on the page. Click to copy to the clipboard and hint " Duplicated, pasted to input box sent "; Do not fill the input box, do not send automatically. Panel Resource in `_meta.ui.permissions` Statement `clipboardWrite: {}`.

| Location            | Menu Item                                                                                                                                                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List New Deployment | `/site-deploy`; The remaining commands (state, log, offline, backline, usage) are not sited                                                                                                                                       |
| Overview of sites   | Redeployment, status, offline or backline (select one by current status), access to statistical station ID, for example `/site-status <siteId>`; Last deployed ID with log()`/site-logs <deploymentId>`); Usage without arguments |

## The outer chain.

Access site `openLink`, the desktop end is opened in the application browser tab; There is also a "copy link" in the overview.

Stage tablets do not provide for package upgrade jumps: excess and angle limits only indicate text to the user to upgrade the package, and the upgraded entitlement is based on the next Usage return from the service.

## Rotation

The status is based only on the service end and does not resolve CLI Output, and do not extrapolate the state over time.

- List and overview: deployment in place `preparing` / `uploading` / `publishing` / `verifying` read every 3 seconds, otherwise every 30 seconds; The error note and the status page have the word "try again".
- Single deployment: press every 2 seconds at not-end `nextOffset` Read the log.`done` Stop after that.
- Use: Read it once on entering the page, without changing the question. The package is read at the same time as the statement of entitlement. `pixcode-site://plans`, all slots and values are issued by the service end and displayed in the order in which they are returned, and the panel is not written dead; Read failed only in table position and retry, without prejudice to the above usage.
- Cover: Site `hasCover` Deployment of IDs on the current line for real time, read it once and turn to data URL Slow in page (host) CSP Release only `img-src data:`); Deployment of ID changed to read again. There is no cover (not finished, screenshot failed, clearance rejected) displaying a placeholder icon.
- PV: A list of sites which have not yet been read is given up to 20 readings per batch per page; An overview of the current site. Failures are recorded as "------------------------------------------------------------------------------------------------------------------------------------------------------------------Reread when refreshing manually (10 minutes service cache).
- (b) Access statistics: read once in the data statistics or in the transition zone, without rereading the areas where results are available; Back `computing` Every 3 seconds, read up to 20 times (about 1 minute), and then, like 3613, in the statistical area, hint "try again later" and do not play global errors. The overview is only read for nearly seven days.
- Retains the displayed data when the resource has failed to read, displays an error bar at the top and continues the next round.

## Errors and Status

| Source                                           | Panel Performance                                                                                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity `official_auth_unavailable` / HTTP 401  | Unlogged on status page, see below                                                                                                               |
| `official_mcp_origin_untrusted` / `bad_response` | Network error                                                                                                                                    |
| Identity `official_auth_plan_required`           | Status Page 'Coding Plan (a) is lapsed and may be used after a continuation fee or break-up in the setting; Deployment still allows Agent Done." |
| 3101                                             | Status Page "Registration expired, please re-entry" PixCode"                                                                                     |
| 3609                                             | Status Page "Old Plugin Version: Upgrade" PixCode》                                                                                              |
| 3601 / 3602                                      | "Step or Deployment does not exist", return list and refresh                                                                                     |
| 3605 / Usage `canDeploy: false`                  | Redact the page and bottom of the list, list the reasons for the excess, and text hint to upgrade the package and restore it (without jumping)   |
| 3608                                             | Angular switch rolls back, prompting the current package not to hide an angular sign                                                             |
| 3611                                             | Rename entry box with hint "name failed" and keep input                                                                                          |
| 3612                                             | The same `offlineReason: review_rejected`                                                                                                        |
| 3001                                             | Intuitive name when changing name (long 1-100)                                                                                                   |
| 3610                                             | Delete dialogue box hint "There is an ongoing deployment, and then delete "                                                                      |
| 3613                                             | Statistical region reminder "Statistics fail to load temporarily, please try again later"                                                        |
| 3002 / 2001 / 2005 / 2007 / Network error        | Top error bar "Unable to connect temporarily" Sites Service, try again.                                                                          |

User Visible File Press Only `code` and `reason` Generate, do not display the server `msg`;`logid` It's in the details of the wrong strip, so it's easy to get rid of it.

The failure to log in is the first time that a user sees the panel, so the status page is not just a misstatement, but also an introduction to the ability: to use an empty list. `Globe` icon (without warning icons), with the title "On login" PixCode Sete, in the following paragraph, describes what the deployment capability is doing, with the following line indicating that deployment is limited to users, who are requested to log in. Panel cannot initiate login (host not panel plus) Sites This is why only users are directed to log outside the panel, and the action is still "try again". The remaining three status pages (%2)`relogin` / `plan` / `appVersion`) Keep single-line alerts: Users have already used this capability and need not be introduced.

## Scripts and i18n

Script by page, supported `zh-CN` and `en`Press `hostContext.locale` Select, other languages fallback `en`., and then click Page Grouping:

| Prefix               | Contents                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| `sites.list.*`       | List empty status, search, new deployment                                                             |
| `sites.site.*`       | Site details, overview field, name change, corner sign, reminder                                      |
| `sites.analytics.*`  | Intersection, indicators, distribution, space and failure status of data statistics                   |
| `sites.delete.*`     | Remove Site Dialog                                                                                    |
| `sites.deployment.*` | Deployment records and single deployment, log operations                                              |
| `sites.stage.*`      | Four-stage names                                                                                      |
| `sites.usage.*`      | Quantification indicators, package sizes and equity statements, explanation of delays, promotion tips |
| `sites.menu.*`       | Menu item name, " Duplicate" hint                                                                     |
| `sites.status.*`     | Site and deployment status                                                                            |
| `sites.error.*`      | Errors and Status Pages in the above Table                                                            |
| `sites.login.*`      | Titles, competency profiles and login instructions for unlogged-in status pages                       |

## Authentication

- Plugin side: Server resources, tools and error mapping; Page Test Photo by Documents `test:pages`, covers handshakes, themes, languages and cancellations.
- Desktop: E2E I'll see you at the scene. [Sites E2E Example](sites-e2e-case-catalog.md).
- Visual: Deep theme, Chinese English, narrow sidebar to be checked. `DESIGN.md`.
