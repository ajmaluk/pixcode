# Configuration Validation and Human Collaboration

For model automated regression, see the [automated regression design](./regression-testing.md): maintain test Provider configuration, test lists, and a case library, auto-selecting cases by model properties and options and generating reports after execution. See that document for execution methods and the first real verification scope; the complete maintenance validation specification follows.

## Validation layers

| Layer                            | What it can prove                                                          | What it cannot prove                                                    |
| -------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Official materials               | Declared models, protocols, parameters, and lifecycles                     | Actual availability for a given account/region/plan                     |
| Decoder/Schema                   | File structure, fields, and value ranges are legal                         | Every model ultimately complete, or remote support for those parameters |
| Resolver/Map tests               | Override order, complete execution configuration, parameter mappings       | Vendor acceptance of actual requests                                    |
| Local HTTP/replay                | Request encoding, stream consumption, tool loops, and configuration wiring | Current public endpoints, Key permissions, and real model behavior      |
| Real API                         | Measured results for this entry point, model, protocol, and account        | Other plans, regions, protocols, or perpetual future availability       |
| Product E2E/package verification | UI configuration through target execution paths and actual resources       | All vendors and platforms passing                                       |

Every layer records scope and date. A successful `GET /models`, SDK creation, or one connection test must not be written as complete Agent support.

## Real verification priority

Confirmed 2026-11-04: current real API verification resources prioritize Providers with leading actual traffic, covering current mainline models and this round's changes first within those entry points. Maintainers provide the traffic scope, with test lists recording this round's actual selection; traffic is not guessed by brand fame, and the full built-in catalog is not auto-traversed.

Other entry points continue official-material verification, two-environment configuration, rule resolution, and parameter-mapping checks, preparing pending-execution lists that explicitly record "real API not executed". Missing credentials or falling outside the current verification scope does not equal call failure and does not require new models to disable by default; additions fitting maintenance principles may still be submitted. OpenAI Luna/Terra are in this round's pending-measurement scope and are not auto-mixed into the priority list.

When verification conditions exist later, reuse the existing PixCode execution path for supplementary testing, 1 pass per item by default; one pass represents only that entry point and model. Externally distinguish "static checks passed", "real calls passed", and "delivered", without expanding some Providers' results into full verification.

## Human handoff for obtaining API Keys

First complete credential-independent materials, specs, tests, and candidate diffs, then give collaborators an executable request: vendor, concrete product/region, model list, ordinary API or plan Key, required permissions, expected request counts, maximum cost, and test-data use. New subscriptions, top-ups, and quota increases are human-confirmed; do not expand spending unilaterally for "comprehensive verification".

Collaborators activate the corresponding products in official consoles, confirm model permissions and balances, and deliver through approved Secret management/restricted local configuration. When environment variables are needed, record only variable names for processes to read; Keys never enter command parameters, chat, Git, MRs, screenshots, or logs. Temporary Keys prefer least privilege and revocability, revoked or returned to management after verification per collaborator agreement.

Test environments do not auto-provide free Keys: current test JSON ordinary templates still use production vendor addresses. API Keys, Coding Plan/Token Plan Keys, and web-login entitlements must not be mixed; same-brand items are also confirmed separately. Insufficient permissions, insufficient balance, unsupported regions, rate limits, service faults, and parameter errors are recorded separately, not uniformly attributed to model incompatibility.

Concrete entry points' credential states and measured results are recorded in the [regression specification](./regression-testing.md), without inferring other product entry points verified from an existing brand Key; each new observation still needs this handoff. When Keys cannot be obtained, list real-API pending-verification items separately; models fitting scope and existing integration capabilities may still prepare configuration MRs under default-enablement principles without extra missing-Key exception requests. Do not fabricate pass records, expand existing verification scope, or dynamically roll out unilaterally.

## Minimal real-request matrix

After obtaining credentials, trim the real-request matrix below by change scope. New/changed members confirm callable IDs one by one; parameter and protocol differences are covered individually, without one flagship representing a whole brand. Without credentials, mark unexecuted truthfully; this does not automatically require models to disable by default.

| Scenario                       | Verification content                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Connection and basic streaming | Actual URL/protocol/Headers and model identity; streams finish normally with usage and finish reasons; mid-stream errors do not count as success |
| Tool loops                     | Declare tools → assemble streaming parameters → return tool results → continue answering; tool IDs/message order correct                         |
| Reasoning tiers                | Each public value's corresponding Map final Body, especially off/lowest/highest tiers and models not supporting off                              |
| Output limits                  | Caps and explicit budgets verified separately, with illegal values failing explicitly; no silent truncation or sneaky budget-raising retries     |
| Media and structured output    | Image, video, audio, PDF, and JSON Schema declared/adjusted this round verified separately; untested items marked                                |
| System and history             | For MCS, reasoning history, encrypted content, or new protocols, check multi-round replay, tool follow-up rounds, and system-message handling    |
| Adjacent variants              | Base models/Flash/FlashX/vision/aggregation prefixes and suffixes; confirm rules do not cross-apply                                              |
| User configuration             | Inherited-value refresh, explicit personal-override retention, default enable/disable, existing instance addresses/names, and saved selections   |

