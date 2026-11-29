# Todo 47: Provider connectiontestsave timing and result agreement cleanup

> State: Finished
>
> The date of the event is 2026-08-31
>
> The following is a list of the most commonly used methods of measuring the quality of the data:

## 1. The problem is

The Provider settings page activates the savecurrent Provider draft before connectiontest to avoid idle/blur automatic save and testconcurrency. The product is intended to be correct, but the current implementation uses the `savePersonalModelConfig` / `deletePersonalModelConfig` to rewrite the model Personal Rule:

```text
testconnection
   |
   +--> save Provider draft
   +--> Use Renderer Rewrite the models snapshot/delete Model Rule
   `--> refresh Worker Registry After Test official Model
```

The official modeledit has been used with the settings revision validation of the atom `savePersonalModelDraft`. The two old Model Config wrote interfaces around revision validation, possibly using an outdated Renderer snapshot to cover the newer Personal Rule, and forming a second set of modelsave protocols.

The connectiontestresult also maintains two layers of ineffective abstraction:

- Services maintains a second set of error classification based on HTTP state, error documentation and the `cause/data` nesting, but the UI only consumes errormessage;
- UI projected the single official Model test back to `ModelConnectivitySummary`, and retained the deleted multiple Endpoint `noEndpointResult` branches.

## 2. The border has been confirmed

### 2.1 Test is still active save

The first is that the drug is not a direct test. The Provider input box may still be in UI debounce and has not yet entered the Provider operation queue of the Service; waiting for an operation cannot cover this window.

The target timeline:

```text
current Provider inputdraft
          |
          v
cancel/Consumption is the same idle debounce
          |
          v
Recycling blur/idle The only Provider Draft Commit
          |
          v
Wait for it. Provider Savequeue is done
          |
          v
Worker Refresh officially Registry
          |
          v
by providerId/modelId Create and test officially Model
```

- Only save a new time when there is actually an unsubmitted Provider draft;
- Connectiontest cannot rewrite Model Config by itself;
- If the test is to be started in the future from modeleditdialog, the dialog must first complete its own atom `savePersonalModelDraft`, and cannot restore the old interface;
- Personal Config, Registry and the official Model continue are the only configuration and execution authority, not creating a dedicated Provider/Model test.

### 2.2: Old Model Config written interface completely out

delete the upper public entry points and relay of `savePersonalModelConfig` and `deletePersonalModelConfig`, including:

- `IProviderSettingsService`;
- `ProviderSettingsFacade`;
- `ProviderSettingsMutationTarget`;
- The public relay of Provider Runtime / Config Runtime;
- The user interface hook, connectiontest helper, mock and old interface test.

Modèledit is unified using `savePersonalModelDraft`. The extra deletion of the underlying exact Personal Rule is implemented only as an internal operation of the atom, and is no longer exposed to a second set of protocols that can be called arbitrarily by the UI/Services.

### 2.3 Connectionresult only retains the true message

The current UI has no errorcategory interaction, and the current delete Services rounds are `auth`, `model_not_found`, `rate_limit`, `network`, `server`, `unknown`, and HTTP status deep search. The result of the agreement is:

```ts
type ModelConnectivityResult = { success: true } | { success: false; error: { message: string } };
```

In the future, if the product needs to show different operations by type of error, it will have to replicate the structured error of the formal Model/Adapter, and not again in Provider Settings by string classification.

### 2.4 Delete old multiple endpoint UI projections

`ModelConnectivitySummary`, `resolveModelConnectivitySummary`, `noEndpointResult` and the corresponding old test are deleted. The components directly consume `ModelConnectivityResult`, as a success displaymodel, and failuredisplay formally execute the chain return errormessage.

### 2.5 Book Todo does not change request attribution header

`x-pixcode-session-type` is the source of model request for coding plan end-user consumption attributed to Header. All formal model requests continue to be sent using `main`, `subagent` or `other`; the provider connectiontest is an auxiliary call from the independent Agent/Subagent, and continue to send `other`. The Header is not part of the Provider Config and does not add Provider specifications to the Todo.

## 3. Implemented in order

1. Before completing the failures test, prove that the connectiontest will flush the Provider debounce of the Service queue that has not yet entered and wait for the save to complete the test;
2. Let idle, blur and connectiontest repeat a wait-and-see Provider Draft Commit;
3. Delete the Model Config save/delete branch in the deleteconnectiontest;
4. Completely delete old Model Config from the public UI, Services, Facade, Runtime and Config Service;
5. Simplify the `ModelConnectivityResult`, delete Services and repeat the error classification;
6. delete UI Summary and multiple Endpoint residues, directly rendering the official result;
7. cleanup expired comments, repeated input types, mock, test fixture and no reference export;
8. Update Provider Settings Design with Feature Graph, record the only save/test link.

## 4. Test

- UI single-test:idle untriggered clicktest, blur and testconcurrency, repeated click, savefailure, testfailure;
- Services: Provider operation serial, real error message transmission, no longer classified;
- Provider monometer: All modeledit has been revised-guarded `savePersonalModelDraft`, and the old interface mechanics are zero;
- Bootstrap/Core-oriented test: After Worker refresh, create an accurate formal Model, with minimum reasoning continue to take `values[0]`;
- Desktop E 2 E: Input Provider field does not lose focus immediately after test, confirmrequest uses the latest configuration and only produces one valid draft submission;
- `rg` / `dep:refs` proves the old interface, Sumary and `noEndpointResult` are zero residues;
- `pnpm typecheck`, `pnpm lint`, and related format checks with `git diff --check`.

## 5. Finished the standard

- A submit native language is shared with the normal Provider automatic save before testsave;
- The connectiontest does not use the Renderer modelsnapshotwrite Personal Model Rule;
- `savePersonalModelConfig`, `deletePersonalModelConfig`, `ModelConnectivitySummary`, `noEndpointResult` and the repeated error categories disappear from production code and public types;
- The official Registry/Model, Account dynamic credential, `x-pixcode-session-type` and minimum reasoning behaviour remain unchanged;
- Interaction, single-testing, type check and lint are all submitted through the Conventional Commit.

## 6. Implement results and verify

- Provider idle, blur, switch cleanup and connectiontest already share `commitPendingDraft`; test will wait for the same Provider draft submission to be completed and then call the official `providerId/modelId` Model testentry point.
- connectiontest no longer accepts Renderer Model Config, and no longer saves or deletes Personal Model Rule; the public entry point `savePersonalModelConfig` / `deletePersonalModelConfig` has been deleted from UI, Facade, Runtime and protocolrelay.
- The result contract has been reduced to a success or true errormessage; the `ModelConnectivitySummary`, `noEndpointResult` and settings page string error categories have been deleted.
- `x-pixcode-session-type` is not entered into Provider Config; formal requestcontinue is executed by a unified execution chain using `main`, `subagent`, `other` write,connectiontest using `other`.
- The UI, Services, Provider, CLI Adapter/Bootstrap/Core are routing and the Desktop E 2 E type check is passed. The desktop case `coding-plan-team-usage` has been built, but the current Linux environment lacks `xvfb-run`, Chrome has no displayession startup failure, so the operating mode E 2 E remains as an environment block, not remembered as a business assertfailure.
