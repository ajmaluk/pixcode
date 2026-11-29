# Model selection and vendor super-extension matrix planning

## Feature Summary

| Field                | Value                                                                                                                                                                                                                                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent     | Lists all factors related to model suppliers, model selection, depth of reflection, model capabilities, request for projectors and model-related product functions, and provides stable input for the subsequent calcium, cutting and test generation.                                                                              |
| Capability           | Model selection / Provider Registry / Model Runtime / Model Request Projection                                                                                                                                                                                                                                                      |
| Change layer         | option-source, draft-default, validation, commit-effect, persistence, recovery; As low weight cross-dimensional only                                                                                                                                                                                                                |
| Operating mode       | planning                                                                                                                                                                                                                                                                                                                            |
| Primary catalog      | [model-selection-regression-factor-catalog.yaml](./model-selection-regression-factor-catalog.yaml); I'm going to make an implicit decision. [backlog](./model-selection-regression-decision-backlog.yaml), which can be filled in directly [Decision-making questionnaire](./model-selection-regression-decision-questionnaire.md)  |
| Current product code | [ModelSelection](/Users/dev/workspace/z-code-3/packages/shared/src/model-selection.ts),[Provider Resolver](/Users/dev/workspace/z-code-3/packages/provider/src/resolver.ts),[V4 model command handler](/Users/dev/workspace/z-code-3/apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/model-config.ts) |
| Out of scope         | This round does not write product codes and does not generate official data directly. E2E, do not undefined or bug-candidate Considers as accepted assertion that not all technical Model IDs are listed in an unbounded sequence.                                                                                                  |

## Semantic Layers

```text
Provider / account / entitlement / personal config
                         │
                         ▼
              Resolver + Provider Registry
                         │
                         ▼
               visible candidates / preferred
                         │
           ┌─────────────┼─────────────┐
           ▼             ▼             ▼
        Chat Draft   Session Runtime  Automation/Subagent
           │             │             │
           └─────────────┼─────────────┘
                         ▼
                V4 Command / Service
                         ▼
                 Canonical Submission
                         ▼
                 ModelFactory / Model
                         ▼
       API format / auth / history / option projection
                         ▼
              provider request + usage + events
```

Four levels must be asserted separately:

1. `ModelSelection`: provider/model Increase override.
2. Active Model: ModelFactory creates an executing object based on the current Registry completion default.
3. Reqest Production: For Anthropic, OpenAI Chat, OpenAI Responses and OpenAI-compatible the form of the request.
4. Provence: Final response, compression, title, Subagent, Automation ♪ When the results are actually used ♪ provider/model.

Model ID is opaque value. Shows the state can be coded as `providerId/modelId$variant` But V4 company, Agent snapshot and durability should not be used as a new cross-process protocol; among model IDs `/`,`:` and `$` It was all in order to retain its original meaning.

## 2. UI Surface Matrix

