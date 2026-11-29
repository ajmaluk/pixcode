# Set the double-bar layout of the page model provider

`ModelProviderSection` Use the double-bar structure of the left navigation + right details, which will be rolled vertically from the right page of the settings page.

## Content height & scroll to

- CR-01: When long navigation or long details are available, the saved/connected feedback must be kept in the outer main visual area and in the detail column and cannot be located behind the bottom of the natural content and disappear outside the screen. The feedback follows the current status and automatically closes the time series only by CSS Sticky does not occupy the layout space ' s cover positioning; For the ancestors. overflow-clip Keeps round-angle cut and does not create additional scroll containers.
- MP-UI-06 Upon the appearance of a real saved feedback, the left/right columns are raised and rolled to the top, centre, bottom, verifying that the feedback is fully visible under 1280 x 600 and 600 x 500 and does not change the height of the content.

CR-01 Restoration of the boundary: 5cad9f6028 based on Reviewer 's snapshot, only repositioning SectionLayout and ProviderDetailFeedback spec/Single Test/E2E. The original snapshot contains extras CLI/signing Node, not as scope for change in the current layout. Old Code MP-UI-06 (b) Measurement visible = false; After repair MP-UI-01/06 2/2 Passed (desktop-e2e-20260911-130920-521) 3/3 and typecheck with lint passed.

- Double Column CSS Grid has a minimum height of 36rem (default 576 px), which is naturally high by a higher column, with another column stretching at an equal height.
- Navigation and detail remove independent scroll and edge scroll shadows; Title, description, operation button and entire model setting packagings are rolled along the outer layer main. The left-set navigation is still rolling independently.
- Retains the 56px navigation breakpoints below 224px / md, with the inner margin and bottom feedback for details remaining white; Internal text frames and stand-alone bullet windows can still be rolled.
- Height by CSS Responsible, without adding JP measurements, status or permanence; The vendor selection, editing, service call and desktop contact/ cell phone remain unaltered.
- MP-UI-01 Use a temporary content height probe to validate the wide, high, high-to-right, and real-roller-driven outer layer pages; The probe was removed and continued to be operated by the original supplier.

Validation records (2026-09-11): layout single measurements 3/3, macOS Electron MP-UI-01(1280px/600px) Adopted; complete typecheck, E2E typecheck, lint (0 errors) and structural check passed. A narrow window to verify overwhelm response CSS, does not replace the cell phone authenticity and Windows / Linux authentication.

## Layout Structure

- Outer packagings: `Card` Semantic Border, Internal Use `lg:grid-cols-[224px_minmax(0,1fr)]`.
- Left: Vendor navigation column, presented on two levels.
  - Level I (not available): `Prefabricated Model Supplier`,`custom supplier`.
  - Level 2 (clickable): Name of specific supplier.
- Right: Details of the currently selected supplier area.
  - Prefabricated/ customized: display endpoint, API Key (de-sensitization), model list, Claude slot map.
  - Selection `Add supplier` , and then enter the new form on the right.

## 2026-07-02 Provider Family and Connection Layers

- The left navigation is only for the selection of provider family or customised provider. There's only one entrance on the left side, not Star. PlanCoding Plan Coding Plan Volume change.
- Start PlanCoding Plan Grouping Plan and API Key is a connection under the same projector family only toggle in the Connect Method menu at the top of the right-hand details.
- Team Plan You can have multiple, all displayed as Connect Mode menu entries without generating multiple left navigation nodes.
- `selectedNodeKey` (a) Only indicates the left navigation node; Current Right Details Item by `selectedNodeKey` Sets and saves a key-based connection to a family.
- The initial selection for the WelcomeScreen will first select the corresponding family and then select the right-hand connection as intended by the entry.

## 2026-08-15 Team Plan API Key, no hint available

