# Todo 95: Reasoning Map for the price of the same and enhanced bottom

> 2026-09-12: [Todo138](./todo-138-reasoning-level-ui-and-api-defaults.md) changes the Model General Level to disabled/enabled, adds three API General Map enabled → high; replaces the previously unnew enabled → high limitations. The special map, personal coverage and rule levels remained in the original semantics. The rest of this article is reserved for the time of implementation.

> state: A/B/C has been completed and closed, 2026-09-09 update. Closelevel unification and old Selection best efforts have been achieved; unuploaded Personal configuration is not compatible. The version regression has also been corrected by Todo 98. All remaining defect measurements and man-made upgrades are only followed by [Todo102](todo-102-verification-debt-closeout.md). The history of the [The record is executed](../research/todo94-97-execution-and-review.md) is shown. General Principle:** enhance the proprietary Reasoning Map of the model, and strengthen the Reasoning Map of the base. The rules are only for the sake of equality and not for the sake of changing model behavior. ** Closelevel name sorting and historyselection compatible are single-column changes, not mixed with cosmetic polish.

## 1. Three lines of work and boundaries

| Workline                         | Allowing Change                                                                                                    | We must keep                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| A: Aesthetic Map for the Special | Expression structure, repeating branches, condition location                                                       | The final requestfield, value, missing/deletesemantics, pattern and budget of each legitimate input corresponds |
| B: The bottom Map is enhanced    | General logic field mapping available under the API Schema                                                         | Private rules cover capability, Personal coverage, model selection validation and outputlimit authority         |
| C: Closed level                  | Close names of non-API origin are as unified as possible as `disabled`, compatible with the affected old selection | The user interface is a user interface, and the user interface is a user interface.                             |

- Model matching range, front and back rule, site range, priority or other model capability that are not customized for special rules. The entire dedicated Map cannot be replaced with a mixed Map.
- No change to the model ID, no new Provider specification to execute paths, no extension of the expression language to pursue shorter code.
- No modification of the Active Model, history record, Off-Peak Ticket or account connection migration in operation.
- The Wiki output budget is uniquely [Todo 94](todo-94-wiki-model-output-limit.md), not the implementation of this document.

## 2. Current facts and expressions

The main configuration is located in `config/provider/pixcode-builtin.json`. Current general modelrule is only declaration `disabled`, Reasoning Map is `{}`; API Schema bottom rule has outputlimit mapping, but lacks the reasoning mapping discussed here. Special rules have a level-by-level return string of the same name, branches that re-construct the same object.

1. `values` declaration legitimate level, unified validation level rejects illegal level; Map is only responsible for converting legitimate input into a requestfield.
2. The same name is transmitted directly, not writing `low → low / high → high / max → max` in the third entry.
3. The conditions are as low as possible to the actual changing field; only the presence of the field or the structure of the object that is indeed different, retains the outer branch.
4. `else` will not steal the unknown input into the highest, closest or other default file.
5. Not to be confused with `null`: here, using the JSON Merge Patch, `null` stands for delete and cannot be considered as a deleted.
6. It is not mechanical to eliminate all thirds; semantics is clear, the request equation is prioritized over the number of characters.

For example, the legal level that would have directly responded to the API effort can be summarized as:

```text
{"reasoning":{"effort":reasoningLevel}}
```

However, when the original value is `off/enabled`, `reasoningLevel` cannot be transmitted directly to `thinking.type` that only accepts `disabled/enabled`. The name change must be processed according to the workline C; the aesthetics cannot cover this difference.

## 3. Configuration layer and target

When a user adds an unknown model, only adding a logic level that supports it, try to use the API Schema layer's bottom map as directly as possible, without requiring the average user to write the expression first.

```text
General model default configuration
      |
      v
API Schema The bottom of the box Map
      |
      v
existing more specific model / Site / Templates and rules are running along existing merge sequences
      |
      v
Personal Configuration covered
      |
      v
Produced values validation -> Option Map -> Final request
```

