# 01 — Native ToolSearch: Disabled tools are re-declared after leaving the directory

Status: wontfix

## phenomena

2026-11-16 mac conversation E2E , three ToolSearchs with example native mode failed, local mode passed:

| Example                                                                     | The assertion.                                                               | Result |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------ |
| `tools/conversation-session-toolsearch-cli.test.ts` TS02                    | `--disallowedTools=TodoRead` Later Resume Request does not contain Todo Read | Still  |
| `tools/conversation-session-toolsearch-feedback.test.ts` TS12-RESULT native | Number of invalid references is 0                                            | 2      |
| `tools/conversation-session-toolsearch-recovery.test.ts` TS04               | MCP Request does not include after disabled MCP Tools                        | Still  |

## Static analysis (not run-in package confirmed)

- [ToolSearch Design](../../../apps/pixcode-cli/docs/design/v2/tool/19-tool-search.md)"History definition delivery" states that the delivered defined tool is re-declared after leaving the directory. I'll see you there. `apps/pixcode-cli/packages/core/src/tool/search/exposure.ts:209-213`(departed branch) with `:144`(Retailed definition no longer refers to stip).
- Permanent MCP The branch will check. `input.registry?.get(...)`, departed branch not to check. So users use it `--disallowedTools` Visible Disable, or MCP Disabled tools will also be re-declared.

## To be decided

Whether the user-specific disabled tool belongs to the `Leave Directory':

- Yes: so designed, with only three examples.
- Does not belong to: Departed branch has to exclude banned tools, which belong to the product bug.

## Source

mac conversation job `ci-conversation-341152-1138993`(ff3ec47) Failed referral.

## Comments

### Conclusions (2026-11-18): This is how it is designed

Stagging 08285def11 (test(e2e): follow async MCP Startup contacts) update the three examples and case data log: Native restores the historical definition and reference of the delivered, as currently designed, whether the current permission is to be executed at the time of call (real call after disablement) `No such tool available`, the real execution was successful after the ban was lifted). So, "Deactivated tools are still in the request" is not a product, bug, and it's not. `exposure.ts`.
