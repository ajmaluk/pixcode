# Todo 138: the model draft with the model layer

> State: It's finished. 2026-09-12; implemented by final decision and verified by the following:

> merge description: The source branch is numbered Todo 134, now unified as Todo 138. The source implemented builtin revision is 23; merge another revision 23's Turbo disable modification is upgraded to 24, with the old version record being preserved as historical proof.

## Background and final decision

Newmodel did not fill in the ID for display disabled, and the source is the UI hard code for ProviderCardSections.createEmptyModel. The user requested that the blank draft not pre-fill level, and the actual model provided a close/open two-tier bottom.

After the discussion, the initial draft of the new two-tiered template for the Common Level Model left blank, API layer new: the existing Model + API rule back-up cover, will cover the Model layer special level. The final level, sequence, overlay algorithm, field specification, and multi-layer repeat declaration specification are not changed.

## Modified state

### Newmodel UI

When you do not fill out the model ID, the reasoning level is empty and you do not pre-fill disabled. Levels can be added; input IDs can be added along existing analysis, draft projections, and personal coverage mechanisms. Clear ID does not send a parsing request; returns to empty level when no user is covered. The levelcontinue is maintained with explicit editing. Some models, manual settings and other initial capabilities have not been reset.

### Model layer common foam

```ts
reasoningLevel: {
  values: ["disabled", "enabled"],
  map: "{}",
}
```

The modelcontinue uses its own level of the following exclusive rule declaration, without requiring each model to add disabled/enabled additional. Model layer two is also available without API information, but does not represent complete configuration or executable request; does not release validation of completeness.

### Three APIs for general mapping

API general rule does not change new values, only the enabled branches of the map:

- Anthropic Messages: disabled keep thinking.type=disabled;enabled use thinking.type=adaptive,output_config.effort=high‬
- OpenAI Chat Completions: disabled Keep closefield and effort=none; enabled using thinking.type=enabled,enable_thinking=true, reasoning_effort and reasoning.effort are both high.
- OpenAI Responses: disabled Keeping reasoning.effort=none;enabled Mapping reasoning.effort=high

Other levels are mapped according to the original mapping, model/API/site dedicated maps and personal coverage are maintained. Only adjust the general expression, not enabled as an interface effort.

## Ownership and Borders

```text
It's empty. ID draftUIThe empty level, not analyzed
  -> input ID
  -> existing Host The analysisModel General two files -> Private model level -> The back cover
  -> existing UI The following is a list of characters that first appeared in the serial in the serial in 2012:
  -> The existing request adapter is executed API map
```

The UI only has an unsubmitdraft; the rule and valid model configuration are still the responsibility of the Provider's parsing link. No protocol, state source, timer or sync chain added, no desktop continuous/mobile replayable boundaries changed. Both ends use the same edit component.

When the user activates the model or the newly initialized, the complete NewModelSelection takes the last level array and is therefore selected as enabled for the bottom model; restore/reparse selection has been removed from this complete policy; this time accepting natural results for both sets, not modifying the file policy, and not covering user saveselection. Builtin revision was extended from 22 to 23, without changing schemaVersion, without adding file format or migration.

## Implementation and Acceptance

- [x] update empty model initial value, complete the first open, input ID after analysis, clean, manually edit the retention of regression.
- [x] verify the actual built-in rule covers two sets of general, private level and personal map; no modification of the analyzer.
- [x] The three APIs are generic to CEL and capture the true SDK. The final request object verify disabled/enabled (high), the other intensities are CEL and the existing special requestcaseregression.
- [x] The browser covers desktop/mobile width, deep-short subject and Chinese, record running result; not pretending to be full Electron/remoteverify.
- [x] update the relevant spec/index, run the relevant single, type, lint, architecture check submission.

## Location of code

- UI: packages/ui/src/settings/model-provider-section/ProviderCardSections.tsx.
- The project is based on the work of the project's author, who is currently working on the project.
- Inbuilt:config/provider/pixcode-builtin.json The first Model rule with three general Model + API maps.
- The following rule is used: packages/provider/src/config/schema.ts,model-config.ts(

## Verifyrecord

- Red and green: UI initial level, real-time built-in analytics, SDK undeclaration enabled validation and two-dimensional browsers are all back to normal.
- The related UI/built-in configuration single-metering 153 items were passed; drafttrule 7 items were passed; real SDK sequencing request 64 items were passed through ((including three formats disabled/enabled together with 6 items), using a separate fetch, non-request paid model.
- Type check, desktop E 2 Type check, E type check, Lint 42 has a warning, 0 error, and architectural check, 0 is in violation.
- The dedicated map history baseline and GPT-5.4, GLM-5.3 are maintained at multiple levels. Grok-4.3 has no dedicated leveldeclaration, so it inherits two levels, as does the unknown model; its built-in default closestate is unchanged. The personal persistence is unwritten.
- Two newcase browsers were approved: validation first open without level/no request, two files after parsing, empty ID returning to empty list, and manual editing not covered by subsequent backpacking. The test had the error of waiting for the value of the input to be recommended, and instead of changing the sync logic of production, the record was changed to wait for the placeholder.
- Browser test uses shared components and isolation services, and does not perform full Electron, mobile phone remote control or real provider network calls.

22: 21 is passed directly, the mobile provider batch is interrupted by the Vite HMR of the Trigger that is organized in this commentary; the two provider batches are both passed after the file is fixed. Test failure does not involve product repair. Both new laws have been passed independently.
