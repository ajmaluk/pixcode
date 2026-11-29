# OpenAI GPT-6.1 Terra configuration maintenance

## Scope and basis (2026-11-04)

Production and test configurations move to revision 44. Only `gpt-6.1-terra` is added to the `openai` template, enabled by default, placed between `gpt-6.1-sol` and `gpt-6-luna`. Existing member order, default enablement, and personal overrides stay as they are; `gpt-5.6-terra` is not replaced. Entry points such as OpenRouter and OpenCode each need their own listing and protocol basis and are not extended this time.

The [Terra official model page](https://developers.openai.com/api/docs/models/gpt-6.1-terra) declares a context of 1,050,000, maximum output 128,000, text and image input, and structured output; tool calling requires the Responses API. Thinking levels are `none / low / medium / high / xhigh / max`. PDF uses the existing Responses file-input path, per the [official file input notes](https://developers.openai.com/api/docs/guides/file-inputs); audio and video are not declared. The above is the official capability basis, not this project's real call results.

The template keeps `https://api.openai.com/v1` and `openai-responses`; no new protocol, SDK, or authentication adapter is needed. Capabilities are declared through exact `templateId/modelId` rules; thinking levels map to `reasoning.effort` and the output budget maps to `max_output_tokens`. The product behavior of defaulting to the highest public level is retained; public budgets, truncation continuation, and error handling are not changed.

`gpt-6-luna` was already enabled by default in revision 43's OpenAI template. This round keeps its configuration and only adds it, together with Terra, to the pending regression list. A user model list or error summary cannot prove which revision is loaded or that parameters are incompatible; no fault root cause or fix conclusion is recorded on that basis this time.

## Verification scope

Real API regression currently prioritizes Providers with higher actual traffic that have credentials; the absence of real tests for other entry points does not block configuration maintenance that fits the access scope. The traffic list is provided by the maintainer and must not be guessed from provider brand popularity. The full requirements of this principle are in the [validation rules](./validation.md#real-verification-priority).

This OpenAI round performed **no real API calls** and records no model availability, performance, or Agent closed-loop pass. Two credential-free files are maintained:

- [OpenAI test Provider example](../../config/provider/regression/providers.openai.example.json): references the current production built-in configuration with an empty Key; copy it to a private directory before filling in credentials.
- [OpenAI pending execution list](../../config/provider/regression/test-list.openai.json): Luna and Terra each cover text, tools, images, PDF, structured output, output budget, and the six thinking levels on the same architecture question; each item 1 pass, executed serially, with no extra global output cap.

The image is a solid red square and the PDF contains the fixed marker `ZCODE-PDF-42`; assets are maintained with the list and do not depend on private files. The executor reuses the PixCode product path; this list is not an already-executed report and is not automatically added to the current priority regression list. Connection-probe behavior is unchanged; OUTPUT-001 is not used as a substitute for the settings-page connection test.

The following offline checks are completed before configuration delivery:

1. Both production/test Releases pass the product Decoder and Resolver; the test configuration is derived by the existing generation script.
2. Both models' thinking levels and budgets pass the existing Option Map compilation and evaluation; Terra's capabilities match the official declarations.
3. Existing Provider/model configuration stays consistent; user-explicit output budgets and thinking levels still take priority over built-in values.
4. The test list can be read by the existing configuration loader, and the referenced models, cases, and assets are valid; missing Keys are explicitly marked untested.

The above only proves configuration and test preparation are complete; it does not prove user feedback is fixed and does not mean revision 44 is live.

2026-11-04 offline check results: both environments pass the product configuration loader, Decoder/Resolver, six-level Option Map, and personal-override checks; after removing the new Terra entry and restoring the revision, the JSON is fully identical to the maintenance baseline. The 24-item list expands, and both models are recognized as missing Keys. Production/test generation consistency, 27 generation and build engineering cases, Lint, architecture, formatting, and documentation link checks pass. This round only changed configuration and documentation; no real API, full type check, or desktop E2E was run; the traffic-priority list still needs the maintainer to provide the actual scope.
