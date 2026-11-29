# Provider and Model Automated Regression

Status: command-line executor implemented; see the end for the real verification scope.

## Core flow

Maintain one test Provider configuration, one test list, and a case set written per model property and option. At runtime, iterate the models in the list, auto-select applicable cases, and generate a report after execution.

```mermaid
flowchart LR
    A[Provider configuration] --> D[Read listed models and effective configuration]
    B[Test list] --> D
    D --> E[Select cases by property and option]
    C[Case library] --> E
    E --> F[Execute with three-level parallelism: Provider, model, case]
    F --> G[Test report]
```

## The three things to maintain

| Content                                       | What goes there                                                                                                             | When to modify                                                  |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `providers.json`: test Provider configuration | Vendor entry points, protocols, models and their properties and optionSpecs; reuses the existing Provider/model rule format | When adding vendors or models, or adjusting model configuration |
| `test-list.json`: test list                   | Providers and models to run this round; runs all applicable cases by default, or specified case numbers                     | When adjusting regression scope                                 |
| `src/cases.ts`: case library                  | Each case's number, applicability conditions, test inputs, execution steps, and pass conditions                             | When adding capabilities or supplementing test scenarios        |

The test list references only Providers and models, without repeating their properties and options. Actual Provider configuration lives locally or in a private container master; API Keys are not committed to Git. The repository maintains only keyless examples and test lists. Both production and test built-in configurations can source test Provider configuration; whichever source this round uses is noted in the report. Test-only configuration serves testing only and does not participate in product releases.

Test list illustration, with fields in the actual format:

```json
{
  "targets": [
    { "providerId": "test-provider-a", "modelIds": ["*"] },
    { "providerId": "test-provider-b", "modelIds": ["model-b"] }
  ],
  "caseIds": ["*"]
}
```

Meaning: test all of A's models and B's specified model, with each model auto-running all applicable cases. A list referencing a nonexistent Provider, model, or case errors directly.

## How cases match models

Case applicability conditions are written in the case implementations. The executor reads the final configuration resolved by the existing Resolver and does not implement another rule-merging logic.

| Case                                       | Selected or expanded by                                                    | What it checks                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| TEXT-001 Text conversation                 | `inputFormat.supportsText` and `outputFormat.supportsText`                 | Real-session short Q&A, streaming output, normal finish                                                          |
| IMAGE-001 Image                            | `inputFormat.supportsImage`                                                | Recognizes content in a fixed small image                                                                        |
| VIDEO-001 Video                            | `inputFormat.supportsVideo`                                                | Recognizes event order in a fixed short video                                                                    |
| AUDIO-001 Audio                            | `inputFormat.supportsAudio`                                                | Explicitly untested when the product attachment path provides no corresponding input; no hand-crafted file input |
| PDF-001 Document                           | `inputFormat.supportsPdf`                                                  | Answers questions in a fixed PDF                                                                                 |
| TOOL-001 Tool calling                      | `supportsToolCall`                                                         | Calls tools, validates parameters, returns results, continues answering; includes consecutive tool calls         |
| TOOL-002 Tool Schema                       | `supportsToolCall`, with expectations selected by `requiresMfjsToolSchema` | Executes once merged with TOOL-001, with the report noting the compatibility alias                               |
| JSON-001 Structured output                 | `supportsJsonSchemaOutput`                                                 | Return values satisfy the given JSON Schema                                                                      |
| WEB-001 Native search                      | `supportsNativeWebSearch`                                                  | The real WebSearch handler returns a summary; source counts are observed separately                              |
| SYSTEM-001 Mid-conversation system message | `supportsMidConversationSystem`                                            | After inserting a system message mid-conversation, it passes through correctly and takes effect                  |
| CONTEXT-001 Context                        | `contextWindow`                                                            | Reads a fixed long text within the declared range; reports the actual tested length                              |
| REASON-001 Reasoning tiers                 | Iterates `reasoningLevel.values`, using the corresponding `map`            | Per-tier request parameters are correct and calls succeed; tool history is verified separately by TOOL-001       |
| OUTPUT-001 Output limits                   | `maxOutputTokens.max/map`                                                  | Checks actual request parameters and output-finish behavior with a legal small budget                            |