| User scene                           | Access.                       | Draft/presentation owner | Default/inheritance                  | Verify                           | Commit sink                           | Authority points                   | We have to quarantine.                                                             |
| ------------------------------------ | ----------------------------- | ------------------------ | ------------------------------------ | -------------------------------- | ------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------- |
| New Dialogue                         | V4 composer toolbar           | renderer draft           | Recent -> Host preferred -> fallback | target Host Registry             | `createSession.config` / `firstInput` | Session runtime + Snapshot         | It's not changed. Session                                                          |
| There's already been a conversation. | V4 composer toolbar           | Conversation Snapshot    | Current Session config               | CAS, target model capability     | `switchModelConfig`                   | CLI session runtime                | No other changes Session                                                           |
| Historical mission resumed.          | Session/task switch           | Snapshot hydrator        | persisted Session config             | cold-resume + Registry           | resume path                           | Session timeline                   | Task index is not a human being.                                                   |
| Automation Edit                      | `AutomationEditView`          | automation form draft    | Inherit or automation record         | automation model options         | automation save                       | automation record/run snapshot     | No change, Chat. Session                                                           |
| Automation Run                       | scheduler / manual dispatch   | run snapshot             | saved selection                      | run-time Registry/auth           | dispatch                              | automation execution               | Do not read Chat Draft                                                             |
| Off-Peak Edit                        | `OffPeakEditView`             | Off-Peak form            | task record                          | hidden exact model + entitlement | offpeak save                          | Off-Peak task record               | Do Not Write Recent/default                                                        |
| Off-Peak Implementation              | scheduler                     | task/run record          | persisted selection                  | ticket, JWT, Team scope          | task dispatch                         | Off-Peak runtime                   | Do not create normal Chat runtime                                                  |
| User Subagent                        | `SubagentsSection`            | profile/Markdown         | parent inherit                       | child profile + Registry         | Markdown save / child create          | child runtime/timeline             | Real child no picker                                                               |
| Built-in Subagent                    | Built-in model control        | built-in override        | built-in profile                     | Registry                         | built-in override save                | child runtime                      | Non-pollution                                                                      |
| Provider Settings                    | provider settings section     | settings form            | source overlay                       | schema/complete/revision         | Provider facade                       | personal/account config + Registry | Do not directly create runtime model                                               |
| Initial Selection for Login          | login/welcome                 | login form               | family/provider first model          | key/OAuth/entitlement            | account connection                    | account settings                   | Not around. Provider Registry                                                      |
| Bot                                  | Bot `/model`                  | bot config               | bot default                          | model selection view             | bot service                           | bot config/request                 | Not assumed Chat Toolbar state                                                     |
| Official MCP                         | official MCP credentials      | account/family selection | active plan provider                 | coding plan access               | credentials service                   | auth context                       | No, I don't. MCP As a matter of fact, you're not the only one who's got a problem. |
| Git commit message                   | git generator                 | request-local            | current/explicit model               | output budget 256                | generateText                          | commit result provenance           | No change of venue.                                                                |
| Title/Goal title                     | sidecar                       | request-local            | configured title model/current model | JSON/no tools                    | sidecar request                       | title provenance                   | Force close                                                                        |
| Goal verifier                        | runtime verifier              | start-time snapshot      | Session model                        | verifier policy                  | verifier request                      | goal execution                     | Do not follow the intermediate model to switch                                     |
| Compact                              | compact runtime               | request-local            | current model                        | context/output budget            | compact request                       | compact timeline                   | Do not generate normal user row                                                    |
| Project memory                       | memory helpers                | request-local            | current model                        | memory policy                    | generateText                          | memory result                      | No extra product to manufacture                                                    |
| Connectivity                         | provider/model test           | request-local            | explicit model                       | credentials/provider facts       | connectivity service                  | result only                        | Do Not Modify Session model                                                        |
| CLI/TUI                              | `/model`,`/effort`,`/variant` | CLI config               | CLI current config                   | runtime validation               | CLI command                           | CLI runtime                        | Separated from the UI display layer for authentication                             |

Sharing UI does not mean sharing behavior. `ModelConfigSelect`,`buildModelSelectGroups` and `useModelSelectionView` Only share candidate sources or display engagements; Each surface's draft, default, commission and certification must be asserted independently.

## 3. Status owner, validation points and permanence

| Status/facts         | Authority                         | Mirrors/cache                   | Verify/committee                            | Enduring                                    |
| -------------------- | --------------------------------- | ------------------------------- | ------------------------------------------- | ------------------------------------------- |
| Provider/Model facts | target Host Provider Registry     | Settings/Selection facade       | `ProviderConfigResolver`,`validateComplete` | Built-in/Account/Personal config            |
| User Selection       | surface-local Draft or product    | toolbar, form, recent           | target Worker Registry + ModelFactory       | Session/Automation/Subagent/Off-Peak record |
| Active Model         | CLI runtime                       | Snapshot, usage, provenance     | ModelFactory, Adapter capability checks     | session model timeline / message provenance |
| Session config       | CLI Session runtime               | Conversation Snapshot, Renderer | V4 command barrier/CAS                      | Session persistence                         |
| Queue Submission     | CLI CommandInbox/FIFO             | renderer optimistic journal     | admission/queue guard                       | queue facts/discard ledger                  |
| Recent selection     | workspace-keyed renderer storage  | draft initializer               | selectable check                            | workspaceKey_Other Organiser                |
| Plan/entitlement     | Account/plan services             | provider UI badges/usage        | account/provider access resolution          | account settings/usage data                 |
| Request auth         | execution service/provider access | request-local only              | fail before network                         | No Discard Dynamics                         |
| Delivery profile     | trusted Host attachment           | connection subscription         | host injection                              | Unable to renderer self-select              |