- Team Plan Team project for which the availability of connector items returned by enterprise package API Key preheating results are the same.
- As a team project API Key preheat failed and service returned `apiKeyUnavailableMessage` , the right status card should give priority to displaying the service file, for example `You currently do not have a valid team package authorization record and cannot create one.API Key`.
- If there is no service case, back to the local file. `Team package is not assigned, please contact the team administrator.`.
- The file only affects the unusable description of the status card and does not change Team Plan Connection key, provider family, volume query and runtime key projection syntax.

## 2026-09-17 Sources of personal and team entitlements

- Coding Plan Use a person API Key Request `GET /api/biz/subscription/list`, coding Subscriptions are recognized and met at the same time `status=VALID`,`inCurrentPeriod=true` It's only in the interests. Missing Key, used CDing entries missing or requested to remain unknown; Returns empty arrays without benefit if you are successful. Subscription list parsing by entry, irrelevant or unrecognized entries without a valid command Plan; An interest is recognized if a valid entry exists. No valid entry and suspected coding entry is unknown when damaged, the rest is unentitled.
- Team entrance from `GET /api/biz/customer/getCustomerInfo` The organizational/project membership relationship cannot be inferred from the existence of the project, or from the value added of the active or prining client.
- Team uses access token to carry `account-organization`,`account-project` Request `GET /api/biz/team/subscribe/product/querySubscribeDetail`.`hasSubscription=true`,`status=EFFECTIVE`,`memberGrantStatus=VALID` It's not just about being established, it's about being established. `hasSubscription=false`,`EXPIRED` or `EFFECTIVE + UNASSIGNED` (a) To retain, for the absence of interests, undeveloped, outdated or undistributed syntax; Other unverified, missing fields remain unknown.
- The above-mentioned effective response was validated with a production account number at 2026-09-17. PixCode Maintains a family domain name and Bearer recognition separation, does not support interfaces or does not recognize responses that are unknown and cannot retreat from quita guess.
- `includeSubscription` Keep compatible parameters, but Plan Fast-track always and return to the subscription summary, and the light entrance cannot be judged solely by the amount of interest.
- Personal and team. `quota/limit`(includes `type=2`) is only responsible for the amount/volume display. No amount of zero, no data, no business failure or transmission anomaly can generate or withdraw a subscription. Usage snapshots may not be constructed from Quota level subscriptions, nor must they be accompanied by individual subscriptions to teams.
- (a) Equity, call documentation and availability are three separate facts; Team queries do not need to be created/copyed API Key. Personally, Key is missing and cannot be treated as unentitled, and the team failed to get a call to Key without undoing the confirmed interest.
- Equity owner follows the existing Account connection service and requests identification, without adding any additional caches; There is an upgraded naming space with a cache, ignoring subscriptions to older versions that are synthesized by quita. Individual and team independently queryes to switch the current connection without Quota or refreshing failure.

```text
Account identity -> Personal API Key -> subscription/list -> Personal rights
Account identity + org/project -> business token -> querySubscribeDetail -> team rights
Select the identity -> call Key -> quota -> display only the usage
Desktop/Mobile -> Same Host service results; original continuous/replayable boundaries remain unchanged
```

Receiving and inspection: individual valid/non-current/empty list/lack Key/Unusual; Team validity/unsubscribed/unknown status/field missing/unusual; Multiple organizational segregation; Quota is zero, no data and error does not affect recognized interests; Team subscriptions do not inherit personal goods and renewal dates.

## Status Model

- `selectedNodeKey`: the currently selected secondary node on the left.
- `editingId`: Is the right in the editing position.
- `isAdding`: Whether the right side is in the "new supplier" stand alone.

Status Synchronization Rules:

- Force selection when adding a new state `custom:add` Node.
- Automatically synchronizes the left selection to the supplier node when entering the editing position.
- When the currently selected node is not valid (e.g. after deletion), you will return automatically to the first optional node.

## Interactive constraints

