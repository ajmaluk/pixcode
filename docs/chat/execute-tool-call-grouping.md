> Retired: conversation tool aggregation has been removed. For current behavior, see [Tool Display Rendering](../ui/tool-display-rendering.md). The text below keeps only design history.

# Execute Tool Grouping

## Release Status

The feature is currently enabled by default in user settings. The "Group terminal commands" setting in Settings persists as the app-level `toolGroupingTerminalEnabled`; when missing, `ENABLE_TERMINAL_TOOL_CALL_GROUPING=true` is the fallback. When off, non-read-only Shell keeps its original independent tool rows, and classification, command, output/error, protocol, and session persistence are all unchanged.

## Feature Summary

| Field                 | Value                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Change                | Aggregate consecutive non-read-only Shell calls, and let the `Execute` parent use visible stage boundaries and a scrolling command summary |
| User-visible surfaces | Conversation work items on desktop `desktop-continuous`, ordinary Web, and phone `/remote` `web-remote-replayable`                         |
| Existing behavior     | Read-only Shell enters `Explore`; other consecutive Shell calls aggregate into `Execute`                                                   |
| State owner           | The CLI v4 projection holds the original `ToolCallRow`; the renderer derives grouping, summaries, and parent state                         |
| Out of scope          | Does not modify the protocol, tool execution, permission, session persistence, snapshot, relay/main, or runtime                            |

## Clarification Log

| Round | Question                         | User answer                                                                                | Boundary fixed                                                                                                                                                                  | Follow-up needed |
| ----- | -------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1     | First-version scope              | Modify the first version first                                                             | Only aggregate consecutive Shell calls not absorbed by Explore; Write/Edit/ApplyPatch are not included                                                                          | no               |
| 1     | Parent/child summary             | The parent handles overall progress and statistics; children keep single-command summaries | While running, the parent shows the latest command; after finishing, it shows the command count and failure/stop counts                                                         | no               |
| 1     | Parent terminal state            | Follow Explore                                                                             | The parent is a UI container; child failures do not mark the parent failed                                                                                                      | no               |
| 2     | Parent running state and summary | Use Explore's stage-boundary judgment, with scrolling                                      | It stays in_progress while at the visible tail of a running segment; while running it scrolls the latest command, and at stage end it immediately converges to final statistics | no               |

## Boundary Decisions

| Boundary       | Decision                                                                                                                                                                                                                                                                                                | Includes                                                                                   | Excludes / prunes                                                                                        | Source                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Classification | `identity.family === "shell"` and `isExploreToolCall(...) === false`                                                                                                                                                                                                                                    | Non-read-only Bash/Shell/execute commands, or commands not hitting the read-only allowlist | Read/Search/Explore, Write/Edit, Agent, Todo, blocking interaction                                       | user + current code           |
| Continuity     | Only aggregate consecutive Execute rows in the user's currently visible row sequence                                                                                                                                                                                                                    | Hidden non-first reasoning may be crossed                                                  | Visible reasoning, Explore, text, and other tools all truncate                                           | existing Explore contract     |
| State          | When Execute is at the visible tail of a running work segment, the parent is `in_progress`; after a visible boundary appears or the segment terminates, it is completed/stopped                                                                                                                         | The model gap after all children complete                                                  | Child lifecycle no longer decides parent running; errors do not bubble up as failed                      | user + Explore stage contract |
| Summary        | During the running stage, vertically scroll the full `Running <command>`; styling aligns with Explore, the action word uses `text-foreground-subtle`, and the command uses `text-foreground-subtlest`; `Execute` and the summary are always separated by `·`; at stage end, statistics show immediately | `Execute · Running <command>`, `Execute · N commands`                                      | stdout/stderr and specific errors stay only in children; old commands are not replayed at terminal state | user                          |
| Permission     | The permission dialog continues to render a single Execute                                                                                                                                                                                                                                              | Conversation work item aggregation                                                         | Approval identity is not aggregated                                                                      | architecture invariant        |
| Group title    | The parent group uses the cross-platform category name `Terminal` (localized as the terminal label in Chinese)                                                                                                                                                                                          | PowerShell, cmd.exe, Git Bash, WSL, Unix shell                                             | Does not refer to the Windows Terminal app; single Execute child tool copy is unchanged                  | user                          |

## State And Event Flow

```text
ToolCallRow(shell)
        |
        +-- nonterminal + command absent --> defer render
        |
        `-- command classifiable
                 |
                 +-- readonly/explore --> Explore group
                 |
                 `-- other shell ------> Execute group
                                                |
                                  append while next visible row
                                  is also Execute-compatible

Execute parent status
        |
        +-- visible group tail + segment running ------> in_progress
        +-- visible boundary / segment terminal
        |       `-- any cancelled ---------------------> stopped
        `----------------------------------------------> completed
```