- [Todo 76](todo-76-builtin-provider-config-layering-and-site-rules.md) is based on existing sub-layer implementation, with no additional running time mapping system.
- The `values` is conservative, and does not claim all unknown models support `low/high/max` due to the enhanced Map. The level of the user or more specifically the configuration responsible for declarationsupport.
- The dedicated Map is still covered by the bottom of the screen; the complete configuration of the Personal Display Map, Close Edge Smart Configuration screen is not automatically rewritten.
- It does not promise that any automated level will be understood by the API; the transmission is a request organizational method, not a capability detection.
- The following code is a planned limited CEL expression, which must be implemented through existing compilers and the final requesttest.

### 3.1 Chat Completions: the largest compatible mixed-use base

The user-accepted compatibility assumption, while carrying a common and semantically consistent control field for all protocols:

```text
{
  "thinking": {
    "type": reasoningLevel == "disabled" || reasoningLevel == "none"
      ? "disabled" : "enabled"
  },
  "enable_thinking": reasoningLevel != "disabled" && reasoningLevel != "none",
  "reasoning_effort": reasoningLevel == "disabled" ? "none" : reasoningLevel,
  "reasoning": {
    "effort": reasoningLevel == "disabled" ? "none" : reasoningLevel
  }
}
```

- `thinking.type` covers the spectrum of thinking switches; `reasoning_effort` covers the parameters of the OpenAI interface; `enable_thinking` covers the parameters of the Qwen/SiliconFlow interface; `reasoning.effort` covers the parameters of the OpenRouter interface.
- `disabled` and the native `none` both express close, there can be no switch closes, contradictions between switches that open another switch; other legitimate specific efforts are directly transmitted.
- It does not include different semantics such as budget, `reasoning.exclude`, `reasoning_split`, `chat_template_kwargs`, or site private fields.
- The default mapping of the `enabled → high/max` is not new; the modelcontinue of the switching type is handled by a special rule, and the general base of the does not claim any level support.

** Accepted assumption and its precise boundaries:**

1. The service side ignores unknown additional fields.
2. The service end accepts multiple semantics consistent repeat control fields, not the combinations themselves.
3. For services that are controlled close to `thinking.type`, the multi-transmission effort is no longer applicable, can be ignored, or the interface allows `none`\***\* under the condition that ** `type=disabled`\*\* is not used. This is not the case with assuming that the thinking is started with accepting `none`.
4. For an effort-controlled service, `none` indicates close, and additional thinking switches can be ignored.

This is a hypothesis-based framework that seeks to make the most of compatible networks, not a guarantee of harmlessness for all compatible sites. Strict service end can pre-validate and reject the unlawful value of a known field even if it receives a close switch; an unknown field can also be strictly rejected. The known difference is handled by a special rule; the unknown error is normal, and the field retry is not automatically deleted, the level changed or the model changed.

### 3.2 Anthropic Messages: close or Adaptive

```text
reasoningLevel == "disabled"
  ? {"thinking":{"type":"disabled"}}
  : {
      "thinking":{"type":"adaptive"},
      "output_config":{"effort":reasoningLevel}
    }
```

- This time the bottom of the pump is not suitable for manual `enabled` + `budget_tokens` mode; the specific effort is directly handed over to Adaptive.
- The `enabled` sub-scheme, the 12,800 budget and the sub-scheme for the maximum output override, which was discussed, has been withdrawn and is not implemented.
- The withdrawal is limited to the bottom: the `enabled`, which already has a dedicated model, the budget model remains as it was.
- The only way to guarantee targetmodelsupport is with the Anthropic API Schema; non-supporters use custom configuration, not automatically cutting out the mode.

### 3.3 Responses: Keep your own field structure

```text
{"reasoning":{"effort":reasoningLevel == "disabled" ? "none" : reasoningLevel}}
```

Use only the effort structure of Responses; the original `none`, the valid values, are retained, and the four group fields of Chat Completions are not copied.

### The impact of 3.4 outputlimit and defaultclose

