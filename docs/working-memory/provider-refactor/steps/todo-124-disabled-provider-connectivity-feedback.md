# Todo 124: Connectiontestentry point and failure tips of disable Provider

> state: 2026-09-11 implementation, local review, single-measurement and shared browser veriy pass; the entire batch is finally accepted and pushed to execution, true multi-mode tuning untested.

## The Problem

After disable Provider, the settings page retains the configuration and model list, but Resolver no longer executes the Registry release to the Provider. The model line test button only determines whether the test is running, whether the model ID is empty and whether it is being played back, without determining the Provider's activated state. After clicking the connection test, the official Model create link, Registry returns to `provider-not-found`, the user sees that the plugin provider does not have a plugin, and it is easy to mistake the configuration for lost.

## Small changes

1. When the connectiontest can confirm that the provider current is not running, the prompt prompt tells the provider current is not available, the testconnection cannot be turned off, and the state of disable is no longer interpreted as configuration. The model current is not available when the model itself is not available, and the testconnection cannot be used. I'm a Chinese.
2. When the Provider disables, the model line test button is set to gray, prompting the user to ask for the EnableProvider button. Provider configuration and other operations on the model are not changed.

```text
Settings page read Provider enabled → disable the test button
                                     |
The test call reaches the state change after click.    |
                ↓                    |
Public execution qualification / The official implementation of the chain validation ←--+
                ↓
Available → Normal test; not available → Clearly indicate that the model is not temporarily enabled or replaced
```

## The boundary

Implementation of the contract: The fact of the eligibility of the readcurrent Settings Facade after waitingForProviderOperations has been established. Prejudge whether the Provider is/is enabled, then judge the disabled/configuration issue of the target model itself, and then judge the public executable; do not review Key/rights. The default message is localized according to the UI, and the other error messages are retained as they were. The result belongs to the existing App settings service, and the protocol is executed by the Agent; after checking the target environmentcontinue, the final official validation is maintained.

- Reuse the public configuration/execution qualification result, not the UI or test service to rewrite the Key, privileges, model configuration validation rule, or newstatecache or sync waiting mechanism.
- In connectionontest border processing prompt; not replacing the `provider-not-found` of the Registry at all, and not modifying other business error agreements.
- All test failures, such as network failure, authentication failure, signature failure, are not unified and are not used; true error information is retained. The error is not confirmed when there is a qualification issue, nor can the error be changed at will.
- Registry releaserule, ModelFactory final validation or connectiontest, the principle of using formal request links, not stealthily enabling Provider, not bypassing configuration, not switching model, not clearing save selection.
- Separately, similar problems in the disablemodel are checked sequentially; therefore, they cannot be extended to replicate all testbuttonstates or the entire error system.
- Desktop and mobile phone sharing settings entry point are consistent; the layout and original remote transmission boundaries are not changed.

## Implementation and Acceptance

- [ ] First update the relevant settings/connectiontest spec, complete the differential test, and then modify the code.
- [ ] disable Provider Test Button cannot be triggered; restore to existing conditions after reenable, without changing the model's respective activation state.
- [ ] When the Provider is disabled after a direct call to the testentry point or click, the Provider is given an unusable tip, without generating a model request that is bypassed by the disable.
- [ ] The model cannot distinguish between the error and the Provider; error information such as normal test, network/authentication/signature is unaffected.
- [ ] Settings page interaction E 2 E cover disable, reenable with hints, compatible with desktop/mobile sharing and internationalization; unfinished environmentverify as real record.
- [ ] After the batch runs the related single-test, type check and lint, review Public judgment, duplication, error classification and no configuration side effects, close Todo.

## Code entry point

### Implementation and review of this round

- Provider enabled to be passed to testbutton by the card along the existing list, disable only affecting the testbutton; restoreenable still retains the model's own state and configuration.
- The current public fact that the service has already completed the queue of operations is that the Settings Facade is not eligible to call the formal test; the known Provider/Model eligible error returns the local stable code for the UI in English. No replicated Key/Refit check, no nationwide Registry error or additional state waiting.
- The subsequent formal request failure returned to the original format, retaining the target environment for final validation; the configuration cannot be promised to remain unchanged after a single read, nor can it be expected to be consistent across processes.
- 4 service failure case is red; after the 74 package, which runs alongside 119, is passed, the service 10 package contains the previous batch of overlays. 4 shared browser case passed, disable/reenable, Chinese English/both theme/mobile and desktop size measured.
- Root typecheck/lint, architecture passed; each review did not produce modelrequest bypass, automatically enabled, selection rewriting or remote protocol changes. Real Host/Mobile shared-host connectivity is untested; final batches are still being reviewed for delivery.

- `packages/ui/src/settings/model-provider-section/ProviderFormControls.tsx`: model line test button conditions
- `packages/ui/src/settings/model-provider-section/InlineEditableProviderCard.tsx`, `ProviderCardSections.tsx`: Provider state and test feedback transmitted.
- `packages/services/src/model-provider/providerFacadeServices.ts`, `providerSettingsConnectivity.ts`: connectiontest service entry point and return error.
- `apps/pixcode-cli/packages/bootstrap/src/app/session-facade.ts`: support level and formal connectiontestentry point.
- `packages/provider/src/resolver.ts`, `registry.ts`: existing execution qualification and validation facts, in principle unchanged.
