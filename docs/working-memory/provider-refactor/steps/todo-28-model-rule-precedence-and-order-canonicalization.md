# Todo 28: Model Rule Priority and Provider/Model order specification

> State: Finished
>
> The date of the event is 2026-08-27
>
> Source: Reverse review after completion of the Todo 21 / 23
>
> The following is the list of the most commonly used names for the name of the country: [`Todo 21`](./todo-21-pixcode-builtin-config-ownership-and-model-activation-order.md) [`Todo 23`](./todo-23-provider-refactor-decision-gap-closure.md) [`Bugfix 02`](./bugfix-02-provider-reorder-drop-flicker.md)

## 1. Task positioning

Todo 21 has established Model Rule back-up coverage and Provider/Model three-part sequence, and the Todo 23 has completed the Host Preview and Atom save of the Model edit. After the review of the discovery, two mechanisms of implementation were not fully satisfied with the decision-making semantics:

1. Effective Model Rules are still directly spelled Personal Rule in the original array, and cannot guarantee that Personal Rule will always be backed up.
2. Provider/Model write side standardization places the request sequence in front of the default member, and adds missing members, which is inconsistent with the Built-in semantics in the previous three sections.

This Todo is a pre-designed bugfix, without redesigning the Rule, Overlay, Settings Preview or drag interactions.

## 2. The border with the nearest Todo

The border is fixed as follows:

- Todo 23 has completed the Host Preview: The Host will move the Personal Precise Rule in preview mode based on the real `providerId` read Effective Provider and will not build a second Preview interface; this Todo only retains the regression proof; `api.type/baseURL`
- Todo 25 has completed the ZAPI product entry point withdrawal and is not included in Todo;
- Todo 26 only changes the Access Type/Mode of the WIS spectrum, without changing the priority or order member semantics of the Model Rule;
- Todo 27 handles Model Overlay visuals, success feedback, Team state and Runtime Headers without modifying the Todo's field algorithm.
- Bugfix 02 only drag management loose between the short-term optimism projections to Host View confirm; Todo only modifies the authoritative order of the final write Personal Config, not creating a second UI Pending state.

## 3. Model Rule Priorities

The only combined order of Effective Model Rules is fixed as:

```text
PixCode Built-in RulesFull reservation Built-in Internal order
                       +
Personal Match RulesKeeping Personal Match Internal order
                       +
Personal provider-model RulesKeeping Personal Exactly Rule Internal order
```

This sequence is used simultaneously for:

- Registry/Resolver generates Effective Model Config;
- Settings New model preview;
- Settings Personal Model Draft Preview;
- Connectiontest, ModelFactory and other indirectly consuming links to Effective Model Config.

The general, API, Provider and Endpoint characteristics in the built-in are still determined by the author's order of the built-in file. Do not prioritize by rewriting physical sequences in Personal JSON; a definitive grouping should be done within the boundaries of the domains of the Effective Rule array.

## 4. Provider/Model is the only algorithm in the three-step sequence

For an arbitrary set of Built-in and Personal members, the result is fixed as:

```text
Not found requestedOrder In the middle Built-in Members
                       +
requestedOrder Members still active in the
                       +
Not found requestedOrder In the middle Personal Members
```

The following are the following:

- Built-in wins when Built-in is shared with Personal and ID, with only one member;
- Repeat IDs in the member array and requested order are reserved only for the first time;
- The first is the stale ID.
- The result is the complete order of all current active members;
- `modelOrder` and `providerOrder` are sorted only, do not create members, do not enable members, do not change source attribution.

For example:

```text
Built-in = [A, B]
Personal = [P, Q]
Requested = [P, B, stale, P]

Canonical = [A, P, B, Q]
```

The provider's algorithm only works on the sorted `standard-builtin/standard-personal` segment; the PixCode/account provider Family Provider keeps the previous segment fixed and does not write Personal `providerOrder`. Model without additional fixed sections.

Read Resolver and write Config Service must duplicate the same Provider domain pure function or share the same set of test vectors, and must not continue to maintain two similarly appearing but omitting different algorithms for member locations.

## 5. Write boundaries

The above specification must cover all Personal Config operations that change the membership or order:

- Added Built-in Provider Personal Overlay;
- create Personal-only Provider;
- Provider redirects and deletes;
- Save Provider standardizes the history/handwriting member in order;
- Add, rename, delete and rearrange Personal Models;
- Model Draft membership/order update in atomic save.

After any write is completed, the physical `providerOrder/modelOrder` should be a complete, weighted, and stale-free specification result. The read side retains error-containing standardization to handle user handwriting or exception middle mode; migration or dual-read is not built for unreleased branches.

## 6. Principles of implementation

- The first failed-test to prove the Personal Match/Exact priority and three-point write differences, then modify the production code;
- Prioritize delete replication algorithms, and no longer add Resolver-only and ConfigService-only helpers;
- Not to create Rule Registry, Order DTO, conflict objects, shadow Config or Renderer ranking authority;
- The rules of the game are not to be changed by the internal order of the Personal Match Rule, nor by the internal order of the exact Rule.
- The model does not change the Model `enabled`, Provider visibility, executable/selectable, Active Model freeze or ModelSelection semantics.
- It does not affect the local/remote host authority boundaries, and does not touch desktop continuous or mobile replayable links.

## 7. Test plan

### 7.1 Rule Priorities

- Personal Precision Rule is still valid before and after Match when it is in the physical array before Match Rule;
- The personal match keeps the original internal coverage order;
- The Personal Precision Rule maintains the original internal coverage order.
- Built-in Rule arrays are kept in complete order, and Personal is only covered after Built-in;
- Registry analysis, new model preview and personal draft preview have the same input.

### 7.2 Orderly standardization

- Unordered Built-in before the requested order and unordered Personal after the order is placed;
- The requested order's stale/duplicate ID is deleted;
- Built-in/Personal and ID only retain Built-in locations;
- Provider and Model use the same set of semantics;
- The complete specification sequence persistence after adding, renaming, deleting, drag and save Model Draft;
- When saveexception occurs, the UI Pending of Bugfix 02 will roll back, without being compromised by the Todo domain algorithm.

### 7.3 Authority regression

- `baseURLMatch` continues to hit correctly in the Host Preview;
- The API is incomplete Provider returns the actual validation issue, Renderer does not guess `anthropic-messages`;
- Preview does not change Personal Config, order or Registry revision.

## 8. Finished the standard

- Effective Rules are followed in all areas of `Built-in + Personal Match + Personal provider-model`;
- Resolver and Config Service are no longer two semantics distinct order helpers;
- All order write boundaries generate a complete, de-weighted, stale-free specification order;
- The boundaries of the Host Preview that have been completed by Todo 23 remain unchanged;
- syncupdate `configuration.md`, the configuration system overview with the relevant Feature Graph, no longer declares that the write standardization is complete and the code still uses another set of algorithms;
- Provider-directed monometry, `pnpm typecheck`, `pnpm lint`, modified file format check and `git diff --check` approval;
- After completion, submit the Conventional Commitment.

## 9. Implementing the result

- `ModelConfigRules.composeEffective()` becomes the only Effective Rule combination boundary between Resolver and two Settings Previews, with physical Personal JSON no longer changing the Match/Exact Priority;
- `resolveOwnedOrder()` simultaneously serves read Resolver with Provider/Model write standardized, deletewrite side requested-first replicate algorithm; Family Provider continue is located outside the fixed section;
- Adding Personal, Precise Rule, Physical Preset, Provider three-point write and Facade/Registry consistency regression test;
- `@pixcode/provider` 155 is a test, typecheck, lint and `git diff --check` is passed.
