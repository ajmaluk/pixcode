# Todo 61: Provider Template selection page with branding metrics

> State: Finished
>
> The date of the event is 2026-09-02
>
> Background: Product branch `feat/provider-ux-refactor` based on earlier Provider implemented new changes to the Provider Directory, Logo, Sidewall style etc. This Todo does not merge with the branch, but re-implements the confirmed product intent on the current Provider Template, Provider Config Overlay and Registry architecture.

## 1. Target

The following settings page experience is completed without restoring the old Model Catalog, without new second set of Provider candidates:

- Provider entry points are added to the top to provide a unified entry point for the pump;
- The entry point is in the details area on the right, open the Provider Template selection page;
- The template selection page directly consume the `ProviderSettingsView.providerTemplates` of the target host;
- support from Template create Personal Provider, or supportcreate Template-free custom Provider;
- Template name support in English;
- The Personal Provider created has a stable, unique, editable `label`;
- The Provider Logo is decided by Effective Provider Config, and not maintained by the Renderer as a second product listing under the Provider ID;
- Keeping existing Provider settings page layout, scrolling, drag, account provider and delete backlog behavior.

### Impact Brief

- Primary owner: Provider Config/Template field and Settings Facade of target host.
- Primary UI:modelsettings Provider navigation, details headings and new `ProviderTemplatePicker`.
- Downstream: Bundled/Remote Built-in Release, Active/LKG, Personal create, Desktop/Web/Mobile settings page.
- Invariant: Registry identity, Account page, Model Rule, priority, drag/delete back and model execution semantics are unchanged.
- Key risks: Release version not switched atoms; renderer replica brand facts; name to bypass host atom update; unknown remote logo key to cause configuration reject;

## 2. Terms and boundaries

### 2.1 Does not restore Catalog

This feature does not use `Catalog` as a domain name. The old Model Catalog, which once assumed model capability and running time, has since withdrawn from the Provider main link; reusing the concept of the same name can easily cause error links.

The name of the unit is:

```text
User Interface: Added Provider
Code componentsProviderTemplatePicker
pagestatetemplate-picker
Source of dataProviderSettingsView.providerTemplates
```

The new:

- The `ProviderCatalog` / `CatalogProvider` field type;
- Catalog Service, Catalog Source or Catalog Repository;
- A list of candidates or rankings maintained by the Provider ID in the Renderer;
- Template fact from the old Model Catalog, Preset or Remote product configuration.

The only link is:

```text
ProviderSettingsView.providerTemplates
                |
                v
       ProviderTemplatePicker
                |
        selection templateId
                |
                v
 createPersonalProvider({ templateId, label })
                |
                v
       Personal Provider Config
```

### Principles of the 2.2 field of the

When a domain object has its own metadata in addition to the Config Overlay, the domain layer carries metadata and overlay; the domain object is not directly equivalent to the overlay, nor does it pollute the domain metadata into the general overlay.

This wheel uses this principle only for the `ProviderTemplate`. Normal Built-in Provider does not have new independent metadata, and is not intended to be a uniform mechanical packaging format; the centralized structure and priorities of Model Config Rule remain unchanged.

```ts
interface ProviderTemplate {
  readonly nameMap: ProviderTemplateNameMap;
  readonly config: ProviderConfig;
}
```

current:

```text
ProviderTemplateMap
└─ templateId -> ProviderConfig
```

target:

```text
ProviderTemplateMap
└─ templateId -> ProviderTemplate
                 ├─ nameMap
                 └─ config: ProviderConfig Overlay
```

The following structures are not moved to the Template template:

```text
modelConfigRules
├─ matchRules
├─ templateModelRules
└─ providerModelRules
```

The reason is that they share a clear rule of thumb. Moving the Template/Provider Precision Rule into their respective domains would hide the fact that there is still a `matchRules` Overlay ahead; this is not the expected change in the round.

The physical value structure of `providerTemplates` has been disruptively altered, so the Bundled Release, Remote Release codec, Active/LKG cache and test fixture must switch atoms to the same new Schema Version. Current The old structure has not yet been officially released, and does not offer dual-read, old-style import or runtime shape guess; the old client is separated from the new release content by the existing app-version/Schema-Version boundaries.

## 3. Template Multilingual names

Template:New `nameMap` The BCP 47 identifier for the current application Locale is:

```ts
type ProviderTemplateNameMap = Readonly<{
  readonly "zh-CN"?: string;
  readonly "en-US"?: string;
}>;
```

Built-in release content should provide the Chinese English name for current support at the same time. The current Release Schema only accepts `zh-CN`, `en-US`; the later addition of Locale must be synchronized to upgrade the Schema/Release Version, and the old client cannot guess the new key.