## 4. Delivery of the boundary

```text
desktop / SSH / WSL / Docker
  -> window-scoped Local Host
  -> Local Agent or Remote Workspace connection
  -> desktop-continuous

mobile /remote
  -> attach existing shared host
  -> same CLI Session Runtime
  -> web-remote-replayable
```

It is important to maintain:

- Relay and main only for recognition, pairing, heartbeat, telepathic and attachment movements, not owned Session/Task/Queue/Snapshot.
- The cell phone doesn't come back. Agent, Local Host or independent remote runtime.
- Disktop continuous and mobile replayable are two delicacy requirements that cannot be colloquialized.
- Remote Request Through `workspaceIdentity` and `remoteSessionId`.
- `workspacePath` For implementation and demonstration; `workspaceIdentity` For identity isolation and key.
- Accepted input CLI/runtime CompandInbox, an authority. FIFO.

## 5. Factoring and grouping strategies

Full factor in [YAML catalog](./model-selection-regression-factor-catalog.yaml) , the first dimension is:

```text
surface × operation × provider/access/entitlement
        × api/auth/endpoint
        × model capability/reasoning/max-output
        × selection/default/draft/session/queue
        × recovery/persistence/delivery/workspace
```

Do not directly expand into global flute Caldwell. The model uses the following equivalent types of signatures:

```text
provider access profile
+ API transport profile
+ auth profile
+ model capability profile
+ reasoning wire profile
+ context/max-output profile
+ lifecycle/recovery profile
+ product operation profile
```

Generating rules:

1. First round of pairwise, covering each behavioral dimension and sharing owner.
2. Provider/API/reasoning, Registry/session/queue, remote/recovery Like high-risk relationships do 3-wise.
3. It's only for express statements. cross-product Innerly expand full Cartesian.
4. Colours, themes, languages, videos, keyboards/mouses, etc. are used to share UI dimensions, and are not combined with all models.
5. `accepted` To get into the formal world. E2E;`undefined` Decision-making must precede it; `bug-candidate` The product contract is required to confirm the return.
6. Each cut must have a clear guard or invariant and cannot be deleted on the grounds of "too many combinations".

## First high-risk case

YAML has been inserted into the full picture. The main lines that should first land are:

| Case             | scene                                         | Evidentiary focus                          |
| ---------------- | --------------------------------------------- | ------------------------------------------ |
| MSR-REG-001      | Personal custom Provider Select and Start     | UI, Registry, real, relevant body, durable |
| MSR-REG-002      | Two. Provider Model with the lower name       | provider/model Full Identity               |
| MSR-REG-003      | Remote Registry positioning no fallback local | target Host authority                      |
| MSR-REG-004      | Built-in/Account Revision doesn't match       | atomic Registry publish                    |
| MSR-AUTH-002     | reservation reservation saving action         | plan gating                                |
| MSR-REASON-001   | GLM-5.2 max/high/nothink                      | reasoning wire mapping                     |
| MSR-REASON-002   | Qwen/Kimi/MiMo toggle                         | extra-body minimal projection              |
| MSR-REASON-003   | Anthropic fixed/adaptive budget               | Max output with thinking but               |
| MSR-REQ-001      | modality/tool/structured output               | adapter preflight + request body           |
| MSR-DRAFT-002    | First sent after Draft cut                    | createSession/firstInput freeze            |
| MSR-SESSION-002  | noop/stale/duplicate/failed switch            | protocol ACK/CAS                           |
| MSR-SESSION-003  | Switch barrier competes with send             | command ordering                           |
| MSR-SESSION-004  | provider.notInRegistry Once. refresh/retry    | remote identity                            |
| MSR-SESSION-005  | stream tangent                                | in-flight model immutability               |
| MSR-QUEUE-002    | Desktop + mobile busy input common FIFO       | CommandInbox + delivery                    |
| MSR-RECOVERY-001 | Anthropic unsigned reasoning repair           | canonical history immutability             |
| MSR-RECOVERY-002 | empty completion retry                        | exactly-once output                        |
| MSR-REMOTE-001   | Now, remote workspace isolation               | workspaceKey + reconnect                   |
| MSR-SURFACE-001  | Automation Run after saving                   | record/run snapshot                        |
| MSR-SURFACE-002  | Subagent Inheritance/Specific Model           | child authority/provenance                 |
| MSR-OFF-001      | Hide Off-Peak Internal execution              | hidden Registry + ticket                   |
| MSR-SIDE-001     | Title Force no reporting                      | sidecar projection                         |
| MSR-SIDE-002     | Git part visual thought semantic              | querySource-specific behavior              |