For example, a model supporting images and tools with reasoning tiers `low / high` auto-runs text, image, and tool cases plus low and high tier tests; without audio support the audio case is skipped, marked "not applicable". New models added to configuration reuse these cases; new tiers auto-run once more, without writing tests per model.

This mechanism verifies Provider adaptation and default configuration; it does not evaluate models' general capability, arithmetic, writing style, or instruction following.

Each case defines "what counts as passing". HTTP 200 is not enough: the stream must finish normally and produce body text, tool names and parameters must be valid, and answering must continue after results return; the final answer need not equal a particular integer. The architecture question only observes tier parameters, thinking length, and duration, and does not fail on headings or content quality.

Images, documents, context, and system messages keep fixed-marker observation, allowing differences in explanatory text, casing, and whitespace. A missed marker is recorded as review (pending recheck), not directly judged an adaptation failure.

JSON-001 uses an explicit responseJsonSchema; structural conformance to the Schema is the protocol-capability verification requirement and is still strictly validated. Test materials are fixed and contain no private data. New properties or options add corresponding cases or explicit coverage notes, avoiding untested new fields.

## How to run a full round

One execution entry point completes these steps:

1. Read the Provider configuration and test list, checking references and configuration validity.
2. Iterate the listed models, selecting cases and expanding tiers by effective properties and options.
3. Execute under three-level parallelism caps; main conversations, attachments, and tool loops reuse PixCode sessions, and specialized capabilities call existing product handler functions.
4. Save each result. A failure continues to later items, with the report generated at the end.

Parallelism is set by the list, serial by default, with a timeout per item; tool loops follow the product runtime without a separate test round cap. Once a full round starts it runs the list to completion, and increased duration is not a reason to proactively cancel; only a user stop request or an execution fault that clearly cannot continue aborts it. Single-item timeouts, truncations, and call failures are recorded before continuing with remaining items. Complex questions may uniformly relax timeouts before the run, without extra budget for one tier only. Models missing Keys are marked untested while other models continue. High-consumption stress tests such as million-token context and maximum output do not run by default; ordinary case success does not prove capacity upper bounds were measured.

A full regression's scope is the test list. Reports state which models were actually tested, without presenting a partial list's results as the whole built-in catalog passing. Existing configuration and protocol unit tests remain; this mechanism focuses on organizing model-call regression.

Current real calls prioritize Providers with leading actual traffic, with concrete scope provided by maintainers; other entry points' lists are kept independently, and preparation does not equal tested. Each round defaults to 1 pass, recording static checks and real results per [verification priority](./validation.md#real-verification-priority).

## What the report looks like

JSON results are saved continuously during execution, with a Markdown summary retained at the end; a standalone script converts any complete snapshot into an offline HTML report. Each item records at least:

| Provider | Model   | Case       | option value | Result   | Duration | Notes                                 |
| -------- | ------- | ---------- | ------------ | -------- | -------- | ------------------------------------- |
| A        | model-a | REASON-001 | low          | Pass     | Measured | Request and result satisfy assertions |
| A        | model-a | REASON-001 | high         | Fail     | Measured | Concrete error and failing step       |
| A        | model-a | AUDIO-001  | —            | Skip     | —        | Model declares no audio capability    |
| B        | model-b | —          | —            | Untested | —        | Missing API Key                       |

The above is a format example, not executed results. Reports summarize pass, fail, skip, and untested counts, recording the configuration version, test list, and execution time. Failures attach necessary de-identified request parameters and errors; Keys and reasoning body text are not saved. Where the execution path is observable, first-response, body-text, and tool-step durations are attached to help locate slow calls.

## This round's implementation conventions

At runtime, `--providers <local-file>` must specify the Provider configuration and `--list <file>` the test list. Provider configuration references one built-in configuration file `builtinFile` and uses existing personal `providerRules` to configure test instances and Keys; model adjustments use existing personal `modelConfigRules`. Relative paths resolve against each configuration file's directory, without reading everyday user sessions or auto-discovering other Keys.

The focus case REASON-001 uses the fixed architecture design question `task-platform-v1`: a multi-tenant long-task platform giving a design under repeated delivery, Worker loss recovery, unknown external side-effect outcomes, cancellation races, and cross-region recovery constraints. It tests tier by tier, 1 run per tier by default, 1 pass only; routine regression does not pursue multi-round statistical precision. Repetitions increase only when repeated observation is explicitly needed.

