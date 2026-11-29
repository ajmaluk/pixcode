# Tool Input Normalization Design v2

Implementation status (2026-05-08): Implemented. adapter layer passes
`packages/adapters/src/model/tool-input-normalization.ts` handles `generateText()` and
The stringified tool input returned by `streamText()`; passed through the executor layer
`packages/core/src/tool/input-normalization.ts` in initial input, `PreToolUse` hook updates input,
After the permission broker modifies the input, it uniformly executes the top-level JSON safe parse and `runtimeInputSchema.safeParse()`.
Regression coverage is located in `packages/adapters/tests/tool-input-normalization.test.ts` and
`packages/core/tests/tool-input-normalization.test.ts`, including malformed JSON downgrade, runtime schema default value,
hook updated input and broker modified input.

## background

Some providers / model adapters will return tool input as a JSON string instead of returning an object directly. For example:

```json
{
  "name": "Bash",
  "input": "{\"command\":\"python3 -c \\\"print(1)\\\"\"}"
}
```

If the runtime directly hands this string to the tool handler, `inputSchema` / runtime schema will easily fail before execution, and in severe cases, the abnormal path will spread to the boundary where it should not crash. PixCode v2 needs to converge this type of abnormal input into "recoverable input errors" instead of letting the process throw unexpected exceptions due to JSON parsing or tool parsing.

## Target

1. Compatible with provider exception "top-level tool input is wrapped into JSON string".
2. The compatibility logic must be divided into two layers to avoid pressing all dirty input assumptions into a single tool handler.
3. Both layers must use safe parse; if parsing fails, you can only downgrade, record diagnosis, and continue on the recoverable error path, but cannot directly crash the process.
4. tool-aware Normalization must be done through an explicit contract and cannot be allowed to handler Modules other than tool internal implementation details.

## Two-tier strategy

### First layer: Model Adapter general normalization

Location: `packages/adapters/src/model/*`

Responsibilities:

- When the `toolCall.input` / `toolCall.args` returned by the provider is a string, try to parse it as JSON. Empty string or string containing only whitespace
  Directly treated as `{}` (no parameters are given), it does not count as a parsing failure.
- If the parsing is successful, the parsed value is used as tool call input and continues to be passed downstream.
- If the parsing fails, return `{}` with the parsing failure mark: the mark is the symbol key, and the value is the preview and original length of the first 200 code elements of the original string.
  (Root directory `docs/model-tool-call-validation.md` "Malformed tool input JSON"), and record minimal diagnostic information, such as tool name,
  Source stage, string length.
- The complete original input must not be written in the diagnosis to prevent the log from leaking user content.

Failure semantics:

- Cannot throw exceptions.
- Failed input cannot be forged into a legitimate business object at the adapter layer: `{}` is marked, and the executor returns an error that cannot parse JSON and does not execute the tool.
- The original string is not passed down as input: the input of tool_use will enter the provider history and persistence tool part, and the string will be in the part provider
  Not legal under the agreement tool_use input, it will also be written as `{ value: <string> }`, inconsistent with real-time requests.symbol Can't enter key JSON,
  So history, persistence and model-io are all `{}`.

Coverage:

- `toolCalls` of `generateText()`
- `tool_call` event in `streamText()`

### Second layer: Tool-aware normalization of Tool Runtime

Location: `packages/core/src/tool/*`

Responsibilities:

- The executor performs tool-aware normalization on the tool input again before `validateInput`, permission, hook, and handler.
- This layer first tries to process the "top-level string JSON" residue again, covering old transcript, hook modification input, permission broker modification input and other non-adapter sources.
- Then use `runtimeInputSchema.safeParse()` to do safe normalization:
  - If successful, continue execution using the parsed normalized result.
  - If it fails, keep the input from the previous step and continue with the existing `inputSchema` verification and recoverable error returns.

"tool-aware" here refers to:

- Each tool's runtime schema determines default values, field pruning, strictness, and additional constraints.
- The executor does not hard-code the internal rules of Bash / Read / Edit and only consumes the explicit `runtimeInputSchema` contract.
- If a tool in the future requires legacy field mapping or more complex compatibility, it should be extended at the same layer instead of scattered inside the handler.
- The runtime schema of `Read` uses preprocess to modify `offset` / `limit` / `length` (including `length` renamed to `limit`), and then perform field verification
  (For rules, see [01-read.md "Input Correction"](./01-read.md#input-correction)). preprocess only belongs to runtime schema; provider-visible
  The JSON Schema is still generated from the unwrapped field schema, and the tools segment bytes are unchanged.

Failure semantics:

- `safeParse` cannot be thrown on failure.
- Failures must be downgraded to the normal schema validation / permission error path.
- Model original input (initial): When the JSON Schema passes, but the runtime schema fails and there are readable issues, the executor is in `validateInput`
  Previously returned `InputValidationError` (see the root directory `docs/model-tool-call-validation.md` for rules). Semantic checks that require friendly text are written in
  `validateInput`, does not write into the runtime schema.
- After the hook or permission broker returns `modifiedInput`, the second layer of normalization must be re-performed.

## Execution order

The tool runtime scheduling sequence is updated to:

1. The original tool input returned by the adapter layer normalized provider
2. executor layer tool-aware normalization
3. JSON Schema verification; `InputValidationError` is returned when JSON Schema or runtime schema fails
4. `validateInput`
5. `PreToolUse` hook
6. If the hook updates the input, perform the second layer of normalization again.
7. permission check / broker
8. If the broker modifies the input, perform the second layer normalization again.
9. handler execution

## non-target

- JSON automatic expansion of recursively nested strings of any depth is not supported in this implementation.
- Don't bypass the tool's explicit schema to accommodate mistyping.
- Do not silently replace malformed JSON with the business default object and continue to execute the tool with side effects.

## Testing requirements

Cover at least the following scenarios:

1. The adapter layer successfully restores the stringified object to an object.
2. When the adapter layer encounters an illegal JSON string, it does not throw an exception and returns `{}` with a parsing failure mark; the executor does not execute the tool and returns an error that it cannot parse JSON.
3. The stream `tool_call` event also uses the same normalization strategy.
4. The executor layer can still restore the stringified object to an object without being processed by the adapter.
5. The executor layer will consume the default value or standardized result of `runtimeInputSchema.safeParse()`.
6. The executor layer does not throw an exception when encountering an illegal JSON string, but returns an existing recoverable input error.
7. When `PreToolUse` hook returns `updatedInput`, the executor must re-perform the second layer of normalization.
8. When the permission broker returns `modifiedInput`, the executor must re-perform the second layer of normalization.
9. The `offset` / `limit` / `length` corrections of `Read` take effect before JSON Schema verification, and the corrected input enters the handler.
