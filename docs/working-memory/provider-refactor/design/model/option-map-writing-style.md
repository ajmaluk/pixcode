# Option Map writing style

> State: Judgment has been rendered; 2026-09-09. It is used for writing and reviewing Built-in exclusive with the underlying Option Map. This article only specifies the writing and presentation of expressions, and does not specify a migration, history compatible or feature modification policy.

## 1. General principles of the law

Simplify the logic of expression, but not the compression structure. The settings page is defined by the readability of the text box, not the physical row number of the JSON configuration file.

- The nested objects are unfolded in a levelwise manner, and the two spaces are united; the brotherfields are separated.
- The third expression is simple, non-embraced, and is synchronous, not mechanically broken down into three lines.
- Complex or embedded conditions are subdivided into representation attributes, and over time are subdivided into semantics, without relying on text box soft representation structures.
- Simple single-layer objects can be shared without requiring all of the Maps to be unfolded.

```js
{
  "thinking": {
    "type": reasoningLevel == "enabled" ? "enabled" : "disabled"
  }
}
```

The simple simple objects:

```js
{"max_tokens": maxOutputTokens}
```

## 2. The conditions are different

- When the field values are different, the shared object structure reduces the condition to the corresponding field.
- The branch changes the existence of the field or the structure of the object, keeping the branch in the ivory order, and not cramming the unrelated field into the branch to write less.
- The object is almost the same complete object without repeating it.

The object needs to branch out time, such as:

```js
reasoningLevel == "disabled"
  ? {
      thinking: {
        type: "disabled",
      },
    }
  : {
      thinking: {
        type: "adaptive",
      },
      output_config: {
        effort: reasoningLevel,
      },
    };
```

Examples only describe structural writing, and do not require all models to use these fields or levels.

## 3. If you can get through, get through.

When the value accepted by the targetfield is at the same time as the associated Option value, the variable is used directly, excluding the synonym condition chain `low → low / high → high / max → max`. The conversion is necessary to make the closestate or interface values different.

The official name of the variable used for the option to which it belongs, such as `reasoningLevel`, `maxOutputTokens`; does not include the mixed generic `value`.

## 4. List of assigned names

- Save in the Built-in Map source string; in JSON file can be represented as `\n` conversion.
- GUI shows the source string as it is, without adding a second set of display formats, Format Service or running rearrangements.
- Personal Map that does not automatically format users; open, view or cancel it cannot generate personal coverage or write-downs due to editing.
- This specification applies to both dedicated maps and bottom maps, and is not related to the provider, theme, language, or window width.

## 5. Separated from the Principle of Reform

The current version of the application has a rule to keep the request behavior equal to the value of the migration old level version or the compatible old configuration version of the application that is within the boundaries of the corresponding Todo version, not the writing style rule. The content should not be confused with the cost-of-living style.

Related: The original version is dated [Todo66](../../steps/todo-66-option-map-variable-naming-and-display-formatting.md); the current regression is dated [Todo98](../../steps/todo-98-builtin-option-map-formatting-regression.md).