Context and output budgets are fixed, changing only reasoningLevel. The example list sets a 600-second timeout per item without extra output-length limits; when a specialized probe does not set maxOutputTokens it uses each model's declared cap, and when explicitly set it takes the smaller of that and the model cap. Real sessions' output budgets are decided by the product context budgeter and cannot be overridden by the test list; reports retain actual request parameters. All tiers of one model use the same budget, while OUTPUT-001 separately uses at most 1024 tokens to check parameters and finish behavior; a model stopping on its own is not an adaptation failure, with the report noting "no truncation observed" without claiming the output capacity upper bound is proven. Reports retain single-run results; medians are summarized only for explicit repeated tests: vendor thinking token counts, visible thinking text Unicode character counts, time to first body text, and total duration; unprovided values are recorded as unknown, not zero-filled. Only thinking length is counted; thinking body text is not saved. Request-parameter mapping verification and length observation are reported separately; non-monotonic length growth is not directly a failure.

The architecture question auto-checks normal finish and non-empty answers without validating six-section headings or design quality; reports state "design quality pending human review". Reports save the question number, full question text, budget, timeout, and final design answer for rechecking; thinking body text is not saved.

First configure two independent instances, MiniMax API and Coding Plan. Real calls execute under three-level caps, retaining the product's original retries; 1 pass means cases execute once, not that product request recovery is disabled. Reports contain the current configuration fingerprint and actual scope without Keys; failures continue to later cases. Inapplicable cases are marked skipped, and missing Keys or materials untested. The executor is the sole owner of this round's state, with cancellation and timeouts passed through AbortSignal into actual model requests.

## Implementation and acceptance

The case library and executor live in `apps/pixcode-cli/tools/provider-regression/`. All cases in the table above are wired into the selection flow; audio is explicitly untested while the product has no corresponding attachment path; see the end for the real-call verification scope.

Acceptance focuses: different models auto-select the right cases; every public tier executes; new models need no copied cases; failures do not interrupt the full round; reports make failure reasons and untested content clear.

Executor local tests cover three-level parallelism caps and Provider overrides, cancellation vs timeout distinction, stopping requests on disk-write failure, partial-result recovery after the actual CLI is force-killed, output budgets, and offline HTML escaping. Browser verification covers desktop light and narrow-screen dark layouts, answer expansion, and no external requests. These verifications use simulated model responses or existing results and cannot substitute for new vendors' real-call verification.

Fee-budget scheduling, historical comparison, resumable runs, and automatic retesting are not in this implementation.

## Usage

The repository maintains `config/provider/regression/providers.example.json` and `test-list.json`. Copy the Provider example to a private directory, fill in each entry point's Key, and point `builtinFile` at the built-in JSON to test (a path relative to the Provider configuration file works). When an independently usable container master is needed, place that built-in JSON in the private directory too. Do not copy Key-filled files back into the repository.

OpenAI additionally maintains `providers.openai.example.json` and `test-list.openai.json` for later Luna/Terra verification, not actually called this round. The list carries `fixtures/color.png` and `fixtures/marker.pdf`, covering six reasoning tiers and the other six cases, 24 items total; missing Keys mean untested, and `--dry-run` only previews and cannot serve as real pass evidence. After copying the Provider file, fix the `builtinFile` path; the list and materials can keep using the repository's original paths. See the [Terra maintenance specification](./openai-terra.md) for preparation and capability basis.

Run from the repository root (replace paths with your own files):

```bash
pnpm provider:regression --providers /private/providers.json --list config/provider/regression/test-list.json --output /private/reports/run-001
```

Adding `--dry-run` only lists matching results and generates a preview report, sending no network requests. Paths resolve against the current command directory, with `builtinFile` resolved relative to the Provider configuration file. `--output` specifies the report root directory; when omitted it uses `reports/` in the Provider configuration's directory. Each run auto-creates a unique run-id subdirectory generating `report.json`, with `report.md` additionally saved on normal completion, without overwriting old results. A formal run with failures, pending reviews, or untested items exits 1; cancellation exits 130; configuration or save errors exit 2.

