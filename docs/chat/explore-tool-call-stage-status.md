# Explore Tool Grouping Stage Status

## Release Status

The feature is currently enabled by default in user settings. The "Group exploration tools" setting in Settings persists as the app-level `toolGroupingExploreEnabled`; when missing, `ENABLE_EXPLORE_TOOL_CALL_GROUPING=true` is the fallback. When off, Read/Search and read-only Shell keep their original independent tool rows, and tool classification, lifecycle, protocol, and session persistence are all unchanged.

## Feature Summary

| Field                 | Value                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Change                | The Explore parent group changes from "child tool status aggregation" to "visible stage boundary + current work segment state" |
| User-visible surfaces | The shared v4 conversation renderer on desktop `desktop-continuous`, ordinary Web, and phone `/remote`                         |
| State owner           | The V4 projection holds the original rows and turn header; the renderer derives only the Explore parent display state          |
| Out of scope          | Does not modify child tool status, Execute status, protocol, runtime, snapshot, replay, or persistence                         |

## Problem

A single read-only tool keeps its original tool row; the Explore parent group is established only after the second consecutive read-only tool arrives. After the parent group is established, if the current children have all completed and the next read-only tool has not yet appeared, the old implementation briefly jumped from "exploring" to "completed" and then back to "exploring". Explore expresses one exploration stage of the model, and the parent must not misjudge the model gap between child tools as the end of the stage.

```text
Read completed
     |
     +-- work segment still running + no visible boundary --> Explore in_progress
     |
     `-- visible non-Explore boundary / segment terminal ----> Explore completed
```

## Boundary Decisions

| Boundary         | Decision                                                                                                            | Includes                                                           | Excludes / prunes                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------- |
| Group threshold  | At least two consecutive Explore-compatible rows create the parent group; a single item keeps its original tool row | Consecutive combinations of Read/Search/readonly Shell             | An empty-shell parent group with only one child       |
| Running          | Explore is at the tail of the current visible work chunk, and that chunk is still the tail of a running segment     | The model gap where all children are completed                     | Does not require any child to be running              |
| Completed        | Any visible non-Explore row appears after Explore, or the segment has terminated                                    | Execute, Write/Edit, Agent/Todo, assistant text, visible reasoning | Hidden non-first reasoning does not form a boundary   |
| Child lifecycle  | Each child continues to show its own pending/running/success/error/cancelled                                        | Failure details, approvals, output                                 | Child status no longer decides Explore parent running |
| Stopped fallback | When terminal Explore children include cancelled, the parent may show stopped                                       | No running segment                                                 | No new independent turn-stop protocol field is added  |
| Execute symmetry | Execute uses the same visible stage boundary to derive parent state                                                 | Running tail, visible boundary, segment terminal state             | Tool classification and summaries remain independent  |

## State And Event Flow

```text
visible assistant work rows
          |
          v
collect consecutive Explore rows
          |
          +-- next visible row is non-Explore ------> completed
          |
          +-- group is chunk tail, but a later flow
          |   item/text ends the visual stage ------> completed
          |
          +-- group is true segment tail
          |   && segment state is running ----------> in_progress
          |
          `-- segment terminal ---------------------> completed/stopped
```

Callers must explicitly tell the row builder whether the current chunk is the "true tail of a still-running segment". Passing only `segment.workStatus.state === running` is not enough, because after an assistant history chunk there may already be assistant text, following rows, or other flow items.

## Accepted Cases

| Case ID | Setup                                                                                             | Action                        | Assertions                                                                                                                      | Evidence         | Status       |
| ------- | ------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------ |
| ETS01   | Two consecutive completed Reads are at the true tail of a running segment                         | Build work items              | After the second item arrives, Explore is created and the parent stays in_progress                                              | UI unit          | covered-unit |
| ETS02   | Execute/Write/other visible tools appear after Explore                                            | Build work items              | The previous Explore is completed                                                                                               | UI unit          | covered-unit |
| ETS03   | Assistant text or visible reasoning appears after Explore                                         | Build flow/chunk              | Explore is completed                                                                                                            | UI unit          | covered-unit |
| ETS04   | Only hidden non-first reasoning exists between Explore children, and the segment is still running | Turn reasoning off            | Explore still aggregates and stays in_progress                                                                                  | UI unit          | covered-unit |
| ETS05   | A child is still running, but a non-Explore boundary has already appeared after it                | Build work items              | The Explore parent is completed; the child itself is still running                                                              | UI unit          | covered-unit |
| ETS06   | Explore is at the tail of a terminated segment                                                    | cold/live render              | The parent is completed; stopped when there is a cancelled child                                                                | UI unit          | covered-unit |
| ETS07   | Execute children running/completed                                                                | Regression in the same change | Execute uses the same stage boundary; classification and details remain independent                                             | UI unit          | covered-unit |
| ETS08   | desktop/replayable get the same rows and segment terminal fact                                    | Renderer build                | The same Explore parent state; delivery/recovery unchanged                                                                      | shared invariant | partial      |
| ETS09   | After Explore, a running Shell row arrives whose command has not arrived yet                      | Stream-complete the command   | The unclassified stage is fully transparent; readonly merges into the original Explore; Explore ends only after execute appears | UI unit          | covered-unit |

## Pruning Decisions

| Decision ID | Pruned combinations                                | Guard/invariant                                                                             | Representative coverage             |
| ----------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------- |
| ETS-P01     | Full permutations of Shell/Read/Search tool names  | The existing `isExploreToolCall` handles classification                                     | Read + readonly Bash representative |
| ETS-P02     | theme/locale/OS/workspace types                    | State derivation has no copy, theme, or platform branches                                   | focused UI unit                     |
| ETS-P03     | continuous/replayable network permutations         | Uses projected rows/turn facts and does not modify transport                                | shared renderer + existing STIP03   |
| ETS-P04     | Full permutations of Execute tool types and states | Execute reuses the stage-boundary function; classification/summaries verified independently | Execute representative unit         |

## E2E Handoff

- The first version uses deterministic row/chunk builder focused tests.
- Formal E2E can use a controlled stream: first complete Read and Grep consecutively to establish Explore, then delay the third read-only tool and assert that Explore does not show completed during the gap; then send a non-Explore Bash and assert that Explore closes.
- Real phone gap/snapshot continues to be proven by existing replayable cases, not replaced by a desktop fixture.
