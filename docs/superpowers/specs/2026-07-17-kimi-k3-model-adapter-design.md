# Kimi K3 Model Adaptive Design

## Background

Kimi K3 has entered the list of official Moonshot models. Official at launch API Document is open only `max`# And so # PixCode It was initially modelled into a single fixed slot; The latest Kimi Code model file is open. `low` / `high` / `max` In the third tranche, the old strategy would prevent users from choosing new slots.

2026-07-28 Product model name adjustments:

- Reservations `kimi-k3`;
- Add `k3`, capacity and `kimi-k3` (a) Full consistency;
- Original `kimi-k3-256k` Change name to `k3-256k`, the old name is no longer registered as an optional model.

Current K3 requested confirmed in this operator 's log `openai-compatible` transport; The Moonshot official document also states:

- Model ID is `kimi-k3`;
- The context window is `1,048,576` Tokens, supporting text, pictures and video input;
- `k3` and `kimi-k3` Use both `1,048,576` Tokens context;
- `k3-256k` The context window is fixed to `262,144` Tokens, the rest of the capacity and `kimi-k3` (a) Consistency;
- Default output ceiling is: `131,072` tokens;
- K3 Support `"low"` / `"high"` / `"max"` - Third tranche; PixCode Keep it in place. `"max"` Default value;
- Unknown effort will return HTTP 400;`none` The K3 route will be closed and downgraded to other models and therefore not exposed as the K3 slot;
- K3 can't be used. K2.x It's... `thinking` Switch parameters.
- Kimi Code. OpenAI-compatible and Anthropic-compatible Endpoint supports the K3 3rd tranche.
- K3 Tool Parameter Validation accepted only by `#/$defs/` Starting with `$ref`; MCP Possible output of the tool `#/properties/...` Reuse references must be raised to the modeled adaptation boundary `$defs` Send it later.

Official references:

- https://platform.kimi.com/docs/guide/kimi-k3-quickstart
- https://platform.kimi.com/docs/models
- https://www.kimi.com/code/docs/en/kimi-code/models.html
- https://www.kimi.com/code/docs/en/kimi-code-cli/release-notes/changelog.html

## Objective

- China Model Directory and Bookled models.dev snapshot maintenance `kimi-k3`,`k3` and `k3-256k` Basic capacity.
- Yes. pixcode-cli The default policy and App dynamic program overlay modeling of three K3 models as `low` / `high` / `max`Default `max`.
- OpenAI-compatible Request to map the selected slot to `openaiCompatible.reasoningEffort`, by AI SDK Output Top Level `reasoning_effort`.
- Anthropic-compatible Request for use `anthropic.effort`, by AI SDK Output `output_config.effort`; No injections. K2.x `thinking.type`.
- When K3 requests to send a tool, make a parsable non- `$defs` Local JSON Pointer Quote Up to Root `$defs`♪ And put `$ref` Renumber as `#/$defs/...`.
- Input box displays three optional values for 'low/ high/ maximum ' and does not show 'Close 'or 'higher'.

## Non-target

- Not Kimi. K2.5/K2.6/K2.7 Rewrite the existing thinking agreement.
- No further exposure. `kimi-k3-256k`; This change is a model ID change of name, not an addition to an old name compatible slot.
- Do not enter Kimi aliases (e. g.) `medium` / `xhigh`) as exposed as UI slot.
- No, I don't. `none` Model K3 closing slot; Closes to change the actual model route, not K3 changing path.
- Do not change desktop consinouous and cell phone session/task Message boundary.

## Status and Request Link