Lists support `repetitions` (repeats per reasoning tier, default 1), `maxOutputTokens` (optional; defaults to the model cap with no extra tester cap), and `timeoutMs` (default 120000 per item). Same-question comparisons enqueue in configured tier order, each with an independent context; under parallel execution completion order may differ, while reports still present in list order. Ordinary cases use the model's highest public tier, with tools running at most 3 rounds. Production and test configurations run separately with their own `builtinFile`, without mixing results.

Media cases read materials from the list's `fixtures.image/video/audio/pdf`, each filling `path`, `mediaType`, `prompt`, and `expected`; material paths are relative to the list file. A model supporting that medium without material is marked untested. `expected` is a short marker for human recheck; when missing it is recorded as review, not directly an adaptation failure; materials are at most 8 MiB (exactly at the cap is readable), with size checked asynchronously before reading and Base64 encoding. Over-limit materials record an explicit material error for that case without submitting a model request. Audio without a product attachment entry point is recorded untested. Native search reuses the product WebSearch handler.

## Parallel lists and result persistence

```json
{
  "concurrency": { "providers": 3, "models": 2, "cases": 3 },
  "targets": [
    {
      "providerId": "test-minimax-api",
      "modelIds": ["MiniMax-M3.1-Flash"],
      "concurrency": { "models": 1, "cases": 5 }
    },
    {
      "providerId": "test-minimax-coding-plan",
      "modelIds": ["MiniMax-M3.1-Flash"],
      "concurrency": { "cases": 1 }
    }
  ],
  "caseIds": ["TEXT-001", "TOOL-001", "REASON-001"],
  "repetitions": 1,
  "timeoutMs": 600000
}
```

The global providers value caps simultaneously active Providers; models caps simultaneously active models per Provider; cases caps simultaneously active test instances per Provider + Model. All three are positive integers, defaulting to 1. Each target may override models / cases field by field; one providerId may appear only once, with models merged into its modelIds. `["*"]` still selects all of that Provider's effective models and must not be mixed with concrete IDs.

Each REASON-001 tier and repetition is an independent instance. Request order inside tool cases is unchanged; different instances share no Adapter, context, usage, or AbortSignal timeout. A model slot releases after all of that model's instances finish, and likewise Provider slots. Each test instance establishes an independent sessionId through the existing ModelInvocationContext; all requests in one tool loop reuse it, and parallel instances do not share. Request attribution, vendor session Headers, and official-version request security validation remain the existing Adapter's responsibility, without hard-coded public session IDs in test configuration. After cancellation, no new requests start. Entry points rate-limit independently by providerId, and multiple protocol entry points sharing one Key may share vendor quotas, so concurrency should be planned in aggregate. Parallelism is a task-count cap, not a per-second rate guarantee.

The executor is the sole owner of this round's state. It first expands all instances, then saves the complete list for the first time, and only then may request vendors. Each item saves running before starting and its terminal state after finishing, then releases its slot; single-item failures do not affect other instances. Instance states are pending, running, passed, review, failed, skipped, untested, and cancelled. On cancellation, in-flight items are cancelled and unstarted items untested; timeouts are failed, recorded separately. A normally completed round's state is completed (not meaning all cases passed), normal cancellation is cancelled, and runtime infrastructure errors are error.

```mermaid
sequenceDiagram
  participant S as Sole scheduler
  participant F as Serial snapshot write queue
  participant M as Model requests
  S->>F: All plans pending, awaiting persistence
  S->>F: Instance running, awaiting persistence
  S->>M: Execute within parallelism caps
  M-->>S: Result or error
  S->>F: Save terminal state, then release slot
```

Snapshots de-identify all strings before writing, then queue asynchronous writes to a same-directory temp file, flushing file content before atomically replacing report.json. Immutable snapshots are captured at enqueue time so old writes cannot overwrite new state. Disk-write failure must stop scheduling and cancel in-flight requests; continuing to produce unsavable test results is not allowed. Normal signal cancellation waits for requests to end and writes to complete; after force-kill or crash, the most recent complete snapshot remains. Pending / running in snapshots display "incomplete (queued / executing)" without guessing whether the process is still alive or fabricating passes or failures; only explicit cancellation writes a cancelled state. Saved complete case results are guaranteed, not the last segment of in-flight streaming output; there is no per-token persistence and no automatic resume.