- Reasoning Map does not write the largest output fields such as `max_tokens`, `max_output_tokens`; the existing maxOutputTokens Option Map continue to be independent of the other. The map must be validated by multiple conflicts.
- The new model will also release the above obvious closefield, as opposed to the original `{}`, when the model is still only `disabled`. This is a real change in behavior that is enhanced by this project, which must include compatibility testing and risk record.
- The second set of dynamic rules of MapleLead is automatically changed to cover up the changes based on whether the newLead increases values; if the closing policy needs to be changed, record evidence will be re-judged.

## 4. Closelevel name compatible with historyselection

The target is to sort out the close names of the `off/nothink` project itself invented, rather than uniquely rewriting all the manufacturer values. The `none` native API transmission can be preserved; not all of the `disable` spellings mentioned orally by current users actually exist, and are configuration-ready when implemented.

```text
The persistence Selection / current user draft
                 |
                 v
target Host Effective configuration and unified selection analysis
                 |
       The original level is still legal. -- Yes, I did. --> It's been preserved
                 |
                 No, not at all.
                 v
The list of rules that are affected by life is clearly renamed and the target level is supported
       | Yes, I did.                          | No, not at all.
       v                             v
Temporary effective level              The existing failure to handle, not the highest grade
       |
       v
Business was a success submit / Clear save border (not read)
```

- The renaming table must bind to the affected Built-in rule/source, and the `off/none/disable` cannot be completely replaced by `disabled`; no model name snippet can be used to guess.
- Primary priority: user explicitly retained and still valid `off`; native `none` not moved; unknown value not guessed.
- Each renamed veriy generates the same request as the old input + the old Map and the new Map.
- Use the [Todo 87](todo-87-selection-view-unified-resolution.md) to validate selection analysis and change notifications. Read returns temporary result, not covering the permanent intent; task long-term settings remain as the original save border update, and this run can freeze the resolved result.
- No new storage version, no batch rewriting history, no modification of user Subagent Markdown, no analysis and rewriting of user Map expressions.
- ** Latest compatible boundaries:** Uncompatible Unlaunched Personal configuration, not automatically rewriting old Personal Map, not for this type of intermediate format newmigration. Current official explicit values/Map is still valid under the cover rule; the old Selection renaming is only executed when the original value is invalid, the target is affected by the target and the target is supported, and the original intent is maintained with the established save boundary.
- Clearly, Subagent has been accessed by Todo 99 to the Worker local public parsing; C should repeat the entry pointverify pure-level mapping and no longer be missing the Host RPC as a blocker. Unspecific model and internal override remain frozen, without renaming protocol extensions or changing inheritance semantics.
- The original Provider and Ticket of Off-Peak remain unchanged, and the pure level compatible cannot re-authorise cross-account switching.

## 5. Influence and sole authority

### C execute record: Source-limited closelevelmigration

- This list of names is as follows: `modelRules`: 24: `off`, `nothink`: `none`; `enabled`, 25: List save old ruleselection and old close values, not save second complete model configuration. 1
- Node Unified Facade projected the old value domain from the same snapshot already applied: only the exact same Built-in rulerestore old close value in the list, rule matching and cover order are still replicated with `ModelConfigRules.resolve`. Therefore, it is not a model name fragment guess, nor will it allow the old value domain covered by the subsequent rule to be reinstated.
- Try a new name only when the original level is not valid, and then use existing validationcheck new level. Expressive Personal reasoning values/Map or fixed configuration are not involved in inference; the original value remains valid and is retained directly. This restriction is not unplugged configuration compatible, but rather avoids mistaking user custom values for built-in old values.
- Host and Worker use Node Facade; configuration default selection is also done on the same pure level integration. Registry/Factory is validated correctly, without new names.
- Acceptance layer: real 25 rule list equal to the original request; public Facade source/cover/read only test; actual Composer/taskentry point regression. In-service requests, implicit inheritance and Ticket do not add overruns; 102's historyverify debt is not included in this category.
- Full rule/API review supplement: renamed after-request equivalents for the exclusive Map; the combination of inherited general base to C corrects the temporary misallocation left by A/B and C-group implementation. For example, the `off` of GLM Chat was used as the opening effort transmission at the bottom of the new thread, and was integrated into the close branch; the old `off/nothink` of Responses was renamed `none`. This is the conclusion of the bottom closesemantics, which does not retain the middle requests for these errors, nor declare the entire bottom request byte as equivalent. Open levels and dedicated budgets remained in the original value.