```text
China Model Catalog/CLI Default Policy
          │  kimi-k3: context=1048576
          │  k3: context=1048576
          │  k3-256k: context=262144
          │ Three: levels=["low", "high", "max"], default="max"
          ▼
App provider metadata
          │ If the accurately hit old file is a true subset of the new directory file, it will be expanded and written back
          │ Non-directory custom files remain unchanged
          ▼
workspace provider registry
          ▼
session.settings.thoughtLevel
          │  available=["low", "high", "max"]
          ▼
The input box displays "low/high/highest"-menu and Ctrl+T to cycle through the three levels

OpenAI-compatible: reasoningEffort=level ──► reasoning_effort="low|high|max"
Anthropic-compatible: anthropic.effort=level ──► output_config.effort="low|high|max"

Tools contract: $ref="#/properties/..."
          │ K3 adapter promotes reference target to root $defs
          ▼
provider wire: $defs={pixcode_ref_0: ...}, $ref="#/$defs/pixcode_ref_0"
```

Modelling capabilities are the only source of facts; UI is only derived from the number of options, does not code K3 by model ID, and does not save an additional React status.

## Achieved

1. Update `models_catalog_china_llm_pixcode_2026-06-03.json`, Reservations `kimi-k3` 1M context, add the same capability `k3` and rename 256K model `k3-256k`; All three models use multiple mode input, 131072 output budget and `low` / `high` / `max` Level three, default. `max`.
2. Update `apps/pixcode-cli/api.json` and regenerated `models-dev-snapshot.ts` It's pure. CLI Catalog can also acquire the basic capability of three K3 models.
3. reasoning/default policy is OpenAI-compatible and Anthropic-compatible K3 generates three separate sets of rest patches.
4. Workspace dynamic projecter overlay press transfer K3 capacity before reading the portal metadata to avoid the old configuration `max` Or generalizing toggle contamination.
5. One-way extension of reassoning slots of the exact catalog model when App reads provider store: new directory slots are used and sustained when the old slot is the real subset of the new directory; User-defined configurations that contain non-directory slots are not overwritten. That's what we've got. `config.json` The draft of the new task(s) will also be available in the third tranche.
6. Tool transform Application of K3 schema compatibility: Scan Locally Reconstructable `$ref`, reuse the same quote target `$defs` entry, without modification of original tool cap; The other models remain the same as the schema.
7. Continues to reuse the power-driven thought control, without pressing the K3 Moder id hard encoding option in UI.

## Test

- adapter default policy:`kimi-k3`,`k3` Accurate hit 1M, `k3-256k` Accurate hit 256K; All three hit visual 131072/III and default `max`,`kimi-k3-256k` and K2.x Not by mistake.
- models.dev Catalog: Metadata of three K3 models can project from snapshot fixture.
- Workspace program program: Both transports/no-old metadas are sent down three sets and corresponding list check.
- App policy story: history `variants=["max"]` It expands and writes back `low/high/max`, the custom reasing containing non-dirsack slots remains unchanged.
- wire test:`low` / `high` / `max` Yes. OpenAI-compatible Generate Top Layer Down `reasoning_effort`Yes. Anthropic-compatible Bottom Generate `output_config.effort` And I don't even have it. K2.x `thinking`.
- Tool fire test: K3 `#/properties/...` Quote to root `$defs` And rewritten it as: `#/$defs/...`, the other models are not rewrited and the original contract is not modified.
- Run orientation tests, `pnpm typecheck`,`pnpm lint`.

## Impact briefing

### Feature Summary

| Field            | Value                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------- |
| Developer intent | Add `k3`Take it. `kimi-k3-256k` Change name to `k3-256k`                                 |
| Capability       | Model capabilities / model selection / provider registry                                 |
| Change layer     | `option-source`,`validation`                                                             |
| Operating mode   | planning                                                                                 |
| Primary seeds    | China LLM catalog, models.dev snapshot, model default policy, workspace provider overlay |
| Out of scope     | session status, model toggle submission syntax, remote control                           |

### UI Surface Matrix