Name and order of the name:

```text
nameMap[current locale]
        |
        +-- Existing and not empty --> Use of
        |
        v
nameMap["en-US"]
        |
        +-- Existing and not empty --> Use of
        |
        v
templateId
```

`nameMap` is only Template, not `ProviderConfig`, nor new `label_map`. The template selection page uses it directly; the renderer does not support the mapping of Provider ID to i 18 n message.

## 4. Create with name

Template names are the seed of the name when created, not the dynamic name of the provider after created.

```text
current interface Locale
        |
        v
From Template.nameMap Analyze the seed name
        |
        v
createPersonalProvider({ templateId, label: seed })
        |
        v
Config Service In the Personal Config Check the name again in the update lock
        |
        v
The only one to be produced label And write Personal Provider Overlay
```

The following is a list of the top 10 most popular websites in the world:

- The `label` that is inserted into the UI is just a name seed and cannot be overloaded by the service end.
- The overload must be completed with Personal Provider create in the same atomic update;
- `initialConfig` is not allowed to carry `label`, avoiding general overlay around past heavy entry points;
- The existing semantics of `Name`, `Name 2`, `Name 3` are continued when the name conflicts;
- `label` is a stable Personal configuration, switching the interface language without automatic renaming;
- The user name is changed to continuewrite with the same Personal `label`;
- Template configurationupdate does not cover the `label` of the already created Provider.

The pure custom Provider continue to use the localized new Provider seeds and re-entry point through the same atom.

## 5. Template selection page interaction

### 5.1 Entry point and page

- Add the Provider Add the Refresh button near the top of the settings page, which describes the region.
- The navigation of the Provider on the left side after clicking remains unchanged, and the details area on the right side switches to `ProviderTemplatePicker`;
- page provides the return button; return after restore the previous Provider details;
- After createsuccess, access the details of the newly created Provider;
- The new narrow screen is split down and the current continues to split in the right direction.
- Continue rolling independently in the current and left region without rewriting settings page heights and overflow levels;
- This round does not provide Template search.

### The following is a list of the most commonly used 5.2 Template cards:

- The current Built-in Provider Template is used to create a release order.
- Provider ID is not maintained in the UI;
- The first page or specified area provides the customprovider's entry point;
- The entire card can be clicked and entered into the arrow of the display on the right side;
- The card uses strictly 64 px fixed altitude;
- The name is kept in single-line and omitted when it is beyond the available width.
- The full name is displayed by means of a pending cue when omitted;
- The standard word for `overflow-wrap: anywhere` is not used;
- Logo use uniform size with white remaining width, name usage;
- Desktop, Web and mobile layout require verification of the full English name; full name reading via a pendulum.

## 6. Settings page other confirmed changes

- Provider sidewall only adjust the size required by the Logo, not the line height, mode and state style of the entire product branch;
- State point read Provider `executable`: green for enforceability, gray for non-enforceability;
- The Provider does not restore the top layer `enabled` or Provider Switch;
- The file is not displayed and the file is enabled;
- The model is moved to the right side of the modelist model headline.
- delete Provider after continuing to use current navigation fallback, without achieving adjacent Provider selection;
- Keep currentselection when the provider deletefailure;
- The brand name on the template selection page is Template `nameMap` release; the `Z.AI` must be capitalized in `AI`;
- The name of the Provider and the Account Provider have been created and continueeread the `label` of their respective Effective Provider Config, and cannot be reversed to read Template `nameMap`;
- In addition to the explicit localization of the name, the English interface uses the official English brand name; not the Renderer by ID translation brand.

## 7. Logo configuration and packaging resources

The logo is kept in `ProviderConfig` and is not redefined in the Provider Template box. `ProviderConfig` has already carried providers such as `label`, `visibility` and the logo is also the final providers. Template provides default logo through internal `config`, Account/Built-in Provider provides logo directly through its own Provider Config, Personal Overlay can inherit it. All settings pages end up reading Effective Provider Config only, not inferring Logo from Provider ID.

### 7.1 Current realizing the facts

- `ProviderConfig.logoUrl` current flows only in Schema, Overlay, Resolver and old configuration migration; the settings page does not consume the field;
- The Z.AI / account provider icon in the existingaccount interface is provided by the OAuth brand icon helper;
- Provider current is a common display of the General Package icon created by Template and the General Personal Provider.
- The product branch has newly created multiple 80 × 80 PNGs and maintains `Provider ID -> Logo import` mapping in the Renderer;
- The map lists Template Provider, Account Provider and API Provider simultaneously, and copies the Provider identity and the fact that the brand is not used as it was;
- In the list of materials in the product branch, Moonshot, MiniMax, Xiaomi, OpenAI, Anthropic, xAI, DeepSeek have traceable sources; Z.AI is marked as available to users; Alibaba materials come from a third-party GitHub warehouse and cannot be identified as official sources;
- New PNG product branch is unified into opaque square canvases, deep shallow themes, visual white and different brand graphic sizes are not yet unified.

