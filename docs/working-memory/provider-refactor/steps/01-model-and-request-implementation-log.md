# M 1 Implementation of the record

> State: Finished-phase audit and gap correction
>
> The following is the list of the official languages of the Republic of Moldova. 2026-08-11
>
> The following is the list of countries that have been granted the status of a terrorist organisation: [`01-model-and-request.md`](./01-model-and-request.md)
>
> The target design: [`../design/model/model.md`](../design/model/model.md)
>
> Follow-up ruling: Guide/Instantaneous Loss has been determined to be effective in the current Loop, see [`../design/interaction/interaction.md`](../design/interaction/interaction.md). The official status of the implementation of the then pending state is preserved.

This article mainly records the implementation of decisions that go beyond the original plan, but are made autonomously in order to continue the progress. The start baseline, veriyresult and progress lists are retained as the implementation evidence for the time of the M 1; the implementation log for the subsequent phase is no longer a regular record submission and regular command output.

Implementation log does not modify existing designs; discoveries conflict is design-by-stage and the conflict is handed over to the review or subsequent design discussion stage.

## Continuous implementation after the audit is completed

After the 2026-08-12 has completed the phase-by-phase condition re-audit, the confirmmmodel calling entry points have been closed, but the following semantics are not yet closed:

- Microcompact and Reactive Compact are not the complete successors to the current Agent Loop Model.
- Child Agent with an undetected selection model can still be selected from the variable Session default value.
- Context Usage,Compact persistence and some Sidecar Usage may still record the ModelRef before the recordrequest, rather than the actual Model.
- `workspace/generateText` createtarget Model is still mixed with the model properties of current Runtime.
- Repo Wiki migration requires reconfirmerror boundaries: the source code writing log or persistence task cannot be reflected by the Provider, as long as the open error classification is maintained.

These issues have been implemented by `01-model-and-request.md` with the direct decision to implement the constraints, which are implemented in this round continuue, not new stages design.

The Guide/Reflections immediately ask whether to replace Model in the current Loop is still a phase documentation that ensures that the remaining decision is made. The current implementation of the fixed Loop Model is different from the old Step-by-Step read behavior; this round will not be done by fixing other lifecycle problems by selection guide semantics, only keeping the status quo and continuerecording the differences here.

Property validation has been implemented in phases of design before request. The validation failure is not a unified decision on whether to use an error, degradation or record-only observable event; this round only supplements inheritance and attribution, not extending this policy.

## Starting the baseline

Before implementation, the `origin/staging` was merged into `provider-refactor`, merges submitted as `07e4ba350f`. The merger is not a conflict. `38d37ca50a`

As the audit was completed, `origin/staging` continued to progress to `d8cf5a49a7`. The current branch completed the merge again, and the workspace modification restore the original version of Git autostash; the new Core token estimate repaired the Model call boundary of M 1 without any design conflicts.

The latest staging deletes some request shapes and tools to access auxiliary logic, and simplifies some model calling tests. The main chain retains the following facts:

```text
Business Calling
    -> ModelTextRequestCarrying model / providerOptions / Transmission control
    -> AiSdkModelAdapter
    -> The request is variable from Registry resolve ModelRef
    -> Provider SDK
```

The target of the M 1 therefore does not need to be adjusted. The implementation of the new boundary is to avoid reintroducing the deleted old auxiliary abstract and to establish a new boundary directly with the final `Model`/`ModelRequest` contract.

## Self-determination in implementation

### 1. Existing Adapter as the executive kernel of the first version of the Model

M 1 does not rewrite the Provider SDK, stream restore, header refresh and error. The first version of the Model was packaged in the Adapter packaging with the existing `AiSdkModelAdapter`, and business callers only accessed the new Model interface. The old `ModelTextRequest` was temporarily a compatible input within the Adapter and was phased out of the business lineup with the M 1 call party migration.

### 2. Model create fixed normal Registry Results

Typical Model analyzes Provider, model, capability and connection information while creating. After Agent Loop has acquired the Model, the next step is to not reset the model identity or the normal API Key from the variable Registry. Configuration changes only affect the later model created.

Existing dynamic Header links like Start Plan still allow the Adapter to perform updaterequest-level authentication materials after explicitly refreshing the Header. This exception shall not change the `providerId`, `modelId`, Properties and Options of the Model.