Parameters and usage count only inference requests carrying a model ID and messages / input; auxiliary requests such as prior authentication do not participate. Request bodies support the JSON strings, byte arrays, and Request copies the Adapter actually uses; observation must not consume the original request body.

JSON records schemaVersion, runId, startedAt / updatedAt / endedAt, whole-round state, configuration fingerprint, list fingerprint, revision, actual three-level parallelism settings, and each item's start/end times and result. Specialized calls record effective output budgets; sessions' budgets are computed dynamically by the product, with per-request parameters as actual values, without filling list budgets in as product budgets. Search records the tier and budget the handler used. Keys, thinking body text, and complete private Provider configurations are not saved. Each round's independent directory has permission 700 and result files 600 (permission semantics per platform support).

## Offline HTML reports

```bash
pnpm provider:regression:report --input /private/reports/run-id/report.json
```

The container master retains private Provider configuration, test lists, and materials. After creating a dedicated node, run the pnpm entry point above in the corresponding version's repository, building and using the same version's product modules. Historical standalone runners are no longer acceptance entry points, avoiding execution of old implementations; report-only conversion needs no credential loading or model calls.

By default report.html generates beside the JSON, with `--output /private/report.html` specifying the file. The generation script only reads JSON, without loading Provider configuration or sending network requests; snapshot reports can generate before tests finish. It is compatible with old complete result files, marking old files' missing parallelism settings, run states, and per-item budgets as unrecorded without inferring them as verified.

Pages group by Provider → Model, showing completion progress, per-state counts, each item's case number / tier / duration / finish reason / parameter verification, expandable final answers and errors, and same-question thinking token / character / time-to-first-body / total-duration comparisons. Failed or truncated samples are explicitly marked, with medians summarized only over successful samples. Complete questions, actual budgets, configuration versions, and parallelism settings are saved; parallel durations are this round's observations only, not strict performance benchmarks. All external text is escaped as plain text, and the HTML is self-contained with no remote resources, adapting to narrow screens and system light/dark themes.

## First real verification (historical counting question)

On 2026-10-26, using revision 38, verified `MiniMax-M3.1-Flash` at two entry points, MiniMax API and MiniMax Coding Plan. Each entry point ran TEXT-001, TOOL-001, and REASON-001's low / medium / high / xhigh / max 3 times each, 34 items total, all passing. Per-tier requests all sent the corresponding `output_config.effort`, with same-question comparisons keeping `max_tokens=4096`.

Neither entry point returned independent thinking token counts this time, recorded in reports as "not provided"; visible thinking character counts and durations were recorded, with length not strictly increasing by tier. This result does not cover other models, media, search, or capacity upper bounds. Keys live only in the private container master's Provider configuration; neither the repository nor reports contain Keys.

## Architecture-question trial run

On 2026-10-26, REASON-001 switched to `task-platform-v1` with a uniform 16384-token, 300-second configuration. The API entry point's `MiniMax-M3.1-Flash` first valid samples were as follows (not three-run medians):

| Tier   | Visible thinking characters | Time to first body | Total duration | Result                                   |
| ------ | --------------------------: | -----------------: | -------------: | ---------------------------------------- |
| low    |                        2039 |            8.213 s |       29.181 s | Parameters, finish, and structure passed |
| medium |                       63855 |          225.106 s |      242.372 s | Parameters, finish, and structure passed |

Medium finished normally without timing out. After single-item duration increased noticeably, the trial run was proactively paused, high's in-flight request was cancelled, and the remaining 27 items did not execute; this round therefore does not constitute a complete 30-run regression and has no new-question Coding Plan results. Thinking lengths before cancellation do not participate in successful-sample comparisons. The two successful samples already show clear differences but cannot prove length monotonicity or design quality. That trial run originally planned 3 runs per tier; the current default is now a single round. Later runs use new output directories, retaining old reports.

## Single-round real verification

