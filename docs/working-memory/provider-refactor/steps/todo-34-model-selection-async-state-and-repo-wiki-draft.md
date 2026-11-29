# Todo 34: model selection asyncstate with Repo Wiki Draft

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> The following Desktop graphics E 2 E are not standardized by the Todo 78, and the Todo is no longer separately edited.

> state: implemented; core automation tested, and Repo Wiki Desktop WDIO is still running in macOS environment with current submissions
>
> The date of the event is 2026-08-28
>
> Source: Repo Wiki official package Realtime Failure with Model Selection Renderer border review
>
> The following is the list of the most commonly used names for the name of the country: [`Todo 13`](./todo-13-target-host-model-selection-authority.md) [`Todo 23`](./todo-23-provider-refactor-decision-gap-closure.md) [`Todo 32`](./todo-32-team-plan-settings-effective-provider-boundary.md)

## 1. Evidence of direct failure during operation

After the official MacBook Pro package opens Repo Wiki, Section Error Boundary displays:

```text
Modelselection is missing Provider:
```

The official package log at the same time shows that the target host is not missing the model:

- The `model-selection.getView` is completed as normal;
- Registry has released `account:pixcode-team-coding-plan / GLM-5.3-Flash`;
- Provider Runtime has reported the corresponding model is ready.

The real timeline is:

```text
Repo Wiki First time rendering
        |
        v
useModelSelectionView The first return null
        |
        v
null Projected into the void groupsThe default model is now ""
        |
        v
resolveRepoWikiThoughtLevelOption The analysis ""
        |
        v
parseModelPickerValue I'm going to throw it away.
        |
        v
Error Boundary Unloading Repo Wiki
        |
        `-- getView Successful and unable to update downloaded page
```

Repeat Click Section Retry may still repeat the same rendering sequence as the first time. So it's not a Registry, Account Team Plan or formal configuration model missing, but Renderer sending the normal async prefix state into the strict parsing boundary that only accepts the full Selection.

## 2: The larger design problem

### 2.1 `null` wiped the asynclifecycle

current `useModelSelectionServiceView()` / `useModelSelectionView()` returns `ModelSelectionView | null`, where `null` is simultaneously expressed as:

- The first reading;
- The target Remote Workspace is not yet connected;
- Service is missing or read is disabled;
- `getView()` has failed but only logged in.

These states have different UI, retry and submitsemantics and cannot continue to share a single null value. When switching to target host, return state must also bind the current Service/workspace target, to avoid the old Host View being briefly consumed by the new target before Effect cleaning; existing generation guard only prevents delay to Promise coverage, without returning the type to the owner of the current View.

In addition, current `useModelSelectionView(null)` does not express a targeted hash, but instead parses to the local altget and returns to the Base/Current Host. Therefore, the Workspace entry point cannot continue with a set of nullable parameters that imply the existence or non-existence of a target; the caller must first form a clear Workspace Target, go directly unavailable when no target is available, and cannot call the Workspace Service Resolution.

### 2.2 `null -> [] -> ""` Continuously manufacturing fake business facts

`buildRegistryModelSelectGroups()` current accepts nullable View and projects unloading into empty arrays. Repo Wiki has projected candidates to `modelValue`. The following two facts are not distinguishable:

```text
ModelSelectionView Not yet achieved
!=
ModelSelectionView The results of the providers It's really empty.
```

Loadingstate also avoided TypeScript check, eventually entering strict parser during the rendering period.

### 2.3 Repo Wiki Store saves control code instead of the domain Selection

Repo Wiki generated draftcurrentsave:

```ts
modelValue: string;
modelTouched: boolean;
thoughtLevel?: string;
thoughtLevelTouched: boolean;
```

`provider/model` strings are just control code for `ModelConfigSelect` and should not be a model for Repo Wiki Draft. The code is thus repeatedly parse in the display, reasoning projection and submission, and allows `""` to enter the product state. The Provider Refactor has already specified the `ModelSelection` unified reference for each independent model task; Repo Wiki should save the rare explicit Selection directly and only the formatting strings at the Select control boundary.

### 2.4 Renderer Repeats the Host Fallback

The same `ModelSelectionView` atoms in the target host already contain candidates and `preferredSelection`:

```text
Configured Default Still available for selection
        |
        +-- Yes, I did. --> preferredSelection = Configured Default
        `-- No, not at all. --> The first model to be seen and owned Registry Candidates
```

