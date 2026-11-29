# 20 Account Overlay Atomicity and Provider Review

> state: Code verification with Provider-oriented verification completed; full storage already has environment items see Implementation record)
>
> The date of the event is 2026-08-26
>
> Source: Provider Refactor Full Branch Uploaded Static Review with Account Provider Semantics Review
>
> The following is the list of the most commonly used names for the [`07`](./todo-07-account-connection-selection-and-access-context-cutover.md), [`17`](./todo-17-provider-registry-settings-authority-boundary-closure.md), [`18`](./todo-18-pixcode-builtin-client-config-sync-and-lkg.md).
>
> The following are the designations: [`configuration.md`](../design/registry/configuration.md), [`registry.md`](../design/registry/registry.md), [`runtime.md`](../design/registry/runtime.md), [`model-creation.md`](../design/registry/model-creation.md), [`environment.md`](../design/environment/environment.md)

## 0. Task positioning

The full-branch static review of the Todo Refactor has completed product and architecture judgments, but has not yet entered into implemented changes:

1. Keep the Account Built-in Provider Config as the official overlay and express current account dynamics with `enabled`, the Start Plan `builtinModelIds` and structured Account Access;
2. Block Registry release from combining the new PixCode Built-in + middle combination of the old Account Overlay plugin;
3. PixCode Built-in Environment Active/LKG is physically isolated from PixCode Endpoint.
4. Fixes the CLI `--help` / `--version` that does not require the Provider Runtime to be started, and the Bootstrap Leak declaration `zod`;
5. delete review Confirm's orphan ZIP implementation with exclusive dependence.

This Todo does not include the latest semantics transfers and conflict resolution for `origin/staging`, nor does it include a final Release Checklist or additional Built-in Release Business Integrity Release Restrictions.

## 1. The verdict has been confirmed

### 1.1 Account continue is the official Provider Config Overlay

Account Overlay is not meant to be unified. The current account will actually change the valid configuration of the Built-in Provider:

```text
PixCode Built-in Provider Config
              |
              v
Account Built-in Provider Config
├─ enabled
├─ Start Plan builtinModelIds
└─ accessId / family / planKind / Team scope
              |
              v
Personal Provider Config
              |
              v
Effective Provider Config
```

Keep the order:

```ts
const effectiveBuiltinProviders = pixcodeBuiltinProviders.overlay(accountBuiltinProviders);

const effectiveProviders = effectiveBuiltinProviders.overlay(personalProviders);
```

Account only reads and binds the Provider of `access.type = "account"` in PixCode Built-in, not read, not binds the Personal-only Provider. Personal continue is the last layer of user coverage.

### 1.2 Accountavailability Unified using `enabled`

The Account Provider is available to no longer use the Account Overlay through the use of the overlay, and will eventually withdraw from the Registry overlay indirectly due to the incomplete `accessId`. Account Source provides a clear projection of each relevant Built-in Account Provider:

```text
available
└─ enabled: true

unavailable
└─ enabled: false

unknown
├─ I've had a success with this one. Account OverlayKeep one more
└─ No other one.fail-closed,enabled: false
```

`enabled` continue is the Provider's unified execution gate. Settings can be retained for disabled Provider for display and diagnosis; Selection, Registry can be executed for View and ModelFactory both reject `enabled = false`. Do not add a parallel `available`, `eligible` or new executable statefield.

### 1.3 Start Plan membership is an account-level fact

Product fact has been confirmed: the available model set for different Start Plan accounts may be different, and the model set returned by `billing/balance` must enter the Account Overlay:

```text
Start Plan balance
└─ capabilities: model:<id>
   Temporary Reservation show_name legacy fallback)
              |
              v
Account Provider Config.builtinModelIds
              |
              v
PixCode Built-in Model Config Rules resolve
```

The rule is as follows:

- Start Plan available and parse to non-empty model sets: complete list of Built-in `builtinModelIds` with account set;
- Individual/Team interface does not provide model set: Account Overlay does not write `builtinModelIds`, inherits Built-in default members;
- Start Plan active but not resolved to any model: save the previous successful overlay when there is LKG; fail-closed when there is no LKG, and cannot return to the wider Built-in default set;
- `show_name` is only temporarily retained as a current compatible input; the service end guarantees stability and deletes the `model:<id>` after the service is provided;
- Account only changes membership, and does not provide Properties,Reasoning,context or max output; model static facts are still resolved by PixCode Built-in + Personal Model Config Rules;
- Personal `modelIds` continue after the Built-in Inventory is added after the account is restricted, and the actual request is still final authorization from the server.

### 1.4 Account Access continue to overlay, but does not contain true credential

`accessId` is a stable, non-sensitive access identity created by the client from the current account identity, Provider, Plan and Team scope. It's not the server-side return secret, but current semantics execution requires it:

- Keep the same access identity when the same account refresh Token, JWT, API Key or Header;
- Change access identity when switching accounts, plans or Team scope;
- Account Access when Active Model is fixed create, and subsequent credential refresh cannot be silently switched to another account;
- Individual Coding Plan Credential Store is isolated by access identity;
- The product/organization/project of Team Plan is structured as an Access field to participate in the request period.

Account Overlay can be written as:

```ts
access: {
  type: "account";
  accessId: string;
  family: "pixcode" | "account-provider";
  planKind: "start-plan" | "individual-coding-plan" | "team-coding-plan";
  productId?: string;
  organizationId?: string;
  projectId?: string;
}
```

Token, JWT, API Key, Dynamic Header and credentialrefresh remain in the Request Auth/Credential Service; they cannot enter the Config, Registry or Active Model static configuration. The service end continues to take the final authorization decision.

### 1.5 Account Overlay must be declared Built-in Source revision

Current `AccountProviderService` uses a Built-in Account Provider to calculate the Overlay;Registry and also the subscription Config Source and Account Source. When the Built-in changes, the Registry may briefly combine the new Built-in with the old Account Overlay:

```text
B0 + A0
   |
   | Built-in -> B1
   v
B1 + A0  <- banned release
   |
   | Account refresh
   v
B1 + A1  <- The only new permit Snapshot
```

It does not establish a common version protocol for cross-service endpoints, nor does it require the Account API to return a Built-in revision. Save only in the client derivative Source.

```ts
interface ProviderConfigSnapshot {
  readonly revision: string;
  readonly pixcodeBuiltinRevision: string;
  readonly personalRevision: string;
  // existing config fields
}

interface AccountProviderConfigSnapshot {
  readonly revision: string;
  readonly basedOnPixCodeBuiltinRevision: string;
  readonly providers: ProviderConfigMap;
}
```

Registry only when matching the two releases:

```ts
account.basedOnPixCodeBuiltinRevision === config.pixcodeBuiltinRevision;
```

Keep the current full Registry Snapshot when not matched, waiting for Account Source to complete the projection of the new Built-in. Even if the account is provided with the same Provider Map as the previous round, the new Account Source revision/change event must be released as long as `basedOnPixCodeBuiltinRevision` changes, so that the Registry can apply the new Built-in. Personal update does not change `pixcodeBuiltinRevision` and cannot be blocked by Account network refresh.

### 1.6 Active/LKG is isolated by PixCode Endpoint

Endpoint here refers to the PixCode platform control `pixcodeEndpointOrigin` (production, test or development/mock Origin) and not the model API endpoint in Provider Config. Todo 18 current only allows `refresh-control.json.endpointKey` to isolate refresh TTL, but different Endpoints still share `active.json`, causing unrelated revisions to be compared.

Remote Active and the refresh control file must be physically isolated from the stability, collision safety path segment of the standardised Endpoint:

```text
<environmentConfigRoot>/provider/pixcode-builtin/
└─ <platform>/
   └─ <appVersion>/
      └─ <endpointKey>/
         ├─ active.json
         └─ refresh-control.json
```