On 2026-10-27, executed `MiniMax-M3.1-Flash` at two entry points once per tier: text and tools once each, and the architecture question's five tiers once each, 14 items total. Revision 38, a 16384-token output budget, and a 600-second per-item timeout were used uniformly. Results: 10 passed, 4 failed, 0 untested; all 14 items' request parameters passed verification. Both entry points' text, tools, and low / medium / high passed.

| Tier   | API visible thinking characters | Coding Plan visible thinking characters | Both entry points' results        |
| ------ | ------------------------------: | --------------------------------------: | --------------------------------- |
| low    |                            1874 |                                     482 | Normal finish, structure passed   |
| medium |                           33011 |                                   53482 | Normal finish, structure passed   |
| high   |                           44902 |                                   48144 | Normal finish, structure passed   |
| xhigh  |                           70162 |                                   75549 | length truncation, no body output |
| max    |                           74853 |                                   68013 | length truncation, no body output |

Truncated items' character counts are cumulative values before finish and cannot serve as thinking lengths after normal completion. All four failures are generation-length limits, not timeouts or proactive cancellations; this round did not retest with larger budgets. Neither entry point provided independent thinking token counts. These single results show tier differences and that length does not always increase monotonically; length cannot substitute for design-quality review.

During execution the run shrank from three rounds to one as required, retaining the API's complete first round, stopping repeated parts, then executing the Coding Plan single round; the final report selects all results by the predetermined entry points, cases, and repetition=1, without filtering by pass/fail or mixing in the previous day's trial run. Default lists and the executor are now 1 pass.

## Reusing product execution paths

Test tooling owns only list scheduling, fixtures, side-channel observation, and reports. PixCode owns request assembly, session history, attachment handling, tool loops, and recovery.

```mermaid
flowchart LR
 A[Provider configuration and test list] --> B[Three-level parallel scheduling]
 B --> C[createPixCodeApp / submitPrompt]
 C --> D[Real attachments, context, tool execution]
 B --> E[Real WebSearch handler]
 B --> F[Reasoning-tier, JSON, output-budget specialized Adapter calls]
 D --> G[Unified product request assembly and Model Adapter]
 E --> G
 F --> G
 G --> H[Side-channel observation, incremental results, HTML]
```

- TEXT, TOOL, IMAGE, VIDEO, PDF, CONTEXT, and SYSTEM use independent PixCode sessions. Tools are limited through existing runtime configuration, with tool cases registering only side-effect-free fixtures; the Agent loop is not copied and tool history is not spliced. SYSTEM's characters, first body, request counts, and durations all use the whole two-round session as the statistical scope; first body takes the first round's earliest event, thinking characters accumulate across both rounds, and cross-chunk Unicode state resets at each round's start. SYSTEM likewise uses real sessions: round one sets OLD through outputStyle, then runtime.updateConfig updates it to BLUE-42 after completion before submitting round two. Mid-conversation message position, wrapping, and capability degradation are the product's responsibility; hand-crafting system/user/assistant history is forbidden.
- WEB goes through the public builtInTools WebSearch handler, retaining its auxiliary tiers, budgets, streaming compatibility, and source extraction. Empty sources do not mean search failed.
- REASON, JSON, and OUTPUT are explicitly labeled specialized parameter/protocol probes, still reusing product request configuration, network routing, and retries. REASON keeps the fixed architecture question at 1 pass per tier, avoiding full business background affecting length comparisons. JSON does not substitute for product-specific structured-business acceptance.
- TOOL-002 is a historical duplicate number, merged into TOOL-001 at selection and executed once; tool parameter/Schema validation completes inside the real tool loop.
- Each case has an independent sessionId and temporary storage, without reading or writing everyday sessions. Temporary directories are deleted after sessions close, including on startup failure. Cancellation signals pass into actual calls, waiting for calls to exit before cleanup, without inferring finish from delays.
- Request headers reuse bootstrap's createRuntimeAiSdkModelExecutionConfig; that factory is exported as a public wiring entry point without copying header constants. Provider entry-point routing keeps using the original factories.
- Reports add execution paths, actual model request counts, and error reason chains; review counts separately. Server errors retain evidence without automatically being classified as product bugs; capability configuration is not closed before reproduction through real product paths.
- Desktop UI interaction is not tested; real-session calls verify Agent paths. Desktop clicking, rendering, and platform-specific behavior need separate E2E and cannot be extrapolated from this report.

