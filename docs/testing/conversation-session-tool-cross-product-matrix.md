# Conversation Session Tool Cross Product Matrix

Objective: To complete conversation-session It's covered under "Hype of Tool Call". The old caliber's all we need. `Read /tmp/pixcode-e2e-readonly-tool.txt` Prove that a single read-only tool exists that does not represent file editing, commands, network failure, plan mode, user queries, session-local Status and failure tool block.

## Cover Borders

Fork by Toolname `packages/shared/src/tool-identity.ts`,`apps/pixcode-cli/packages/core/src/tool/handlers/index.ts` And the planning model tool is the border. The default active tool to overwrite a successful state; The condition registration or current unregistered tool is also entered into the UI fork-drill, but can be used to bind the tool without mixing the tool's operational success rate into the UI spec. Tools that are not exposed to this chain are not included in this matrix.

| Tools             | Default Status               | E2E Input Policy                                                                                                           | Result pattern               | Clean-up requirements                                                            |
| ----------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------- |
| `Read`            | active                       | Read a special fixture file                                                                                                | success                      | Remove Special Directory                                                         |
| `Write`           | active                       | New Special File                                                                                                           | success                      | Remove Special Directory                                                         |
| `Edit`            | active                       | Empty `old_string` New Special File                                                                                        | success                      | Remove Special Directory                                                         |
| `Bash`            | active                       | `printf` Output marker                                                                                                     | success                      | No file written                                                                  |
| `Glob`            | active                       | Match the fixture file in the special directory                                                                            | success                      | Remove Special Directory                                                         |
| `Grep`            | search-branch conditional    | Direct branch search special; EMbedded search branch registry miss failed quickly                                          | success / failed tool result | Remove Special Directory                                                         |
| `WebFetch`        | active                       | Use lawful but private loopback URL (a) Triggering controlled rapid failure; Business success closed by `WF/O10` Overwrite | failed tool result           | No external writing                                                              |
| `TodoRead`        | active                       | Read the current session todo                                                                                              | success                      | session-local; Goal and then use the renderer story to assert history. toolCalls |
| `TodoWrite`       | active                       | Write to Current Session Todo                                                                                              | success                      | session-local                                                                    |
| `GoalRead`        | Current Not Registered       | Empty input; Read the current session goal if you register in the future                                                   | failed tool result / success | session-local                                                                    |
| `EnterPlanMode`   | active                       | Empty input into plan mode                                                                                                 | success                      | Follow-up action and reset before next case `yolo`                               |
| `ExitPlanMode`    | active                       | Non plan Mode Call Down, validation fast failed                                                                            | failed tool result           | None                                                                             |
| `AskUserQuestion` | active                       | Two options for singles, test automatic selection of first                                                                 | success                      | session-local                                                                    |
| `SendMessage`     | conditional                  | Point to non-existent `agent_*`, or failed quickly when not registered                                                     | failed tool result           | session-local                                                                    |
| `Agent`           | conditional/default subagent | Illegal `subagent_type` Avoid a real birth.                                                                                | failed tool result           | None                                                                             |
| `Skill`           | active                       | Loading does not exist skill, authentication speed failed                                                                  | failed tool result           | None                                                                             |
| `Workflow`        | Current Not Registered       | Empty input, if future registration is missing script/name/resumeFromRunId Quick Failure                                   | failed tool result           | None                                                                             |

The fast failure is also included in this matrix because this matrix validates the review UI against tool block+ follow-up compact/fork/goal , does not verify the success of the operations of the external network, sub-agent, skill registry. The semantic of the tool's own success should correspond tool/service is covered by the test.

## Unregistered tool terminal closure

Whether or not the tool appears in provider schema is the fact of two points in time with execution. The model may still return the name of the tool that has been hidden by the Capability branch, configured to thermalally switched off or created by itself; You can't just return. provider-visible Error, must synchronise the closure procedure.

```text
provider tool_use(id)
  -> projection tool row: inputStreaming
  -> executor registry lookup: missing
  -> ToolCallError(id)
  -> projection tool row: error
  -> TurnComplete(success)
  -> cold snapshot / replay profile: terminal
```

| Case ID | Representation status                                                                                                                    | Critical assertion                                                                                                     | Overwrite                                   |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| TLT-01  | `Grep` Unregistered in embedded search branch                                                                                            | Handler failed to publish the same before `toolCallId` It's... `ToolCallError`                                         | core executor focused test                  |
| TLT-02  | There's still a problem. `inputStreaming/pendingApproval/running` Foreground tool, or father turn before rest ground subagent child tool | `TurnComplete` Foreground line closing as error/cancelled; Remark child tool and allow late entry of the terminal line | bootstrap projection/profile test           |
| TLT-03  | Just turn over 60 lines, cold tail missing `turnHeader`                                                                                  | terminal `session.phase` Pressing line level running fallback, not showing ChatLoating                                 | UI focused test + desktop cold snapshot E2E |