The following is a list of the top 10 most popular websites in the world:

- `endpointKey` is generated from the standardized Origin determination; unsecured URL characters cannot be written directly as paths;
- revision only compares within Bundled/Remote releasesemantics of the same Endpoint;
- If the Endpoint is not Active, use Bundled to complete ready and then refresh the new Endpoint in the background.
- The LKG of Endpoint A should not be considered a candidate for Endpoint B;
- The LKG of the Endpoint is allowed to be used when cutting back the old Endpoint;
- The `endpointKey` in the control payload is maintained as a defensive consistency check;
- Todo 18 has not yet formed an official release compatible history, and does not add dual-read to the old undivided Active path; the old path naturally withdraws.

### 1.7 CLI with dependency correction

The CLI Provider Runtime preparation logic cannot cover the entry point of pure metadata:

```text
--help / -h / --version / -v
└─ Not read or drop Provider Config
   Not started /client/configs refresh
   Not Depending Built-in asset ready
```

Only modify the entry point determination and corresponding test, without re-constructing the entire CLI Bootstrap. `doctor` and other commands that do not require Provider Runtime are available to maintain the status quo.

Bootstrap generates code directly importing `zod`, must be a direct declaration in its own `dependencies`, and cannot rely on workspace upgrades or dependency transmissions.

### 1.8 Review confirms the mechanical cleanup

The following is the list of the top-level languages of the country:

- `packages/pixcode-server-cli/src/packaging/zipArchive.ts`;
- The `yazl` used by it only;
- The only `@types/yazl` used by it.

Preserves the `yauzl` that is actually used for ZIP decompression, and maintains Server ZIP, macOS notarize and cross-platform `stat` behavior that was previously fixed for Linux pre-push/testenvironment. delete before and after using `dep:refs`, `knip` and target packing tests to prove that there is no static call path or release entry point that relies on orphans to achieve.

`packages/ui/src/hooks/useProviderModelOrder.ts` has been confirmed by current Provider Refactor as new and zero-reference, has been deleted in submission `01ac05e2be`, and is no longer in the implementation of this Todo. The PDF script file is not processed.

## 2. Target refresh chain

```text
Bundled / Endpoint-scoped Active / Remote
                    |
                    v
          PixCode Built-in Source Bn
                    |
                    +----------------------+
                    |                      |
                    v                      |
       AccountProviderService             |
       ├─ enabled                          |
       ├─ Start builtinModelIds            |
       └─ accessId / scope                 |
                    |                      |
                    v                      |
      Account Overlay basedOn = Bn         |
                    |                      |
                    +----------+-----------+
                               |
Personal Provider Config ------+
                               |
                               v
                     Provider Registry
                               |
                               v
                   later ModelFactory.create()

already-created Active Model
└─ remains frozen
```

## 3. Steps to implement

### Step 0: Pre-sync official design with feature graph

- Write the Account Overlay field and revision barrier for Todo in `configuration.md`, `registry.md`, `runtime.md`, `model-creation.md`;
- The physical isolation of the Endpoint of Active/LKG in Environment Design;
- Modify the old path expression of the `<platform>/<appVersion>/active.json` in Todo 18;
- Update Feature Graph's Provider Registry invariant: Account Overlay explicitly controls `enabled`, Start account model members and Account Access, and Registry only releases a combination of source revision matches.

### Step 1: Write the failures test first

- Fixed Account `enabled`, Start account model members, LKG and revision mismatch behavior;
- Fixed Personal update does not wait for Account refresh;
- Active/LKG isolation of fixed Endpoint A/B;
- Fixed CLI help/version unpreparation provider runtime;
- Fixed Bootstrap Independent with ZIP packing path not dependent on orphan helper.

### Step 2: Complementary and layered revision

