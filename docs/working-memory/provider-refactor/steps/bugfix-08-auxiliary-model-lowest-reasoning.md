# Bugfix 08: Assisted model calls unified using minimum Reasoning level

> State: Finished
>
> The date of the event is 2026-08-28
>
> GLM-5.3 Flash does not have a public Reasoning level when generating a title

## 1. The problem is

Session titles, Goal titles, Git Commit Message, Memory Recall Selector and Provider connectiontest are all short, low-cost auxiliary model calls. These entry point currents do not share the low-cost Reasoning ⁇ semantics, but instead search for `disabled`, `off`, `nothink` or `none` Mapping respectively. `reasoningMode: "disabled"`

This will lead to two issues:

- The model of the closed reasoning, but publicly available `low / high / max` (e.g. GLM-5.3) does not end up with any reasoning mapping, and the title request is inconsistent with the model's public capability;
- The business code is expressed as minimum cost cap, but the implementation is expressed as mandatory closure cap, and relies on the Provider-specific level name guess.

## 2. The correct semantics

The `values` of Reasoning Enum is an ordered list, ranked by reasoning intensity from low to high:

```text
reasoningLevel.values[0]             The lowest public level
reasoningLevel.values[1..n]          Gradually improving
reasoningLevel.default               The default level of the normal request may not be the minimum
```

The minimum level of the pump is not equal to the pump-close pump:

- The minimum level is `off` when the model is publicly available to `off / low / high`;
- The minimum level is `low` when the model is only publicly available with `low / high / max`;
- The model does not synthesize, does not guess any level when there is no Reasoning Option Spec.

The common conversation, compact, subagent, repo wiki, etc. still use user explicit selection or `default`. This bugfix only changes the explicit declaration to assist the entry point of the low-cost request.

## 3. Unified execution chain

```text
Read the call Model.optionSpecs
                    |
                    v
          reasoningLevel.values[0]
                    |
                    v
      Model.bind / ModelRequest.reasoningLevel
                    |
                    v
          It's normal. reasoningMapping / Adapter
```

- The title is directly bound to the Create good Model by Git Commit Message `values[0]`;
- Memory Recall is directly fed into `reasoningLevel: values[0]` in Single Request;
- Provider connectiontest directly binds `values[0]` to the official Model, and continues to make requests through the same Registry, ModelFactory, runtime headers and Adapter links;
- delete the Hideclose Mapping scan for `reasoningMode: "disabled"` and its selection-assisted level;
- No Policy, Resolver, Factory Input or Request Option added; the adapter only consumes normal `reasoningLevel`;
- Active Model remains unchanged and a single Memory Recall request cannot modify its `options`.

## 4. Scope of influence

| entry point             | New behaviour                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Session Title           | Create a model with the minimum level of public reasoning                                                                                |
| Goal Title              | The same implementation as the Session Title                                                                                             |
| Git Commit Message      | Regardless of the session current level, Assist Model uses the minimum public level                                                      |
| Memory Recall Selector  | The minimum public level for a single request using the current Model, Active Model unchanged; total output budget inherits Active Model |
| Provider connectiontest | The official Model in the testcurrent Registry, and using the minimum public level; no level synthesis without Spec                      |

The model selection, session persistence, provider registry, account/personal overlay, or desktop/mobile restoresemantics are not changed.

## 5. Schema bound to the author of the configuration

- Provider Model Config Schema for the `reasoningLevel.values` marking of the brake from low to high brake according to the reasoning strength;
- TypeScript Contract,Provider Config Design,Model Contract and Built-in Author specification sync describes the sequence semantics;
- The existing Reasoning values in the Built-in Config are ranked from lowest to highest, while the `default` maintains the original value, so the normal request behavior remains the same.
- Schema only validation is not empty and `default` belongs to `values`. The configure releases the configuration release and the client does not re-establish the complex validation.

## 6. Test

First write the failures test and then do it:

- `values[0]` is taken directly with Reasoning Spec and not synthesized level without Spec.
- The session/goal title and Git Commit Message bind `values[0]` on the already created model without changing Selection;
- Memory Recall single request uses the lowest level, Active Model options remain unchanged;
- Provider connectiontest has a Reasoning Spec bind `values[0]` and no Spec bind;
- Provider connectiontestcontinue uses Provider-neutral user messages, and does not restore the Start Plan's special request body, Provider ID branch, or test special authentication;
- Memory Recall inherits the total output budget of the Active Model, without retaining the old assumption of 256 being fixed after the shutdown reasoning;
- The adapter sends the lowest level through ordinary reasoning mapping, and no longer scanhideclose the nickname;
- Built-in configuration review confirms Reasoning values in low to high ranking; client does not maintain another set of known levels or sequence validation;
- Core, Bootstrap, Adapters, Provider-oriented test and the root `typecheck`, `lint` are passed.

## 7. Finished the standard

- All known auxiliary model entry points have only one minimum level implementation;
- The new Reasoning Policy, Resolver, Factory Input or Request Option is not available.
- The output code does not exist in `reasoningMode`; the auxiliary levelselection does not call `resolveReasoningDisabledMappingKey`;
- GLM-5.3 /Flash auxiliary requests use `low` instead of without Reasoning parameters;
- Normal requestcontinue using explicit selection or `reasoningLevel.default`;
- The document, Schema, Built-in order and test provide a consistent explanation of the Reasoning values of the string.

## 8. Implemented with veriyrecord

- The implementation is to read `optionSpecs.reasoningLevel.values[0]` directly in the three common links, Git Commit Message and Memory Recall, in the Session/Goal Title only;
- delete `reasoningMode`, exclusive Model Request Options, Factory Input and internal Mapping selectionentry point, without new substitute abstract;
- GLM-5.3 /Flash integrity testconfirm open order as `low / high / max`; the normal default is still `max`, and the minimum file mapping is `low`;
- Contracts, Adapters, Bootstrap, Core, Provider Node are passed through the targeted test;
- The roots of the `typecheck`, the CLI affected package typecheck, the `lint` approved;
- The total single test pass: 1491 testfile passes, 1 is skipped, 12720 is skipped, 25 is skipped.
- The format check for the modified 26 file was passed with `git diff --check`; the full-service `fmt:check` was still blocked by the existing Electron example HTML grammar and `apps/pixcode-cli/tests/gb2312.js` read problems, which were not extended to repair the problem.
- Todo 42 further deleted the failed Git Commit Message, the false 256 Token, the corresponding special neglect branch of Core, and the closelevel name scan of Adapter Telemetry; without Reasoning Spec, Title,Git Commit and Recall were both directly tested.
- The 2026-08-30 review discovery provider connectiontest still lacks the minimum levelbinding; this bugfix incorporates it into the same direct `values[0]` rule. The 3012 wind control rejects that cannot be retrieved after the end of the Experience Plan event are not assumed to be converted into a Provider special case.
