# Todo 66: Option Map variable names and display the row closure

> State: Finished
>
> 2026-09-09 added: The subsequent Todo 95 introduced a partial single-line edition regression, corrected by [Todo98](todo-98-builtin-option-map-formatting-regression.md); current writing guidelines see [Option Map writing style](../design/model/option-map-writing-style.md), and the simple third to keep it parallel. The following example is a history implementation record, which does not require restore to have simplified repeat branches.
>
> The date of the event is 2026-09-02
>
> Pre-set: The request option has been mapped to the `map` of the Option Spec; the Reasoning option has been fixed to the integrity and GUI edit boundaries of the 54. This Todo only improves the naming and readability of the Map expression, without changing the Option, Model Config, Adapter or request parameters functions. 60

## 1. Target

The two small-scale closures were completed:

1. Option Map no longer uses the general variable `value`, which is vague in meaning, and changes the official name of the option to use the option;
2. Built-in Option Map switches and scales to allow the reading experience in the GUI of the settings page, no longer sacrificing readability to keep the configuration file content single-line.

```text
optionSpecs.<optionName>.map
              |
              v
Expressive variable name = <optionName>
              |
              v
The following is a list of the most commonly used methods of JSON Merge Patch
```

## 2. Variable names

Current spelling:

```ts
value == "high" ? { reasoning_effort: "high" } : { reasoning_effort: "max" };
```

The target spelling:

```ts
reasoningLevel == "high" ? { reasoning_effort: "high" } : { reasoning_effort: "max" };
```

The following are the main differences:

```text
optionSpecs.reasoningLevel.map
└─ VariablereasoningLevel

optionSpecs.maxOutputTokens.map
└─ VariablemaxOutputTokens
```

rule:

- The variable name takes directly from the official field name of the option to which it belongs, and is written in the same size;
- Each Map consumes only its own Option value, without incidentally exposing the other Options;
- delete `value` variables without retaining any other names, compatibleread or binary grammar;
- Unreleaseconfiguration does not add migration;
- The map output remains the JSON Merge Patch used by currentrequest, and the responsibilities remain unchanged.

## 3. Built-in Map

The content of the built-in Map strings should be prioritized to ensure readability in the text box of the settings page.

Complex conditions and nested objects use alternating and shrinking, such as:

```ts
reasoningLevel == "low"
  ? {
      thinking: {
        type: "adaptive",
      },
      output_config: {
        effort: "low",
      },
    }
  : {
      thinking: {
        type: "adaptive",
      },
      output_config: {
        effort: "max",
      },
    };
```

The simple expression can be kept in a single line:

```ts
{ "max_tokens": maxOutputTokens }
```

The principle of the redistribution:

- The two spaces are compacted using a uniform;
- The complexity of the branches;
- Multilayered objects are unfolded to avoid long lines in the GUI;
- The simple map is not mechanical;
- The compactness of the physical file is not the target; it allows for conversion in `pixcode-builtin.json`;
- GUI continue shows the switching and encryption of strings as before, without adding a second set of formatting results;
- Personal Map does not require automatic re-routing to avoid accidental rewrite of user input when saving.

## 4. Scope of implementation

1. Modify the Option Map compilation environment to make the variable name derive from the option name;
2. In the update Schema, type and current Design, the variable is still written as `value`;
3. Switching all `value` references in the Built-in Config to the corresponding Option name;
4. Organize the re-routing and shortening of the longer Reasoning Map in the Built-in;
5. Keeping the Max Output Map simple and compact in a single row;
6. update GUI placeholder/value related test, showing that the format will be kept in the text box;
7. delete only serves the constants of the old `value` name, test Fixture and error documentation.

## 5. Test boundaries

This round does not perform a full-size equivalence test of field-by-field comparison of every Built-in Map before and after migration. Variable replacement and editing are both deterministic modifications, without establishing a one-time, cost-effective migration proof framework.

The only evidence that is necessary is:

- The compiler accepts the option name;
- The compiler rejects the old `value`;
- `reasoningLevel` and `maxOutputTokens` each have representative Map Compilation and Request Patch tests;
- Built-in Config can be compiled by means of formal Schema and Map checks;
- The settings page keeps the Built-in Map in order to move and enlarge;
- The original layout of Personal Map will not be automatically rewritten when read or saved;
- `pnpm typecheck`, `pnpm lint`, related single tests and `git diff --check` were passed.

## 6. Not a target

- The field structure of Option Spec is not changed;
- The reasoning level is not changed;
- The Capability Limitsemantics of `maxOutputTokens.max` are not changed;
- The new Map DSL, Format Service or versioned expression protocol is not available.
- Not allowing an Option Mapread other Options;
- The model settings dialog is not redesigned;
- Add a compatible layer to unreleased `value` syntax.

## 7. Finished the standard

- The `value` general variable is no longer used in official code, built-in Config, test and current design;
- `reasoningLevel` Map uses `reasoningLevel` and `maxOutputTokens` Map uses `maxOutputTokens`;
- Built-in Complex Map with clear switching and compression in the GUI;
- Simplified Map Keeping the map simple, Personal Map not automatically rearranged;
- No newcompatible branch, second Map expression or excess full-size equivalence test facility.

## 8. Implementation and acceptance record

- The compiler now enters the only variable name by the option to which it belongs and inserts the variable name into the compile cache key; the same expression cannot be cached across the variable boundary of another option.
- Schema, Complete Validation, Built-in Config, CLI/Service/UI test kit and current Design have been unified into `reasoningLevel` / `maxOutputTokens`; the old `value` is only retained in rejecttest and historyrecord.
- The complex Reasoning Map built-in has been converted to a two-space multi-line format, with the simple Max Output Map remaining single-line; Personal Map has no new formatting steps.
- The assert that was previously locked in the single-line blank in the Provider Node has been changed to verify variables and mapping content to avoid showing the wrong layout when running.

verifyresult:

- `@pixcode/model-option-map`: 26 tests passed; typecheck passed.
- `@pixcode/provider`: 167 tests passed; typecheck passed.
- `@pixcode/provider-node`: 47 tests passed; typecheck passed.
- CLI Adapter Direction: 54 tests passed.
- CLI Bootstrap Registry/Model Direction: 83 tests passed.
- UI,Services,Server routing: 144 tests passed; UI default configuration shows the complement case 11 tests passed.
- `git diff --check` passed.