- `ProviderConfigSnapshot` exposed `pixcodeBuiltinRevision` with `personalRevision`, retaining the existing combination `revision`;
- The `AccountProviderConfigSnapshot` is increased by `basedOnPixCodeBuiltinRevision`;
- Mutable/Empty/Test Sources uses the same contract without adding string analysis or wildcard revision;
- Account Source revision also includes a Built-in revision of the source and the overlay content identity, ensuring that new sources of the same content continue to trigger changes.

### Step 3: Fix the Account Overlay

- The following is a list of the most commonly used methods of measuring the quality of the data: `enabled`
- unavailable release sparse `{ enabled: false }` Overlay;
- The first is the complete structured account access release.
- Start Plan to accurately project the account `builtinModelIds`;
- Individual/Team does not copy Built-in model members;
- Start executes LKG/fail-closed when the model cannot be parsed, without reverting to the widest Built-in;
- Maintain current `show_name` compatibility, but only with the private account source parsing boundaries.

### Step 4: Add the Registry revision barrier

- Config/Account does not call Resolver when the source is not matched, does not replace Registry, does not notify Facade;
- Keep a full snapshot;
- Only release one final Registry after the account update to match revision;
- generation changescontinue discarded obsolete rebuild;
- Personal-only changes along the current fast path to instant release;
- Refreshfailure keeps an Account Overlay and a complete Registry, and the output can diagnose an error.

### Step 5: Endpoint-scoped Active/LKG

- The standardised mapping of Endpoints as secure cachepath segments;
- Active accesses the same Endpoint directory as refresh-control;
- Compare file locks, lease, TTL and revision with the Endpoint Multi-Proses Continuous;
- The endpoint switches the trigger to the Built-in refresh of the endpoint and matches it in the order Account -> Registry.
- Delete the old undivided path using the migration fallback.

### Step 6: CLI, Dependence and orphan code

- The Provider Runtime prepare for `--help/-h/--version/-v` is excluded.
- Adding direct `zod` dependency to Bootstrap;
- The following is the list of the most commonly used names for the `zipArchive.ts`, `yazl` and `@types/yazl`;
- `yauzl` decompression chain and confirmed Linux pre-push compatible fix is not modified.

### Step 7: Verify and record

- Performing a directed monometry and typecheck of the Provider, Provider Node, Services, CLI Bootstrap;
- Perform the root `pnpm typecheck`, `pnpm lint`, unit and format checks associated with it;
- Update Todo state, implement records and feature graph evidence;
- Conventional Commit submits are used to resolve conflicts without staging merge.

## 4. Test plan

### 4.1 Account Overlay

- The available Account Provider is available with `enabled: true` and full Access.
- unavailable is obtained by `enabled: false`, not expressed by complete failure disable;
- Unknown with LKG preserved and fail-closed without LKG;
- Start: Two accounts return different models with different accuracy `builtinModelIds`;
- Start active but does not inherit the widely built-in when the modelist is empty/unparallel;
- Individual/Team inherit current Built-in when not returning models;
- Team product/org/project is stable with accessId and changes after switching any identity field.
- Account Overlay cannot be binding on Personal-only Providers;
- Personal is still covered after the Account.

### 4.2 Registry Atomic release

- `B0/A0 -> B1` and not release `B1/A0` when delayed by Account refresh;
- Account releases `B1/A1` only after completing `A1 basedOn B1`;
- Account Overlay is the same but the source is still triggered to rebuild when the B 0 changes from B 1;
- Personal P 0 -> P 1 and Built-in is still available for B 1 and immediately releases `B1/A1/P1`;
- Keep the old Registry complete when an account refresh fails;
- Active Model has been created without any refresh heat changes.

### 4.3 Endpoint Active/LKG

- Endpoint A revision 20 and Endpoint B revision 10 respectively enter a separate path, where B is not judged as stale by A;
- A/B and revision do not produce a release protocolerror for each other.
- Cut back A's reusable LKG;
- B Bundled without LKG and remotefailure, without LKG A;
- The same process as Endpoint is still the only one that has a lease owner to make a network request;
- Endpoint Setting/Environment Changes trigger correctly Source refresh ⁇

