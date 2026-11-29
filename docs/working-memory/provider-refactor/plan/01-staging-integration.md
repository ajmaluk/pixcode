# Stage A: The latest staging of the integration plan

> State: Finished
>
> Recently updated: 2026-08-25
>
> input: Provider Refactor `4e8064f8d5`, `origin/staging` `8a7eca86aa`

## 1. Target

Combine the latest staging with the Provider Refactor to form the only integrated baseline that can be used in common with subsequent automation access, authentic product verification and ultimate end-use.

This phase is only staging semantics integration and its direct regression repair, without extending the Provider target design, without implementing the CI gateway construction of Phase B in advance, and without entering the real account and official product verification.

## 2. Pre-integration facts

- Current Provider Refactor is a relatively recent staging of 172 individual submissions, staging of 88 individual submissions.
- Currentworkspace is located in detached HEAD; local `provider-refactor-m2` is used by another worktree. This stage does not move or cover a branch reference of another worktree.
- The two textual conflicts that preceded the integration of virtual merges are known:
  - `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
  - `packages/ui/src/v4/SessionPane.tsx`
- The rest of the simultaneously modified protocols, authentication, session, trajectory, telemetry and UI files will need semantics reviews even if they merge automatically.

## 3. Invariant

After the merge, the content must continue:

1. Host to Worker only sync Account Provider Config, not restore full Local Provider Registry sync.
2. The static facts of Provider/Model are derived only from PixCode Built-in Config, Account Provider Config, Personal Provider Config, Built-in Model Config Rules and Personal Model Config Rules.
3. Core executes the model only through ModelFactory/Model, and does not restore the Model Connection Port, ModelRef, AI SDK to run Registry or Runtime capability map.
4. No reasoning, input output format or other model static capability is inferred in production code by the specific modelId or Provider type.
5. The staging of product behaviour, protocol evolution and telemetry shall be maintained, but not at the cost of restoring the retired Provider.
6. The existing message boundaries between Desktop continuous and Web Remote replayable have not changed since the merger.

## 4. Known conflict handling

### 4.1 `pixcodeAgentService.ts`

The correct result is a combination of both effective semantics:

```text
staging cold-open timing / telemetry
                 |
                 v
conversation subscribe
                 |
                 v
ensureAccountProviderConfigSynced
                 |
                 v
Worker Using your own Built-in + Personal I'm getting sync with Account Config
```

- Keeping cold-open timing and telemetry staging new.
- The `ensureAccountProviderConfigSynced` of the Provider Refactor is maintained.
- The `ensureLocalProviderRegistrySynced` in the old baseline is not staging.

### 4.2 `SessionPane.tsx`

- Platform/open telemetry behavior for accessing staging new
- Keep the result of the `modelProviderService` deleted by the Provider Refactor.
- The UI does not regain the Provider Registry or the actual ownership of the Model when running.

## 5. Automatically reconstructing the mergefile

The file, which was modified simultaneously but without any conflict of text, was reviewed by field:

- Protocol: whether the strict schema, field direction and local/remote call parties are consistent.
- Auth: Account Access and the request period credential injected remain single-chain.
- Transcript/Session: Cold resume, hydration and historyyrestore are kept in the same order.
- Trajectory/Usage:continue to the actual execution of Model attribution, not re-read the variable Session defaultselection.
- UI: staging New interactions do not restore the old Provider Service, old DTO or second model state.
- Feature Graph: The deleted model abstract cannot be re-registered as a current production fact.

## 6. Execute and verify in order

```text
fetch latest staging
        |
        v
merge --no-ff origin/staging
        |
        v
Resolving Conflict of Texts + Reviewing the mergefile automatically
        |
        v
Run a conflict-related orientation test first
        |
        v
Old symbols / hardcode / Config Two-way scan
        |
        v
typecheck + lint + affected tests
        |
        v