The `Execute` parent node is not a protocol tool call and does not correspond to one tool execution. Its key and synthetic tool id anchor to the first child `ToolCallRow`; after streaming appends, only children update, avoiding component rebuilds and loss of expanded state.

## Summary Contract

### Parent

| State                  | Primary summary                                                                                                                    | Status    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------- |
| running                | `Running <command>`; when all children are terminal, fall back to the latest command and vertically scroll the full action summary | Running   |
| completed, all success | `N commands`                                                                                                                       | Completed |
| completed, failures    | `N commands, M failed`                                                                                                             | Completed |
| stopped                | `N commands, K stopped`, while keeping the failure count                                                                           | Stopped   |

The parent does not show stdout, stderr, or specific errors. Failure details continue to be shown by the corresponding child tool card, avoiding duplicated parent/child failure states.

### Child

Children continue to use `ExecuteToolCallBlock`: collapsed, they show the execution action and command; expanded, they show `$ command`.
When the parent group is expanded while in progress, the parent summary shows only `Terminal · N commands`, and the current command is expressed by the child tool summaries below.
It also shows the result or error; a terminal state with no output shows the existing "No output" copy.

## Pruning Decisions

| Decision ID | Pruned combinations                                    | Guard/invariant                                                                                         | Representative coverage                   |
| ----------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| ETG-P01     | Full permutations of Bash/execute/shell tool names     | `resolveToolCallIdentity` already unifies them into the Shell family                                    | Family representative unit tests          |
| ETG-P02     | Mixing Write/Edit/ApplyPatch with Execute              | File writes enter the independent Changes group and keep the original file summaries and undo semantics | Boundary unit tests                       |
| ETG-P03     | Full permutations of theme/locale/OS/workspace types   | Shared renderer + i18n; does not read platform or workspace state                                       | Chinese/English copy and focused UI tests |
| ETG-P04     | Physical network permutations of continuous/replayable | Grouping consumes only final UI rows and does not modify transport                                      | Renderer unit tests + existing STIP03     |
| ETG-P05     | Permission/approval combinations                       | PermissionDialog does not go through the conversation grouping builder                                  | Existing permission tests                 |

## Accepted Cases

| Case ID | Setup                                                                      | Action                                                      | Assertions                                                                                                                          | Evidence layers           | E2E status   |
| ------- | -------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------ |
| ETG01   | A single non-read-only Shell                                               | Build work items                                            | Keep the original Shell tool row; do not create a single-child parent group                                                         | UI unit                   | covered-unit |
| ETG02   | At least two consecutive non-read-only Shell calls                         | Stream-append rows                                          | After the second item arrives, generate the parent group, keep the same parent key/tool id, and keep children order unchanged       | UI unit                   | covered-unit |
| ETG03   | Explore/text/visible reasoning appears on both sides of Execute            | Build work items                                            | Split into multiple groups; do not cross visible boundaries                                                                         | UI unit                   | covered-unit |
| ETG04   | Only hidden non-first reasoning appears on both sides of Execute           | Turn reasoning off                                          | Merge; split when reasoning is turned on                                                                                            | UI unit                   | covered-unit |
| ETG05   | The Shell command has not arrived yet                                      | Build first, then add the readonly/other command            | Hidden on the first frame; afterwards only one of Explore or Execute appears                                                        | UI unit                   | covered-unit |
| ETG06   | Execute is the real visible tail of a running segment                      | All children complete, or more commands keep being appended | The parent stays in_progress; new command summaries scroll vertically                                                               | UI + renderer unit        | covered-unit |
| ETG07   | Execute is expanded                                                        | Render the parent group                                     | Children continue to show command and output/error                                                                                  | renderer unit             | covered-unit |
| ETG08   | desktop/replayable recovery yields the same final rows                     | Build work items                                            | Grouping results are consistent; no new recovery state is added                                                                     | shared renderer invariant | partial      |
| ETG09   | A visible non-Execute row appears after Execute, or the segment terminates | Build work items                                            | The parent is completed/stopped; child running still shows only in details; aggregate statistics show immediately at terminal state | UI + renderer unit        | covered-unit |

## E2E Handoff Notes

- The first-version core is deterministic row-to-render-item conversion and renderer summaries, using focused unit tests.
- If promoted to formal E2E, the controlled-stream fixture should send two non-read-only Bash calls in sequence, insert visible/hidden reasoning between them, and assert the parent group identity, summary, and the two commands after expansion.
- Phone `/remote` must not use a desktop fixture to impersonate replayable proof; it follows STIP03's final-row recovery contract.