Therefore, this round of implementation of the delete Renderer's Provider ID Logo mapping and the `ProviderConfig.logoUrl` that is not consumed, named or binding URL carrier is directly replaced by the structured `ProviderConfig.logo`. Current structure has not been officially released, no new `logoUrl -> logo` compatibleread or URL conversion; nor does the old Personal importer migrate `logoUrl`. Provider's association with brand resources is only stated once in the Provider Config declaration.

### 7.2 Configuration and resource structure

The wheel structure is fixed to:

```ts
type ProviderLogoRef = Readonly<{
  readonly type: "builtin";
  readonly key: string;
}>;

interface ProviderConfigInput {
  readonly logo?: ProviderLogoRef | null;
}
```

Although the type uses an extensible identification joint structure, the Schema only accepts the `type: "builtin"`. The URL, upload file or data URL type is not implemented.

`key` is an open string that is not listed in the Provider Schema and does not participate in Provider Completeness or Executable Validation. The UI's general resource analyzer is responsible for analyzing `key` into packing resources for use on both the desktop/web; the analyzer does not save the Provider's ranking, name, template member or account product logic.

```text
Effective Provider Config.logo
                |
                v
       Built-in Logo Resolver
                |
                +-- It is known. key --> Resources to be packed by topic selection
                |
                `-- Unknown/The lack of --> General Package The icon
