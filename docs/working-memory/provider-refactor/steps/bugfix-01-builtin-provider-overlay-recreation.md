# Bugfix 01: Built-in Provider Personal Overlay cannot be added again after deletion

> State: Finished
>
> The date of the event is 2026-08-27
>
> Source: The official version of PixCode 3.9. 2 Provider Settings is running

## 1. The problem is

After the normal Built-in Provider delete, the Personal Overlay is deleted correctly and appears again in the Add-in Provider candidate; however, the same process adds a failure again:

```text
provider-settings.addBuiltinProvider FAIL
Provider deepseek Deleted or renamed
```

`ProviderSettingsFacade` is permanently stored in the Provider ID write process when deleting the delete. The set is from the old Provider rename and delete competitive design; current Provider ID is read only, and normal Built-in Provider must be able to create, delete, and replicate Personal Overlay with a stable ID. It thus became the second error-presence fact outside of Config. `retiredProviderIds`

## 2. Target boundary

```text
PixCode Built-in Provider Config
        |
        +-- Personal Overlay It doesn't exist. --> “Added Provider”Candidates
        |
        +-- addBuiltinProvider() ------> create { enabled: true } Overlay
        |
        +-- savePersonalProvider() ----> Only updates are available Overlay
        |
        `-- deletePersonalProvider() --> delete OverlayRe-election
```

- `standard-builtin` can only create Personal Overlay from `addBuiltinProvider()`;
- `standard-personal` can only be created by `createPersonalProvider()`, and ordinary save cannot create with a blank;
- `savePersonalProvider()` is update-only for both types of providers;
- `zai-family` / `account-provider-family` is a fixed Family area, with no ordinary string adding string entry points, and first account or API Key settings can create Personal Overlay;
- Facade only maintains serial operations with the Provider, and does not maintain retirement status for cross-revision, cross-overlay lifecycles;
- Save that has already started before delete is completed and then delete; delay after delete until save by the Repository in the overlay does not exist in the overlay.
- The explicit re-addition is a new legitimate configuration operation, and is not affected by the previous delete.

## 3. The effects

| Levels               | Changes                                               | invariant                                                              |
| -------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------- |
| Provider Settings UI | The interactionless transformation                    | The candidate will be removed from the official Settings View          |
| Settings Facade      | I'm not sure what to do. `retiredProviderIds`         | The Provider Mutation continueserial                                   |
| Config Service       | Built-in/Personal-only save changed to update-only    | Family Overlay is still saved for the first time                       |
| Personal Repository  | Continue as the only authority to exist as an overlay | Atom update, provider order and exclusive rule delete remain unchanged |
| Registry/Model       | Only with official refresh observation results        | Active Model, Selection, Account Overlay is unchanged                  |

Desktop, Web and Remote Workspace are both running the same Settings Facade/Config Service as the target Environment Host, fixing without introducing Renderer local fallback, or changing desktop continuous, mobile replayable or taskstate.

## 4. Accepted case

| Case    | Setup                                        | Action                                          | Assertions                                                           |
| ------- | -------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------- |
| BF01-01 | Built-in DeepSeek with no Personal Overlay   | Added                                           | The `{ enabled: true }` Overlay is produced by.                      |
| BF01-02 | Built-in DeepSeek has been added             | Added again after delete                        | delete and become a candidate; add success again in the same process |
| BF01-03 | Built-in Overlay has been deleted            | I'm late for the normal save                    | Savefailure and Overlay not resurrected                              |
| BF01-04 | Personal-only Provider deleted/never created | Save the usual                                  | Savefailure; you have to go create first                             |
| BF01-05 | Family Provider without Personal Overlay     | Save API Key/accountsettings for the first time | The overlay allows for the formation of a rare layer                 |
| BF01-06 | The provider is already saving               | delete                                          | Save and delete after the end of the overlay                         |

No new E 2 E: The official running time log has proven that the UI request has arrived correctly at the Host, the gap is in the pure Provider domain and Facade lifecycle; permanent single testing covers the Config/Facade boundary, existing Provider Settings E 2 E continue to assume pageentry pointregression.

## 5: Closed the door

- `retiredProviderIds` with ZX has been deleted or renamed with in the production code;
- Normal save cannot create `standard-builtin` or `standard-personal` Overlay;
- Built-in delete, re-add, and reset the complete loop pass;
- Family's first Saveregression is passed;
- Provider/Services routing test, root `typecheck`, `lint`, format check is passed.

## 6. Implementing the result

- delete the `retiredProviderIds` that is retained across the Overlay lifecycle in the Facade, and the Provider still operates as the original Mutation Queue serial;
- `savePersonalProvider()` switches to the regular Built-in and Personal-only Provider to update-only, and create is carried out by `addBuiltinProvider()` and `createPersonalProvider()` respectively;
- Fixed PixCode/account provider Family Provider maintains the capability of the first save scant Personal Overlay;
- The first time save and save/delete sequences are added to save after deleting the single-test cover, delay to save, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, create, delete, delete, and delete, create, and delete, create, create, create, create, create, create, create, create, create, create, create, create, create, and delete, and delete, and delete, and delete, and delete, and
- Provider Node Services UI-related oriented test is 625, and root `typecheck` and `lint` are passed.
