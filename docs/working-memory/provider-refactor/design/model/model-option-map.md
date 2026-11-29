# Model Option Map and the original request body

> State: Current Effective Design
>
> Recently updated: 2026-09-02

## Target

`reasoningLevel` and `maxOutputTokens` are public Model Options for PixCode. Each Option Spec simultaneously maps the declaration value domain and its JSON Request Body to the original target API:

```ts
interface EnumOptionSpec {
  type: "enum";
  /** The power of semantics from low to highvalues[0] The lowest public level */
  values: readonly string[];
  map: string;
}

interface LimitOptionSpec {
  type: "limit";
  max: number;
  map: string;
}
```

`map` is the CEL-constrained expression. It is the only readable variable with the related Option of the same name: `reasoningLevel.map` read `reasoningLevel`, `maxOutputTokens.map` read `maxOutputTokens`. The expression returns an RFC 7396 JSON Merge Patch Object. Config,Registry,Active Model and Runtime share the same field name and fact, and no longer establish `reasoningMapping`, AI SDK `providerOptions` mapping or output budget compatible DTOs.

## The only execution chain

```text
Effective Model Config
        |
        | Full optionSpecs
        v
ModelFactory create Active Model
        |
        | Compiled each map One time
        v
Model.bind / ModelRequest options
        |
        | bound < requestThe entrance Executor It's got to be complete.
        v
Effective Request Option values
        |
        | reasoningLevelThen maxOutputTokens
        v
Orderly JSON Merge Patches
        |
        v
AI SDK The protocols have been sequentialised and Schema The original compatible JSON Body
        |
        | Applications Patchand record Model IO
        v
Business Header / Dynamic authentication / request security validation / Networked
```

Map must be applied before the dynamic request security validation after the final JSON Body has been formed in the AI SDK and protocol-compatible layer. `generateText()` uses the same executor as `streamText()`; the Model IO captures the actual request body sent after the patch. Runtime no longer simultaneously transmits the AI SDK standard `maxOutputTokens` or reasoning namespace, otherwise a second requestfield authority is formed.

## CEL restricted

The only implementation is in the pure TypeScript package `@pixcode/model-option-map`, which is used by Provider Config validation and CLI Adapter. Fixed to tokenizer, parser, AST evaluator; prohibited from executing `eval`, `Function` or dynamic code.

support:

```text
The Option Variable of the same name`reasoningLevel` Or `maxOutputTokens`)
string / number / boolean / null
object / array literal
== != < <= > >=
+ - * / %
&& || !
condition ? whenTrue : whenFalse
Brackets
```

Each Map only reveals its own variable with the same name; the old generic variable `value` is not supported. It does not support functions, methods, member access, macros, comprehension, other Options, Provider/Model/credential objects, time, random numbers, and any IO. The numerical unification uses JavaScript `number`, and the algorithms, comparisons, and demodeling follow JavaScript numerical semantics; this limited expression does not achieve CEL's `int` / `double` type differentiation or integer demodeling. The numerical input and computational result must be securely represented as a finite JSON number; the map must eventually return the JSON Object.

## Overlay and integrity

The `optionSpecs.reasoningLevel` and `optionSpecs.maxOutputTokens` in the Rule Input are both embedded rare overlay; the `type`, value domain, max and map can be independently inherited, covered or removed with the `null`. Effective Model Config must have a full Option Spec:

- The `maxOutputTokens` must have a legal `type/max/map`;
- The `reasoningLevel` must have a legal `type/values/map`;
- `reasoningLevel.values` is non-empty, non-empty, non-repeating, and ranked by semantics intensity from low to high; client does not guess semantics by name;
- All maps must be compiled by the same limited CEL compiler and returned to the Object Patch;
- Uncompatiblebleread unreleased `reasoningMapping`, neither built dual-read or importer.

The settings page is set to a fixed high-tech text box edit Reasoning Map. Personal Map is the input value, and Inherited Map is the placeholder; blank input represents delete Personal `map` leaves and restore inheritance. Renderer still maintains only the rare Personal Model Rule, and cannot reverse-expose the Inherited value to Personal coverage. Max Output Map is not open for edit, save other fields must be kept as before.

## Patch order and conflict

The same request was executed in a fixed order:

```text
reasoningLevel.map
        |
        v
maxOutputTokens.map
```

Two maps can write different sheets under the same object, such as `reasoning.effort` and `reasoning.max_tokens`. If write the same path, or one of the parents paths is written and the other one is written the subpath, the request specifies the failure before the network; the result cannot be determined by the silent order of coverage. In RFC 7396, `null` represents the deletefield, array and other non-object values in the corresponding path as a whole substitution.

## Typical Schema

```text
Anthropic Messages
├─ reasoningLevel -> thinking.type Or output_config.effort
└─ maxOutputTokens -> max_tokens

OpenAI Chat Completions
├─ reasoningLevel -> reasoning_effortor a compatible field that is confirmed by evidence
└─ maxOutputTokens -> max_completion_tokens / max_tokens

OpenAI Responses
├─ reasoningLevel -> reasoning.effort
└─ maxOutputTokens -> max_output_tokens
```

The specific expression is only for the Model Config Rule of the `providerId/modelId/api.type/baseURL`. Runtime and Adapter prohibit re-judging these fields based on specific model IDs, provider IDs or API types.

## Built-in foam with special rule (Todo 95)

The expression writing and the sequence consistent with [Option Map writing style](option-map-writing-style.md): object unfolding, two spaces shrinking, simple third parallel. Writing style is maintained separately from the following modification/compatible constraints.

- The specification of the Map only allows the equalization of legitimate input requests: the same-named effort is directly transmitted, the conditions are reduced to the change field; the field is different if the object branch is retained. `null` should not be used to replace omissions, nor should it change patterns, budgets and value domains.
- API Schema: Chat Completions with simultaneous output `thinking.type`, `enable_thinking`, `reasoning_effort`, `reasoning.effort`, close `disabled/none` Unified close switches with effort `none`; responses with `reasoning.effort` only; Messages with `disabled` or Adaptive + original effort, without adding a manual budget mode.
- The hybrid Chat base relies on the accepted assumptions of the user: unknown fields are ignored, consistent repeat controls can be synchronized, and additional effort can be ignored or allowed in close mode. Not all sites are verified; uncompatible normal reporting, no field retry deleted. `none`
- The general values are still only `disabled`, and the new legal level can use the level; the special rule and Personal Map are still covered by the existing overlay order. Reasoning Map does not write output limits.
- The non-native closelevel is renamed as a separate compatible change; without Personal Map-only security verification covering and executing entry points, `off/nothink` is not changed to `disabled`. The old source-restricted selection compatible cannot replace the protection of user Map semantics.