### 3. Transmission control remains in the Model implemented internally

`statusSink`, Trace, Stream Restore,idle timeout,Provider stream boundary and Header refresh are not publicly accessible to `ModelRequest` when running. The first version of the implementation of the internal execution context that was injected through the create Model assumed these capabilities. Business calls cannot be requested individually to free-in-pack the transmission parameters.

### 4. ModelResult and ModelEvent first received semantics, then cleanup the old name

M 1.1 is based on the migration of the `ModelTextResult` and `ModelStreamEvent` fields that have been consolidated with the current, defining the final public name and removing the uncontrolled inputs on the business side. The original Provider SDK type is still isolated from the Adapter. After completing the call party migration, delete only the aliases and request types of the old `ModelPort` service.

### 5. Properties are formed from existing capability and connection judgments

`contextWindow`, images, PDF, Tool Call and Structured Output are used to duplicate existing `ModelCapability` facts; Native Web Search and Mid-conversation System are used to duplicate current judgment logic when creating Model. Core then reads Model Properties only, and no longer reads the Provider type, URL or model name.

### 6. Repo Wiki is a Unified Model, without retaining an independent Provider client

Repo Wiki access is based on actual reliance on current services and core. Whether it is to ultimately achieve Model capability through existing workspace protocols or to implement Model with a replayed lower level, it must use the same `ModelRequest` semantics at the end of M 1, no longer automatically parsing API Key, Endpoint and protocolrequest.

The actual implementation is along the existing process boundaries: Services creates and executes CLI within the CLI through `workspace/generateText` request. Repo Wiki has deleted the client that previously handled the API Key, Endpoint, OpenAI/Anthropic request, Tool loop and Usage itself. To maintain cancellation semantics, the workspace request adds the operation id; AbortSignal on the Host will simultaneously terminate the local wait and notify the CLI of the interruption of the corresponding model task.

### 7. In-context calls are made using AsyncLocalStorage

Trace, status sink, stream recovery, header refresh and other transmission controls are not publicly available in `ModelRequest`. The Core calls the border write invocation context in the model, and the adapter reads the same async chain. Stream calls to add additional packages to the AsyncIterator's `next`, `return` and `throw`, to avoid loss of context when creating iterators and actually consuming them.

### 8. The closure of the auxiliary task is the reasoning behind the model's intention to be constructed.

Title,Git Commit Message and Memory Selector have been used to directly transcribe Anthropic,OpenAI and OpenAI-compatible parameters in business code. M 1 will combine the call sides with the compatible factory inputs of `reasoningMode: "disabled"`. The official Bootstrap factory handed the intention to the Adapter conversion; the old Provider dialect logic was retained in the only compatible Model Factory, for use in the old test and migration calls for the direct construction of the Core.

This does not change the new publicly available Reasoning level, nor does it change the existing user-selectable level. The full Reasoning configuration model remains in the Provider/Registry phase as per the existing special investigations.

### 9. Properties are formed when Model create

The old Provider type, URL and model name judgments for Native Web Search and Mid-conversation System have been moved to Model createpath. The main Agent, Compact, Project Memory and model toolread Model Properties. The non-executing preview of the tooldirectory can still be used to make an old connection judgment without the Model; the path does not initiate the model request, such as the Registry/Descriptor of the M 2 becomes deleted after a formal view of the source.

### 10. The old ModelPort is the only compatible entry point left.

The production call is either `Model.generateText()` or `Model.streamText()`. Direct calls to the old `modelAdapter.generateText/streamText` in the Core are available only in the `runtime-model.ts` compatible factory, for testing and old embedded calls to the `AgentRuntime` that have not yet been installed via Bootstrap, and for direct construction of the. In the second step, the Model source can be replaced and the entry point can be deleted entirely.

### 11. Agent Loop,Compact and Child Agent are shared

The normal Agent Loop creates Model at the beginning, and the subsequent Step, automatic Compact, Microcompact, reactive Compact and Child Agent, which does not explicitly select the model, run along the object. Child Agent creates its own Model when selection models are explicitly displayed. The session defaultmodel,Config or Registry changes during the running of the Loop, and will not rewrite the normal Model that has already been referenced; dynamic Header Providers such as the Start Plan will still validate the materials as per the requested pre-refresh link update, but cannot change the Model identity.

