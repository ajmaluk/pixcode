# Session capability tag

AgentRuntime's `sessionFeatures` is the only source of fact for this session capability label. For specifications, see
`apps/pixcode-cli/docs/design/v2/model/session-features-header.md`.

```text
Management (after /workflow expansion, tool result settlement, main loop request preparation) → recordSessionFeature → memory Set (synchronization)
                                                         └→ Serial merge and write session entry (read first and then write, only warn if failed)
runtime model handle each call → readSessionFeatures → calling context → adapter write x-pixcode-session-features
Cold recovery → restoreSessionFeaturesOnResume: entry ∪ Persistence history derivation
```

- Only increase but not decrease: compact, rewind, and cold recovery do not cancel the label.
- Each runtime only records its own session ability; child agents and workflow child actors are empty when they are born.
- The first model request after management must carry a new tag and does not rely on entry to write the result.
- entry is written to the serial, and the latest set is read during execution; the union of entry and memory is read before each write, and if the read cannot be read, the write is skipped.
  Therefore, the tags recognized by the current version will never be reduced in entry. Out-of-vocabulary tags are ignored on reads and will be removed by subsequent writes during degradation.
- Entry reading and writing are both best-effort: only warn is recorded when reading or writing fails, and the results of recovery and settlement are not changed.
- The order and persistence steps of tool result settlement are not changed, only the results are read.
- ToolSearch mode tag is only hit by turn-loop after request preparation, taking the effective mode of `prepared.toolSearch`;
  The request preparation process itself does not write status, and requests for compact, target verification, and memory are not executed.
- BUA/CUA tags are pressed according to "Real Try", and success and isError are not shown: `mcp__node_repl__js` The results are determined by node-repl-host
  The written trusted keys (`pixcode/nodeReplBrowserUse`, `pixcode/nodeReplComputerUse`), and the registry entry authentication group are
  Any settlement results for the old computer-use MCP tool of `official_cua`; ignored by tool name only. Neither path can deduce history, only entry.
- `workflow_auto_attempt` Press "Attempt" to hit: CreateWorkflow will hit if there is a settlement result, the error type is `permission_denied`,
  Does not hit when `tool_not_found` is set; appears together with `workflow_auto` when started successfully. History only recognizes `completed` tool parts,
  `error` status cannot be distinguished from permission denial, only entry.

Behavioral regressions are located in `tests/session-features/`.
