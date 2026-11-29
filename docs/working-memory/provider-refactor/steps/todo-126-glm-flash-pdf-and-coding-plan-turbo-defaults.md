# Todo 126: GLM visual display, Flash PDF and Coding Plan API Turbo default configuration

> state: 2026-09-11 implemented by the entire batch of Goal authorization, local veriy/review passed; the entire batch is finally accepted for execution, unrelease-online configuration.
>
> The date of the event is 2026-09-11

## 2026-09-12 Added: Turbo default disable for the common API

The user requested that the Z.AI API / account provider API be Turbo default disable. The current `GLM-5-Turbo` has been changed to false, the `zai-standard-api`, `account-provider-standard-api`, `GLM-5V-Turbo`, and the Built-in revision have been added. Only change the default activation, do not delete the model, do not change the capability or personal coverage; do not change the Coding Plan, Account or third party. Repeat existing rule analysis, no UI, protocol and migration changes, no automatically release online configuration.

verify: Both Turbo templates with real Built-in Source check are close, 5.3 /Flash is still on, personal explicit access is still preferred, and no template third-party default remains unchanged.

Implementation result:revision 22 → 23, only modified two `GLM-5V-Turbo.enabled`. Newcase has previously shown both default true and reconfiguration/completeness/release, and 34 has been approved; typecheck has warnings and 0 violations through ∞lint 0 errors / 42. Unchanged UI/executing code, no diplomatic interaction E 2 E; no online configuration pushed or released.

## 1. Background and final decision

The user has asked the Flash PDF, GLM visual markers and plan Turbo default values when they checkmodelsettings. The actual Node Source/rule resolution has been replicated by current built-in configuration, rather than just reading JSON:

- GLM-5.3 - Flash images and videos are enabled in the general modelrule, but PDF is only enabled in the model+API rule of Anthropic Messages, and Chat Completions and Responses are false.
- `zai-api`, `account-provider-api` Two coding plan API templates do not have GLM-5 -Turbo defaultcloserule. In the case of existing instances of retaining or manually adding the model, the `enabled: true` is inherited.
- GLM-4.7 General ruleclose vision, full model vision rule of the official plan site re-opened it. ** User confirm this behavior is fine, unchanged. ** The world is changing
- GLM-5.3 General ruleclose vision, official plan endpoint opened. User's latest confirmation: The image input capability of the Coding Plan GLM-5.3 comes from the service-end bridge, not model native vision; the difference between the GLM-5.3 and Flash here is that only Flash currently has native vision. Therefore** the front-end hard code allows exceptions to be shown, while the underlying capability configuration remains unchanged\*\*** in the modelsettings page and model selection menu of the Hidden Coding Plan GLM-5.3. The ruling replaces the previous restrictions on non-hardcore visual markup.

This Todo contains the following three confirmed changes, which cannot be changed without changing the other modelcapability, default or UI values:

## 2. GLM- 5.3 - Flash: all accesses are opened by default PDF

The `config/provider/pixcode-builtin.json` is modified:

1. `config.properties.inputFormat` was added to the existing GLM-5.3 - Flash member of the `modelRules`, along with existing image/video capabilities. `supportsPdf: true`
2. delete existing `modelApiRules` exclusive rule for opening PDFs for GLM-5.3 - Flash only, without reserving repeat declarations. `anthropic-messages`
3. The existing Flash model matches the expression and the size of the front/back rule, and does not redesign the model to match the other models.

The following is a list of the most commonly used names in the United States:

```text
GLM-5.3-Flash General model rule
  supportsImage: true
  supportsVideo: true
  supportsPdf: true
          |
  Official and third-party access, three existing API Format shared
```

- The user explicitly requests that a third party be included; does not whitewash the list, and is not limited to a particular template.
- It covers the three existing API formats: Anthropic Messages, OpenAI Chat Completions, OpenAI Responses and the following:
- Not extended to standard GLM-5.3, GLM-4.7 or other models; not modified to image, video or other capabilities.
- Personal explicit configuration is still prioritized by the existing coverage rule, and cannot remove settings from user manually close PDF or force reset manual configuration.
- This adjustment recommends the Capabilitydeclaration, without authorization to modify the PDF attachment encoding, read limit or Adapter.

## 3. Coding Plan API: GLM- 5 -Turbo defaultclose

In the `templateModelRules` of the same file, a precise rule is added for each of the two templates:

```typescript
{
  templateId: "zai-api",
  modelId: "GLM-5-Turbo",
  config: { enabled: false },
}
{
  templateId: "account-provider-api",
  modelId: "GLM-5-Turbo",
  config: { enabled: false },
}
```

- The Z.AI Coding Plan API is a two-step manual key template for the account provider Coding Plan API.
- Only change the default value, do not delete from the model list or new model list, do not modify the model ID, do not prohibit the user from opening manually.
- Individual explicitly enabled or disabled remains in effect under existing priorities; no migration, no deletion of personal coverage.
- No changes to the individual, team, Start, or timeline of account logins; no changes to the default values for normal API templates or third party accesses.
- The default closure template is not extended to the general Turbo closerule, nor is the account precise rule changed.

## 4. Coding Plan GLM- 5.3: Hide the visual mark

> 2026-09-12 Additional Resolution: [Todo137](todo-137-start-plan-glm53-vision-badge.md) will incorporate the Start Plan of the experiment into the same display range, with the context retaining the original implementation range.