## 7. Implicit decision-making audit findings

The last edition, with only 3 hard blockers, did overstretch the range. There are 114 pieces of data that are now maintained individually, but they're not all for the 114 product-by-product board:

| Classification         | Number  | Meaning                                                                                      | Next                                                                        |
| ---------------------- | ------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `undefined`            | 64      | The act of the real product is not defined and must be decided first.                        | 3-7 items per round                                                         |
| `contract-conflict`    | 12      | Old and new specs, realized, existing case conflicting                                       | First you identify the authoritative calibre, then change the document/test |
| `resolved-needs-proof` | 38      | There is a strong design or a tendency to achieve, and no product should be asked repeatedly | Use it. unit/integration/E2E/Log certification                              |
| ** Total**             | **114** |                                                                                              |                                                                             |

### 7.1 Twelve contractual conflicts that need to be settled first

- Registry:`DEC-019`,`DEC-020`,`DEC-021`, whether the old Legacy source, the office scope and the atomic public are still valid.
- Entitlement:`DEC-030`Old I56/I58/I61 is the current behaviour of the Silent fallback.
- Reasoning:`DEC-041` Declared as frozen Submission; queue not to use the latest consumption Session Select Rewrite already in line Provider, Model And think deep.
- Session:`DEC-046` Queitem Provider, Model With thought press admission freeze.
- Product surface:`DEC-065`,`DEC-066`,`DEC-067`, Automation/Subagent Inherit and Recent writing point.
- Migration:`DEC-091`,`DEC-092`Old snapshot/case How to recategorize and migrate.

The current chain of evidence in the Queue conflict is:

```text
accepted input
      │
      ▼
CommandInbox admission
      │ freeze complete Submission: provider/model/thought
      ▼
queue wait ───────────────┐
                          │ refresh latest provider facts/credentials only
                          ▼
                   ModelFactory
                          │
                          ▼
                 request + provenance

desktop-continuous ─────┐ The business facts are the same
web-remote-replayable ───┘ Only changes the delivery and recovery boundaries of snapshot/gap/owner
```

Newer Provider interaction design,`conversation-product-state-space.md` and current `input-intent.ts` Supporting the freezing of submissions; `conversation-protocol-declaration.md` / `conversation-product-protocol.md` Harmonized as `queuedSubmissionPreservesSelection`. And so... `MSR-QUEUE-001` You can enter the text in the syntax of frozen submission E2E.

### 7.2 64 edge domain

Full questions, options, suggestions, evidence and blocking case-by-case in backlog. Coverage includes:

1. Empty Selection, Recent, Host proposed, draft default, provider/model Same name and draft atom roll back.
2. After Picker opens, Registry changes, disabled/deprecated, revision, old snapshot and remote target host economy.
3. Organisation level, account switching, OAuth refresh, individual key/Team agent, organizational policy and operation level capabilities.
4. missing/default/explicit-off thought, effort/budget Prioritization, nonthinkwire, resoning with tools/schema Conflict.
5. Queue admission, FIFO, Guide baseary, cancel/stop/timeout, Edit/Retry I'm not sure if I'm going to be able to do this.
6. Automation, Subagent, Off-Peak, Bot/TUI/CLI, MCP, Git commit, Title, Verifier, Memory.
7. I don't know what you're talking about, desktop continuous and mobile replayable, shared-host attachment, workspaceIdentity, remoteSessionId, owner/lease, gap recovery.
8. Long list sorting/search/keyboard/touch/accessible, two themes/i18n/A narrow screen, as well as migration, coordination ID, dissensitization logs, error classification and running report.
9. Node policy: Configured Default schema/Damage/legacy import/watcher/disposeand Built-in Release Bundled/Active/LKG I'm not sure if I'm going to be able to do this, but I'm not sure I'm going to do it.