```

Official Config is a new `key` that can be remotely released to unknown clients. This situation must be properly parsed, saved and entered into the Registry; the old client only returns the generic icon, cannot be mistaken, nor can the Provider become impracticable. The client then packs the same key material and then displays the natural Logo.

The forward error is only for the unknown `key`, not for the unknown `type`. Currentclient only supports `type="builtin"`; future URLs, upload files or other types will need to be upgraded with Release Schema/clientcompatiblepolicy and no olderclient will be required to guess the new resource protocol.

The Template `templateId` is inherited by Template `config.logo` by Template create, and does not copy the Logo into the Personal Overlay. Therefore, remote templates will naturally obtain new material references for existing instances where no obvious Logo is covered when the subsequent revision update Logo; Personal `label` will not be affected. Account Provider, Family, and other Built-in Providers declare the same Logo key in their respective Provider Config; allow multiple Providers to use the same key.

`logo` is a display configuration of the common Provider Config Overlay: Personal Schema can explicitly cover a known Built-in key, or can be used to remove and return general icons with `null`, but this round of UI does not provide this editentry point. When creating a purely custom Provider, do not write `logo`, and by default, use the General Package icon.

Settings View, cross-process protocol and View Model tables project only the same `logo` structure as in Effective Provider Config; no `resolvedLogoUrl`, `providerBrand` or Provider ID mapping is added. The resource URL is calculated by `logo.key + Current topic` only in the final UI resource parser.

### 7.3 The dark theme

Provider Config only declares one `key`, not declares `lightLogoKey` / `darkLogoKey`. The details of whether the same brand needs two thematic materials are part of the packaging resources:

```ts
interface BuiltinProviderLogoAsset {
  readonly light: string;
  readonly dark?: string;
}
```

- The logo is available in both themes, with `light` only, and two themes are used repeatedly.
- The official light/dark version, or single-color labelling, is provided in two packages at the same time when the contrast of a subject is insufficient;
- The UI is based on the current theme selection `dark?? light`;
- The content is not changed by CSS filters, coloring or coloring;
- When using `<img>` loading, SVG cannot rely on an external `currentColor`, requiring a file with a clear color to be packed or a theme version to be provided respectively.
- `system` subjects are first analyzed by the existing subject state into actual light/dark, then selection resources; Logo Resolver does not create a third subject state;
- The logo is a decorative image when it expresses the same information as the name of the next Provider, using the `alt` blank and hiding from the name of the assistive technology to avoid re-reading.

### The boundary between 7.4 Personal and Account Provider

Account Provider is not a Provider Template and cannot force `templateId` to replicate the Logo. It gets its logo directly from its own Built-in Provider Config. The existing OAuth icon helper is no longer the brand fact source for the Provider settings page; the icon use of OAuth/Login itself can be retained.

Purely Custom Provider uses General Package icons when there is no Logo. This round does not provide uploading Logo, filling Logo URLs or selection UI for embedded Logo; there is a need to expand `ProviderLogoRef` later.

### 7.5 First collection of packaging materials

The first set of built-in keys is fixed to:

```text
zai
account-provider
moonshot-kimi
minimax
deepseek
alibaba-model-studio
xiaomi-mimo
openai
anthropic
xai
```

The material principle:

- Priority is given to the SVG provided by the brand; official PNG/JPEG is used when no suitable SVG is available;
- The material does not require the same source format or source size; the first batch of graphs is allowed to be scaled to pack size, provided that the graph is not cut or changed, and should be retained when the source material has transparent channels;
- UI uses a unified denominator, `object-contain` and consistent white control visual dimensions;
- Z.AI and account provider reuse warehouses already have branded materials that have been used for the official login/account interface;
- Moonshot Kimi uses `MoonshotAI/Branding-Guide`'s official resources; the first single material is reused in two themes;
- MiniMax uses square materials from official brand packages;
- DeepSeek uses the brand graphs released by its official organization, and the product confirms the trademark using authorization prior to release;
- Alibaba Model Studio does not use images from third-party GitHub warehouses from product branches, and uses official materials from Ali Cloud/Budget; China and international Templates use the same key;
- Xiaomi MiMo uses its official platform material;
- OpenAI, Anthropic uses their own official website materials; Anthropic requires a clear light/dark file for single-color SVG, and cannot use SVGs containing `currentColor` to inherit page colors after the normal `<img>`;
- xAI uses official websites or official organization materials;
- The list of sources in the product branch is kept as audit trail, but the material cannot be directly copied in whole batches until it has been re-introduced after the source and subject matter have been re-adjusted.

Each packaging contains a material record brand, source URL, date of availability, file format, whether it contains a transparent channel and theme use. Logo missing, resource loading failure or remote configurationreference return to general icon when key unknown.

### 7.6 Shows the boundaries

The display of the Unified Logo is fixed at:

| The display                                                          | Source of data                                       | The Rounds                                                                 |
| -------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------- |
| Provider Navigation to the left                                      | Effective Provider Config                            | Display Provider Logo; missing or unknown key Returns General icon         |
| Provider details headline                                            | Effective Provider Config                            | The same logo resolution as the navigation                                 |
| Provider Template selection page                                     | Template `config.logo`                               | Show the template baseline Logo                                            |
| Account Provider details                                             | The Effective Provider Config of an Account Provider | Z.AI/account provider logo is no longer used to infer with Provider ID     |
| Welcome/OAuth loginentry point                                       | Login product own brand resources                    | Provider Logo is a temporary, non-reversible source of fact                |
| The following is the list of the most popular websites in the world: | Not in this round                                    | The new logo is not a unified brand, but a new logo is a need to showcase. |

All of the packaging logos are located at the interface resource boundary between the desktop and the web, and are used by the same Resolver. Renderer can maintain the resource table for `logo key -> Packaging resources`, but it is only responsible for loading resources, and does not include Provider ID, name, order, template member or Account product rule.

## 8. Not included

- The following information is provided by the Commission: `feat/provider-ux-refactor`
- The data is not included in the Catalog data layer;
- The user can also access the account provider, start plan, individual plan, team plan page structure.
- Do not delete or simplify plan introduction, purchase cards, prices, quotas and usage;
- The system does not change the integrity of Account entitlement, Access, Registry or model execution semantics.
- The model config rule is not moved, nor does it change the priority of the Match/Template/Provider/Personal Rule.
- The following is a list of the most commonly used methods of semantics.
- The Provider settings page does not change the overall width, height and double-sided rolling structure;
- Template search is not added in this round.

## 9. Implemented in order

1. update Provider Template,Provider Config with the Settings page Design, and update the Template/Settings node and code seed of the Feature Graph, the fixed domain arrays, names, Logo state attributes and display areas;
2. Upgrade the Built-in Release Schema Version and add the Provider Template Schema, JSON round-trip, bundled/remote release decoding, Active/LKG and name resolution tests.
3. Upgrade `ProviderTemplateMap` from `ProviderConfig` to `ProviderTemplate`;
4. update Built-in JSON, allowing each template to use `{ nameMap, config }`;
5. Update Resolver, Config Service, Facade and Settings View Template projections;
6. updatecreate the interface, explicitly receive the name seed and re-weight the service-end atoms;
7. First, fill in the settings page interaction E 2 E, then create the top entry point, Template selection page, return and create the back landing point;
8. delete unreleased `logoUrl`, re-using `logo`; organize the first batch of packaging material and access the unified resource analysis of the theme perception without adding a compatible importer;
9. Adjust the size of the logo, the state point and the model position of the sidebar.
10. Cleanup of the old downloadable Template entry point and Renderer Provider ID name/Logo/ sorting table;
11. The entire Review does not have a Catalog, Provider enabled or Account page back.

## 10. Test and completion standards

### Config / Provider

- Provider Template is rigorously analyzed with JSON round-trip;
- Bundled,Remote,Active/LKG and fixture use the same new Release Schema Version; the old Template Map shape does not provide compatibleread;
- `nameMap` current language, English and `templateId` fallback;
- The `config` template continues to use the official Provider Config Overlay Schema;
- Model Config Rule: The physical structure and parsing priorities remain unchanged.
- The same name creates a stable backbone in the service-end atom;
- concurrencycreate cannot generate the same `label`;
- `initialConfig.label` cannot move around the past;
- After switching to the language, do not modify the Personal `label`.
- `logo` strictly accepts the current `builtin` structure, but `key` does not make a closed set listing;
- `logo` Overlay, `null` clearance, JSON round-trip and Effective Provider projection are correct;
- The Template Logo update will affect the subsequent Effective Config, but will not copy or rewrite Personal `label`;
- Settings View/Protocol originally carries `logo` reference, and does not carry the URL of the resource after parsing;
- Unknown Logo key does not generate a complete error, nor does it affect Registry/executable.
- Unknown Logo type continue is rejected by the current strict Schema, not to be confused with unknown key UI fallback.

### UI / E2E

- Template selection page at the top of the entry pointopen on the right;
- Restore the original details;
- The order of the template release is unchanged;
- The first is the search-centry point.
- The correct name of the template in English;
- The name of the single-line is omitted correctly, the full name is suspended, the logo is aligned correctly with the entrance arrow;
- The following are the logos: known logo, unknown logo fallback, missing logo fallback and correct light/dark resource selection;
- System theme parsing after selection of the correct light/dark resources, single resource brands are reused under two themes;
- The logo does not cause the name of the Provider to be read over and over again by assisted technology;
- From Template create and PureCustomcreate, you can access new Provider details.
- The Provider State Point strictly reflects the `executable`;
- Add a model to the right of the title;
- deletecurrent Provider continues the existing fallback;
- Account Provider page and plan card have no behavior or visual regression;
- The platforms are available for desktop, web, mobile, PixCode Light, PixCode Dark and keyboard operations.

### Verify

- Provider Node Services and UI oriented monometry;
- The following is a list of the most commonly used methods for calculating the number of times the number of users is affected: 2
- `pnpm typecheck`;
- `pnpm lint`;
- `pnpm test:unit`;
- `git diff --check`.

Submit Conventional Commit after completion and add the actual Agent session trailer to the submission information; no guess when not getting the Session ID.

## 11. Implementing the result

- Built-in Release Schema has been upgraded to v 3, Built-in revision has been upgraded to 8; Bundled, Remote, Active/LKG and test fixture atoms are switched to the same Template array.
- Template selection page, return, from Template/purely customcreate, create, and the host atom name to weight and the currency to weight are both achieved.
- `logoUrl` has been deleted from the official Provider Config and replaced with the open key `logo: { type: "builtin", key }`; unknown key or resource loading failure only returns to the generic icon, without affecting the integrity and execution of the Provider.
- The first batch of branded materials has been packaged to the UI public resource boundaries, source, attribution and scaling record in `model-provider-logo-sources.json`; current material is reused under both themes, while Resolver has retained the dark resource space available.
- Provider navigation, details headings and Template card unification Consume the Logo in the Effective Provider Config/Template config; Renderer does not have a Provider ID to map the brand.
- The top template adds the provider template entry point and the template adds the model template title side entry point; the old template side download and wait option have been deleted, the account page and delete fallback have not changed.

### Verifyrecord

- Provider Node Services Server UI-Directed modeling: 22 file, 388 item passed;
- The first is the "City of the Dead". `pnpm typecheck`
- The first is the "City of the Dead". `pnpm --filter @pixcode/desktop typecheck:e2e`
- `pnpm lint`: warning is available only through the warehouse;
- Total Unit: 13,071 item passed, 25 item skipped; another 2 item that has test baseline failures that are not related to this Todo, namely E 2 E CLI seed environment variable counting and pre-push hook commandassert;
- Desktop E 2 E Application build is complete, but the current Samantha environment is missing `xvfb-run`, WebdriverIO is unable to create a Chrome session, and does not produce a case-level result;
- Modify the file format check with `git diff --check`: Pass.