This item is configuration/requestsemantics compatible with limited selection, not UI redesigned. Borderline is based on model-capabilities, model-selection node; current environment has no available codegraph, has been replaced by configuration and known seed file orientation reading, and has not claimed to have completed full call chart audits.

| Priority / entry point                                                                                               | Public boundaries and content to be checked                                                                                                 | Submit / save boundaries                                                          |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| It's not a problem.                                                                                                  | `pixcode-builtin.json`, `packages/provider/src/resolver.ts`; rule level, source and exclusive coverage                                      | Personal configuration not transcribed by loading                                 |
| Must see: Compilation and request                                                                                    | `packages/model-option-map/src/`, Agent `model-option-map-fetch.ts`; compiled, merged patch, and conflicts with the output map              | Finally, Model build validation and request remain valid                          |
| Must see: Shared selection analysis                                                                                  | `packages/provider/src/effective-model-selection.ts`,Registry validation                                                                    | The difference between temporary effective and long-term intentions               |
| See also: Add/editmodel                                                                                              | Shared modeldraft, `useModelSelectionView`; only the bottom of the level can be inherited, with explicit Map/fixed configuration maintained | Personal when user save; switching smart configuration without changing semantics |
| It's a great way to get started.                                                                                     | Share View with draft; old level analysis; new selection legality                                                                           | Original success/manifest selectionsave boundary, not modified in running Model   |
| See also: Scheduled task / Bot / Wiki                                                                                | Repeat the entry point, display and execution of the resolution                                                                             | The freeze limits are clear and clear, and the record is not brushed in bulk.     |
| The following is the list of the top-rated online casinos in the world.                                              | Whether to bypass Host parsing, authentication and execute locking                                                                          | Markdown/Ticket not changed according to the restrictions of Section 4            |
| The following is a list of the most commonly used methods of calculating the number of times a computer can be used: | Use the target host configuration, non-local alternatives or mandatory sync before sending                                                  | workspaceIdentity Isolated; continuous/replayable Unchanged                       |

## 6. Execution order and receipt

1. The following rules are added: rule location, API Schema, site/model range, validity values, old Map, modified Map, A/B/C workline. The risk of renaming the record to Personal coverage without the need for test-item replacement coverage.
2. The agreement that was actually changed in the Todo update existing Model Option Map / Built-in configuration / Selection specification is to be tested and implemented later. There are rules that cannot be changed by the underlying reinforcement error to write private behavior.
3. Special Map: covers all legal levels per item; for the equivalent rule, the recursive case can be parameterized, but the site rule cannot be omitted. Compare the final mergerequest JSON, including missing, null, empty objects, budget and maximum output fields.
4. The bottom line: Verify Chat's closure/native none/specific efforts, Messages' closure/Adaptive, Reponses' closure/effort, test only adds values to unknown models, known special model coverage, Personal Map and smart configurationclose. The illegal value is still in the unified validation level of failure.
5. compatible:verify the original value legitimately prioritized, the old value mapped affected, unknown value not guessed, Personal cover combination, only read disks, already run unchanged; cover actual consumption side, not just test a pure function.
6. Interaction E 2 E: Add model only after level modification requests with isolated fixture/mock verify on MacBook Pro; old selection display/submit; personal configuration is not covered; entry points cover scheduled tasks, such as the actual changes. Intercept the final request without replacing the expression snapshot. The actual account receipt or actual consumption quota is not to be relied upon.
7. The `pnpm typecheck`, `pnpm lint`, and the related single measurements E 2 E are running. Implementation involves Agent/UI preread corresponding to AGENTS/DESIGN and test skills; record environment failure and product failure, not to pass unrunning writing.
8. Final review differences: exclusive legitimate request equations; only the bottom and explicit name changes are subject to semantics changes; no budget override, silent retry, additional sync or persistence side effects. Submit after recordverify proof by the workline.