- Product Background: Service-end bridges allow GLM-5.3 to process images, but the model is not native vision; this time only correcting the meaning of the tag message, not revoking the existing image use capability.
- Scope of display: Modellist of the modelsettings page, and visual symbols of the corresponding model in the model selection menu. Check the entry point of the shared selector, you can't just fix the settings page or fix the main chat box; the desktop and mobile Web display are consistent.
- Provider scope: Individual, team Coding Plan account connection for PixCode/account provider, and manual Coding Plan API Key provider.
- Only the GLM-5.3 within the above range; the GLM-5.3-Flash retains the visual mark, and other providers and models are unaffected.
- As a product request, two pages repeat the same display judgment without changing the general capability fact; do not change the `supportsImage` to false, or filter the entire model for hiding identification.
- The image upload, input format configuration, attachments support, service-end bridges and actual model requests all remain the same. The new capability schema, protocolfield or data migration does not reconstruct the original capability with the bridge capability system.

## 5. Release and implementation boundaries

```text
Internal model / API / Site / Template rule
                 |
           existing personal coverage rule
                 |
          The same Resolver The analysis
                 |
         existing UI and execute the chainread
```

- After completing the built-in configuration modification of 2, 3 section, add the builtin `revision`, along with the existing release and refresh mechanism; verify the latest revision when implemented, without typing the version number that was deleted during this check. Section 4 purely frontend shows that the modifications themselves do not require additional builtin revision.
- The `schemaVersion` does not change the Schema, protocol, file layout, data table or migration process.
- The full-model visual station rule for GLM-4.7 vision and official plan is not modified; the GLM-5.3 only allows the display of visual characteristics defined in section 4, without changing their actual capability.
- The [Todo125](./todo-125-model-settings-help-copy.md) does not implement the Q&A and text file, nor does it change the layout of the model settings.
- The configuration or push code is not automatically released online; this authorization is for recording only.

## 6 Implementation and Acceptance

After the authorization is implemented, the warehouse test is followed prior to the architectural access requirements. Priority is given to the use of `packages/provider-node/test/` under the builtin integrity, aliases, templates and personal coverage tests.

- [ ] First, set up a failure case: PDF default for Flash in non-Anthropic format should be true; Turbo default for two plan API templates should be false.
- [ ] The actual loading builtin and the analysis: official/third party, three API formats, existing size writing and flash backing are both PDF=true; the usual GLM-5.3, GLM-4.7 are not extended.
- [ ] Verify personal manifest PDF=false is still preferred; manual configuration mode is not recommended for updatereset.
- [ ] Two Coding Plan API templates Turbo default false, which are still enabled after the individual is open; other models, ordinary APIs, third parties and Account Individuals/Teams/Start/Template default behaviour remain unchanged.
- [ ] GLM-4.7 has the original site vision result, GLM-5.3 has the actual capability configuration that remains unchanged.
- [ ] Pre-showcase: GLM-5.3 for individual/team accounts and manual Coding Plan API Key, without displaying visual markers on the settings page and model selection menu; Flash with the same entry point still displayed, with no other Provider/model mistakenly injured.
- [ ] Verify image input and capabilityedit remain in the original configurationwork, without the hide icon changing the actual capability; complement two entry point browserverify, both desktop/mobile layout, theme and internationalization, without accepting individual components by writing them all over.
- [ ] update the old test expectations and revision assert that were affected by the final configuration, complete the relevant regression, `pnpm typecheck`, `pnpm lint`, architecture check; maintain the relevant E 2 E as required by the warehouse. Verify the risk batch by three items, not repeating the entire set of regressions for each small change.
- [ ] For example, real record execute the result and unverify range. The rule resolution is not the same as having a PDF accepted by a non-real model endpoint, nor is it the same as having verified on all UI and platforms.

## 7. This is the result of the disc drop.

Three things have been implemented: buildtin revision 20 → 21, Flash with PDF declaration replacement Messages repeat declaration; two manual plan templates new precise Turbo default false; UI sharing shouldShowModelVisionBadge, settings card and all buildRegistryModelSelectGroups consumer entry points are accessed.

### Implementation of evidence and review

- Test prefix red: non-messages Flash PDF, plan template Turbo and three types of plan visual icon 5 failures; after repair 6 file 96 single test passed. True Node Built-in Source/Ordinary rule covers three formats, official/third party, front/back/size writing; normal personal coverage and manual-provider-model are PDF=false. The normal API Turbo is default false, and has corrected the test initial error assumption without changing it to true.
- Two browser cases are available: 390 in Chinese light/1200 in English dark, each one with a check individual/team account/manual plan Key, settings page and real ModelConfigSelect menu while hiding GLM-5.3 visuals, retaining Flash. The underlying supportsImage remains true; the upload/coding/request code is unchanged. The first is the `/tmp/pixcode-provider-settings-batch/vision-*.png`.
- The root typecheck, lint, 0 errors, 41 warnings, and the architecture, 0 violations, are all passed. The exact rules and list of accounts are unchanged; model selection supports VisionInput for tag consumption only, not participating in attachment validation. 4.7 5.3
- Browserverify is a separate shared component, not representing the entire host/electron link of a real mobile phone; unrequested real PDF service, unreleased online configuration. The restraints on the middle text are still required to be carried out in the full final examination of the batch of records.