| User scenario                   | UI entry                  | Shared implementation                    | Display/draft owner               | Default/inherit source                         | Validation/gating                     | Commit action                       | Authority/persistence                                    | Mode boundary                       | Must remain isolated from             |
| ------------------------------- | ------------------------- | ---------------------------------------- | --------------------------------- | ---------------------------------------------- | ------------------------------------- | ----------------------------------- | -------------------------------------------------------- | ----------------------------------- | ------------------------------------- |
| Dialogue Model Selection        | V4 composer               | provider registry / model option builder | Session or draft config           | App provider config                            | Existing and not disabled in registry | `switchModelConfig` Or draft config | Agent runtime / workspace default                        | Together with our remote share host | Automation, Subagent, Repo Wiki Draft |
| Automation, Subagent, Repo Wiki | Individual Model Selector | The same provider response               | Local drafts for entry points     | There's a rule of succession at the entrances. | Existing and not disabled in registry | Separate service                    | automation record / agent Markdown / generation settings | Do not add Platform Branch          | Current dialogue model                |
| Vendor Settings                 | Model Provider settings   | model provider service                   | draft of the draft of the program | China LLM catalog                              | catalog schema                        | provider save                       | `~/.pixcode/v2/config.json`                              | Remote workspace still exists       | session/task Business status          |

### Shared And Divergent Behavior

| Concern              | Shared across surfaces                | Deliberately different                                                                     | Why it matters for this change                                                            |
| -------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Option source        | %1%1%1%2                              | The entrances can have their own secondary filters.                                        | Old and new id must be collected at once from a unified source                            |
| Default/inheritance  | Read Model Capability Metadata        | The default values for session, automation, Subagent, Repo Wiki are different              | No default selection changed this time                                                    |
| Commit effect        | Submit all provider/model ref         | I'm going to have to ask you to leave me alone, and I'm going to have to ask you to leave. | You can't change the status of the other entrances by changing the name of the candidate. |
| Persistence/recovery | App program config is registry source | session/replay/Individual business drafts are ongoing                                      | Do not change desktop continuous / web replayable boundary                                |

### Feature Relationships

| Rank           | From              | Semantic edge                   | To                                         | Condition                    | Why inspect it                                                       | Evidence                     |
| -------------- | ----------------- | ------------------------------- | ------------------------------------------ | ---------------------------- | -------------------------------------------------------------------- | ---------------------------- |
| must-inspect   | model catalog     | projects capabilities to        | provider registry                          | Three K3 id                  | Decision UI Candidate and App metadata                               | catalog source tests         |
| must-inspect   | provider registry | configures                      | CLI default policy / workspace overlay     | Metadata missing or old slot | It must still be right. context/reasoning                            | adapter/bootstrap tests      |
| must-inspect   | K3 model id       | selects compatibility transform | tool schema projection                     | Three new directories id     | K3 `$ref` The restriction cannot be invalidated by a change of name. | tool transform tests         |
| should-inspect | provider registry | options-from                    | Dialogue, automation, Subagent, Repo Wiki  | Registry Refreshed           | All entrances should see the same new names.                         | shared model-selection graph |
| invariant-only | model rename      | must not change                 | desktop continuous / web remote replayable | All workspaces               | We're not changing this time. session/task Realtime Protocol         | current architecture         |

### State Owners And Commit Sinks

| State/fact                     | Draft/display owner           | Authoritative owner                  | Commit command/service | Persistence/cache             | Evidence               |
| ------------------------------ | ----------------------------- | ------------------------------------ | ---------------------- | ----------------------------- | ---------------------- |
| K3 Candidates and Capabilities | Each UI entrance              | model provider service / CLI catalog | provider registry sync | App config / bundled snapshot | model provider docs    |
| Current Request Model          | composer / runtime projection | Agent `defaultModelRef`              | session model switch   | session/runtime config        | chat model select spec |

### Must-Preserve Invariants