## 7. The execution of the record table

| project                                                                      | state           | Evidence/follow-up must be reconciled                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discuss the conclusions and three lines of work                              | Implemented     | The book Todo                                                                                                                                                                                                                                                                                       |
| All exclusive rule lists and equation baselines                              | A completed     | `reasoning-map-before-todo95.json` 19 Expression type ruleindex/range; each legal level compares the final Merge Patch request, containing an existing field/budget                                                                                                                                 |
| Three types of API bottom mapping                                            | B is complete   | Unknown model only changes values, Personal Map coverage, illegal levelreject, Pro real Model requestverify Chat high                                                                                                                                                                               |
| Closelevel combines name change with Personal                                | C completed     | 25 article rule renamed; default value legitimate priority; specific rule coverage; unknown value rejects with only read intent by real Built-in Facade testverify; incompatible unuploaded configuration                                                                                           |
| The company is also a leading supplier of consumer products to the consumer. | C completed     | Host/Worker shared Node Facade; Composer/task run; Wiki/Bot/UI 33 bar regression; explicit Subagent 9 bar regression; frozen execution, succession and Ticket without adding overhead                                                                                                               |
| Type/Lint/Single Testing/Pro E 2 E                                           | A/B/C Verified  | C:Provider / provider-node / Option Map 352 is approved; full warehouse typecheck,lint is approved. Pro `desktop-e2e-20260909-121842-573`: R 95 C- 01 ̊ SR 87 - 01 ̊ SR 87 - 06 together 3 / 3 passed; pending not automatically promoted                                                             |
| Second Review and Closure                                                    | A/B/C Completed | C only modified revision, 25 values, Map close literal values and public analysis in 10; special request equals, temporary old name errors at the bottom of the database are corrected by closesemantics. Unadded budget override, sending pre-sync, requesting tier renaming or silent replacement |

### C real run and test prefix correction

- R 95 C- 01 verifyhistory `nothink` draft After reloading the display `disabled`, the correct edit still retains the history value, save the new value after sending; capture the actual modelrequest `thinking.type=disabled`, without error effort.
- First run the default positioning to test pre-set mode: After directly changing localStorage, the old page `beforeunload` re-brushes the memory draft, covering the injected historyselection. The temporary log shows that the new page was read for the first time as `disabled`, not as a new particle to write a bad lasting state.
- case re-loaded the old record after `pagehide` (after exit save); remove temporary diagnosis, without modifying the Production Composer save mechanism. The amendments were approved by the whole group. The phone + SSH and other history failures are still alluded to by Todo 102, without the fact that the entire project is being passed.

## 8. Discuss the basis and the link

- The architecture base line is [Model Option Map](../design/model/model-option-map.md), [Selection State](../design/interaction/selection-state.md), Todo 76 / 87; intelligent configuration interactions are performed along the [Todo 92](todo-92-model-smart-config-and-override-feedback.md).
- The protocol is based on the protocols [The pattern of mind-specific thinking](https://docs.anthropic.com/cn/guide/capabilities/thinking-mode), [DeepSeek Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode/), [Qwen OpenAI compatible interface](https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-chat-completions), [OpenRouter Reasoning](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens), [Anthropic Extended Thinking](https://platform.claude.com/docs/en/build-with-claude/extended-thinking), [Anthropic Effort](https://platform.claude.com/docs/en/build-with-claude/effort).
- These data are used to describe the sources of the fields, not to prove that the mixed field is accepted by all service providers; the actual compatibility assumptions and limitations are set out in section 3. The discovery protocols are different in implementation and cannot be used to change the behavior of the existing model.