- The first-level title is used only as a grouping label and does not respond to a click.
- Click on any second-tier supplier node, and only the details of the node are shown on the right.
- `Add supplier` As a secondary node of a custom group, drive the right-hand content by selection, as is the case with other nodes.
- (b) Retain the refreshing, saving and deleting links; codex/claude/gemini The official Oouth no longer sets the portal as a model supplier.

## 2026-06-13 left navigation narrow window response

- Model provider set page 's left-hand navigation under narrow window from `224px` Shrink to `56px` Bar, right side details area maintained `minmax(0, 1fr)`, avoids crowding out the main form contents in the left column.
- Response order is outer Settings Sidebar first `lg` Put it away. The model supplier's in the back. `md` I'm sorry. Plan/Usage The card ended up in... `sm` Renumber as vertical.
- (a) The compactness displays only the supplier icon, loading state and status points, and the entrance maintains the square icon button; The name of the supplier, the connection logo, the group headings are hidden in the visual layer.
- All clickable navigators continue to be sealed `ControlHintTooltip`, hover/focus The name of the supplier is displayed on the right side to ensure that the current entry is identified.
- Drag and sorting remains at the icon position of the custom supplier entry without changing the existing provider id sorting semantic.

## 2026-06-13 Plan Card narrow window response

- Right Plan / Start Plan Here's the card. `sm` The following allows the horizontal layout to be transposed to a vertical layout, and the main information, state and operation buttons are no longer pressurized.
- A summary of the amount of the meal that has been opened is kept horizontally parallel to the wide screen; `sm` Replace the following with a vertical stacking, retaining the title, model description, percentage and progress bar of each card.
- The price information for the package purchase card and the purchase button are in the `sm` The following is arranged upward and downward, with the width of the button following the container to avoid long-form or localized text breaking through the card.

## 2026-04-07 Left Navigation Style Alignment (Reference) z-work)

- Left Bar Width From `280px` Consistency. `224px`, and harmonize grouping/entry spacing to reduce visual noise.
- The cluster title should read `text-ui-base + font-semibold` . The row title style.
- Replace node with the " Border Selected State" rather than the " Background Selected State ":
  - Organisation `border-primary + text-foreground`
  - \_Other Organiser `border-transparent + hover:border-border-hover/60`
- To the left of the node, supplement the supplier icon:
  - Pre-supplied supplier: use OAuth programr logo()`Z.AI` / `account provider`)
  - Custom suppliers: use generic `Package` Icon
  - Add supplier: continue `Plus` Icons and uses `text-primary` Enhanced Discovery
- The right state point of node should read `CircleIcon`, distinguish blue by availability (`text-sky-500`) and gray ()`text-gray-400`).

## 2026-04-07 Right Detailed Area Style Alignment (Reference) z-work)

- Details card should be unified to `rounded-2xl + border + bg-background/50` . The panel style.
- Header Reset `font-semibold`, the word is too big `text-lg` Consistency. `text-ui-lg`.
- Field labels are unified to `text-ui-base font-medium text-foreground-subtle`- Weak visual noise.
- The input box and the read-only presentation are aligned to `rounded-lg + bg-input`, visuals are consistent with other forms.
- Model List Add Model button to subbutton style (`secondary`) and complete the background performance.
- The main text of the placeholder is in one font. `text-ui-base text-foreground-subtle`.

Individual and team subscriptions follow existing contracts: `code` omitted, only accepted when available `0` / `200`;`success=false` Always refused. The data portion is still validated by signing the respective schema.

The inspection and error patterns of the catering lines are mutually exclusive: `checking` Shows only spinner and files being checked, without adding a round of team error icons, orange or service error messages; Resumes the hint by final state after the query is completed. Login buttons are used independently actionStatus/loginLoading.

In the team details, the failure of the general interest query or the project Key acquisition failed does not mean that the OAuth is invalid, and a retry should be shown instead of a connection account. Retry to refresh the Host account/certificate and then force the current organizational and project interests to be refreshed; The explicit undistributed package continues to display the administrator ' s hint, and only when it is clearly not login or login is invalid is the login process entered.

