# Todo 74: model capability layered with PDF/tool call/JSON Schema output

> state: completed (JSON Schema is still processed separately by Todo 80)
>
> The date of the event is 2026-09-04
>
> GLM-5.3 - Flash PDF, tool to call capability display, strict JSON Schema output
>
> Explanation: Option `default` Retired, Reasoning Spec Completion and Request Budget Clearly Input has been completed by Todo 58, and subsequent implementation, which are not re-discussed in this Todo. 60

## 1. Target

Closing the boundaries of the role of model capability configuration to avoid confusing the model's own facts, API protocol mapping and provider/endpoint specifications with one another. The only source of capability is currently running Effective Model Config; there is no adapter or UI to temporarily guess the capability by model name.

```text
Model ID
  -> Model + API Schema
  -> Provider Site / Base URL
  -> Template + Model
  -> Provider Instance + Model
  -> Personal Provider Instance + Model
  -> Effective Model Config
  -> UI The ability to demonstrate Runtime request
```

## 2: Three product requirements

### 2.1 GLM-5.3 - Flash is only available under Anthropic Messages support PDF

- Model baseline does not label GLM-5.3-Flash as a universal support PDF.
- Only adding the Model + API Rule to `glm-5.3-flash + anthropic-messages` allows the combination to support PDF.
- OpenAI Chat and OpenAI Responses do not support PDFs and do not add any subsequent layers of coverage in this round.
- The specific code for PDFs is in the API Schema/Adapter layer.
- This product adoption has been confirmed within the product's capability requirements and is no longer awaiting a widespread providercapability discussion.
- It covers the settings page display, Model Selection, attachment conversion and actual request links.

### 2.2 Tool calls are no longer used as settings

- The settings page hide edit tool calls for edit edit.
- The built-in Provider and Provider Template capability baseline is unified as `supportsToolCall: true`.
- Continue to use the capabilityfield while running; do not deletecapability because of the hidden UI or cause PixCode to lose tool calls.

### 2.3 Structured Output is changed to strict JSON Schema semantics

- The existing field actually expresses the JSON Schema and requests a response to meet the Schema.
- The evaluation of the field is renamed `supportsJsonSchemaOutput`, eliminating the common JSON/JSON mode/JSON pronoun bias.
- The capability must be confirmed by the Model, API Schema, Provider/Endpoint evidence, and not by the Model ID alone.
- The JSON Schema is also discussed by Todo 80, which does not advance the extension of the flow result contract.

## Model Config is a class-based restriction. 3

This Todo uses the fixed order and rule types defined by Todo 76, without repeatedly defining another set of Provider/Endpoint levels:

```text
Model
    -> Model + API Schema
    -> Provider Site / Base URL
    -> Template Model
    -> Provider Model
    -> Personal Provider Instance overlay
```

This Todo is responsible for the field evaluation, runtime transmission and testing of PDF, tool calls and strict JSON Schema only; each field should be positioned according to the maintenance range and Site override rule of Todo 76.

## 4. Current realizing fact and pending test

- Current `ModelConfigRule` has support for `modelMatch`, `apiMatch`, `providerMatch` and `baseURLMatch`; Builtin JSON also has multiple rule subgroups. The type splitting and grouping migration is the responsibility of Todo 76.
- Current Resolver uses a sequence overlay; Todo does not change its sequence, consuming only the Unified Effective Model Config produced by Todo 76.
- The minimum capability matrix is required: GLM PDF, tool call, strict JSON Schema, depending on which layer of the declaration is Model, API Schema, Provider/Endpoint.
- The current status and subsequent support boundary record of the JSON Schema in the stream is in Todo 80 and is not replicated in Todo.

## 5. Implemented in order

1. Update the Model Config design description of the Todo associated with the three-layer field assignment.
2. Update GLM-5.3 - Flash PDF capability and related tests.
3. hidetool calls the UI, maintains running capacity and completes the regressiontest.
4. Structured Output is unified into strict JSON Schema semantics and the field is renamed; streamlined transmission is handled separately by Todo 80.
5. Check Settings, Model Selection, Adapter, Runtime and test to see if the old field is still present or if it is being deduced again.
6. On the MacBook Air, the UI is completed with real requestverify; graphics E 2 E are executed in the same way as the existing E 2 E process, without disguising environment blocking as passing through.

## 6. Acceptance standards

- GLM-5.3 - Flash displays PDF input capability in settings and selection links, and the actual attachment request will not fail due to a lack of configuration.
- The settings page no longer provides a tool call switch, but the tool call model is still running properly.
- The strict JSON Schema capability names, configurations and Runtime validationsemantics are consistent; the flow behavior is defined by the boundary of Todo 80.
- The role of the Provider, API Schema, Endpoint three-tier rule is unique in the code and documentation.
- The new Option `default` does not change the Reasoning and Request Budget semantics that have been completed.

## 7. Relationship with the old Todo

2026-09-09 left workpace review: current Model Properties, Wiki test fixture Unified using `supportsJsonSchemaOutput`. The private `legacy*` DTO/reader of the previously released data retains the original `supportsStructuredOutput` field, without the historyinput format being mechanically renamed; the old Provider import retains the model context window, without introducing the old capability into the new configuration, by default. The official Model Option protocol continues to reject the new two old flat capability fields, the capability of which comes only from properties. This clarifies the private old format boundaries, does not add unplugged middle compatibility, nor reopen Todo.

- The Todo 39 has strict JSON Schema output capability named after the closing gate; the Todo 39 should be marked `superseded` and no longer be executed separately.
- Todo 58, Todo 60 maintains a completed state, and this Todo does not repeat Option default or Reasoning logic.

## The first is the implementation of the 2026-09-04 record.

- Complete the full warehouse field switching of `supportsStructuredOutput` → `supportsJsonSchemaOutput`; Schema maintains strict object validation, the old field is not migration compatible.
- In the settings page remove the edit tool to call the edit object and maintain the running time capabilityfield; the buildin baseline continues with `supportsToolCall: true` to provide PixCode essential capability.
- The GLM-5.3-Flash PDF capability is placed in the `modelApiRules` `glm-5\\.3-flash + anthropic-messages` rule; the Model baseline and other API Schema still do not declare PDF.
- The new Builtin Complete Regression, Confirm Anthropic combination support PDF, Chat combination is not supported, and the configuration file no longer contains the old field; the affected Provider, Adapter, UI test passed, `pnpm typecheck` and `pnpm lint` passed through the 0 error.
- The current JSON Schema transmission of Todo 80 remains unchanged, continuing to maintain the draft boundaries.
