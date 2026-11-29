# Replay service-end tool after breakback

Status: needs-triage

## phenomena

A single model response includes local tools, service-end implementation tools (no results received) and local tools only. Read-only tools are executed early in the stream and the results are submitted, and then the flow fails, and the flow goes back. After:

| Request                          | Tool Results                                      |
| -------------------------------- | ------------------------------------------------- |
| Next request for live            | `[write(interrupted during recovery), read]`      |
| Next request after cold recovery | `[native(INTERRUPTED wrong result), write, read]` |

Different bytes are requested: after restarting, the service is cached from this message, and the model does not see a service call before it is seen after restarting.

Revert: `apps/pixcode-cli/packages/bootstrap/tests/tool-history-order.test.ts` It's... `stream-failure` Scene.

## Genesis.

- When local tools have been submitted, stop streaming resumes `streaming-tool-coordinator.ts` It's... `recoverFromModelFailure` → `commitAcceptedToolSettlement`. It only uses local tools. `settlement.toolCalls`)live history; The service wheel is already in stream by `provider-tool-rounds/cards.ts` Drop the wheel but don't go into live history.
- This path does not call on ansistant. `StreamRecoveryDiscarded` Mark. It is only when no local tool is accepted that the government will be able to use it. `recoverPartialAssistantOutputFailure` It's the mark. So, hydrator won't get rid of the message. `providerExecuted` Marked tool part, cold recovery to release this round back.
- [Anthropic Stream Compat](../../../apps/pixcode-cli/docs/design/v2/model/anthropic-stream-compat.md) Replaying only provides for scrapped attempt to remove the service wheel from both the live and the cold recovery, without overwhelming the recovery path of the "presentation of tools already in place".
- Yes. `origin/staging` `4637771911` The same is true of the test, when the earlier assertion failed, and the cold recovery comparison was not possible. No, it's not. [Assistant content block order](../../../apps/pixcode-cli/docs/design/v2/model/assistant-block-order.md) Inducted.

## To be decided

The direction of the repairs will need to be determined first:

- Live Keep this attempt service wheel number `commitAcceptedToolSettlement` (Submit) or
- Cold recovery removes it (this path also marks messages or parts, hydrator filters by tag).

This time, the text and the thinker of the attempt are to be confirmed before the restoration before it falls, enters, lives history.

## Test

`stream-failure` The scene now claims the known difference. `native` The results). This branch is being repaired and deleted and returned to "cool recovery equals live".