Request side-channel observation wraps the actual network egress with proxies and CAs already resolved through the Adapter's `observeTransport`, without changing global fetch; the original `transport` is only for injecting test transports. Proxy-configured setups therefore do not bypass result observation either.

## Product-path retest record

On 2026-10-27, at revision 38, executed one round each for five model combinations across MiniMax Coding Plan, account provider Team Plan, OpenCode Go Chat, and StepFun API. 45 items total: 27 passed, 14 skipped for undeclared capabilities, 2 pending review, 2 failed. The Kimi capacity issue was not rerun, and thinking-question repetitions were not increased.

- The account provider GLM-5.3's Fusion image recognition passed, so that entry point's vision declaration must not be deleted based on the base model's text capability.
- The account provider GLM-5.3 and Flash product WebSearch both passed, observing 4 and 0 structured sources respectively; empty sources do not mean no search summary. The old non-streaming probe's parse errors cannot directly be judged App faults.
- OpenCode Go Flash's PDF product session passed. The JSON specialized case first failed parsing because it returned explanations and code blocks; after changing the question to a fixed object it passed once. Both reports are retained separately; one success does not imply stability, nor does the old failure imply JSON is completely unsupported.
- A GLM-5.3 video request reached the 600-second timeout; Go Flash's image marker and the account provider Flash's mid-conversation system marker did not meet expectations and are recorded pending review. Existing capabilities were not auto-disabled on this basis.

The main round started before version headers and report budget labels were finalized; the final JSON specialized case and offline regression cover the final wiring. This record verifies Agent and Adapter paths without claiming desktop UI, all vendors, or all reasoning tiers completed a new acceptance round.

### 2026-10-27 specialized recheck and conclusion corrections

The old SYSTEM-001 spliced `assistant → system → user` itself, bypassing the product's projection of mid-conversation system-message positions. That probe therefore cannot prove the App's MCS capability has a problem. It now uses two real session submissions, changing the output-style name between them with runtime.updateConfig. Offline regression checks actual streaming requests, legal system positions, and real history; the account provider Team Plan's GLM-5.3 and GLM-5.3-Flash each passed once, withdrawing the earlier Flash MCS fault judgment.

Go Chat's JSON-001 recheck uses the same product Adapter and Schema: GLM-5.3 passed, GLM-5.3-Flash returned a Markdown code block causing parse failure, and DeepSeek-V4.1-Flash returned HTTP 400. For models the built-in configuration does not declare this capability for, probing temporarily declared it only in a standalone test Provider configuration: MiMo-V2.6-Flash passed; MiniMax-M3.1-Flash's upstream rejected numeric enums. Skipping is not failing, and one Schema being rejected does not mean all structured output is unavailable. This evidence cannot prove Go Chat completely lacks the capability. Afterwards, with user confirmation and to simplify maintenance, revision 39 uniformly disabled Go Chat's native JSON Schema declaration; this is an entry-point strategy, not expanded failure attribution. Personal explicit overrides still take precedence per existing rules.

