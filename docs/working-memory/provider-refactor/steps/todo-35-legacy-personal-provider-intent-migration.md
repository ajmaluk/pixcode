# Todo 35: Legacy Personal Provider user intent migration closure

> State: Finished
>
> The date of the event is 2026-08-28
>
> The first is the legacy importer. 33
>
> The following is the list of the official languages of the Republic of Kazakhstan: [`Todo 33`](./todo-33-personal-provider-config-file-cutover.md)

> 2026-09-17 Follow-up Decision: [Todo161](todo-161-cli-legacy-output-token-migration.md) adds explicit outputlimitmigration to the first import of Standalone CLI only; the context-only CLI conclusion in this article is replaced by the following, with the proof of implementation of Desktop and History reserved.

## 1. The problem is

Todo 33 has switched the official Personal Provider/Model Config to `provider_config.json`, but the existing Legacy Importer still clicks on the old Effective Config to differentiate it from the current Built-in migration. The old `config.json` combines Built-in Preset, Catalog enrichment, settings page default replenishment, account running with the outdated model hardcode, so the difference cannot be equal to user intent.

There are three types of direct biases in current implementation:

- `source=builtin` may still have a migration API Key, enabled, user newmodel and Model Rule;
- Personal Provider is missing `group=standard-personal`, and cannot be projected as a full Personal Provider after migration;
- The fact that systems generate modalities, tools, structured output, reasoning, etc. is consolidated into Personal Rule. `maxOutputTokens`

## 2: Final decision

migration only retains user custom Provider schematics, model members/sequences that can be stably expressed, and `contextWindow` for the custommodel. Importer no longer analyzes or compares current Built-in Config, and no longer creates a second set of model fact inferences.

```text
Old config.json
      |
      +--> source = builtin
      |      `--> The whole thing Provider I'm going to throw it away.
      |
      `--> User custom Provider
             |
             +--> Personal Provider Config
             |      ├─ providerId / group
             |      ├─ label / logo
             |      ├─ API Key / Address of management
             |      ├─ API Schema / Base URL / Headers
             |      ├─ enabled
             |      └─ modelIds / modelOrder
             |
             `--> Personal Model Config Rules
                    `─ Just keep it legal contextWindow
```

`models-dev` has been discontinued, `workspace` does not belong to the real input of this migration; Importer does not establish a compatible branch for them. `source` is missing, but the Provider is recognized by the old Reader as a user custom structure, and continues to be semantics dealt with in the `custom` of the old Reader.

## 3. Provider migration

### 3.1 Built-in

`source=builtin` is discarded as a whole, without producing a Provider Overlay or Model Rule. API keys, endpoints, schemas, headsers, enabled, modelnew/delete, model sequences and all accountstates are not saved. The current PixCode Built-in Config and Account Overlay provide a new official fact.

### 3.2 User custom provider

The following fields are used to define the effective custom provider migration:

- the `providerId` after trim;
- The following information is provided by the following: `group=standard-personal`
- User name and logo; label omitted when the name is identical to ID;
- API Key and API Key management addresses;
- The old configuration specifically saved API Schema, unified Base URL with Headers;
- `enabled` is preserved in its original form and `undefined` is not refilled;
- `modelIds` which is not empty, not deleted, and is not re-routed;
- The same valid member order write `modelOrder`.

The following functions are used: non-migration source, Catalog identity, created/updated time, `systemDisabledReason`, login/plan/connection failure, etc.

## 4. Modelmigration

The old string model only provided membership, and did not produce a Model Rule. The old object model is removed simultaneously from the member and rule when `deleted=true`; other object models only produce an accurate `contextWindow` Personal Rule when `providerId + modelId` is a finite positive integer:

```ts
new ModelConfig({
  properties: new ModelPropertiesConfig({ contextWindow }),
});
```

`contextWindow` is not dependent on `modified`, does not match the Built-in default value, nor does it call Resolver in the Importer.

The following model facts are all discarded and re-parsed by current Built-in Model Config Rules:

- The following shall be added to the list of the following: `maxOutputTokens` `hasMaxOutputTokens`
- Text/Image/Video/Audio/PDF input-output format with `modalitiesConfigured`;
- tools, structured output, native web search, mid-conversation system;
- reasoning spec/mapping/profile;
- compatibility, priority, disabled reason, model headers/options, `modelIdByKind`;
- Catalogue names and metadata displayed.

`modified` is simply a markup that has been edited throughout the old model entry, and cannot prove that a particular leaf field has been modified by the user, and therefore does not participate in the migration judgment.

## 5. File boundaries with running time

The lifecycle of Todo 33 remains the same: only read the old `config.json` when `provider_config.json` is not present and perform an import, no backup, no read `model-providers.json`, and only listen to `provider_config.json` after the successful disc. This Todo does not add Provider v 1 /v 2 intermediate format compatible, nor does it modify account, model selection or Active Model freeze semantics.

## 6. Test plan

The first step is to write the failures test and then modify the production implementation:

1. Built-in Provider with no migration even if it includes API Key, modified model and new model;
2. Custom Provider to retain the call configuration, `standard-personal` group, enabled, members and order;
3. The string/object/delete/empty/repeat model is correctly projected;
4. Effective context Full-migration, not dependent on `modified`; illegal or lack of context does not produce Rule;
5. Max output, modalities, tools, structured output, reasoning, compatibility, etc. are not included in Personal Rule;
6. The semantics of migrationresult remain unchanged after the formal JSON round-trip codec;
7. After migration, the custom Provider can be combined with the Built-in General Model Rules to create a complete Registry model.
8. Provider Runtime is the first import, and the official file skip import and file listening regression have been passed.

## 7. Finished the standard

- Legacy Importer is no longer dependent on PixCode Built-in Snapshot or Effective Diff projection;
- Built-in,Catalog/accountstate and retired modelcapability will not be accessed in Personal Config;
- Custom Provider has a complete group, call configuration, member and sequence after migration;
- The Personal Model Rule may only contain `properties.contextWindow`;
- The Services/Provider test, based on `pnpm typecheck` and `pnpm lint`, has been passed.
- After completion, submit the Conventional Commitment.

## 8. Implementing the result

- Importer has deleted PixCode Built-in Snapshot input with Effective diff projection, `source=builtin`, retired `models-dev` and non-Personal `workspace` inputs will not write the official file;
- `projectEffectiveProvidersToPersonalConfig` provided for the old migration only has been confirmed as a non-production call party and deleted along with public export and auto-test, to avoid continuous exposure to the error entry point from the Effective Config Retro-Personal Intented Error entry point;
- Custom Provider directly generates the Personal Config with `group=standard-personal`, retaining the call configuration, enabled, and re-routed model members and original order;
- The old string/object/delete/empty/replicate model unification is done through a single member collector; the Personal Model Rule may only contain the legitimate positive integer `properties.contextWindow`;
- The old capabilitymigration implementations such as reasoning, conversion, max output, modalities, tools and structured output have been deleted;
- After synthesizing the migration context along the test with the current general Built-in Model Rule, the full format, capability and max output are derived from the currentrule and can be accessed by the official Resolver.
- Services first migrationtest demonstrates that the `provider_config.json` codec round-trip maintains group, member order and context Rule;
- The following lifecycle Review discovery Standalone CLI importer still deletes the Effective→Personal projection reference; now it has been synced to directly generate the `standard-personal` Provider and also retains only model members, in order with the legitimate `contextWindow`, to avoid the CLI boot, which silently reduces migration to empty configuration due to missing export;
- Directional Services test 13 article, `@pixcode/provider` 151 article, `@pixcode/provider-node` 44 article, all passed; root `pnpm typecheck` and `pnpm lint` article, lint only report 33 article, this round is not related to existing warning; full file `pnpm test:unit` 1486 file, 1 article, 12672 article, 25 article, all passed through.
