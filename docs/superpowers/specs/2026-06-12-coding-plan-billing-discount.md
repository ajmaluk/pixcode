# Coding Plan Time-Quota Activity Tip

Date: 2026-06-12

## Background

`GET https://pixcode.uthakkan.in/api/v1/client/configs?app_version=<PIXCODE_VERSION>&platform=<platform>-<arch>` Possible Return `data.configs.codingPlanBillingDiscount`. This field is used to control Coding Plan . The time-limited quota activity hint.

## Semantic

- `codingPlanBillingDiscount` Fields do not exist: no activity is exposed at the front end UI, no logo or banner is displayed.
- `codingPlanBillingDiscount` Field exists: The front-end reads the text displays that are sent in the current locale.
- The current field is no longer used as a pure active switch; No current locale file displays no corresponding activity UI.
- New Field Formatting As `{"zh-CN": {"cardTitle": "...", "cardBody": "...", "badgeBody": "..."}, "en-US": {...}}`; The front end is not hard-coding the background case.
- The file expresses quota activity, does not express price discounts, and avoids the user ' s misperception that a discount is paid.

## Show Location

- The title of Context usage remaining displays the "residual amount", and the same short logo is used next to the title.
- Short logo for Context usage remaining `text-ui-xs` word, keep the default gradient style and avoid being too large in the compact layer header.
- Model Settings personal and team packages display short logos next to the title of status card; Start Plan Status card does not display a short logo next to the title.
- Coding Plan The top presentation of the package list is used for the banner, banner icon `astroid`, the title word is used `text-base`.
- Coding Plan Set list top activity banner right side through `CodingPlanBillingDiscountBadge` Show short logos and `info` icon, the component structure is `<>logo div + info</>`;`info` is a normal icon trigger, not Button packaging; Click `info` Use existing Dialog display after GLM-5.2 150 per cent of the amount of the rules for the commutation of entitlements; Note that the file must go i18n and cannot be coded directly in the component.
- Banner Right Short Marker is used in gradient Banner `surface` Style, i.e. `bg-white text-[#191A1D]`, avoids the visualization of the default gradient logo and the banner background.
- `CodingPlanBillingDiscountBadge` Default rendering `<>logo div + info</>`, no longer pass through switch control; Use a pure logo for scenes embedded inside the button `CodingPlanBillingDiscountBadgePill`, avoid Dialog trigger buttons embedded in the outer layer Button.
- Description Dialog text displays with existing Markdown rendering components, text `text-foreground` (a) Main text colour; Title with markdown secondary title `##` Express, the rule of conversion is expressed in the markdown list, and the rule text keeps the original text.
- Start Plan Show short logos in the upgrade button, one on the right side of the active upgrade button `info` icon trigger, click and return to Dialog; Chat context Plan Upgrade buttons, chat areas Plan The promotion button for quata banner follows the same rule.
- Start Plan Use the plan card upgrade button when an interest exists `button-gradient dark:bg-[#484A58]` Background.
- Start Plan Upgrade short logos in buttons `bg-white text-[#191A1D] rounded-full`, the logo is no longer used for the default gradient background.
- Start Plan The short logo in the upgrade button is not displayed `trending-up` icon, show only `150% quota` The case.
- Use the chat area marker when embedding the upgrade button `pr-px`, closes the white logo to the right of the button, and only 1 px background boundaries are maintained; Model Settings keeps its card button space.
- Active Upgrade button for chat area Quota Banner without fixed height, naturally open with logo and button content, avoiding active text and fixation `h-6` It's either crowded or cut.
- Harmonize all active short logos with the Budge level `text-ui-xs` (a) The word and keeping the line unsung; Compact only shrinks space and icons and does not change the level of the font.
- Model Short logos are not displayed at the Settings navigation portal and family header; Only Coding Plan The rights/sets are clearly displayed.
- Sidebar usage remaining Coding Plan (b) Do not display short logos next to the headings and avoid overloading the header with a volume menu; Enter the box context usage layer to be displayed.
- Start Plan plan card/status Card does not display a short logo next to the title, even if it already exists Plan (a) Interests; Start Plan Activity tips are only placed on the upgrade button and the package list.

## Call and Cache

- Service level through existing `account providerCodingPlanSubscriptionProvider.getClientConfigs()` Reads the field.
- This reading must be reused `clientConfigSnapshot` / `clientConfigRequest`, avoid double-checking requests.
- `clientConfigSnapshot` and UI Active Cache TTL (a) Each of them is 1 hour; TTL Next reading after expiry will be rerequested `/api/v1/client/configs`.
- UI mount latched activity without blocking old remaining, Start Plan And the package list is rendered.

## Internationalization and service content

- Use `codingPlanBillingDiscount[locale].badgeBody` Display short logo, for example, in Chinese: `150% quota`, Example: `150% Quota`.
- Use `codingPlanBillingDiscount[locale].cardTitle` and `cardBody` Shows the top of the menu of meals, Banner.
- Banner Right Description Dialog Use local i18n file, window width `max-w-lg` It's for the file area. `div.p-3.!space-y-3` Packages; It is entitled "Notes to the rules of interest:"; The text indicates that users are working on PixCode Centered Plan Use GLM-5.2 (b) The amount of the consumption cycle is converted at a factor of 0.67 in the model; (b) The same model is applied only at 67 per cent on the side of the deduction, and the amount available to the user during the activity cycle is approximately 1.5 times the same; A maximum of 14:00 to 1800 hours per day, adjusted by 3x to 2x factor and a non-peak period by 1x to 0.67x factor; The amount of the benefit is subject to the official announcement. This post is part of our special coverage Syria Protests 2011.
- The service does not display the corresponding activity UI when the current locale or a required file is empty.
