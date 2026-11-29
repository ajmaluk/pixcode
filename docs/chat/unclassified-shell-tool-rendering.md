# Unclassified Shell tool rendering

## Feature/change summary

| Field                 | Value                                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Fix the flicker in v4 conversation where a Shell tool first shows as ordinary Bash/Shell before its command arrives, then merges into "Explore" |
| User-visible surfaces | Desktop `desktop-continuous`, ordinary Web, and mobile `/remote` `web-remote-replayable` conversation work items                                |
| State owner           | The CLI v4 projection holds `ToolCallRow`; the renderer only derives whether the current row is visible and whether it belongs to Explore       |
| Out of scope          | Does not modify the tool input protocol, delta cadence, tool execution timing, permission, relay/main, or snapshot schema                       |

## Clarification log

| Round | Question                                                 | User answer     | Boundary fixed                                                               | Follow-up needed |
| ----- | -------------------------------------------------------- | --------------- | ---------------------------------------------------------------------------- | ---------------- |
| 1     | Handle only Bash or the whole Shell family               | All Shell types | Handle uniformly by `resolveToolCallIdentity(...).family === "shell"`        | no               |
| 1     | Show a final failure or denial that never gets a command | Show            | Error/denial results take priority over the pending-classification hide rule | no               |
| 1     | Are desktop continuous and mobile replayable consistent  | The same        | Both delivery profiles use the same renderer visibility contract             | no               |

## Domain scope and concept map

| Domain/concept                | Owner                                    | Contract                                                                                                                        |
| ----------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Conversation/session behavior | CLI ProductProjection                    | `tool_input_start` may first produce a `ToolCallRow` with only a tool name and no command                                       |
| Rendering/performance         | renderer `buildAssistantWorkRenderItems` | An unclassified Shell is a temporary input state, not the final product classification of an ordinary Shell                     |
| Permission/tool               | shared tool identity                     | All Shell tools converge through family; non-Shell tools such as Read/Write are unaffected                                      |
| Mobile replayable             | delivery profile + renderer              | replayable may filter live `inputText` deltas, but once the final upsert/snapshot arrives it uses the same classification rules |

```text
tool_input_start { toolName: Shell, command: absent }
  -> ToolCallRow(inputStreaming)
  -> renderer: defer

tool input becomes classifiable
  |-- readonly command -> Explore group
  `-- other command    -> Execute group

tool reaches error/denied without command
  -> visible error row
```

## Dimensions and candidate decisions

| Candidate ID | Row state                                  | Shell input              | Expected effect                                                                      | Status   |
| ------------ | ------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------ | -------- |
| USR01        | `inputStreaming` / `running`               | command absent           | Produces no visible work item; waits for later row updates                           | accepted |
| USR02        | nonterminal                                | readonly command         | Immediately merges into the Explore group under existing rules                       | accepted |
| USR03        | nonterminal                                | non-readonly command     | Immediately enters the Execute group                                                 | accepted |
| USR04        | `error` / denied result                    | command absent           | Shows the error Shell row; does not swallow the error body                           | accepted |
| USR05        | desktop continuous / web remote replayable | any terminal state above | The same row input yields the same visible result; each delivery semantics unchanged | accepted |

## Pruning decisions

| Decision ID | Pruned combinations                                        | Guard/invariant                                                                                            | Representative coverage                               |
| ----------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| USR-P01     | All permutations of tool names such as Bash/execute/shell  | `resolveToolCallIdentity` has already converged them into the Shell family                                 | family representative cases + existing identity tests |
| USR-P02     | theme/locale/OS/workspace types                            | The guard is a pure row derivation with no copy, layout, or platform dependency                            | focused renderer unit test                            |
| USR-P03     | All physical-network permutations of continuous/replayable | This change does not modify transport; the final row's renderer contract is the same                       | renderer unit + existing STIP03 profile closure tests |
| USR-P04     | permission UI behavior                                     | permission/elicitation have independent blocker surfaces; this change only decides conversation work items | existing permission tests                             |

## Accepted cases and evidence

| Case ID | Setup                                                                                      | Action                                                                                   | Assertions                                                                                                                                      | Evidence layers                          | E2E status             |
| ------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------- |
| STIP04  | A v4 running turn receives Shell `tool_input_start` with no command yet in input/inputText | The renderer builds work items; then readonly and ordinary commands are supplied in turn | First frame has no Bash/Shell; after the readonly update only Explore appears; after the ordinary command update only the Execute group appears | UI row derivation + runtime log ordering | partial (focused unit) |
| STIP05  | Shell row has no command and its state is error/denied                                     | The renderer builds work items                                                           | The error row is visible, and the error body continues to be shown by the tool error surface                                                    | UI adapter + tool error rendering        | partial (focused unit) |

## E2E handoff

- No new conversation E2E this time; the core guard is a pure deterministic row-to-render-item function, regressed first by focused unit tests.
- If upgraded to a formal E2E later, use the `controlled-stream` fixture to send `tool_input_start` and command deltas separately, asserting both that Bash copy is absent in the first frame and that only one stable work item appears after classification.
- Real mobile gap/snapshot recovery still follows STIP03; a desktop continuous fixture is not used to impersonate physical replayable proof.