### 4.4 CLI, depending on the cleanup

- `--help/-h/--version/-v` does not call Provider Runtime prepare;
- The input pointcontinue of the model required to be prepared normally, such as prompt/TUI/server;
- Bootstrap filtered typecheck/install/packaging can directly parse `zod`;
- delete `zipArchive.ts` after dep:refs is zero and Server ZIP is the targetcontinue;
- `yauzl` decompression test and Linux pre-push Fixed non-regression.

## 5. Non-target and invariant

- The newest staging is not merged;
- The failure to achieve authentic accounts, authentic release products and cross-platform verification in the final Release Checklist;
- The Commission has also proposed that the Commission should be able to implement a new framework for the implementation of the new rules on the implementation of the new rules.
- Do not delete the Account Overlay,Start account model set or accessId;
- The first is to use the token, JWT, API Key, Header write Config.
- The model is not modified by the Model Config Rule, Model Properties, Reasoning or Adapter facts.
- The following is a list of active model ownership rights for Off-Peak, Subagent, Compact, Memory:
- The following is a list of the most commonly used methods for calculating the number of rows:
- No second LKG, dual-read or cross-Endpoint revision comparison was introduced for the Endpoint cache.

## 6. Finished the standard

- Account Overlay uses `enabled` to express the availability of an account provider;
- Start Plan accurately enters the `builtinModelIds` for each model member of the account, and the result is a security fail-closed;
- Account Access is non-sensitive, complete, freezeable, and authentic credential is still being analyzed during the request period;
- Registry Never release source Built-in revision Unmatched Account Overlay;
- Personal-only updates are not blocked by Account refresh;
- Active/LKG and refresh control are separated by Endpoint;
- CLI help/version does not trigger Provider Runtime; Bootstrap direct declaration `zod`;
- The orphan ZIP file is subject to the ZIP/Notarize behaviour test, which is exclusive to delete and retain;
- The targeted test, root typecheck, lint, unit and format check are passed;
- Design, Toto state and Feature Graph are consistent with the final implementation.

## 7. Impact Brief

| Field            | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Developer intent | Provider Review has closed the gap without changing the main structure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Capability       | Provider Registry, Account Overlay, Built-in Remote/LKG, CLI Bootstrap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Change layer     | option-source / validation / persistence / commit-effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Operating mode   | planning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Primary seeds    | `AccountProviderService`, `ProviderRegistryService`, `resolvePixCodeBuiltinCachePaths`, `requiresProviderRuntime`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Out of scope     | The first step is to create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, create a new business model, and create a new business model. |

### State Owners And Commit Sinks

| State/fact                    | Authoritative owner        | Persistence/cache                 | Publish sink     |
| ----------------------------- | -------------------------- | --------------------------------- | ---------------- |
| Built-in revision/content     | PixCode Built-in Source    | Endpoint-scoped `active.json`     | Config Service   |
| Account enabled/models/access | AccountProviderService     | LKG Snapshot in the process       | Account Source   |
| Personal Config               | Personal Repository        | `config.json`                     | Config Service   |
| Effective Provider/Model      | ProviderRegistryService    | Immutable snapshot in the process | Registry/Facades |
| Active Model                  | ModelFactory-created Model | Lifecycle freezing                | Adapter request  |

### Must-Preserve Invariants

- Account only for Built-in account Provider, Personal is ultimately covered;
- Account Start models are membership facts, not model static capability facts;
- revision barrier only expresses the source of the client derivative, and does not create a shared version protocol at the service end;
- Endpoint is an isolation of the Environment configuration source, not a model API Endpoint.
- Dynamic credential does not enter Config, the end-of-service authorization;
- Active Model has been created without any changes to Config/Account refresh.

### Graph Delta

