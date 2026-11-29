# Todo 60: Reasoning Option Full quantification and mapping editor interface

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> State: Completed ((Desktop E 2 E real run blocked by graphical environment)
>
> The date of the event is 2026-09-02
>
> Pre-set: ToDo 54 has deleted the public Option mapping port to Option Spec itself; ToDo 58 has deleted Option `default` and fixed Reasoning `values` from low to high. This Todo covers the entire Todo 58 in the Reasoning Spec option, Mapping does not open the old conclusion of the edit.

## 1. Target

Each full Effective Model Config must have the declarations `reasoningLevel` and `maxOutputTokens`. Reasoning is no longer available as a viable capability; it does not support model logic, which is expressed using the unique `disabled` level and empty Request Body Patch.

```text
Effective Model Config
├─ reasoningLevel
│  ├─ type = enum
│  ├─ values = From low to high, no space.
│  └─ map = Compiled Request Body Patch Expressions
└─ maxOutputTokens
   ├─ type = limit
   ├─ max = The correct integer
   └─ map = Compiled Request Body Patch Expressions
```

The norm of the irrational model is:

```json
{
  "reasoningLevel": {
    "type": "enum",
    "values": ["disabled"],
    "map": "{}"
  }
}
```

`"{}"` is an expression for generating an empty JSON Merge Patch. The empty string is not valid for Mapping, nor does it add special analysis branches.

## 2. The execution value of the contract

The complete Model Selection / Active Model must be accompanied by a specific `reasoningLevel`. Option in Model Request is still missing as a single coverage, but the mergeresult must be complete before entering Executor.

```text
The general selection is missing.
└─ reasoningLevel = values.at(-1)

Title / Goal / Git Commit / Memory / Connectivity / WebSearch / WebFetch /
Read Session Context Helpful calls
├─ reasoningLevel = values[0]
└─ maxOutputTokens = min(5000, optionSpecs.maxOutputTokens.max)
```

The auxiliary call shall not be able to guess the capability of the `off`, `disabled`, `nothink`, etc. names, nor shall the normal branch of the `reasoningLevel === undefined` be retained. The lack of Reasoning Spec indicates that the Effective Model Config is incomplete and the model cannot be entered into the Registry.

Compact and Repo Wiki are not included here: Compact continues the Active Model that was frozen; Repo Wiki uses the Model Selection for the user to explicitly select the task. Both cannot be written in silent by using the rule call.

## 3. Fixed Thinking Budget Retired

All fixed `thinking.budget_tokens` / `budgetTokens` maps are deleted in the Built-in Model Config Rules. Fixed Token Budget is an old protocol and is no longer used as a means of achieving Reasoning level.

- The `thinking.type`, `reasoning_effort`, `output_config.effort`, etc. fields that actually support the protocol are maintained.
- Levels that do not support or require requests for `map: "{}"` are used;
- delete Fixture, requests snapshot and still interpret level as the current design text of the fixed budget; Telemetry can continue to record the service end to respond to the actual returning thinking budget, but cannot consider it as a localconfiguration or expectedrequest value;
- delete only for the coordination of thinking budget and max output;
- Do not restore the hard-coding budget or reasoning strength of the model ID.

History research materials can be preserved as they were then, but current Design, Built-in, test and production implementation must use a new contract.

## 4. Config and Registry

- Rule Input / Personal Model Config continue is a rare-leaf overlay that allows only the fields explicitly provided in `type/values/map/max` to be covered.
- The `optionSpecs.reasoningLevel` and `optionSpecs.maxOutputTokens` of the Effective Model Config are both required and complete;
- Resolver, Settings View, Registry DTO, the Reasoning Spec declaration is no longer available in the cross-process protocol and Active Model;
- Registry integrity test covers Reasoning, missing values, missing maps, illegal maps;
- Built-in general rule provides a complete, unreasonable baseline, with the specific model/API rule covering only its real differences.
- The `null`, JSON round-trip and sheet overlay semantics of Personal Overlay remain current.

## 5. Settings page

The Reasoning edit area always displays, not hidden by the current Effective Spec or only one level:

```text
The reasoning level: from low to high

[ disabled ] [ low ] [ high ] [+]

The reasoning of the argument Mapping
┌──────────────────────────────────────────┐
│ Personal map Yes, I did. value                    │
│ Inherited map Yes, I did. placeholder             │
└──────────────────────────────────────────┘
```

### 5.1 Leveledit

- The `＋` is always displayed;
- Chip supportnew, rename, delete, drag sequencing and keyboard operations;
- At least one non-empty, non-repeating value is retained, and the last value cannot be deleted blank;
- The ranking result is from low to high `values`;
- The UI does not infer from string minimum, maximum or closesemantics;
- Do not copy Effective values into Personal Rule when unmodified; write only Personal `values` sheets after modification.
- The restoredefault of the system is to remove the Personal `values` and `map` Overlay.

### 5.2 Mapping text box

- Using the background, border, round angle and focus style of a standard technical text box, without adding an outer card;
- The first is the fixed height, the same width, the internal rolling.
- `value = personal reasoning map ?? ""`;
- `placeholder = inherited reasoning map ?? effective baseline map`;
- Clearly, the input content is deleted, and the Personal `map` Overlay is inherited and restored.
- The first step is to close spellcheck, autocorrect, autocapitalize and autocomplete.
- save time validation Effective map is not empty and compilable; error enters the dialogexisting unified feedback banner;
- The desktop, web and mobile devices share a common behavior, the narrow screen switches naturally, and does not make the page roll horizontally.

## 6. Test plan

First write the failures test and then do it:

1. Config / Schema: Reasoning Spec is required in Effective Config; no reasoning baseline `disabled + {}` is valid; Overlay ̇ `null` ̇ round-trip non-regression ̇
2. Resolver / Registry: missing Reasoning, empty values, missing map or illegal map not entered Registry; full Spec as originally entered Active Model.
3. Selection / Runtime: Common missing to take the last item; Assisted calling to unify the first item and use `min(5000,max)`; no Reasoning undefined normal branch.
4. Built-in: Each model has a full Reasoning/Max Output Spec; official JSON does not include `budget_tokens`; Option Map tries to run all levels.
5. UI unit: `＋` is displayed regardless of the current level; Personal value / Inherited placeholder of mapping is correct; Restore inheritance is empty; Save is scarce Overlay; Invalid Mapping display is unified error banner.
6. UI E 2 E:new Personal model, edit/order level, covers Mapping, restoredefault, canceled not submitted; covers desktop and narrow screen layout.
7. Regression: Title, Goal, Git Commit, Memory, Connectivity, Common Session, Automation, Repo Wiki and Subagent are consistent with the Option selection.

Finally, run the affected packet sequence/typecheck, root `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, format check and the associated Desktop E 2 E. When graphical environment is not available, it must be clearly recorded that the item is not running and cannot be disguised as passing through.

## 7. Finished the standard

- The manufacturer has no Reasoning Spec available;
- Built-in and formal request mapping does not have a fixed thinking budget;
- All auxiliary calls use the same `values[0] + min(5000,max)` rule without copying different fallbacks.
- The settings page is always visible from both the baseline editlevel and Mapping, `＋`;
- Personal Mapping uses value/inherited placeholder overlay interactions;
- No new Reasoning Policy, Budget Resolver, Capability DTO or hardcode when a specific model is running;
- The Conventional Commit is approved and completed with full verification.

## 8. Implementing the result

- Effective Model Config, Registry, Active Model create and Adapter have unified the execution boundaries for the complete `reasoningLevel` and `maxOutputTokens`; the old Selection only matches the top-levels at the initial selection boundaries of the Host.
- Built-in general rule provides the `disabled + {}` baseline; all existing Built-in Reasoning Mapping has deleted the fixed `thinking.budget_tokens`.
- The only support for Model Options helper, Title, Goal, Git Commit, Memory, Connectivity, WebSearch, WebFetch and Read Session Context is `values[0] + min(5000,max)`.
- The settings page always displays the Reasoning leveledit and newbutton, and adds a fixed-altitude Mapping text box; Personal Mapping uses value, inherits value using placeholder, and clears the delete Personal `map` leaf.
- Fixed the issue of invalid reasoning level in Subagent historyselection directly covering current Model Spec; now unified by current Model Spec validation and back to the top of the file.

### Verifyrecord

- `pnpm typecheck`: Passed by.
- `pnpm lint`: By way, the 34 bar repository already has warning, 0 error.
- `pnpm test:unit`: 12,809 was skipped through ⁇ 25; the only failure of the `componentCache` code link filing case is to run 6 / 6 separately, confirming that the parallel environment fluctuates.
- `pnpm --filter @pixcode/desktop typecheck:e2e`: Passed by.
- `settings-ui-polish.test.ts`: Produced buildsuccess, but current Linux has no `DISPLAY` and no `xvfb-run`, Chrome session create before withdrawal; not to note the environment failure as a function.
