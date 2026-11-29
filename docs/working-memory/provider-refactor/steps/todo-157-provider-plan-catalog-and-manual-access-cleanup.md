# Todo 157: Manufacturer planentry point, Go model is compatible with manual Key Access

> State: To be executed; new manufacturers are candidates to be evaluated. 2026-09-16 This round only compiles Todo with index, without modifying product code or configuration.
>
> Source: This is a discussion of the Kimi API/Coding Plan, other vendor plans and the OpenCode Go directory. The user explicitly cancels the security validation of the special Access domain name for the custom agent; the visual tag uses the template to record the program below.

## Target and implementation order

1. Complement the existing API/subscription entry point and OpenCode Go directory of the manufacturer to avoid users filling in the plan key at the quantity endpoint.
2. remove `account-coding-plan-api-key`, manually unify Key to `api-key`; cancel its independent security validation access and remove visual markup dependency on the type.
3. Evaluate the first new manufacturers and then access them on a case-by-case basis with a clear product entry point and actual protocol proof; the candidate is not equivalent to a verified release.

Each piece is independently verified and submitted. This article accepts the relevant scope of [Todo 22 New manufacturer plans](./todo-22-additional-builtin-providers-and-cloud-access.md), [Todo 113 modeldirectoryupdate](./todo-113-new-model-catalog-refresh.md) and [Todo 149 Go support](./todo-149-opencode-go-support.md) without re-opening the work they have already done. The final contract will be sync to [Current design](../design-v2/design.md) and the corresponding function spec before implementation; history conclusion will be read as [Order of authority](../design-v2/README.md).

## 1. There are already manufacturers with entry points for products

Below is the baseline, endpoints, members and planpermissions of 2026-09-16 that are re-verified during implementation.

| Manufacturers             | Current issues                                                                                                                     | target                                                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kimi                      | `moonshot-kimi` refers to the open platform, but contains Code side `k3` / `k3-256k`, with no independent subscription entry point | Decompress the Kimi API and the Kimi Coding Plan (Kimi Code); maintain the endpoints, key pages, model members and capabilities respectively                                       |
| MiniMax                   | Only the usual MiniMax entry point                                                                                                 | Supplement Token Plan; specify the difference between subscription key and quantity key, and national/international credential verification under official contracts, respectively |
| Ali is a great teacher    | Only the Chinese/International API                                                                                                 | Complementing the Coding Plan, Token Plan; individual/team, geographic and protocol verification, and not just rebuilding templates with the plan name                             |
| Xiaomi MiMo               | Just the normal API                                                                                                                | Complementing Token Plan;plan `tp-` Key matches the normal `sk-` Key, with each of the geographic plan endpoints                                                                   |
| PixCode／account provider | API and Coding Plan have split templates, but manual plan still uses special Access                                                | Keeping four template identities and current names, plan Access is changed to General `api-key`                                                                                    |

- The official model IDs listed by Kimi Code are `k3`, `k3-256k`, `kimi-for-coding`, `kimi-for-coding-highspeed`; at that time `kimi-for-coding` corresponded to K 2.8 Preview. The open platform version name cannot be used as a request ID for Code, and all members cannot be assumed to have full model permissions.
- The new API Key-type plan prioritizes the replication of `api-key`; not the new Access for each plan. If you need an OAuth, credential renewal or account rights refresh, access the authentication contract after independently designing it.
- The same endpoint does not represent the same billing credential; the same Key/endpoint but different model rights do not necessarily have to be mechanically demolished. Each entry point should have a clear key to access the page, API type, base URL and model range.
- There are examples of Provider ID, name, key, personal coverage, ranking and history ModelSelection not being bulk rebuilt. The existing Kimi template is reserved for the open platform entry point; the cleanupdefaultdirectory checks the restore boundaries of the old option and user custom model.