Implementing Step 0 will update `capability.provider-registry`: add Account `enabled`, Start account model member, Account Access and atom release invariant `basedOnPixCodeBuiltinRevision`; add the Endpoint-scoped persistence node of Built-in Active/LKG. Current Todo is an entry point implementation of Confirmsemantics, not a new UI Surface.

### Unresolved Questions

The unresolved product issues will not change the scope of implementation of the Todo. `show_name` Retired Dependent Service Ends guarantee that the following is maintained as a clear compatible withdrawal condition, without blocking the Todo.

## 8. Implementing the record

### 8.1 Has landed

- `ProviderConfigSnapshot` has been split into revision,PixCode Built-in revision and Personal revision; `AccountProviderConfigSnapshot` has been ported to `basedOnPixCodeBuiltinRevision`, and Account revision contains both source and overlay content;
- Account Resolver has unified projection `enabled`:available explicitly enabled, unavailable explicitly disable, unknown first fail-closed; Start Plan accurately adopts the account model set, the blank set executes LKG/fail-closed; Individual/Team inherits Built-in members;
- Registry has added a Built-in/Account revision barrier: keep a full Snapshot when not matched, and release after matching; Personal-only revision changes do not wait for Account re-computation;
- Environment Source has separated the SHA-256 path from the Origin of the standard PixCode control panel `active.json` and `refresh-control.json`; the endpoints switch to their respective Bundled/LKG, and the late old endpoint response will not be discharged;
- Desktop Services dynamically analyzes current Endpoint when reading Settings; Bootstrap,Protocol and Agent stdio payload have gone through Account Source revision; the first time the Account fact has not yet arrived using a failed-closed Snapshot matching current Built-in;
- CLI `--help/-h/--version/-v` has skipped Provider Runtime prepare; Bootstrap has directly declared `zod`;
- The zero-reference `zipArchive.ts` and Server CLI exclusive dependence on `yazl`, `@types/yazl` have been deleted, and the `yauzl` decompression chain is retained.

### 8.2 Automation evidence

- `@pixcode/provider`: 14 testfile, 130 bar test passed, package typecheck passed;
- `@pixcode/provider-node`: 5 testfile, 36 bar test passed, package typecheck passed;
- Services Account/Registry/Request Auth Directed Test: 3 testfile, 24 bar test passed;
- CLI Bootstrap process/protocol orientation test: 114 bar test is passed, package typecheck is passed;
- CLI Provider Runtime Env's development, SEA and metadata entry point 3 have passed the directional test;
- Server CLI build is approved; root `pnpm typecheck` is approved with `pnpm lint`; file formatting is modified with `git diff --check`.
- `pnpm test:unit` total 12,388 column: 12,360 column passes through, 25 column is skipped, 3 column is failed; there is no failure in the Provider modification, and the failure item consists of two environment/time-line baselines recorded in the subsection below.

### 8.3 Has been confirmed as a warehouse/environment baseline

- Two Windows ZIP cases in the Server CLI full-pack test reported `zip` in the current Linux environment as the system command `spawn zip ENOENT` does not exist; the current production packing path used the system command directly, and the deleted orphan helper had no caller, so this is not a regression introduced by Todo;
- CUA Permission Broker's socket close time-case fails once when running a full amount of currency; the same case then runs independently and belongs to an existing time-order fluctuation unrelated to the Provider;
- `@pixcode/cli` independent typecheck is still blocked by the absence of the existing `AgentRuntimeConfig.modelSelection`, the error is located in `prompt-command.ts` and `tui-prompt-handler.ts`, and is not a modification of this Todo;
- The full-stock `fmt:check` still scans the illegal HTML of the Electron vendor fiddle with binary `gb2312.js`, so this time to modify file format check and `git diff --check` as submission evidence;
- The current environment is not able to connect Git proxy `127.0.0.1:1080` and refresheremotereference is not possible; this Todo does not merge staging.
