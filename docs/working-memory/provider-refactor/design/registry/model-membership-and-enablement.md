# Provider model members, activation and order

> State: Current Effective Design
>
> Recently updated: 2026-08-26

## Target

Model members, model initials and model sequences are three different facts:

```text
Provider Config
├─ builtinModelIds / modelIds  -> What models are there?
└─ modelOrder                  -> In what order is it shown?

Model Config
└─ enabled                     -> Whether a member can execute
```

The Provider member array cannot declare modelcapability or activate; Model Rule cannot create members or determine member ownership.

## Ownership of Members

```ts
interface ProviderConfig {
  builtinModelIds?: readonly string[] | null;
  modelIds?: readonly string[] | null;
  modelOrder?: readonly string[] | null;
}
```

`builtinModelIds` is built-in with PixCode or Account Built-in management, and `modelIds` with Personal management. After the overlay is completed, Resolver will merge the missing or `null` to `[]`, and then generate a source-aware inventory.

Member ID removes the end-space after the size-sensitive string comparison:

- The same array repeats: retain the first occurrence and ignore the last;
- Built-in with Personal and ID:Built-in-wins, generating only one Built-in member;
- Normal Settings prohibit Personal new Built-in from having an ID;
- The user handwrites the repeat configuration to be read with certainty, and the next time save the relevant Provider deletes the repeat and stale items from Personal arrays;
- No conflict objects, suspension of identity or second model of the same name.

Model Config Rule does not create a member if an ID does not exist; it only participates in the analysis when a future Provider actually owns the member.

## The source is built-in.

Provider uses the full `builtin: boolean` in Effective/Registry/Settings DTO. Model line `builtin` is returned explicitly by Host based on final source-aware inventory; Renderer does not guess by ID, Preset white list, Personal Map membership or UI groupings.

Builtin Model ID is read only and does not display delete button. Personal Model ID can be changed by renaming the atom and Personal Model can be deleted.

## Model Config `enabled`

### The Provider rule is deactivated (Todo 107)

`ProviderConfigRule.enabled?: boolean` is the same layer as providerId, providerName, and does not include config or Access. Resolver will render the missing unified interpretation true. Personal switches only write the external layer enabled, not changing the Key, member, model switch or account connection. Facade returns a regression unified enabled and existing executable; UI only map gray (close) yellow (open but not executed) green (ready) The account group uses currentconnection to match the public result of the particular Provider, and cannot replace the execution qualification with the statusActive of the plan menu. The already-binding Model is not retracted by the configuration switch; historyselection is maintained, and subsequent execution follows the original parsing and access.

```ts
interface ModelConfig {
  enabled?: boolean | null;
  // properties / optionSpecsIncluded per-option map)/ narrow encoding facts
}
```

`enabled` is a model that executes access restrictions, not membership, visibility, authorization or integrity:

```text
Provider complete
AND Provider Rule enabledThe lack of funds true)
AND Account Provider entitledOnly account type
AND membership exists
AND Effective Model Config enabled
AND Model Config complete
        |
        v
Executable Model
```

The Executable Model is only entered into the Registry, so it can only be used by fallback, test, internal accurate ID or ModelFactory. The general user candidate will request the Provider `visibility=visible` on this basis. Model has no independent visibility, nor save selectable/executable.

disabledModel：

- The following is a list of the most commonly used methods for calculating the number of times the number of users is changed:
- Keeping Properties, Options, Reasoning and Order;
- can edit or reenable; the modelist does not provide enabled default arrays;
- The first is the ability to test, fallback, selection or create accurately.
- The internal task does not provide an outbound path.

The unchanged Model that has been created is not config refreshinterrupt; subsequent create uses the new enabled state.

## Built-in default and Personal coverage

Built-in General Rule provides the full default `enabled=true`. More specifically, the Built-in Rule can set the default model that is eliminated or not recommended to continue using as `false`. This allows the official default to be adjusted when the new configuration of PixCode releases, without the need to change the Provider member.

The following are the personal rules after all the built-in rules:

```text
Built-in general enabled=true
            |
            v
Built-in specific enabled=false
            |
            v
Personal provider-model enabled=true/false
            |
            v
Effective Model Config enabled
```

The user switches the switch only by writing the Personal `enabled` sheet and save the specified bul value; the modelist does not provide a restoredefault entry point. When a new Personal Model is created, it is written `enabled=true`, so that the new process does not rely on implicit guesses. Schema and Overlay still allow the sheet to be deleted by configurationedit, but this is not a modelist switching operation.

## Provider/Model exclusive rule

Built-in uses a common structure with Personal Model Rules:

```ts
type ModelConfigRule =
  | {
      type: "provider-model";
      providerId: string;
      modelId: string;
      config: ModelConfig;
    }
  | {
      type: "match";
      providerMatch?: string;
      modelMatch: string;
      apiMatch?: string;
      baseURLMatch?: string;
      config: ModelConfig;
    };
```

The `provider-model` target is an accurate Provider/Model combination. It can be divided into two sources:

- Built-in exclusive by PixCode Built-in Release management, which can declare the official specification of a particular Built-in Provider/Model combination;
- Personal exclusive Rule is provided by Settings management and can cover Built-in or Personal Model.

Only Personal exclusive Rule is involved in the user lifecycle:

- Settings Create or update when changing a single modelfield;
- Moving when renaming Personal Model;
- Delete when deleting Personal Model;
- Delete the entire exclusive rule of the Provider when the Provider Personal Overlay delete;
- Restore the last field after delete empty Rule.

`match` Rule can also be a Built-in or Personal Source, and is common to a set of models/API/Provider/Endpoint. Any Provider/Model rename, delete, override does not guess or rewrite Match Rule; the built-in exclusive Rule is also not affected by user operations. The exclusive Rule uses structured IDs, without converting the exact ID into a normal, nor adding `exclusive` symbols.

## Model order

The basic order is divided into three parts:

```text
Not found modelOrder of Built-in
              +
modelOrder Members still active
              +
Not found modelOrder of Personal
```

This ensures that the new release of online configuration, Built-in Model default, which users have not yet sorted, is at the forefront. The normal settings of the new Personal Model update `modelIds`, the complete `modelOrder`, and the initial exclusive Rule in the same atomic operation, so the Personal is not sorted from the handwritten or exceptional input.

When a user pulls save:

1. readcurrent Effective source-aware inventory;
2. The user results are sorted by user;
3. delete stale and repeat ID;
4. Add all missing members;
5. I'm not sure what I'm going to do. `modelOrder`

The disabled Model is still displayed in Settings as `modelOrder`. Selection Filters disabled, and the other models remained in relative order.

## Lifecycle operation

### New Personal Model

```text
validate new modelId
        |
        v
atomic write
├─ modelIds += id
├─ modelOrder = complete current order
└─ provider-model rule { enabled: true }
```

If the ID is replicated with Built-in or with a Personal member, normal savereject is used.

### Renamed Personal Model

Atomic substitution:

- The old ID in the `modelIds`;
- The old ID in the `modelOrder`;
- The target ID of the old `provider-model` exclusive Rule.

The preview must first move Personal exclusive Rule, then use the new ID and Effective Provider API/Endpoint to parse Built-in Rules, and finally superimpose the Personal scarcity value. The user's explicitly entered values remain the same, inheriting the default with the new ID update. The General Match Rules are not changed.

### Delete Personal Model

The atomic delete:

- The following are the official languages of the Republic of Kazakhstan: `modelIds`
- The following is the list of the countries of the European Union: `modelOrder`
- The `provider-model` exclusive rule corresponds.

The General Match Rules are not deleted. Builtin Model does not have this operation.

### Delete Provider Personal Overlay

delete Provider Personal Overlay and delete all `provider-model` exclusive Rules of the Provider; the General Match Rules are retained. Built-in Provider returns to Built-in baseline, Personal-only Provider disappears naturally due to no other root definition.

## Settings and Selection

Settings returns all visible Provider members, including disabled/incomplete Model, and explicitly gives:

- `builtin`;
- Effective `enabled`;
- Personal is explicitly enabled;
- Effective/Personal Model Config;
- The first is the question of integrity.
- The derivative is executable/selectable;
- The order of the unit.

Selection returns only the executable model in the visible Provider and retains the Registry order. Renderer will no longer filter, sort, overlay or create candidates from Connection/Preset/Catalog.

## Acceptance of the case

| Number of the number | Input/operation                                             | result                                                                      |
| -------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| MM01                 | Built-in `[A,B]`, Personal `[X]`                            | Inventory for Built-in A/B + Personal X                                     |
| MM02                 | Both sources have X.                                        | Only Built-in X;Personal is repeatedly ignored, save time cleanup           |
| MM03                 | A group of `[A,A,B]` appeared                               | Keep the first A and B                                                      |
| MM04                 | Built-in Rule will disable the old A                        | A remains in Settings; not entered Registry/Selection/fallback              |
| MM05                 | The user takes the A's initial concern as true              | A restore executable and keep Personal enabled=true                         |
| MM06                 | The new Built-in C is not available in the user model order | C appears in the previous paragraph of Unordered Built-in                   |
| MM07                 | Settings Newly built Personal Y                             | Members, full order, enabled=true exclusive Rule atom save                  |
| MM08                 | Personal Y renamed to Z                                     | Members, sequence, exclusive Rule atoms move; General Match Rule unchanged  |
| MM09                 | delete Personal Y                                           | Members, order, exclusive Rule delete; General Match Rule retained          |
| MM10                 | Provider disabled                                           | All models remain in Settings;Registry/Selection not included               |
| MM11                 | Provider hidden and enabled, Model enabled                  | Normal Settings/Selection not displayed; internal can be created accurately |
| MM12                 | Config refresh after Model disabled                         | Active Model has completed its lifecycle; new createreject                  |

## Not adopted

- Single `models[]`: Personal snapshot will obscure the built-in members of the later release;
- `enabledModelIds`: The complete set cannot simultaneously express the official future default and user-by-model coverage;
- Provider default + per-model enablement policy: repeat the overlay capability of Model Rule;
- Model visibility: overlapped with Provider visibility/Model enabled, creating a second set of hidesemantics;
- Repeat member conflict DTO: Normal UI has banned repetition, handwriting input is available with Built-in-wins + save standardised processing;
- The exact rule:lifecycle attribution is unclear with the regularly encoded UI, and rename/delete must be guessed;
- General equality/identity abstract: Members can judge by using a clear provider ID/model ID comparison.