recordresult and complete merge commit
```

If merge introduces real behavior regression, the test can be added to the problem and then the production code is modified.

## 7. Conditions for the suspension of discussion

The following circumstances arise where the execution is suspended and the ruling is requested:

- staging New behavior requires restoring complete Provider Registry across process sync.
- staging introduces a new model static fact source, remotemodelconfiguration or specific model hardcode.
- merge requests to change the overlay order or tasks of Account,Personal,Built-in.
- The staging protocol changes cannot be made simultaneously with the existing Active Model, request period Access or model selection identity contract.
- Repair needs to be extended to Remote Provisioning, Ordinary Queue or Modelselection lifecycle.

Normal code conflicts, test adaptations and compatible repairs that do not change existing designs do not constitute artificial decision points.

## 8. Finished the standard

- The latest staging has been a clear merge commit.
- Two known conflicts are solved by semantics in the programming portfolio.
- Automatic merge overlapping file to complete semantics review.
- The old Provider/Model abstract, Capability projection and specific model hardcode remained zero.
- The conflict-related test, typecheck, lint and affected test passes.
- Stage execution results, still in Stage B/C/D, and any existing baseline failures have been recorded.

## 9. Implementing the result

2026-08-25 has integrated `origin/staging` `8a7eca86aa` into the Provider Refactor. The actual conflict of text is consistent with the pre-trial only:

- `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- `packages/ui/src/v4/SessionPane.tsx`

`pixcodeAgentService` maintains staging session open timing while replacing its old full Provider Registry sync with the only Account Provider Config sequence barrier that allows for cross-host/worker boundaries. `SessionPane` maintains staging Platform/session-open telemetry, while not restoring the retired `modelProviderService`.

Automatic merge overlays have been replicated by protocol, author, transcript, trajectory, UI and feature graph. The product code scan did not reappear:

- `ensureLocalProviderRegistrySynced`
- `ModelConnectionPort` / `ModelConnectionInfo`
- `AiSdkModelRegistry`
- `PixCodeModelRef`
- `ModelInputMediaCapabilities` or Runtime capability map
- The implementation policy of the reasoning intensity or static format capability by model identification

This time, veriyresult was integrated:

- Conflict with session-open telemetry orientation test: 6 file, 73 item passed.
- CLI Adapter/Bootstrap overlapping file orientation test: 3 individual file, 224 item passed.
- The `pnpm typecheck` has been approved.
- `pnpm lint` is an error; both warning and not as an integrated newerror processing. 0
- Root `pnpm test:unit`: 1466 file is jumped through 1; 12416 item is jumped through 25 item is jumped through.
- `git diff --check` and the related file `oxfmt --check` are approved; while formatting the staging new OpenAPI file.

Warehouse-level `pnpm fmt:check` will still be blocked by illegal tags in both the `apps/pixcode-cli/tests/gb2312.js` encoded file and the vendored Electron fiddle HTML. The new, conflict-solving and direct-adjustment files have been separately checked through the format; the full storage formatter baseline does not modify the third-party fixture bottom in phase A, and continues as the entry block baseline problem record for phase B.

### Phase B Transfer issues

The full typecheck of the CLI subworkspace cannot be validly executed under the current installation state. Directly running the Adapter/Bootstrap `tsc` will read the old dependencies `dist`; while according to Turbo depending on the order build, `@pixcode/contracts` will also be parsed from the root workspace to Zod v 4, while the CLI package declaration will also depend on Zod v 3. The resulting Plugin, Workflow, Workspace Hook and Tool Display type errors are not a failure of the Provider conflict path, but direct evidence that the CLI sub-workspace install/lock/access is not closed.

The problem is not at the bottom of the business source code modification phase A. Phase B must first restore the recoverable CLI workspace installation and dependent analysis, and then incorporate the build/typecheck/test of the Core, Adapter, Bootstrap into the auto-blocking access bar.

## 10. The scope of subsequent staging restore is decided. 2026-09-06

The following is a list of the decisions of 2026-09-06 at the time; not currently pending. The following alternatives are provided at the end of this section.

The two groups were not clearly restored:

1. `SessionPane` is synchronized remotely to the Provider Registry before being sent. Current sync is set up in remote environment, and is triggered when the provider saves, accounts/credential changes; there is a short delay when sending immediately after saving is completed, which is acceptable behavior, not a new syncbarrier before sending.
2. The Provider/Model of the Session is automatically modified after account connection changes. Connection changes are not equivalent to a default session model; no account-first, first model bottom, or automatic switching logic are restored.

Subsequent closures: the first boundary continuum of the previous barrier that is not restored is retained; the second old event driven batch rewrite has no restore, but the valid resolution of selection has already been implemented by Todo 87 / 96 / 99 unified, and cannot therefore reject account correspondence in the new structure. Account-first or first model can't be restored; or history `Configured Default` can't be returned as current contracts. The purpose of save is to separate the valid result from the established submit boundary, and the multi-connection scheme only retains the Todo 101 Draft.