Team subscription clear `status=EXPIRED` (a) The interest is not available and the reason for the loss is retained; `EFFECTIVE + UNASSIGNED` Not allocated. Unknown count and request failed to remain unknown, undefeated. Share interests in the picture. `no_plan` Load Optional Down teamPlanUnavailableReason; UI displays expired/undistributed tips, does not show connections, takes failure or retry. Unequivocal subscription expires over the old Project Key error.

`Team subscription response → Service analysis to clarify the reason → UsageEntitlementSnapshot → Current team status line`; Existing services and snapshots remain the only source of status and do not change desktop/cell phones to restore borders.

The team reads only subscription queries and always uses the family, organizational, project identity of the selected navigation item, and is not executed Provider The effect of the ban on doors; No team request is constructed when identity is missing.

Hides the list of models (including additions, editing, testing and switches) in the details when the individual and team are clearly unentitled, maintains the model settings page entry, the package status card and the existing banner, without deleting the saved configuration. Personal `notPurchased` Team. `not-allocated` / `expired` (a) Are clearly without rights; The query, the query failed, the Key failed, and no interest could be inferred, and the existing model configuration display continues to be maintained. The menu card and the existing banner rules remain unchanged. Receiving and inspection coverage with equity, disinterest, failure and query, and no Effictive Provider The disinterested state.

Start Plan Details do not show the experience package promotion banner (including unlogged in, unentitled status), the maintenance of the top set status card and the existing personal package Banner; (a) The person/team is also not shown as an experience package promotion when it is not connected and the model list is hidden; Keeps the connection status card, personal/group package, banner, without deleting the configuration.

The purchase area also displays the personal and team package in the static directory when the personal package is logged in but not open. Team history subscription tags do not hide the team purchase entrance; Prices continue to come from static catalogues and do not forge goods or prices.

Start Plan Valid bottom: share barance to read HTTP Date is the current response time. Use valid when missing JSON (b) Server_time, no longer available for use; The active package that has arrived at Ends_at is standardised as expired and removes the surplus drums that belong only to expired packages. The same results are obtained for the verification and use of the fast-print consumption of equity. When no valid package exists and there is an expired package, bring a snapshot startPlanExpired, UI displays the "Empirical Package Expiry ", hides the balance and model list, and maintains the existing upgrade/purchase entry. The effective packages are still displayed in the various packages; The missing/illegal end time does not expire without an unauthorized sentence.

Start Plan The purchase of details Banner also requires checking the individual/team valid interest of the same account platform: concealing the individual/team buying Banner when the person/team is connected to the status=prochased, still showing the status of the Start expired. History subscribed, expired, undistributed, failed queries and other platform interests cannot trigger concealment; The purchase rules for the details of the individual/team itself remain unchanged.

Start when there is a valid personal or team setup with the platform Plan The "upgrade 150% quota" button of the card and its description of activity are hidden and re-applied for valid interest judgement for buying banner. The balance of the Start card and the model list are maintained as presented; Details of individual/team details will remain the same as for individual promotions.

Sets the left-hand smart-spectrum navigation to revert to brand name: account program / PixCode, the independent experience entrance shows stat Plan; These names are maintained in the Chinese and English interfaces. Icons, status points, navigation key, connection mode and right-hand supplier brand title remain unchanged.

Team-connected settings page matches the identity of the platform, organization and project. The saved commodity ID is not the same as the subscription interface for the current commodity ID, and the organization/item is still selected; Neither the initialization of the interest snapshot nor the subsequent list of goods shall therefore show either the " connection is not available " or the empty option. Commodity ID continues to serve as a set of metadata to demonstrate that matching does not write back a choice, does not change the request ' s rights or performance eligibility; Separate platforms, organizations, projects.