Crop: desktop E2E 60 copies embedded-search `Grep` Registry miss plus one necessarily unregistered Grep sentinel represents all unregistered tools and uses 61 similar calls to stabilize across the 60-line tail window; `Workflow` Continues not to enter the official TX tool collection. Replayable cell phone only TLT-02 , do not copy GUI or relay reconnect.

## Forkboard scene

| scene                | Initial Action                                                                                       | Follow-up Actions                                           | Critical assertion                                                                                                                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compact-after-tool` | Sends a plant, replay with a tool marker back to the specified tool_use, then back `upstream-e2e-ok` | `/compact`                                                  | Existing tool block; compact marker `started` -> `completed`; Compact request includes tool marker                                                                                                                                                                                                            |
| `fork-after-tool`    | Ibid.                                                                                                | fork inclusion `upstream-e2e-ok` It's an important message. | New task/session id is different; Keep raw session original user program, associate token and corresponding tool block                                                                                                                                                                                        |
| `goal-after-tool`    | Ibid.                                                                                                | `/goal E2E_TOOL_CROSS_PRODUCT_GOAL_*`                       | (a) Target objective update; The history of the original tool still exists; I won't. `/goal` When common view leaks `EnterPlanMode` Retain the syllable of the plan, with only the assertion that the target update is not required; `TodoRead` Empty result can be reserved only as renderer store toolCalls |

## Guide x Tool Result Watch Overwrite

The consumption board of the book depends on "one-time complete tol result watch" and does not depend on the specific tool name. Therefore, each tool in the above table is not fully organized with the guide; Prove common nonvariables using three equivalent categories: successful single tool, successful parallel watch, failed tool result.

```text
tool calls emitted: T1, T2, ... Tn
  -> commit result(T1)
  -> ...
  -> commit result(Tn), success or failure
  -> batch terminal
  -> drain waiting guides (turn-steering.md「Drain boundary」)
  -> next provider request in the same product turn
```

| Case ID | Tool shape                       | Guide timing                        | Critical assertion                                                                                                                                                                     | Status                                |
| ------- | -------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| GTB-01  | single readonly `Read` success   | Tool call previously appointed      | `ToolCallResult` Before `TurnSteerDrained`, Drrain before sending the next document                                                                                                    | pending: GS/P06 controlled-stream     |
| GTB-02  | two parallel readonly tool calls | Two sibling periods already covered | Individual sibling does not finish; Press admission after all results FIFO Take out all the pending terms at once                                                                      | missing                               |
| GTB-03  | deterministic failed tool result | previous or ongoing exercise        | But it's still part of the catch strategy. Failed facts submitted first, then Delhi has been waiting for the figure                                                                    | missing                               |
| GTB-04  | text-only model step, no tool    | Can not open message                | text-only (a) Ansistant first; Press later on FIFO Check out all the pending terms at a time, add them to the list by article and start the next project request                       | core covered; desktop pending: GS/P06 |
| GTB-05  | two guides + two tool batches    | Both terms before the first watch   | First watch and then press admission FIFO Take out two pieces at a time and become a neighbouring paragraphed row and share the opening of the article; The second watch, no residual. | missing                               |

Crop:`Write/Edit/Bash/WebFetch/AskUserQuestion/Agent` We'll continue with the matrix. compact/fork/goal (i) Fork multiplier proof tool block stability; Only add to this. batch-ordering invariant. The user of input tool does not wait to be listed separately until it forms tool result before entering the same watch terminal. I'm gonna need you to take a look at this. controlled-stream E2E Prove time series, mobile replayable with the same CLI The truth. cold/live The projection test represents, not copying the tool business matrix.

## Replay Constraint

`provider-conversation-tool-cross-product.json` Use `response.toolUse` and `response.text` Brief Generate Anthropic SSE. First fixure match in last user message `E2E_TOOL_CROSS_PRODUCT_<TOOL>`; Second generic fixture match `E2E_TOOL_CROSS_PRODUCT` + `toolu_e2e_tool_cross_product`and excludes compact/title/goal continuation. It's not going to be in the system hint. `tool_result` Documental errors, each toolname can be used to repeat the three scenes, which are not dependent on `maxMatches` Number of times.

## Clean-up constraints

The side effects of all document systems must be on:

```text
/tmp/pixcode-e2e-tool-cross-product
```

Test to create fixture before each tool turns, `afterEach` and `after` All execute positive cleanup. Any new writing tool or shell writing case must be entered into this directory and then filled with the cleanup description in the matrix.
