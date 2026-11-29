# Compact Media Capability Projection

## Problem

Normal model requests project historical messages according to the executing model's input capabilities before the provider call; when `properties.input_format.support_image === false` or `support_pdf === false`, the corresponding media blocks are replaced with explicit text placeholders. Although Compact summary requests reuse provider-message projections such as MCS / system-reminder, they previously did not perform media capability projection, so text-only models would fail with `invalid_model_request` when receiving historical media blocks.

## Semantics

```text
RuntimeMessageEntry history
        |
        v
prepareRuntimeProviderRequest (compact prompt passed in)
  - attachment / reminder ordering
  - MCS or <system-reminder> projection
  - compact prompt and cache control
        |
        v
Project media capabilities according to the compact executing model
  - support_image === false -> image replaced with standard omitted text
  - support_pdf === false   -> PDF replaced with standard omitted text
  - true                    -> media retained on the first request
        |
        v
Existing media_too_large downgrade (retry only after failure)
        |
        v
Compact ModelRequest event and provider request
```

- Manual, automatic, and Reactive Compact must go through the same projection boundary.
- Capabilities must come from the current `compactModel.properties` and must not fall back to the session default model or an old snapshot from the parent turn.
- The `ModelRequest` event must record the provider-visible messages after projection.
- Capability projection happens before the first request; it must not depend on retrying after an `invalid_model_request` failure.
- The existing `media_too_large` retry semantics remain unchanged: when the capability is `true`, media is retained on the first request, and only after the provider explicitly reports that the media is too large is the compact-specific short placeholder used for the retry.
- Compact continues to use its independent stream/non-stream fallback, summary output cap, tool surface, cache-control, and prompt-too-long reselection logic, and does not switch wholesale to the normal turn model request function.

## Acceptance

- When a text-only model faces an automatic Compact containing historical images, the request contains no `image` block and contains the standard `Media omitted from provider request` text, and Compact completes normally.
- When `input_format.support_image: true`, the first Compact request still retains images. Active Model Properties are the complete facts, and there is no runtime state of "capability unknown".
- Media capability projection for both images and PDFs uses the shared helper; the existing `media_too_large` two-stage request tests continue to pass.