Configured Default must be current View, Provider cannot hide, Model must exist and explicit options must be valid. Fallback is only used as an initialization result of this entry point, not to write back the permanent Configured Default.

Repo Wiki current selects `modelGroups[0].items[0]` automatically when there is no match, forming a second set of Fallback Policy. Renderer should not duplicate the Host algorithm; especially when user explicit selection has failed, it cannot be silently switched to another Provider/Model.

### 2.5 Generate Access is not dependent on modelstate

Current `generateDisabled` only considers project, shared settings and task run state, and does not cover Model Selection loading, remote waiting, readfailure, ready-empty or explicit selection failure. The event processor is silently exiting the event after clicking, not having full interaction access.

### 2.6 Has a similar risk to the neighboring caller

| The Calling           | Current performance or risk                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| Repo Wiki             | The initial blank enters the strict parser, and the page crashes directly.                     |
| Subagent Settings     | Readfailure and unavailable may be permanently disguised as loading                            |
| Automation Settings   | Loading time decreases to empty menu; Base/Current Host falls when no target is specified      |
| Composer              | Loading term candidate is empty, but not broken, but cannot give the real reason               |
| Root loginentry point | Additional `view!== null` waiting for hydration, readfailure can't complete the start judgment |
| Provider Settings     | Both Snapshot/Service Hooks will permanently retain the first readfailure as loading.          |

The adjacent code also contains the old boundaries of reintroducing the durable model strings into strict parser. They need to be confirmed on a migration call, but not generalized due to this failure. All nullable data must be converted to a state machine: only read shows allow for the absence of additional model metadata, and really needs to specify the lifecycle state of the candidate read Owner, interaction access and submission boundaries.

## 3. The Principles of Decision

1. Registry, `IModelSelectionService` and strict `parseModelPickerValue()` are not the root cause of this failure; no free-flow parser can accept blank strings, and no placeholder provider/model can be constructed as a loading mode.
2. RPC `getView()` can continue to sync to return the full view; loading, unavailability, error and retry are the responsibility of the Renderer Service Adapter.
3. `ModelSelectionView.providers` is empty, expressing only the "read" and no candidate "loading" functions.
4. Model Selection candidates, `preferredSelection` and revision must be from the same View as the target host; Remote unconnection must not be returned to Local/Base Host.
5. `preferredSelection` is only involved in Effective Selection analysis of Draft, a new product with no explicit intent; it does not write Draft's explicit `modelSelection`, nor does it currently use Session Selection, Active Model, or recently used or mandatory recommendation model.
6. Renderer does not repeat Configured Default, Registry ordering or Fallback Policy.
7. Product Draft save `ModelSelection`, Select encoding strings exist only within the control boundary; Submission directly fixes the complete `ModelSelection`.
8. When the user explicitly disables Selection, keep the original intent, display unavailable and prohibit submit; do not silently switch to menu one. The `preferredSelection` was not intended to be inherited by the without any apparent intention.
9. Error Boundary only accepts non-expectedrendererror; loading, unavailable, ready-empty and readfailure must be a normal pagestate.
10. The Session/Active Model continue to be frozen; the Todo only changes the candidate read, Draft initial and prior to submission access, without changing the running model.
11. The first readfailure entered an error; the background refreshfailure after having received Ready View retains a previous success view and record warning. Current Service event only releasesuccess View, this round does not extend the RPC/Event protocol to show the backrest refresherror.

## 4. Targetstate links

### 4.1 Renderer Service State

The model selection lifecycle Hook returns the unification of the differential, rather than the nullable View. The specific naming can be unified when implemented, but semantics is fixed to:

```ts
type ModelSelectionState =
  | { status: "loading" }
  | { status: "ready"; view: ModelSelectionView }
  | {
      status: "unavailable";
      reason: "remote-waiting" | "missing-target";
    }
  | { status: "error"; error: Error };

interface ModelSelectionRead {
  state: ModelSelectionState;
  reload(): void;
}
```

```text
Clearly Host Service ----------------> Service State Hook

Clearly Workspace Target
        |
        +-- It doesn't exist. ----------------> unavailable/missing-target
        |
        `-- The existence
              |
              v
     Workspace Service Resolution
              |
              +-- remote-waiting --> unavailable/remote-waiting
              `-- Host Service ----> Service State Hook
                                           |
                                           v
                                  loading/error/ready(view)
```

To achieve the preservation of two specified entry points: the components that are already in the target `ServiceProvider` read directly by the Host Service; the products that need to be read across the Workspace read are first entered into the specified Workspace Target and then into the Workspace Service Resolution. Hook processes subscription pre-orders, initial read, target key, revision, monotony, delay to result discard, first error and reload; this Renderer lifecycle type does not enter the Provider Config, Registry or Protocol DTO.

After the Service/Target change, Hook must project loading immediately if the owner key of the discovery internal state does not match in the same rendering, instead of waiting for `useEffect` to clear the old View. The background refreshfailurecontinue retains the Last Known Good Ready View.

### 4.2 Ready-only project

`buildRegistryModelSelectGroups()` is changed to `ModelSelectionView` only. Candidate menus, access and submission calls must first be submitted to the `ModelSelectionState.status` branch; candidate projection helper is not allowed to fold non-ready state to `[]`. Read-only sheet components can receive the upstream-extracted Ready View option if only the selected Label/Metadata is missing, without the need to distribute the entire state machine.

### 4.3 Repo Wiki Draft

The model portion of the Repo Wiki generated settings is converted to field objects:

```ts
modelSelection?: ModelSelection;
```

- `undefined`: There is no Repo Wiki model coverage;
- Value: The user specifies the Provider, Model and options for this Wiki selection;
- Only when `preferredSelection` is first shown or Wiki Selection is available, the result is only parsed, and `modelSelection` is not rewritten; only after the user actually modifies the model or reasoning does he write explicit Selection;
- Remove reasoning options that are incompatible with the old model when the model changes;
- The reasoning changes directly update Selection's `options.reasoningLevel`;
- `ModelConfigSelect` render is formatted as a string, and selectionevent rewrites Selection after a border analysis.
- delete the simulated inheritance by combining the blank strings and `modelTouched` / `thoughtLevelTouched`, explicitly covering the parallel state of the complete Selection.

### 4.4 Repo Wiki Final model of the solution

Set up a purely parse entry point, inputtarget Host Ready View, Repo Wiki Draft and already existing Wiki record, output differentiation result:

```text
Repo Wiki Clearly Selection
        |
        +-- current View Effective in --> ready(explicit)
        `-- It has failed -----------> unavailableThe man is silently backing away.

No obvious Selection
        |
        v
There are Wiki Selection Current is still in effect
        |
        +-- Yes, I did. --> ready(existing)
        `-- No, not at all. --> Host preferredSelection
                         |
                         +-- The existence --> ready(preferred)
                         `-- It doesn't exist. -> ready-empty / no-model