### 12. Run history and Usage with actual Model attribution

Assistant message, Compact record, Tool persistence diagnosis, Context Usage, Usage Fact and Trace are read as `defaultModelRef` after the request is completed. Both paths receive the actual Model that initiates the request or the ModelRef that forms from it. Title and close reasoning independent tasks form `reasoningLevel: "disabled"`'s Model, Usage and therefore record the actual execution option, rather than the old reasoning level of the Session.

### 13. Output budget by call side selection, Model strict validation

Reverse discovery initially realized the minimum budget projection of Provider fixed thinking as `maxOutputTokens.min` and provided a public clamp to help callers quietly adjust requests. This allowed the Provider dialect to leak into the General Model contract, and allowed the General Entry Point such as `workspace/generateText` to change the call party input.

Public Option corrected only for declaration default and maximum values. `maxOutputTokens` represents reasoning with the total hard limit generated by the final answer shared; the model only accepts positive integers that do not exceed the limit. The fixed budgets of Compact,Memory,WebFetch,WebSearch and ReadSessionContext are part of their respective taskpolicy, with the caller explicitly selecting the smaller values in the selection task budget and modellimit. `workspace/generateText` is no longer silently adjusting input, and the Model returns the error when it crosses the border.

The existing Adapter reasoning: mapping and wire request remain unchanged. Fixed thinking continue in the Adapter limits the level budget to `maxOutputTokens - 1`, without exposing the associated constraints to public Option Spec. The `3/4` allocation policy for native effort/adaptive migration and fixed-budget is left to the subsequent Adapter theme.

### 14. Repo Wiki maintains the boundaries of secure error

Repo Wiki has used Model within CLI through `workspace/generateText`. The original exception returned by the provider may contain a request form, and Repo Wiki will also assign the cause of the failure persistence to the task, so the Services border only retains the secure public HTTP state, and the rest of the error form is consolidated into general failure information. Abort and the Deadline errorcontinue of Repo Wiki itself retain the original control over semantics.

### 15. Compatible Oldest Model Adapter is inserted

The official production Adapter was provided by `createModel()` and `resolveConnection()`, with Bootstrap using the official Model Factory. Some unit tests and old embedded calls only injected the minimum `generateText/streamText` Adapter; Bootstrap uninstalled these objects in the formal factory, bringing them together into the only compatible factory in the Core. The branch does not new the second production call chain.

### 16. Repo Wiki's restore interruptions are part of the business policy

After Repo Wiki moved to `workspace/generateText`, Unified Model was able to generate structured `finishReason` and Usage, but the first version of the workspace protocol returned only text and model status. The old Wiki client delete the `finish_reason=max_tokens`-dependent cut-upgraderetry, which may have been lost: the directory may have had a half-cut JSON failure, and the page may have had a half-cut Markdown as a success result.

The result of the work space repaired is transmitted to `finishReason` and Usage. Repo Wiki has included `length`, `max_tokens` and `max_output_tokens` as intercept errors in its call boundaries, and has increased the request budget by the existing Catalog/Page retrypolicy: Catalog from 16384 to 32768, Page from 8192 to 16384. The maximum number of times an upgrade occurs, excluding the normal retry times of user configuration, and the final request is still validated by the `maxOutputTokens` limitvalidation of the Model by model.

This policycontinue is on Repo Wiki. Model returns only the actual call result and validation request, does not perceive the budget upgrade of the Wiki, nor does it restore the Wiki's existing Provider,Endpoint or protocolclient.

`finishReason` remains optional in the workspace wire schema, so that other calls that do not depend on termination causes can still read the old app-server response. Repo Wiki is not secure compatible with the missing field result: Half-cut Markdown is still structurally valid, and Services cannot restore the integrity from the original text. So when the Wiki encounters an old response, it specifies a failure and tells the user to update or restart PixCode, does not perform tool degradation or normal retry, nor does it save the current Catalog/Page.

## Conclusions of the review after implementation

