# Todo 111: WISCAPE 4 API Templates with Coding Plan Manual Key request security validation

> 2026-09-14 name update: The upper two Chinese names for the top two templates are unified as `account provider Coding Plan`, `Z.AI Coding Plan`, eliminating the end of `API`; the lower row `account provider API`, `Z.AI API` remains the same. This article replaces the context history name. The name is still provided by the unified `templateNameMap` in Built-in, which produces testconfiguration after the configuration modification, without adding front-end specification. No changes to the template ID, Access, URL, model capability or existing Personal Provider name, no data migration.

> state: Four templates, new Access, two-point request security validation and browserverify completed. I'm not sure what I'm saying. Implementation/test evidence, cross-border review and real environment restrictions see [Delivery of the batch](./provider-todos-105-113-delivery-review.md). 2026-09-10
>
> 2026-09-11 Goal update: ToDo 120 has completed the 32 composition pair with the shared underlying test (added to 147 items), both official Access addresses have actually completed the request security validation, http 200 and returned the text as normal. The following link is a keypath test not tested by the current evidence; the Air/Mobile/SSH independent installation package not accepted restriction remains valid, see the end of the section for details (Todo 120) 120

> 2026-09-11 follow-up decision has been made, pending full acceptance: Additional security validation access to the two official Coding Plan Anthropic URLs for the normal `api-key` accurate targeting. This article replaces the following general key: no addresses enter the old restrictions of the security validation key; no persistence access changes, nor new old instance migrations. Current boundaries see [requestprotocol § 5.2](../design/registry/request-compatibility-and-access-protocols.md#52-official-version-request-security-validation), there is evidence at the end of the text; the full equivalent verification and review requested by the user is accepted by Todo 120 (document only official version reserved) and cannot be declared complete until the add-on is completed.

## 1. Target and scope decided

Fixed the problem of the existing `zai-api`/`account-provider-api` template name, access protocol not being compatible with the actual endpoint: the existing two templates are Coding Plan endpoints, renamed Coding Plan API and accessed request security validation; and the new two genuine common API templates, four manual Key templates.

| Template showing the name        | default API protocol      | default Base URL                          | Access                            |
| -------------------------------- | ------------------------- | ----------------------------------------- | --------------------------------- |
| Z.AI Coding Plan API             | `anthropic-messages`      | `https://api.z.ai/api/anthropic`          | new `account-coding-plan-api-key` |
| account provider Coding Plan API | `anthropic-messages`      | `https://api.anthropic.com/api/anthropic` | new `account-coding-plan-api-key` |
| Z.AI API                         | `openai-chat-completions` | `https://api.z.ai/api/paas/v4`            | The original `api-key` was        |
| account provider API             | `openai-chat-completions` | `https://api.anthropic.com/api/paas/v4`   | The original `api-key` was        |

- Coding Plan also has Chat Completions endpoints, the path is `/api/coding/paas/v4`, and cannot be confused with the normal `/api/paas/v4`. The four template default values are shown in the table above, but this is not the only way to extend the protocol template collection.
- The individual/team Provider of the accountauthorizationconnection remains independent, excluding the four manual Key templates.
- The use of the manual plan Key does not depend on the PixCode OAuth login; the individual/team Key uses this Access together, and does not require the team Key to actually organize, project or current accounts.
- Access to support does not represent an official permission to distribute the key arbitrarily; it does not write a user's description of the business of distribution as a validated official authorization conclusion.

## 2. Request security validation links and reuse boundaries

```text
Account personally/Teamaccount
    -> Request for account services Key --------+
                                  |
Manual planaccount-coding-plan-api-key +-> Request security validation of shared official version
    -> Read user-filled Key ---------+     -> Remote switching / cache
                                        -> retry / Reduced
It's normal. api-key
    -> Keeping a normal authentication, not entering a request for security validation
```

1. The new Access is based on the existing manual Key configuration, at least expressing `type`, `apiKey`, and using the replicated existing template Key to obtain the URL data. Do not add `current`, `entitled`, organization, project, etc. fields that are account-specific.
2. Request security validation implemented using the official version existing with transport, not copying the algorithm, not allowing the new type of call `AccountProviderRequestAuthService` to access the Key, nor disguised as `account`.
3. Security validation accessed based on explicit access; 2026-09-11 added the exact matching of the normal `api-key` to the two official plan full URLs. Access cannot be extended by full domain name, model name, template ID or Key format; normal API addresses are not allowed to enter validation.
4. Repeat the remote switching of the official versionrequest security validationexisting by Key isolation cache, cancel, retry and downgrade. The new type does not mean that validation is not required under any circumstances.
5. The switch closes/acquires failures and validation failures that allow degradation are still sent without validation according to the existing rule; the existing degradation is retained when the validatorrorrefreshretry is specified and remains unsuccessful. Unlawful credential, non-reducing errors such as the absence of a necessary request in context should not be swallowed up by the new type.
6. currentrequest security validation only access model endpoint HTTPS addresses with the same source, no redirection, no official domain name white list; no source code can be mistakenly referred to as a source code sent to official domains only. The template uses the official default address that has been confirmed; if the address can be changed or the whitelist added, the decision should be made in single rows, without changing the existing policy.
7. The new type still follows the standard Key class configuration integrity, model execution qualifications and personal configurationsave mechanisms, without deriving account rights, planquota, timely qualifications or automatic account switching.
8. Connectiontest uses the common request chain with normal models, maintaining the existing Connectiontest whitelist Prompt, and not inventing another set of detection messages for manual plan Key.

## 3. Configuration must be fully integrated with consumers

Current code only recognizes `api-key | account`, and new types cannot only modify the security validation access function.

- Access Smaller/Full Schema, Configuration Object, Overlay, Counter-Sequencing, Registry Full types and sequencing must support new types, and no branch can put it into the Account branch.
- The settings page should replicate the manual key display, initialize, dirtycheck, save and get Key entry points. `ProviderDraftSave` is currently saved and must be saved to the actual Access type to avoid losing the request security validation after editing. `type: api-key`
- Adapter configuration conversion must simultaneously retain the Key and the fact that the access protocol is not available, and the new type of security validation access information cannot be lost after passing the `accountAccess` account.
- Public judgments of key categories are not duplicated by the call parties; account-exclusive consumers continue to make clear judgments of `account`.
- Checklocal and remote Provider configuration delivery, Worker sequencing and request period binding do not lose type/Key; request security validation is done in an existing executable Adapter, and cannot be done on desktop, mobile, SSH.
- Template names, descriptions, and accessible documents are in English; no Key/Already Key is displayed with a declaration of access entry point along Todo 107.

### 3.1 Added Provider: Two segments and style (Regulated)

The same page is divided into two sections, with no Tab, Tapping, Folding or additional pages; just sort the entry point layout, reuse existing cards and create the process.

```text
Added Provider
    | 20px
The Sage
    | 12px
[account provider Coding Plan API]  [Z.AI Coding Plan API]
[account provider API]              [Z.AI API]
    | 24pxTop-group card bottom to bottom group headings
Other
    | 12px
[createcustomprovider]           [Other preset templates]
```

- The Z-Series is fixed to the four manual Key templates, plan one row, ordinary one row, account provider in front, Z.AI in back; account loginconnectionentry point is not mixed.
- Other templates are created by custom providers, while others are created in an existing order; each template appears only once, without omission or repetition.
- The group headings align with the left edge of the card, not narrowing into the text space inside the card. No symbols, horizontal lines, number of markers, subgroup colors or additional frames.
- The `DESIGN.md` is followed by existing semantics tokens only. The following characters are values below the default interface characters, not written as dead pixels, and change with user interface character settings.

| The elements                                                  | The decision-making style                                                                                                    |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Added Provider Page Title                                     | Keep `text-ui-lg font-semibold text-foreground`, default 16 px                                                               |
| The following is a list of the topics covered by the article: | `text-ui-base font-medium text-foreground-subtle`,default 14 px                                                              |
| Page headings down to first group headings                    | 20px                                                                                                                         |
| Group headings to group cards                                 | 12px                                                                                                                         |
| The card has a vertical spacing                               | Keeping 8 px                                                                                                                 |
| Top-group card bottom to bottom group headings                | 24px                                                                                                                         |
| Card size                                                     | Keep the reference height 64 px, the inner margin 16 px, and the existing round angle, logo, color and interaction patterns. |

- Two columns of desktop/broad web, a single column of mobile phone narrow screen; the grouping sequence, the character level and the spacing are unchanged. Long names allow for two lines, not dependent on Tooltip or the cut-off Hide Coding Plan API; character enlargement allows for card heights when the two lines are still insufficient and cannot be cut due to fixed height.
- In English sync, the group headings correspond to `The Sage / Zhipu`, `Other / Other`; the two themes share semantics colors, not written in grey. Keep keypad accessibility and focus style.

## 4. Modelcapability layered

### 4.1 Vision: Model body reinforced and endpoint separated

- `GLM-5.3` of the normal API is a text-only input, and does not open images/video in the general modelrule because the Coding Plan provides a visual tool.
- `GLM-5.3-Flash` is a native multi-mode, official declarations support image, video, file; it cannot be close-up with GLM-5.3. The specific file/PDF code still needs to be verified by current Adapter support, and the Pdf file can't be generalized as all file formats are connected.
- The current modelrule has GLM-5.3 image/video close, Flash, and plan site rule have separate input capabilities. Keeping this sort of sub-layer, each verifying the final analysis result, without increasing the template error spreading site capability.
- Coding Plan's visual tool and model native vision are not the same; only the target endpoint does accept the enhancement of the input and the site rule does not directly prove the existence of an independent client MCP.
- A site rule, mainstream configuration/official priority, and Personal ultimate coverage are used along a decided URL. The MCS associated with Start/Stop is modified by Todo 106, without copying another set of rules.

### 4.2 Normal API search: Service has capability, but current Adapter is not connected yet

The official documentation has an independent Web Search API and a `tools: [{ type: "web_search",... }]` conversation in-search from Chat Completions. The only way to generate addiction is by coding plan with search engine.

Current `toAiSdkProviderNativeTool()` only supports the native Anthropic WebSearch code; Chat Completions will not report supporting code. Only settings `supportsNativeWebSearch: true` are not validly accessed.

- Final decision: The ordinary account provider/PixCode API does not activate the built-in WebSearch, the round does not work as a search adapter, no longer lists the pending decisions or the rounds must be filled.
- Both Chat Completions searches are `tools[].web_search` vendor extensions, not the top tier of OpenAI Chat Completions `web_search_options`; nor should they be confused with the eponymous tool for OpenAI Responses. The request and the result format must be verified separately if access is subsequently made.
- The final configuration of the new normal API template must not be false declaration has supported built-in search; therefore, no close coding plan search has been made, nor change other search tools. The official example of the old model is not verified by the GLM-5.3 search combination.

### 4.3 Other related configurations

- The standard API and the coding plan model lists are verified separately, and the existing broad lists cannot be directly copied into the plan support lists.
- The reasoning for level/Mapping, outputlimit, structured output, MCS and media input is to verify the end result of the model+protocol+ endpoint rather than replicating the entire Anthropic configuration to Chat Completions.
- The model is not bound by the interfaces, but by static capability, access authentication, and account privileges; the capabilitycontinue is defined by the Unified Configuration Declaration.

## 5. Get the URL of the Key and the resolution display

2026-09-11 Correction: Individual/Team Double Entry Point is not in line with user expected and has been completely revoked by [Todo116](./todo-116-single-api-key-management-url.md). Only `apiKeyManagementUrl` and a button to access the API Key Key button are retained, along the original main link.

| Product/Identity             | Link to the official documentation                          |
| ---------------------------- | ----------------------------------------------------------- |
| Account provider Common API  | `https://account-provider.cn/usercenter/proj-mgmt/apikeys`  |
| account provider Coding Plan | `https://account-provider.cn/coding-plan/personal/overview` |
| PixCode Common API           | `https://z.ai/manage-apikey/apikey-list`                    |
| PixCode Coding Plan          | `https://z.ai/manage-apikey/apikey-list`                    |

- PixCode typically uses the same main link as the plan template, rather than creating URLs for four different links.
- A plan template accepts individual/team keys, but obtains entry points that are not separated by identity; individual/team navigation within the controller is delivered to the user, without a PixCode currentaccount guess.
- Access the Key directly to the desktop controller without using the page description. Only `apiKeyManagementUrl` is used, no team-specific field or dual-entry point UI is reserved, and the same platform open mechanism is used repeatedly, and no component hard-coding addresses are used.
- The normal API uses a confirmed direct key management page; the template metadata along Todo 107 is the only source and platform open mechanism, and the component does not maintain a second address table.

## 6. Template sorting, not doing old data migration

Implementation Naming: retain `zai-api` / `account-provider-api` as the internal identity of the existing plan template, showing the name explicitly adding the Coding Plan; new common template is `zai-standard-api` / `account-provider-standard-api`. This does not require changing the template reference of the existing loginentry point, nor does it require the template to be erroneously extended to the history provider ID. planpreset is encoded as current GLM-5.3 / GLM-5.3 - Flash; the regular template retains the original normal model directory and is standardized to the Todo 112 ID, without using the old broad directory as the plan rights declaration.

- The final user ruling: These two templates are not yet in use and this round is not designed for their old data migration or compatible processing. The previous version of the Provider ID also clarified that the version does not require data migration and does not require a rewrite of the personal Provider identity.
- `templateId` is the identifier for the preset template; `providerId` is the specific Provider identity in the Personal configuration after creating, which is different. Template names/identifiers are sorted by four entry points, with specific instances still using existingcreate and identity mechanisms, without renaming the template to re-create the Provider ID.
- No new template names, no old Access/Personal Overlay automatic conversion, no old endpoint identification or history selection rewriting; no additional compatible branches and migration tests for the unconnected configuration intermediate mode. The overlay is not automatically available to new Access because of the change in the template, and the migration is not declared completed.
- No session database emigration, no bulk modification or cleanup of user keys, model configuration and other personal data; cancellation is not the same as authorization delete.

## 7. Verify the evidence and the source file

The official information: Date of verification 2026-09-10:

- [The WISC's Coding Plan is on the move](https://docs.anthropic.com/cn/coding-plan/quick-start), [Normal API is starting fast](https://docs.anthropic.com/cn/guide/start/quick-start), [HTTP API](https://docs.anthropic.com/cn/guide/develop/http/introduction):plan/ordinary endpoints, individual/team key to get the path.
- [PixCode Coding Plan is on the move](https://docs.z.ai/devpack/quick-start), [Common API explanations](https://docs.z.ai/api-reference/introduction): endpoint, key entry point and authentication.
- [GLM-5.3](https://docs.z.ai/guides/llm/glm-5.3), [GLM-5.3-Flash](https://docs.z.ai/guides/vlm/glm-5.3-flash): the difference between text and the original multiform.
- [The search for wisdom](https://docs.anthropic.com/cn/guide/tools/web-search), [PixCode search](https://docs.z.ai/guides/tools/web-search): the difference between independent search and conversational in-search; not as a basis for all models that have been tested.

The main code is `config/provider/pixcode-builtin.json`; `packages/provider/src/config/provider-data-schema.ts`, `provider-config.ts`, `schema.ts` and `packages/provider/src/resolver.ts`; `packages/ui/src/settings/model-provider-section/ProviderDraftSave.ts`, `InlineEditableProviderCard.tsx`; `apps/pixcode-cli/packages/adapters/src/model/model-execution.ts`, `tool-transform.ts`; the official version of the request security validation implementation; `packages/services/src/model-provider/accountProviderRequestAuthService.ts`.

The existing design `design/registry/request-compatibility-and-access-protocols.md` explicitly limits the official versionrequest security validation to individual/team accounts, and this Todo is a follow-up to the new explicit Access. The standard `api-key` does not enable security validation requests and does not use the new Access write Model Config.

In the pre-read check, request security validation/switch/accountauthentication 54 items, the adapter model executes the existing test for 33 items; these do not mean that the new type has been implemented or online validation has been passed.

## 8. Test, review and completion standards

- [x] Prior to the implementation of the update spec; the latest single-entry point decision on Key entry points in § 5 was corrected by Todo 116, and ordinary API search is not included in this round of adjustments.
- [x] Pre-complete Schema/Overlay/Sequencing Test: The new type is legal and complete back and forth, the account type is not mixed, and the lack of key only affects the integrity of this Provider.
- [x] The default names, protocols, addresses, access, key links and lists of the four templates are correct; the final capability of ordinary/plan, GLM-5.3/Flash is differentiated.
- [x] Key editsave keeps the new type, not returning to `api-key`; there is an entry point for the Key/No Key displaydeclaration, available in Middle English and on a narrow screen.
- [x] When there is no OAuth/accountconnection, the manual plan Key is still validated by the same request security validationwork; the individual/team account remains in its original behavior, and the normal Key,Start/Table key is not misused for validation.
- [x] The final request is captured using mock transport and real Adapter, the switch and request security validation of the two plan endpoints is verified, and the normal API request does not enter validation; the coverage is key-isolated, failure-reduced and non-reduced error, and no access to real user credential.
- [x] Verify new Access Delivery via target Host/Worker, configurationrefresh and Model binding are not lost, and do not trigger a separate Runtime or other SSH security validation chain.
- [x] Template reference, Access and Personal Provider identity correct when new instances are created from four types of templates; no old template/Overlay migration, other name compatible or history Selection are rewritten.
- [x] Normal API templates are not enabled with built-in WebSearch, newsearch adapter is not available; coding plan search is unaffected.
- [x] Add providers group members, order and create behavior correctly, title characters/colors/intervals in accordance with § 3.1; cover two columns of desktop, cell phone single columns, Chinese English, deep shallow topics, long names and keyboard operations, and both create feedback non-retro.
- [x] Add or update the relevant settings interaction E 2 E, complete the batch with a direct regression, type check, lint and architecture check, verify by risk group, not for each small iteration or Pro verify.
- [x] Review the integrity of the four templates, Access/Model/Account sub-layer, regular billing and plansemantics, implicit consumers and old decision updates; submit code and evidence, not automatically pushing.

The declaration is not completed until all the scope of the decision has been implemented and verified. The plan Key link shows the unresolved items, implementation and acceptance of single-entry point corrections see Todo 116; the normal API search adaptation has clearly excluded this round, not completing the document by writing the old test to the full.

## 9. 2026-09-11 URL Added access Verify and review

- A single implementation location still provides access to the entry point for the official versionrequest security validation of the Adapter, using the already binding Access/Base URL. Matching only affects whether the same request is entered into the security validation; no configuration migration, persistencewrite, additional cache, UI/Host branch or model name specification.
- test before red and after green: the official URL, tail slider and standard URL equivalent formats of the Common Key have not entered validation, and have been approved after correction; the Common API path, other paths, similar/third party domain names, non-default ports, HTTP, query strings, fragments, have not entered validation incorrectly. The original explicit plan type still supports the original custom endpoint.
- Adapter-oriented 2 file 51 item, shared request security validation/switching 2 file 47 item, all 98 items are passed, containing both account Start/Off-Peak exclusion, by Key isolation, cache, retry/degrading and error boundaries.
- The user authorization key, maintaining Access as `api-key` in the isolation memory configuration, is the official plan endpoint of the actual request account provider: the official versionrequest security validation process is completed, the final modelrequest HTTP 200, normal end. Prompt is strictly for system `You are PixCode connectivity probe.` / user `hi`. Key and validationmaterials do not write documentation, configuration or diagnostic output; no modification of Air configuration is required.
- The root directory typecheck, the adapter typecheck, the root directory lint, 41 with already existing warnings, 0 errors, the modified file format check, the architecture check, the baseline/new ones, 0, were passed. The adapter's full directory lint is still not extended by the current file-line failure; the file-oriented lint is modified.
- This time, no changes to the interface and message delivery boundaries, no new UI E 2 E; both addresses have actual SDK+ offline transport assert. The new normal Key path is only validated online by the account provider, not written as PixCode, Air packages, real phones or SSH.