```

In current view, validation tokens must be duplicated using the full semantics of existing `isSelectionInView()`, unified validation providers/model members, reasoning levels and max output tokens; and no rewrite in Repo Wiki can be used to judge only the existence of a weak validation of the provider/model.

Ready results should be accompanied by the final `ModelSelection`, control groups and corresponding reasoning option. Display with the same result as Generate, without parse or fallback.

### 4.5 Page behavior

| Model Selection state                  | Repo Wiki is a video game                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| loading                                | Displaymodelloadingstate, model control and Generate disable                         |
| remote-waiting                         | The display is waiting for the target Workspace connection, not accessing Local Host |
| error                                  | displayreadfailure with reload, not disguised as unmodel                             |
| Ready + Providers is empty             | displaycurrent is not available model, Generate disable                              |
| Ready + Clear selection is not working | Display disabled selection and fix entry point, Generate disable                     |
| Ready + Effective Selection            | The reasoning is displayed regularly and allows generate                             |

`generateDisabled` must contain the final Repo Wiki Model State; event processors still retain invariantassert, but do not return the UI access in a silent manner.

### 4.6 Is the entrance point of the neighboring entrance

When distinguishing the combined migration to other call parties, only the model candidate lifecycle that actually uses each entry point is interpolated, without changing their respective Draft and submitsemantics:

| entry point              | loading / unavailable                                                                                  | error                                                                                                         | ready                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Root starts the lockdown | Continue waiting for the first Model Selection View                                                    | End silent waiting, displayreadfailure and reload; no explanation for addiction without Provider's permission | Start checking by following the existing Provider availability rule                           |
| Composer                 | Keep current Draft/Session Selection, model control displayloading mode and no new selection submitted | Keep current Selection, model control displayreadfailure and reload                                           | Use Target Host View to show candidates without changing the Session/Active Model attribution |
| Automation               | The missing-target/remote-waiting display is in model control, not returning to Base Host              | Keeping the form Draft, model controls displayreadfailure and reload                                          | Only read candidates from the selected Workspace Host                                         |
| Subagent Settings        | Keeping the form Draft, model related control displayloading mode                                      | Keeping the form Draft, model related area displayreadfailure and reload                                      | Continue using Local Environment View                                                         |
| Provider Settings        | Panel Display Loading mode, not using `null` as an empty Provider list                                 | paneldisplayreadfailure and reload                                                                            | Provider Settings View of the Environment                                                     |

Root error must end current by waiting for the limitless control of the `hydrated` bull value only, but cannot fake the empty `ModelSelectionView` touch discovery with a non-available Provider Zinc branch. Provider Settings continue to use their own domain state, no longer using the `ModelSelectionState` type.

## 5. Scope of implementation

1. Break Model Selection read into two entry points for a specific Host Service and a specific Workspace Target, and add lifecycle state, owner key, first error, and reload;
2. migration Root,Composer,Repo Wiki,Automation and Subagent all call, without keeping nullable compatible Hook;
3. The Registry Model Groups projection is compressed into Ready-only inputs;
4. to change the modelfield of the Repo Wiki Generation Draft to `ModelSelection`;
5. The results are analyzed using a single Repo Wiki model to drive model tags, reasoning, disablestate and Submission.
6. delete the first fallback of the Repo Wiki Renderer menu, empty string model facts and repeat parse;
7. Intercept the first loading/error/reload state of `useProviderSettingsServiceView()` and the root-level Provider Settings Snapshot; both can be duplicated with the internal subscription mechanism but continue to expose their domain state without changing the Provider Settings/Account Overlay semantics;
8. When migrating, the client audits the remaining model strings parser in Subagent,Composer and Session Catalog: the control boundary can retain the string, the product Draft/Record does not new string fact; the historycompatible that is not relevant to this lifecycle does not extend the modification;
9. Rewrite the `docs/repo-wiki.md` model selection with the capability source section, delete deferred session/prewarm and service second selection, and unify the Generate Submission explicitly fixed `ModelSelection`;
10. Add Renderer asyncreadstate to model selection design and feature graph, delete Repo Wiki to directly read the drift description of the old Model Provider Service, and keep `preferredSelection`, Configured Default, App Recent, Session Selection and Active Model priorities and Owner unchanged.

The book Todo is unchanged:

- Provider Config Overlay order;
- Members of the Account Provider model or Access;
- Registry integrity/executed access;
- The physical storage and fallback algorithms of Configured Default;
- Repo Wiki modelrequest,Prompt,retry,timeout or generate content;
- The normal session selection, queue, restore and Active Model lifecycle.

## 6. Test plan

The first thing to do is write the failures test and then change the production to make it happen.

### 6.1 Hook with asyncstate

1. The first subscription is loading, and the `getView()` is ready when it's done.
2. `getView()` failure enters error, and after reload success enters ready;
3. Remote-waiting and missing-target are clearly unavailable and do not call Local Host;
4. Switch the same rendering of the Host without exposing the old Host View;
5. The old Host is late and the new Host cannot be covered by the Promise/event;
6. The same host's revision can only be moved forward in a single mode, and the event retains a new View before the first read is completed.
7. After the re-release of the latest update, the latest update is available.
8. Ready-empty is distinguishable from loading/error/unavailable.

### 6.2 Repo Wiki pure state and components

1. Model View delay returns the first rendering error, returning the display `preferredSelection`;
2. The explicit Repo Wiki Selection is valid when it is prioritized over existing Wiki and Host preferred;
3. When explicit Selection fails, keep the original intent and disable Generate, not back to the first one;
4. Wiki Selection is validly prioritized when there is no explicit Selection; if there is no explicit Selection, Host preferred is returned;
5. Host display no-model when no preferred and no candidate;
6. The reasoning option is only used to resolve the final Selection corresponding Ready View; the cut model removes the incompatible option.
7. Repo Wiki Store no longer saves the empty model string, and Submission carries the full `ModelSelection` directly;
8. loading, unavailable, error, ready-empty and ready, respectively display correct state and access buttons;
9. The retrybutton for normal error state calls for real reload; Section Error Boundary no longer accepts the expected state of the class.
10. First display preferred/existing Selection unwrite Draft; the new Host View can update Effective Selection when the user does not modify it;
11. The reasoning level or max output tokens of the explicit/existing Selection are not considered invalid when accepted by Current View and do not enter Submission.

### 6.3 Affected by entry point regression

1. Composer first loading and Host switching to the empty or in-service Draft/Session Selection already in existence;
2. Automation does not select the valid target when the Base Host is not read, and the target is ready to display the corresponding candidate;
3. Subagent distinguishes loading, unavailable from error, not permanently rotated;
4. The Root loginentry point only judges Provider availability in Ready View; the first time the readfailure ends, the wait is started, the reload is shown, and the Provider is not accessed without the Provider's log branch;
5. Remote Workspace disconnects/reconnects without leaking Local Provider;
6. The target service hook in Provider Settings distinguishes between the first loading/error/ready and the root-level snapshot, which can be reloaded after failure.
7. Desktop continuous and Web Remote replayable tasks/streams are unchanged.

For UI interactions, Desktop E 2 E must be added or updated: at least cover the delayed ModelSelection View, open Repo Wiki, Remote waiting and ready-empty, and not only with a single test test with the helper. Finally, the directed single-mode test, the corresponding E 2 E, `pnpm typecheck`, `pnpm lint`, modified file format check and `git diff --check`, was performed.

## 7. Finished the standard

- The model candidate read Owner, the interface access and the Submission boundary no longer expresses loading/error/unavailable as nullable View, empty candidate or empty string;
- Official projection helpers such as `buildRegistryModelSelectGroups` do not accept nullable View;
- Repo Wiki Domain Store does not save modelselection control strings or empty string sentries;
- Host preferred/existing Selection is only involved in Effective Selection, and users do not fall into the explicit Draft when not modified.
- Repo Wiki rendering period does not require strict Selection parser in non-ready state;
- Renderer does not perform the first fallback of the second Registry set;
- The obviously defective model or option will not be silently replaced, and Generate will only accept Ready `ModelSelection` with existing full Selection validation;
- Model Selection's target host, revision and errorstate are automated;
- The first readfailure in Provider Settings is no longer permanently disguised as loading.
- Repo Wiki documents, model selection design, and feature graph must be consistent with the `ModelSelection` protocol.
- All directed tests, interactions E 2 E, root typecheck and lint pass;
- After completion, submit the Conventional Commitment.

## 8. Implementation of the results and the phases of review

### 8.1 Renderer lifecycle

- `useModelSelectionServiceView()` is combined with the Workspace entry point to differentiate `loading / unavailable / error / ready` and provides a transparent `reload()`; switching the Service simultaneous render without exposing the old View.
- Subscription before first read, revision tuned; old host delayed until the result was generated, readfailure after Ready kept Last Known Good, and subsequent events can still be restored and updated.
- Workspace does not read Model Selection Service when it is missing a target or in remote-waiting, and does not return to Base/Local Host.
- `buildRegistryModelSelectGroups()` only accepts the full `ModelSelectionView`, and non-ready branches must be processed by the caller.

Phase review: Hook, owner, revision, reload, Last Known Good, missing-target and remote-waiting are both direct single-tested; no Protocol DTO, Registry copy or second model facts have been added.

### 8.2 Repo Wiki with adjacent entry point

- Repo Wiki Store only save the rare expressions `modelSelection?: ModelSelection`; the control strings are encoded/parsed only at the Select boundary.
- `resolveRepoWikiModelState()` Unified execute explicit > existing > Host preferred; explicit Selection or options Reserves the original intent and blocks Generate, not returning to menu one when it fails.
- The following pages are listed in the following sections: loading, remote waiting, target missing, error, ready-empty and invalid-explicit.
- Root, Composer, Automation, Subagent all migrate to the explicit lifecycle; Draft/Session Selection is available and not cleared due to non-ready state.
- The root snapshot in Provider Settings is similar to the target service hook, which distinguishes loading/error/ready, and supports first-time failure retry with Ready snapshot retention.

Reviewing phase: deleted Repo Wiki's empty string model facts, touched parallel state, fallback of menu one, repeat Submission parser and reasoning restore helper that is no longer in production. Desktop continuous, Web Remote replayable, Session Selection and Active Model lifecycle are not modified.

### 8.3 Documentation, Feature Graph and veriy

- `docs/repo-wiki.md` and Modelselection Design have been converted to target Host Ready View, structured Draft Selection and fixed submission times.
- Feature Graph new Renderer Model Selection Read with the Provider Settings Service node, and delete Repo Wiki/Composer/Automation/Subagent directly to the drift side of the old Model Provider Service.
- Repo Wiki E 2 E Add async Ready/Error Boundary to ensure regression and ready-empty access; Fix Hook automation without external SSH depending on remote waiting without Local fallback.

The following are the results:

- The following is a list of the most commonly used methods of automation.
- The following is the list of the most commonly used methods of measuring the number of roots: `pnpm typecheck`
- `pnpm --filter @pixcode/desktop typecheck:e2e`;
- Root `pnpm lint` (0 error; existing warehouse warning not within the scope of this Todo);
- Feature Graph YAML analysis, increase node/seed presence and `git diff --check`.

`pnpm test:unit` completes 12,683 by jumping through 25; an existing CUA socket close bid mode is a random failure under full-currency, isolating the run back of 22 / 22. Total currency also hit a Vitest worker heap limit; all affected tests of the Todo have been split and run through.

Desktop E 2 E is actually started and completed production build, but the current Linux executor is missing `xvfb-run`, Chrome withdraws before the create session; this is a display environment block, not a caseassertfailure. The detailed failureereport is located in the `.e2e-artifacts` generated by the current run, the case remains executable on CI/macOS with display environment.

### 8.4 2026-09-01 State test

- `useModelSelectionView`, Workspace target, Repo Wiki Model State and the fact source 4 are running a directed testfile, which is the 15 bar.
- The `pnpm --filter @pixcode/desktop typecheck:e2e` is approved;
- The current Linux executable has not yet installed `xvfb-run`, and the uncreate browser Session has not been marked as E 2 E;
- The current work copy of the MacBook Air is located in another submit, and the veriyresult is not forged using the old build instead of the current HEAD. The `repo-wiki-generation-settings.test.ts` and `repo-wiki-generation-produces-wiki.test.ts` are running after the synccurrents are submitted.