Use minimal prompts and test attachments without personal information. Million-token context and maximum-output stress tests need separate budgets; do not send full-capacity requests by default to verify configuration numbers. Ordinary smoke tests do not claim capacity-upper-bound coverage. Realtime latency and rate-limit fluctuations are recorded as observations, avoiding arbitrary sleeps masking configuration problems.

Product connection probes prove only the connection steps they actually execute and do not auto-equate to the matrix above. Adjusting probe budgets first checks current code for values, request paths, and success criteria, recording the intended behavior change in this directory with regression added; historical suggested values must not serve as current facts.

## Repository check entry points

App business unit tests are retired, with Provider configuration and the downloader in that scope; the original `packages/provider*/test/`, services, and UI business tests are not restored. Historical pass records prove only the versions of the time and do not mean that coverage still exists. CLI regression tooling, desktop E2E, and engineering checks continue to be maintained.

The commands below run from the repository root, selecting verification scope by change:

```bash
pnpm provider:config:check-test
pnpm typecheck
pnpm lint
pnpm architecture:check --changed
```

Load both production and test Releases through the existing product Decoder/Resolver and automated regression tooling, checking complete execution configuration, parameter mappings, and user explicit overrides. Model regression uses this directory's test lists, and desktop inheritance and selection use existing E2E; generation sync checks do not serve as model-capability verification, and no parallel product implementation is built.

Ordinary code changes run `pnpm typecheck`, `pnpm lint`, `pnpm architecture:check --changed`, and `pnpm test:engineering:affected --base <starting-commit>`. CLI code additionally runs `pnpm --dir apps/pixcode-cli typecheck` and `pnpm --dir apps/pixcode-cli lint`, using its package scripts/Turbo to select affected packages and callers' tests; root engineering checks do not substitute for CLI tests. When CLI scope cannot be reliably determined or shared test infrastructure changes, run `pnpm --dir apps/pixcode-cli test`.

APP interaction changes add desktop E2E scenarios before implementation, covering new instances, existing-instance inheritance, explicit-override retention, model selection, and real execution paths, with mobile paths added by impact. Scenarios, specs, and test cases stay consistent; verification uses `pnpm test:e2e` with scope selected by actually affected specs, without treating one local HTTP fixture pass as vendor public-network verification. Visual changes additionally need desktop/mobile, light/dark theme, and relevant language checks. Missing environments list unverified combinations rather than writing all-pass.

Two-environment build or generation-strategy changes also run the corresponding build and generation-script engineering tests under `scripts/test/`. Use temporary Releases with differing content to verify environment priority, missing/bad files, same-environment content updates, resource refresh with existing JS, SEA, and final embedded content. Both real JSON files decode separately, without billed model calls required for build verification.

Pure documentation checks only links, commands, references, and consistency. Pure configuration changes to vendor templates and models center acceptance on two-environment configuration, rule resolution, request parameters, personal overrides, and legacy-configuration protection, without defaulting to full desktop E2E. APP interaction changes still run the corresponding E2E above.

Submission judgments distinguish problems this round introduced from pre-existing integration-baseline problems. Failures this change introduces must be fixed; failures independently reproduced on the same staging baseline, confirmed unrelated to this round, and already reported are recorded with scope, evidence, and follow-up state before continuing submission/MRs, without expanding the task or blocking delivery over them. Unattributable failures keep being investigated and must not be written directly as unrelated; failures or unexecuted items must not be written as passes.

Push retains the `pnpm verify:pre-push` gate without bypassing hooks. The gate checks the workspace, Lint, schema, architecture, and affected engineering tests using the actual push baseline, without restoring retired App unit-test entry points. Full engineering or CLI tests do not run without explicit request.

## Evidence retention

Record time, commit, production/test, configuration revision/hash, templateId/modelId/protocol, account product and region (without personal identity), cases, and pass/fail/unexecuted. Request/response evidence retains de-identified parameters, status codes, finish reasons, and necessary logs, clearing Authorization, Cookies, Keys, signed URL queries, private prompts, and reasoning body text. Replay needs first check the collector's actually saved fields, then de-identify, human-review, and verify replayability; raw network captures must never be submitted directly.

One entry point's verification record must not be reused as another plan's or aggregation site's pass conclusion. Failures first retain minimal reproductions and run logs, distinguishing rule, Adapter, permission, and upstream problems before deciding between configuration fixes and design changes.