The following are the main sources of information: [Kimi's platform is different](https://www.kimi.com/code/docs/kimi-code/faq.html), [Kimi Code model](https://www.kimi.com/code/docs/kimi-code/models.html), [MiniMax Token Plan](https://platform.minimax.io/docs/token-plan/quickstart), [Access to all programs](https://help.aliyun.com/zh/model-studio/more-tools), [MiMo Token Plan](https://mimo.mi.com/docs/zh-CN/tokenplan/Token%20Plan/quick-access).

## 2. OpenCode Go directory is leaked

The production and test configuration of the 25 models are listed in the official endpoints. The following is a summary: 28

| Missing Model ID             | Target template         | protocol         |
| ---------------------------- | ----------------------- | ---------------- |
| `longcat-2.0`                | `opencode-go-chat`      | Chat Completions |
| `muse-spark-1.3-contributor` | `opencode-go-responses` | Responses        |
| `muse-spark-1.2-contributor` | `opencode-go-responses` | Responses        |

- The existing 25 model grouping is consistent with the official endpoint table, and `minimax-m2.5` is still in the endpoint table, which is deleted without omitting the list of references.
- Zen's `muse-spark-1.2-contributor-free` is not covered by Go, and no longer uses its ID or rights.
- The site rule, real request and defaultenable boundaries of Todo 149; the Muse Contributor predefined defaultclose, verifying geographical and data usage instructions, not as a default recommendation model.
- Members are also required to check input capability, context, maximum output, tool calling, reasoning level and mapping. The source cannot prove the field is not a model name guess.
- This round directly requests `/zen/go/v1/models` to return HTTP 403, the error cluster is from [The official endpoint table](https://opencode.ai/docs/go/#endpoints). Requestverify with Key not performed, and directory verification cannot be made to the line.

## 3. Remove manual plan special Access

### 3.1 Security Validation Decision

User canceled: `account-coding-plan-api-key` can not rely on domain names, allowing manual Key to access the secure validation process at the custom agent address. Do not restore this bypass using new fields, template IDs or other implicit judgments.

The target is in order:

```text
Model The Binding Access + Base URL
  ├─ account / Start Or Off-Peak → The security validation is not entered, and the original is retained JWT / Key / Ticket
  ├─ account / Individual or team Coding Plan → Keeping existing account security validation access
  ├─ Hands on api-key → Only existing official domain names or accurate tests hostname Access to the security validation process
  └─ The rest → Not in the security validation process
                   ↓
         The original remote switch → HTTPS The Restrictions → The official version request security validation / retry / Reduced
```

- Keep the official `z.ai` / `account-provider.cn` root and subdomain, `api.z.ai` / `pixcode.uthakkan.in` exact test domain rule, and do not extend the hostname boundaries.
- This time, only manually canceled the special Access entry point; the original security validation rule for the individual/team account is not canceled. Start/Off-Peak priority exclusion of continuue is valid.
- Keep existing request security validation, switching, caching, error and cancellationsemantics, not new second set validationstate.
- This article replaces the section on manual access to [Todo111](./todo-111-account-coding-plan-api-key-and-standard-api-templates.md), 136; the account exception for the Todo 142 is reserved (both documents are reserved for official versions only).

### 3.2 GLM- 5.3 Visual markers

Minimum display adjustments: manual plan is identified by `templateId`, accountplancontinue is identified by existing Access mode. Both View models have template status, settings page and model menu shared judgement, and no new Model capability Schema.

| Conditions: Model ID is ignored and written `glm-5.3`)                                             | Visual markers                           |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| The following is the list of the countries of the European Union: `zai-api` `account-provider-api` | hide                                     |
| Account Individual/Team Coding Plan or Start Plan                                                  | hide                                     |
| Common API templates, no templates, custom provider, off-peak                                      | The `supportsImage` display is displayed |

- All models that meet `supportsImage === true` can be displayed first; GLM-5.3 - Flash and other models continue according to their capability.
- The GLM-5.3 has been shown to have a very high image input capability. It is prohibited to change `supportsImage` to false for the Hide tag, or to change the attachmentupload, validation and request code.
- Not by display name, Provider ID prefix, Key content or official domain name to guess whether it is a plan template. Examples of plan templates that are associated with the template are displayed as they are even if they are renamed/re-URLed; this does not give security validation access or plan privileges.
- Old special Access without templates is shown as a normal custom provider, not associated with the preservation of the history tag forged templates.
- This article replaces the [Todo126](./todo-126-glm-flash-pdf-and-coding-plan-turbo-defaults.md)/[Todo137](./todo-137-start-plan-glm53-vision-badge.md) method of identifying the manual plan, whose image capability and account plan show the boundary reservation.

### 3.3 Configuration compatible with retired

- Formal Schema, field objects, sequencing and Runtime only retain the general `api-key` and existing `account`; short-term maintenance of two manual Key semantics.
- Before implementing the audit, Built-in cache, Personal configuration, import and remote configuration read boundaries. At the only clear compatible decoding/migration entry point, the old manual type is grouped into `api-key`, retaining the Key, management pages, already existing template IDs and personal coverage; the old value cannot be allowed to cause a complete configuration readfailure or coverage loss of Key.
- The compatible layer does not restore special security validation behavior, and does not duplicate the old type. Record specific entry point, source of the old configuration, test proof and exit conditions that may still be reached; not only delete enum, but also complete.
- Do not reconstruct history Provider/ModelSelection, do not change Access or credential owner accounts; local/remote processes the configuration respectively, do not confuse the credential of Host.

## 4. Candidates and withdrawal conditions for new manufacturers

Candidates from open third party providers have been pre-set to this round of verification, prioritization is recommended for this round, and have not yet proven all entry points are available. Link promotion, historyplan and client-specific configuration are not directly copied.

| The batch        | Candidates                                               | The implementation must be closed                                                                                                                                                                             |
| ---------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The first        | Volcanoes and the Beans                                  | API, Agent Plan and valid entry point, model identity and storage boundaries of the old Coding Plan; [The official Agent Plan](https://www.volcengine.com/activity/agentplan)                                 |
| The first        | The first is the TokenHub.                               | Prioritize Token Plan; General/Hy plan share Key and endpoint, model rights are different, avoid duplication of templates; [Official access](https://cloud.tencent.com/document/product/1823/130119)          |
| The first        | The 100th Sail                                           | API with Token Plan personal version; old Coding Plan has been stoppedrenewal, cannot be used as newdefault; [Upgrade announcement](https://cloud.baidu.com/news/notice_e839687d-1cf7-4a5b-afbd-ea2f7bcd325d) |
| The first        | SiliconFlow                                              | China/International addresses Key belonging and actual support model for each protocol; [Official access](https://docs.siliconflow.cn/docs/usercases/use-siliconcloud-in-ClaudeCode)                          |
| The first        | Google Gemini API                                        | Only evaluate official OpenAI compatible interfaces with API Key, veriytool calls, thinking signatures and image links; [Official compatibility explanation](https://ai.google.dev/gemini-api/docs/openai)    |
| The second group | StepFun, LongCat, PPIO, ModelScope, NVIDIA NIM, BytePlus | The user needs to evaluate the product entry point, the existing protocol to express capability and model evidence, and the semi-finished product template is not released.                                   |

- Gemini candidates do not automatically remove Todo 22 from Google's native Adapter/Vertex; if the compatible interface is not compatible, the record gap is independently designed.
- Complex cloud authentication continuums such as Bedrock, Azure and others remain in the Todo 22 theme, and do not mix with regular template filters. The new type requires authentication requirements and cannot be used to hide regional, deployment identity or signature differences in URLs written manually.
- The candidate is converted to the executable slice, with the exact name, template ID, key page, endpoint, original Model ID, defaultenable range, capability and parameter proof, and authentic verify conditions.

## 5. Implementing entry point and receipt

The configuration entry point is `config/provider/pixcode-builtin.json`; edit only the source of production, generate testconfiguration through `pnpm provider:config:sync-test`, and run `pnpm provider:config:check-test`. The actual revision is incremental, unfixed along the 28 base line, and unconfiguration on the auto-release line.

Access and read border focus check `packages/provider/src/config/`, `packages/provider/src/resolver.ts`, `packages/provider-node/` and existing persistence/import consumers; security validation access entry point is `apps/pixcode-cli/packages/adapters/src/model/model-execution.ts`. The entry point is shown for `packages/ui/src/lib/modelVisionBadge.ts`, `modelSelectionGroups.ts`, settings page `ProviderFormControls.tsx` and its props.

- [ ] Before implementing the re-check baseline and user changes, the target directoryrule is used to make architectural impact judgments; update specs correspond to the conflict of the history and will not write the study candidate as a current fact.
- [ ] Pre-expectedtest: All four smart spectral templates are `api-key`; the old special type read is united, key save and coverage are not lost, and the template is associated with historyselection.
- [ ] Security validation test covers the official/precise test domain, similar domain names, custom agents, switch closures, HTTPS and downgrades; agent manual key does not enter security validation, account exception does not regression.
- [ ] The settings page and model menu cover two manual plan templates, a common API, no template, self-build, personal/team/Start/Off-Peak; GLM-5.3 accurate matching, Flash and underlying image capability maintained.
- [ ] Real Loading Built-in verify all entry point members, default activation, full capability and mapping; Go directory decreases to zero or details the reason for the delay, and does not use geographically restricted models as all accounts.
- [ ] New entry pointverify finally generate/stream request, tool call, reasoning and usage; there are already templates and manual endpoints that perform consistent configuration when no one is covering them. The real key is not verified when the record is missing.
- [ ] Run the root typecheck, lint, `pnpm architecture:check --changed`, affected test; modify the CLI typecheck/lint and related package test.
- [ ] E 2 E workflow repurpose/maintenance settings and model selection cases, covering desktop/mobile, deep shallow topics with Chinese; shared component browser evidence does not impose native or mobile remote link passing, pending not automatically converting.
- [ ] Checklocal/remoteconfiguration and credential isolation, keeping the continuous/replayable boundaries; check template create,edit, restore and old configuration compatible.
- [ ] Completed diff self-checking, clicked recordverify and the remaining issues were submitted locally; push, MR, online configurationrelease was performed as requested by the user.

## The actual delivery of the wheels and the remaining problems

- Only new Todo and Implementation Index; product implementation, configuration update, old type migration and acceptance are not implemented.
- The existing CLI security validation access/equivalent two-filetest was conducted during the investigation, and 134 was approved. They demonstrate the equivalence of current behavior with official endpoints, not new behavior after removing special types; they require the implementation of changes to the old expected, such as the proxy domain name.
- The final model list of new vendors, model availability of the plans and actual call evidence are still pending. The candidate state is retained here, without new auto-release or account authorization operations.