The [Go official documentation](https://opencode.ai/v2/docs/console/go/) and [Inference API documentation](https://opencode.ai/v2/docs/console/api/inference/) describe models and protocol entry points without guaranteeing native JSON Schema support for all Go models. The OpenCode session SDK's structured output includes its own execution and retry logic and cannot serve as a Go HTTP API capability contract. JSON-001 is an Adapter specialized case and cannot substitute for PixCode's concrete business-scenario acceptance.

StepFun step-3.7-flash ran the original architecture question for 1 more pass: low and high succeeded, while medium ended with stop after about 180 seconds but no answer. Repeating the previous round's empty answer, it cannot yet be treated as an occasional issue already recovered; current evidence is still insufficient to attribute the root cause to the vendor or the client. Existing tiers are kept, with default configuration changed only after further discussion.

Desktop supplementary testing used the installed Preview 3.16.2, revision 38, and a verified Team Plan Key: GLM-5.3 in the actual UI recognized a red square and the letter A after image upload; after video upload and Read it still gave no color sequence and instead tried external frame extraction. The product model-call trace contains image/video media blocks, so this video behavior can no longer be attributed to a standalone script forging requests; but that trace also cannot prove the upstream completed decoding. Image was kept at the time with video listed pending confirmation. The maintainer later verified that all Coding Plans' standard GLM-5.3 does not support video, and revision 42 disabled video declarations at plan and capability-sharing acceleration-card sites, keeping image and Flash; the item is closed out per entry-point capability and is no longer a pending fault. Frame-extraction tool environment checks and user permission wait times must not be recorded as model first-token latency or vendor timeouts.

StepFun 3.7 Flash's [official model repository](https://github.com/stepfun-ai/Step-3.7-Flash) explicitly lists the low, medium, and high tiers. The [model parameter documentation](https://platform.stepfun.com/docs/zh/guides/models/step-3.7-flash.md) lists medium as the default recommendation and explicitly states Messages uses `output_config.effort`; the current configuration matches. The medium empty answer cannot be judged as the tier not existing and still needs localization with server records; the three tiers are kept.

### 2026-10-27 Ark retest after activation

The ordinary API's Pro `260915`, Lite `260915`, Turbo `260628`, and `doubao-seed-evolving` each ran applicable cases once, following product sessions, Adapters, routing, and retries. The first three used the revision 38 built-in configuration; Evolving joined only a dedicated test Provider, explicitly adopting the same-series Pro's capabilities and four-tier mapping as candidate configuration, without claiming it has joined the built-in catalog or that maximum capacity is verified.

60 items total: 36 passed, 4 failed, 20 skipped for undeclared capabilities; each model had 9 passes, 1 failure, and 5 skips. Text, image, tool execution and continuation, fixed long text, none/low/medium/high tiers, and output budgets all passed. Audio, PDF, native JSON Schema, native search, and MCS were undeclared and untested this round. No residual model-not-activated errors remained.

All four failures were VIDEO-001: after the product Messages path sent video, the server returned HTTP 400 / InvalidParameter, explicitly rejecting `messages.content.type=video`. This is protocol-incompatibility evidence for the current entry point and cannot be expanded into the model lacking video support on all APIs; existing video declarations were not modified at the time, pending later discussion of entry-point scope. Reports retain per-model Request IDs.

This round obtained no countable thinking body text or thinking token counts from product results, uniformly recorded as unrecorded rather than zero or a basis for comparing thinking length. The architecture question ran 1 pass per tier without a separate output-length cap; OUTPUT-001, which specifically verifies budget parameters, still sent 1024. Actual total durations were about Pro 108–126 seconds, Lite 27–33 seconds, Turbo 29–49 seconds, and Evolving 61–89 seconds, as this round's samples only, not performance promises.

### 2026-10-27 engineering wrap-up verification

After adding Seed Evolving, production/test configuration is revision 41. Configuration membership, mappings, ordering, legacy content protection, and generation sync passed across 9 test files and 171 items; regression tooling 44 items, request execution layer 28 items, and core IO boundaries 2 items passed. Root and CLI type checks, Lint, and architecture checks passed. Parallel type checking in an 8GB container was once terminated by memory limits, after which root checks and CLI single-concurrency sequential reruns passed. Root affected selection from the commit before this round's tooling adjustments officially selected all 2621 specifications and skipped per repository rules; the targeted passes above do not equal root full-suite passes.

Three pre-existing failures from earlier broad CLI checks remain targeted-reproducible, with related business paths unmodified this round:

| File / case                                                                         | Retest result and boundary                                                                                                                                                                    |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/cli/tests/dwf-child-command.test.ts`: run subcommand, syntax-error return | Two items failed; the test fixture provides only lowered without run identity, and child-process initialization parses undefined; that workflow contract was not modified in this vendor work |
| `packages/bootstrap/tests/dynamic-workflow-report-reads.test.ts`: 65,536 records    | That item reached the 120000ms timeout while the other four passed; scale and timeout assertions are kept, without attributing in-container duration to Providers                             |

The paths above are relative to `apps/pixcode-cli/` and can be rechecked by running the corresponding package's test commands. Per the confirmed delivery principles they are recorded while submission continues, without claiming full CLI passes; with no new desktop interaction, desktop E2E was not rerun this time. Real-model results and limitations follow the single-round records above, with no repeated billed tests at wrap-up.
