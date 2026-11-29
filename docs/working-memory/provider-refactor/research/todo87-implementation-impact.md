# Todo 87 Implementation of the impact record

## Feature Summary

Intent: Restore the same model experience after switching D 02 account, retaining the original selection/executed selection boundaries after reconfiguration. Capability, judgement and pruning See Todo 87; current as implementation-handoff. The change layer is option-source, validation, recovery, commit-effect; no change in schema. The seeds are: ModelSelectionFacade, useDraftConfigControl, dispatchCronRun. Excluded: pre-sync, cross-account exchange, history/request reinterpretation of the fixed request.

## UI Surface Matrix

| The scene/entry point                   | Sharing the achievement                    | Original intent owner / Initial                                                              | The border is closed, submitted and lasting                                                                            | Isolation                                                 |
| --------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Composer / SessionPane                  | Selection Service + Public Hook with input | SCOPE DRAFT; Session only for the first time seed, new draft along Recent/Configured Default | View derivatives; accepted only valid values are used, and edit is not covered during the ACK                          | WorkspaceIdentity,Session;continuous/replayable Unchanged |
| scheduled taskedit / AutomationEditView | The same Service/hook                      | Form template selection; already saved with Workspace mode                                   | Active save changes the long-term configuration; the backend first sends before it parses and fixes the run            | Not to be confused with form and run                      |
| Bot / Wiki                              | The same service                           | Selection of the domains                                                                     | Preparation new execution time parsing; except for fixed execution                                                     | The conversation is not about the usual conversation.     |
| The Subagent is obviously               | Keeping existing Agent validation          | Profile Selection                                                                            | This round does not receive account correspondence; users have decided to design protocol access separately afterwards | Unidentified modelcontinue inheritance Parent             |
| List of times to be executed            | Read only validation as original           | Taskselection + has been received                                                            | Non-final execution check reserved; read unclaimed                                                                     | Z.AI/account provider not switched Provider/Ticket        |

## Shared And Divergent Behavior

The public is the candidate source, the ID matching, the default level space and the input/host alternate spacing; different domains are submitted and save boundaries. The UI does not share effectiveSelection for a particular consumer; ordinary menus continue to filter hidden, only using the original hidden Provider in the restricted path when clicking. The initial of a new selection is not the same as the intention to fix it.

## Feature Relationships

| Levels         | Relationships                                                         | Conditions and evidence                                                                                                                            |
| -------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect   | Account/Config → Registry Snapshot → Facade → Service/hook → Composer | The following is a list of the most commonly used names in the country of the country of origin: `providerRuntime.ts` `facades.ts`                 |
| must-inspect   | Scheduler → Host → run Fixed → Dispatch                               | Fixed after the first time the Host sent the parser; scheduler/manual claim not pre-freezed, run not replicated                                    |
| must-inspect   | OffPeak list/get/sync → repairLegacyModelSelections                   | There is a new selection of only derivative diagnoses, no longer invalidated by the read-trigger; the real old structure of migration is retained. |
| should-inspect | Bot/Wiki preparation → Service                                        | Not just changing settings controls                                                                                                                |
| conditional    | The Subagent override is obvious.                                     | Parent inheritance without override, without recurrent account override                                                                            |

## State Owners And Commit Sinks

| state                      | Authorized Owner             | Write the border                                                                            |
| -------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------- |
| Account/Registry           | target Host applied snapshot | Source refresh, non-calling persistence                                                     |
| Composer's original intent | Renderer scope draft         | User edit; matching the original intent of the accepted feedback; root promotion            |
| Effective selection        | Single read/consumer         | The report also highlights the importance of the country's economic and social development. |
| Run on time                | AutomationRepo               | First fixed; run retry not reconforming                                                     |
| Active Model/Submission    | CLI / Submit this time       | The model is fixed by Registry validation only and is silently changed.                     |

## Must-Preserve Invariants

No persistencemigration; default default default is not fixed; temporary failure is not disguised as empty; no Provider-named guess; no pre-send sync is introduced; the endpoints still share the Host, delivery profile unchanged. verify the corresponding SR 87 - 01 14; the actual result is recorded in the Todo 85 audit table, and the unexecuted E 2 E is not counted for approval.

## Codegraph Evidence

The codegraph tool is not available and has been used to track the jumps of 1 along the above seeds using rg/read. The direct caller for the Service is UI hook, Bot, Host automation; Composer All original selectionwrite is encoded by useDraftConfigControl. This table does not show the results of the survey. 2

## Graph Drift Candidates / Graph Delta

Unified valid selection is marked with precise code seeds in the Feature Graph; Composer, Automation, Bot, Wiki access, Off-Peak only protection; explicitly excluded by Subagent at the user's discretion. The codegraph is not available, verify YAML, file/symbol seed, and do not fake the completion of the index query.

## Unresolved Questions

Clearly, Subagent has confirmed that the Host account is missing; users decide to keep the original validation and then access separately. It does not extend the protocol, nor does it perform a semisets of automatically responding settings pages.

## Planning Handoff

Spec:selection-state.md Added Implementation Contracts; Catalogue/coverage:SR 87 Updated to True Evidence;E 2 E Running Air, New Candidates Reserved pending for Artificial Transmission; Decisions, Submissions and Reports See Todo 85 Audit Table. The first is that the electron is not a complete linear system.

## The new generations of Wiki are bounded by 2026-09-07)

New generation (with new round of task_complete trigger) starts by parsing the original selection of the generated settings and fixing the current round configuration; subsequent pagerequest repeats the configuration. The default page of the same Wiki is continuous with history generating selection, without re-matching with current accounts. Read/display not modified Wiki, Chat or Recent. ModelClient separately provides newly generated configuration resolution with a fixed configurationread, shared target host read and configuration projection, and no additional account matching rule.