The first round recommended the following seven decisions, the answers of which would affect Cartesian cuttings the most:

1. `DEC-046`: decided to freeze the Submission; Provider Configure in Model Reads the latest facts when creating.
2. `DEC-067`\_Other Organiser ACK Also write when acceded Submission.
3. `DEC-030`: Do not use explicit mode to allow silent fallback.
4. `DEC-066`: Subagent's undisclosed source of inheritance.
5. `DEC-001`: There is no empty status and dispatch at any selectable mode.
6. `DEC-016`: Provider endpoint/config Impact of changes Model.
7. `DEC-091`: Old snapshot missing provider/thought How to recover when you have the information.

### 7.3 29 items of calibre that require evidence

These are not "question another product preference" but add to test or run-time evidence: ModelSelect round-trip Recent's accepted-Submission Time. Provider Config. Model The Unchangeable, Reasoning Repair, Edit/Retry Copy full self-action, cross-section, Automation/Subagent/Off-Peak Segregation, remote snapshot authority, workspaceKey Moving, dissensitizing logs and pruning report.

## 8. Graph Drift and scope gaps

- There is no live codegraph index, so this directory is marked as source-reading/rg evidence; Could not close temporary folder:%s
- `OffPeakEditView` is the actual model selection portal, but the independent profile of the model is incomplete.
- Login, Bot, official. MCP The actual model consumers, Gitcommit, Title, Goal Verifier, Project Memoory, but the current graph only partially expresses them and model-selection is semantic.
- Old client-config,`magic_name`, fallback, tombstone-related paths can only be used migration/legacy This is not supposed to be the present. Provider The source of Registry.
- This time, add a new backlog dedicated to the code graph by spec, resolver, input-intent The hidden edges that ModelFactory and CaseCatalog find, do not slip them into a single. `surface` Factor.
- `packages/provider-node` It's not a simple file storage: it's also determined that Bundled/Active Release, remote sync case and registry start-up availability; So add `DEC-098`–`DEC-114`, can't cover only the renderer picker.

## 9. E2E Rule of handover

Model-specific official E2E Need to follow existing conversion E2E Workstream:

1. First, accepted case setup/action/assertion And at least one non-UI layer of evidence.
2. Provider Request for use case-local fixture; Normal function use `fast-text`, time-sequencing scene used `controlled-stream`, the malfunction scene is used `fault-stream`.
3. UI-only picker/keyboard Case Visible Declaration `providerRequestPolicy: none`, cannot cover the gap with an empty fixture.
4. Disktop case default `desktop-continuous`; Remote Case Additional Authentication `web-remote-replayable` It's... snapshot/gap/owner boundary.
5. Just... provider/model Representative of Capability signature case E2E; Map Details by provider-unit and adapter-wire Test coverage.
6. First through fixture check and local play, then enter promotion/Docker preset.

Current Not Generate `manual-review/pending` Spec, because Queue requires, old fallback, Recent Timing, Subagent/Automation There are still outstanding/conflicts with regard to the issues of inheritance, legacy snapshot migration. After these questions have been decided, we'll see. YAML . The accessed cases are returned to the specific case datalog and covermatrix.

## 10. Order of follow-up

```text
YAML factor catalog
        │
        ▼
Decision backfilling (undefined/contract-conflict)
        │
        ▼
Implementation proof (resolved-needs-proof)
        │
        ▼
Generate legal combinations + pruning report
        │
        ▼
Dispatch unit / integration / desktop E2E / remote replay by owner
        │
        ▼
Backfill conversation case catalog + coverage matrix
```