- The first version of the Property conflict returned to `InvalidModelRequest`, with no OTEL invariant added; the product downgrade policy remains to be followed as Property determines.
- AsyncLocalStorage is used in the context of calls and covers the consumer boundaries of Promise and AsyncIterable.
- Dynamic Header Provider can be used to retry the Adapter before refresh the certified materials; the model status after refresh must be consistent with the current Model.
- Repo Wiki accessed the existing Host -> CLI workspace protocol, and the layered problem did not spread to the public Model interface.
- The old `ModelPort` and `ModelTextRequest` remained the subject of internal factory migration of the Adapter/compatible; business calls have ceased to construct them.
- Repo Wiki/OpenAI/Anthropic Direct Modelclient; scripts, testtools and history documents are not included in the production call.
- Embedded Search still judges branches through the old Connection information, but it does not itself issue model requests, and has been recorded as a subsequent Provider/Capability cleanup item, without blocking M 1.
- Guide/Stream immediately becomes a Loop Unified: Successful entering the current Loop while switching the Model Selection and Model using the next Step of the Loop. Normal Submission still fixed its own Model at the start of the new Loop.

### 17. Video input to the Unified Model Property

The design documentation has already defined `supportsVideo` as Model Property, but the executable contract for M 1 initially only implemented images and PDFs. M 2 preparation discovering and filling the gap when accessing Registry Model Factory:

- The `ModelProperties` clearly carries the `supportsVideo`;
- Model in the Provider before calling the validation video fileinput;
- Core's media projection removes the original video data when the model explicitly does not support the video and retains traceable text positioning;
- The old Factory has not yet provided the field, while the new Registry create Model must be provided from the full Model Config explicitly. `false`

The modification complements the existing Model Agreement without changing the sub-layer of the Provider Config, Registry or Adapter.

## Verifyrecord

The following are the results:

- The root workspace `pnpm typecheck`.
- The PixCode CLI contains Contracts, Adapters, Core, Bootstrap, CLI, and other types of packages. 23
- Root workspace `pnpm lint` (0 error; existing warning remains unchanged)
- merge final staging before the root workspace full-size unit test: 1148 file, 9831 item passed, 8 item skipped.
- The adapter is a full-size test: 75 file, 1159 pass, 3 jump.
- The M 1 Core focus test is Model lifecycle, Compact, Memory, WebFetch, WebSearch, ReadSession Context and so on.
- Services focus test: Git Commit Message, Repo Wiki, and the PixCode Protocol Client.
- Bootstrap workspace model generation and cancelprotocoltest
- The following is a list of the current and current Contracts that have been corrected: 28 202
- The Adapter has been tested for the full amount of the error: 77 file, 1191 item, 3 item, item.
- The Services focus test after this round of gaps were fixed: 5 file, 82 item passed.
- The root workspace `pnpm typecheck` and `pnpm lint`;lint for 0 error, 35 has a warning.

Finally, after merging `d8cf5a49a7`, run the root workspace full-unit test again: 1171 file, 9989 item passed, 4 item failed, 8 item skipped. The failure is all from the newly added Settings source text assert; the current branch with `origin/staging` is no different in the relevant implementation and testfile. The provider/core related 155 post-merge regression test was passed.

The final root workspace full-size unit test after the audit was completed was 1170 file pass, 4 file fail, 1 file skip, 9989 pass, 5 fail, 8 skip. The four Settings source text assert and one Web Remote overlapping sequence test are in unmodified files, where Settings failure can be confirmed directly on the staging code, and Web Remote is the independent sequence failure in this full run. Bootstrap's full-volume test of steering, resume title, marketplace, v 4 boundary and telemetry mock failure has also been checked on staging or unmodified files, and is not part of the Provider migrationregression.

Several existing failures in the Core CLI full-volume tests have been replicated in the unmodified staging workspace, including the old steering test and the lack of local external screening tools; these failures were not introduced by this migration. CLI's full-size lint still hits the existing max-lines baseline of the warehouse, and modifies the file separately to 0 error.

## Progress

- [x] merge the latest staging and checkmodel calls for changes.
- [x] M 1.1: public type, compatible model wrapper, unit test.
- [x] M 1.2: main agent loop, automatic compact, use, trace.
- [x] M1.3: Child Agent, Title, Goal verifier, Project Memory.
- [x] M1.4: Git, workspace generateText, WebFetch, WebSearch.
- [x] M1.5: Repo Wiki.
- [x] M 1.6: delete old read on the business side, complete executable access; the warehouse already has a separate baseline failure record.
