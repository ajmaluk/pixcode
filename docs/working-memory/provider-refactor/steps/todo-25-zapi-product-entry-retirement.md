# Todo 25: ZAPI product entry point exclusive compatible with retired

> State: Finished
>
> The date of the event is 2026-08-27
>
> Pre-set relationships: The PixCode Built-in Config/Registry authority chain based on Todo 21 has been completed; no changes to the General Provider, Model, Account Family or remote workspacemodelselectionsemantics.

## 1. Product decision

`builtin:zapi` is no longer a Provider in PixCode products. Settings pages, model selection, running time, Telemetry, current sharing types, current documents and tests must not continue to express ZAPI as a available entry point, nor be represented by the Renderer statically manufactured Provider when it is missing from the target Host Registry.

The fact chain after delete is:

```text
PixCode Built-in Release / Personal Config / Account Overlay
                       |
                       v
              Target Host Registry
                       |
                       v
            Settings / Model Selection

Renderer No more maintenance builtin:zapi Identity or Internet visibility restrictions
```

## 2. Delete the scope

- ZAPI is deleted from current `BUILTIN_MODEL_PROVIDER_IDS` and `BuiltinModelProviderId`;
- deletesettings page static ZAPI Preset, empty state, internal visibility Hook, exclusive icon/name/URL and model selection display specification;
- delete internal-only gate, Runtime Override, Vite Injection and corresponding test for ZAPI only;
- delete ZAPI Telemetry tags, Composer family special features and other hard-coding when running;
- The desktop and CLI Legacy Provider importer immediately discard the `builtin:zapi` history after identifying it without migrating it to Personal Provider or Environment Configured Default; then delete the old ZAPI Anthropic Endpoint, model format and Reasoning specification examples;
- current Design,settings description and product document delete ZAPI entry point description;Changelog,history implementation log and archiving plancontinue as history proof;
- Only use ZAPI when any Provider ID is used to test with a neutral test ID, to avoid testcontinue implying product support.

General `SystemService.probeIntranet`, Internet-dependent download addresses and `INTRANET_MACHINE_HOST` are not part of ZAPI, continue to be reserved.

## 3. Compatible boundaries

- It does not provide ZAPI alias, hideentry point, feature flag or reenablepath;
- Bundled Config current without ZAPI, without new tombstone Provider;
- Remote / Active / LKG Release If `builtin:zapi` is included, the entire Release is considered incompatible and will be returned to other compatible candidates;
- ZAPI in the old physical configuration is ignored at the one-time importer border; other Provider default migration;
- The remote PixCode Built-in Release should stop and send ZAPI. The client no longer exists for the missing ZAPI create phantom entry point.

## 4. Accepted

- The current source code, formal configuration and non-history documents no longer appear in the `builtin:zapi` / `ZAPI` product entry point;
- The `isBuiltinModelProviderId("builtin:zapi")` is returned to `false`;
- The Settings Preset list does not contain ZAPI;
- The Legacy Store contains both ZAPI and the Common Provider, and only the Common Provider is imported.
- Desktop, Web and Remote Settings use the Target Host Registry only, and do not perform ZAPI intranet detection.
- The `pnpm typecheck` and `pnpm lint` are approved.

## 5. Implementing the result

- Current Built-in identity, Settings Preset, model selection display, Telemetry and Composer have deleted ZAPI;
- ZAPI exclusive internal-only gate, Renderer Hook, Runtime Override and Vite injected deleted;
- PixCode Built-in Release decodesreject contains a Remote,Active or LKG candidate with a deleted ID to avoid remote re-release of ZAPI in old configurations;
- Desktop Legacy Store Reader and CLI importer only retain private retired IDs and discard the old ZAPI Provider and defaultselection directly before any integration;
- Current Provider, Inline Detection, Settings page and Model Selection documents have been synced, and the history log and Changelog have not been changed;
- Bootstrap-oriented test 39 / 39 with ZAPI Legacy remote authority case passed; CLI Provider/Adapter/Bootstrap mergeregression 228 / 228 passed after the closure of the Todo 24;
- The root `pnpm lint` is a 0 error (the warning is already in the 34 clause), and the root `pnpm typecheck` is passed;
- The root full-size unit is blocked by two unrelated Windows ZIP cases of the `zip` system that are missing from the host; the 17 / 17 is passed after the compatible command is inserted in isolation;
- This round of modification of the file-oriented format check was passed; the root `pnpm fmt:check` is still blocked by the warehouse of both binary file and Electron upstream examples of HTML resolution error.
