# OpenAI Responses Non-flow JSON Minimum Compatibility Design

> 2026-07-15 Update: JSON The border between the normalizer and the provider remains in force; The "compact fixed non-flow" contract has been [Compact Stream-first → Non-stream Fallback Design](./2026-07-15-compact-stream-first-nonstream-fallback-design.md) Replaced. The Compatibility is now serving after the failure of the Compacting connection HTTP fallback leg. Keep the original design background below, where it is fixed non-stream The description represents only the baseline of achievement of 2026-07-11.

## Background and root causes

Some third party OpenAI Responses services return to an AI in flow request SDK Accepted SSE Event, but non-flow JSON In response to the request of the official Responses structure, the following fields were omitted:

- `output[].type === "message"` Time-Blank `id`;
- `output[].content[].type === "output_text"` Time-Blank `annotations`.

PixCode Main session defaults flow requests, while the command is fixed to call `modelAdapter.generateText()`. So it's the same. provider/model You can normally finish the main session, but you can do it on the computer. HTTP 200, responding to access. `OpenAIResponsesLanguageModel.doGenerate()` After, by AI SDK Here. `Invalid JSON response` Rejected.

Actual use of current workspace `@ai-sdk/openai` Still requesting the two fields in the non-flowing Responses schema. This is not a question of requesting parameters, access rights, networks or compact prompt, but a third party, Responses, is incomplete in non-flowive returns.

## Objective

Do not change non-flow contract, do not modify AI SDK, without prejudice to other agreements, allow confirmed missing fields JSON Through AI SDK Verifyes and returns text.

## Compatible borders

New Independent OpenAI Responses JSON Fetch Compatibility, only located in `providerKind === "openai"` factory branch group:

```ts
const providerFetch = createProviderBusinessErrorFetch(...);

createOpenAI({
  ...,
  fetch: createOpenAIResponsesJsonCompatFetch(providerFetch),
}).responses;
```

`createProviderBusinessErrorFetch()` Continues to be responsible only for all network agents and business error identification shared by provider. Responses returns cannot be entered into the shared setch or entered `anthropic`,`gateway` or `openai-compatible` factory.

PixCode ..the type contract has been placed `providerKind === "openai"` The only map is `apiFormat === "openai-responses"`. Registry must return to AI SDK It's... `provider.responses` (a) Factory, which makes the factory combination itself the basis of agreement; Compatibility is not allowed through request. URL, method, model name or baseURL Guessing the deal again.

Compatibility only handles the response of the Responsions factory that returns with the following conditions:

1. HTTP (b) 2x;
2. No, it's not. `text/event-stream`;
3. Hey, hey, hey, hey, hey, hey, hey, hey. JSON object, and `output` It's an array.

Return original if either condition is not met `Response`.

## Minimum Normalization Rule

Normalization only is already in the history log and current AI SDK Minimum repetition confirmed two missing fields:

1. Yeah. `type === "message"` and `id === undefined` Output item:
   - Only the top floor. `response.id` iD is completed when a non-empty string is in place;
   - Use Node `node:crypto` It's... `randomUUID()` Add `msg_<UUIDv4>`, avoid reusing the predictable namespace of the program that returns the ID; Do Not Add UUID Reliance or collection result.
2. For the above message `type === "output_text"` and `annotations === undefined` and replace it with `annotations: []`.

The following input does not fall within the scope of this integration and continues to be submitted to AI SDK Verify:

- The schema problem, except for the two fields that are missing;
- Not message output item;
- Not output_textcontentitem;
- Top Level `response.id` Missing message ID when invalid;
- Invalid JSON, Wrong Response and SSE.

Only when it does happen. `Response`. Keep status, statusText and other headers, and delete invalid `content-length` and `content-encoding`. RESPONSE RESPONSE RESPECT TO RETURN Original `Response` Example.

## Do not do it explicitly.

- Do not change the command to `streamText()`, continues to retain its non-fluent request contract.
- (b) Refrain from back-to-back with a fluency re-test, avoiding duplication of requests, double-counting and potential side effects.
- Do not modify, fork or relax AI SDK schema.
- Do not fill all output fields with IDs, not compatible with other unobserved missing fields.
- Not based on model name, provider name or baseURL Create a list.
- It's not. URL pathname or HTTP Method extrapolates the Responses protocol.
- Do not change Chat Rules, Anthropic, Gateway, reassonating policy or request payload.
- Do Not Add model-io, prompt-trajectory, telemetry fields or protocol events.

## Errors and diagnostic contracts

Compatible cannot interpret or fail to meet the minimum rule and must return the original response to allow AI SDK Retain existing `AI_APICallError: Invalid JSON response` And specifically, validation issues. No errors may be swallowed, rewrited into empty text or trigger additional re-testing.

## Validation range

### Modules and Integrated Testing

- Sure message: missing `id` With output*text `annotations` Filling only these two fields, message ID match `msg*<UUIDv4>`;
- Legitimate Responsions JSON returns original Response, body unchanged;
- Unknownoutitem is not modified;
- SSE, non-2xx responses remain the same;
- Use fake API key and local fake HTTP I'm sorry, I'm sorry. `AiSdkModelRegistry -> AiSdkModelAdapter.generateText -> @ai-sdk/openai doGenerate`, and prove history missing field JSON Could not close temporary folder:%s
- certificate of integration test for registry `openai` Resones reality and most adjacent OpenAI-compatible (a) Chat Comppletions prove negative control that they do not enter the compatible device; Anthropic and Gateway's mutually exclusive facile branch remains unchanged.

### E2E

Add case-local @fakeResponsesserver:

1. Main Session `stream: true` Returning Legal SSE And it's successful;
2. `/compact` Send non-flow `/responses` (a) Requests;
3. non-flower JSON Deliberately omitting message `id` and output_text `annotations`;
4. Compact finally released baseary and retained the summary marker;
5. The grab package proves that the original response is indeed missing, and that no requests were made for Chat Rules endpoint.

Test only fake API Key and local server, not dependent on real provider.

The scene is the current manual access product state F08 , and do not change the product case statistics.

The extension of the effectharness maintains the existing contract: dry-run Top Level `model`,`baseURL` And top level of the outcome of the suite `model` It's still there. Run alone with case-local Model scene, top floor `model` The exact value of the scene can be used; Many case still maintains the default model with the specific case `model` field indicates the exception. Case resolution must be located in unit `try/finally` Inside, make sure that the registration form is not normal and that the existing diagnostic catalogue retention strategy is still in place.

## Acceptance and inspection standards

- Current AI SDK The smallest recurrence of the missing historical field is a failure to succeed;
- Compact still sends non-fluxes requests;
- Main Session SSE (a) Be of the same character;
- Other provider kind and agreement requests and responses are unchanged bytes;
- (b) No additional requests or re-tests will be generated;
- Tests,`pnpm typecheck`,`pnpm lint` Pass.
