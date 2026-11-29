# Status Panel Todo Focus Window Boundaries

## Feature Summary

| Field                 | Value                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Resume original design definition of Status Panel Todo streamline windows instead of fixing the first 4 and then extending them all   |
| User-visible surfaces | V4 `ConversationStatusPanel` and the process blocks                                                                                   |
| Existing docs         | `docs/ui/chat-summary-panel.md`, SP case catalog / coverage matrix                                                                    |
| Existing code owners  | `ConversationStatusPanel.tsx` renderer-local (a) Presentation of the status; `conversationStatusPanelModel.ts` Keep complete snapshot |
| Out of scope          | CLI TodoWrite, session protection, durability, dektop continuous / mobile delivery protocol                                           |

## Clarification Log

| Round | Question                                                      | User answer                                                                             | Boundary fixed                                                              | Follow-up needed |
| ----- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------- |
| 1     | Whether to restore Show 4                                     | Confirm recovery.                                                                       | First found that V4 had severed 4 articles                                  | no               |
| 2     | Simplify to the first 4 + show more equal to old design       | Users point out that there are significant differences from original design definitions | Simplified achievement rate bug-candidate                                   | no               |
| 3     | Whether or not the original design is interactively completed | "Recognition, complete with Goal"                                                       | Adopt `>6` Focus 3, Up and Down Independent Collapse, Snapshot Update Reset | no               |

## Boundary Decisions

| Boundary                | Decision                                                             | Includes                                    | Excludes / prunes                                              | Source                 |
| ----------------------- | -------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------- | ---------------------- |
| Streamlining thresholds | Total Todo `> 6` It's just a matter of time before it's too late.    | 0-6 full display                            | Fixed 4 Windows                                                | `6f32518d4c` + user    |
| Focus                   | Priority `inProgress`, or the first one is not finished, or the tail | Focus item and adjacent follow-up context   | completed-first Reorder                                        | `5728558169` + user    |
| Default Window          | (a) Article 3 of the same order; Fill Back Up Up When End            | Minimum 3 (when total number allows)        | Always "Current + the latter two" leads to an insufficient end | `da2360cfa0`           |
| Collapse Groups         | Two sets of windows to expand independently / close                  | Original Location Animation, Counting Texts | Single Show More Whole Switch                                  | `55f4f6c999` + user    |
| snapshot update         | id / Contact / status restores two groups after change               | renderer-local reset                        | Write session, stone or protocol                               | user + legacy behavior |
| Multi-end               | Desktop and mobile Web reuses the same ender algorithm               | Keep pressing the existing boundaries.      | replayable/continuous Operating fork-lifting                   | renderer invariant     |

## Domain Scope

| Domain                  | Include?            | Why it can change behavior                             | Primary sources                  |
| ----------------------- | ------------------- | ------------------------------------------------------ | -------------------------------- |
| Conversation/session UI | yes                 | Todo snapshot driver visible window                    | protocol declaration, SP catalog |
| UI shell / responsive   | yes                 | Long Case, Collapse Line and Block Scroll Height       | `DESIGN.md`, chat summary spec   |
| Persistence / protocol  | no                  | No new authority this time.                            | renderer-local invariant         |
| Mobile replay recovery  | representative only | Rebuilds the same default window for the same snapshot | SP08 Boundary                    |

## Concept Map And State Owners

```text
CLI TodoWrite snapshot
        |
        v
ConversationStatusPanelModel.displayItems (complete original sequence, authoritative UI input)
        |
        v
Todo focus partition (pure derivation)
  completed-prefix | focus-window | waiting-suffix
        |                 |
        +---- renderer-local open state ----+
                         |
                         v
              StatusSection scroll viewport
```

| State / fact                   | Authority                           | Mirrors / caches                  | Evidence                                   |
| ------------------------------ | ----------------------------------- | --------------------------------- | ------------------------------------------ |
| Todo content, sequence, status | V4 `PlanState.items` snapshot       | status panel model                | model unit test                            |
| Three-part window boundary     | pure partition helper               | none                              | focused unit test                          |
| Up-down folding switches       | `PlanStatusItems` React local state | none                              | component interaction / runtime DOM        |
| delivery profile               | host attachment                     | renderer receives same projection | existing SP08; pruned from business matrix |

## Candidate Combinations And Pruning

| Candidate ID | State                                              | Event                             | Expected effect                                                                        | Status   |
| ------------ | -------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------- | -------- |
| TFW01        | 0-6 Todo                                           | render                            | Show all in snapshot order without grouping switch                                     | accepted |
| TFW02        | > 6, exists inProgress It's in the middle.         | render                            | Focus 3 continuous, fold back and forth                                                | accepted |
| TFW03        | >6, inProgress At the end                          | render                            | Back-to-back, still showing 3 consecutive entries                                      | accepted |
| TFW04        | > 6, none inProgress There's a pending             | render                            | Focus first incomplete entry                                                           | accepted |
| TFW05        | > 6, fully programmed                              | render                            | Focus last three, prefix to expand                                                     | accepted |
| TFW06        | Compact Status                                     | Expand Up / Down Group            | Two sets of independent changes without prejudice to the other group or original order | accepted |
| TFW07        | Any grouping started                               | snapshot id/content/status Update | Two sets to reset and recalculate windows                                              | accepted |
| TFW08        | desktop / mobile, local / remote, provider / model | Same snapshot                     | Ender, the results are the same.                                                       | pruned   |

Cuts: Todo focus window only `PlanState.items`, does not send command, does not read workspace, provider, durable source. Desktop continuous and mobile only affects how snapshot arrives and does not change the derivative of the same snapshot; Override with sure helper + reponent, move overlay by SP08 Specialized responsibility.

## Accepted Cases

| Case ID | Setup                                                           | Action                                     | Assertions                                                                                | Evidence layers         | E2E status |
| ------- | --------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------- | ----------------------- | ---------- |
| SP14    | Combined status of articles 6 and below                         | Start-up process                           | All visible, non-repeated lines in original order                                         | UI + model              | planned    |
| SP15    | 7 or more and the current item is at the beginning/ centre/ end | Start-up process                           | 3 consecutive windows are located correctly and tail is filled backwards                  | UI + pure partition     | planned    |
| SP16    | There's a project on the focus window.                          | Independently click top-down folding lines | Counterpart Expand / Roundup, another group remains unchanged, and the order is unchanged | UI + model              | planned    |
| SP17    | Any folding group has been expanded                             | Todo id/content/status Update              | Two sets to close again, with a new snapshot to rerun the window                          | UI + snapshot signature | planned    |

## E2E Handoff Notes

- Provider Follow-up formality E2E TodoWrite replay can be used to generate 7 Todos and to update the central state.
- File-system Fixture: Not required.
- Timing Strategy: Pure renderer interactivity does not depend slowly SSE; snapshot updates case using two certainty processes.
- Review ricks: Must measure that the double-bar long case folding lines are still visible and mobile phone overlay does not spill horizontally.
- Current phase of realization by component/model test with desktop CDP Runtime inspection is the main reason not to misstate planned as official E2E covered.