| Invariant                                                              | Surfaces/modes     | Proof needed                                   | Evidence                     |
| ---------------------------------------------------------------------- | ------------------ | ---------------------------------------------- | ---------------------------- |
| `k3` and `kimi-k3` Divide id/name External capabilities are consistent | catalog / CLI      | Catalog and default-policy equality assertions | service/adapter tests        |
| `k3-256k` Context is 262144 only                                       | catalog / CLI      | capability assertions                          | service/adapter tests        |
| Old `kimi-k3-256k` Disregister or hit default policy                   | catalog / CLI      | absence assertions                             | catalog/default-policy tests |
| No change in namenames for UI entry                                    | desktop/web/mobile | Do Not Modify UI/session/replay Code           | diff review                  |

### Codegraph Evidence

| Seed                                           | Query                           | Direct callers / key path                         | Depth | Interpretation                                                  |
| ---------------------------------------------- | ------------------------------- | ------------------------------------------------- | ----- | --------------------------------------------------------------- |
| `KIMI_K3_MODEL_ID` / `isKimiK3ModelId`         | explore / affected tests        | default policy, tool transform, workspace overlay | 2     | The three model names must be uniformly extended                |
| `loadLocalChinaLlmPixCodeCatalog`              | explore / callers               | model provider service, store metadata migration  | 2     | Catalog also drives the candidate to complete with the metadata |
| `buildModelSelectGroups` / `useModelProviders` | graph declaration + live source | Dialogue, automation, Subagent, Repo Wiki         | 2     | Share candidate sources without changes to UI                   |

### Graph Drift Candidates

| Candidate                   | Live-code evidence                                                                 | Missing/stale graph relation                      | Proposed follow-up |
| --------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------ |
| model capability code seeds | K3 default policy, catalog source, workspace overlay is the current source of fact | `capability.model-capabilities` Lack of precision | This supplement    |

### Graph Delta

| Status    | Node/edge                                  | Semantic reason                                                            | Evidence                                                  | Action              |
| --------- | ------------------------------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------- |
| confirmed | `capability.model-capabilities` code seeds | Let the next model name/capability scan directly to the source of the fact | Current achievement and decision-making with current user | Updatefeature graph |

### Unresolved Questions

None. Users have identified three final optional model names and competency relationships.

## Case planning

### Boundary Decisions

| Boundary               | Decision                      | Includes                                                           | Excludes / prunes                       | Source                   |
| ---------------------- | ----------------------------- | ------------------------------------------------------------------ | --------------------------------------- | ------------------------ |
| Final model collection | `kimi-k3`,`k3`,`k3-256k`      | catalog, snapshot, default policy, dynamic overlay, tool transform | `kimi-k3-256k`                          | User decisions           |
| UI Behaviour           | Only as the candidate changes | Access to all duplicate model lists                                | UI Component, Interactive, i18n Changes | Existing capacity driven |
| delivery               | Keep your existing borders.   | desktop continuous, web remote shared-host registry                | New realtime/session Status             | Structural constraints   |

### Accepted Cases

| Case ID     | Setup                                 | Action                                | Assertions                                                 | Evidence layers      | E2E status |
| ----------- | ------------------------------------- | ------------------------------------- | ---------------------------------------------------------- | -------------------- | ---------- |
| K3-NAME-001 | Load China LLM catalog                | Find K3 Models                        | There's only three finals. id, the power is right.         | service unit         | not-needed |
| K3-NAME-002 | Close models.dev, only default policy | Query three final id with old 256K id | Three final id correct, old id missed                      | adapter unit         | not-needed |
| K3-NAME-003 | Loading bundled models.dev snapshot   | Query Moonshot Model                  | Three final ids exist, old ids do not exist                | adapter integration  | not-needed |
| K3-NAME-004 | Dynamic provider missing K3 metadata  | upsert `k3` / `k3-256k`               | Press Transport to synthesize 3                            | protocol integration | not-needed |
| K3-NAME-005 | K3 tool control contains local `$ref` | Split Projection `k3` / `k3-256k`     | `$ref` Raise to `$defs` No change in the original contract | adapter wire unit    | not-needed |

No addition this time E2E: Model selection submission, session status and realtime/replayable The semantics have not changed; Directory, default policy, protocol overlay and wire transport are directly covered by the tiered unit/integrator test.
