# Conversation Session SSE Stall E2E Diagnostic

## Targets and borders

This article defines a set of Desktop real links diagnostics E2E Use local playprovider to be different SSE Semantic boundaries stop issuing events, observe idle timeout, automatic recovery, UI projection, network requests and tool side effects.

It's not a link. adapter/core Single measure, but rather:

```text
Desktop renderer (desktop-continuous)
  -> window-scoped Local Host
    -> PixCode CLI runtime
      -> provider adapter
        -> local replay HTTP/SSE server

first request:  event...event...<cut point>........(silence > idle timeout)
                                                   |
                                                   v
                                      adapter/core recovery boundary
                                                   |
second request:                          provider request -> success SSE
                                                   |
                                                   v
                         runtime event -> Host -> renderer -> V4 timeline
```

Check only current datatop local `desktop-continuous` Main link, do not modify mobile `/remote` It's... `web-remote-replayable` gap/snapshot Recover the border and don't add a new one. relay/main Business status.remote workspace, queue/Stop Competition, resumption, re-drive and side effects tools are not compatible with this diagnostic matrix.

## Why diagnostic?

Top Level `S02/S03/S06` The final product contract is still in place. `decision-needed`: for example, partial text should ultimately be preserved, folded or mislabeled, exhausted after a re-test is exhausted, how the buttons and queue deal with it, which is not yet settled. So this spec places `manual-review/pending`:

- (a) The hard assertion covers only non-variable variables that are identified or necessary for safety;
- Unsolved UI/(b) Final sampling only, not miswriting the current realization as a product contract;
- (a) The fact of the escape returns to this paper as a result of the results of the test, for subsequent product adjudication;
- Do not count pending diagnostic as top level `covered`.

Confirmed `S02-R1` Continuing to establish: reasoning-only Retestable breakout or idle timeout should discard incomplete recovery tail, recover from a security anchor with a new identity, do not change Que, stop or deliver boundary.

## Breakpoint Matrix

| Case      | First time SSE End Location                                                                                   | Semantic Borders                                    | Hard to say.                                                                                                                                                                     | Diagnostic sampling                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| SSE-ST-01 | Only `message_start`                                                                                          | retry-safe prelude                                  | (a) Final success; The Lord ' s request coincided with two; No tools to call                                                                                                     | ll time `canStop/runtimeStatus/timeline`; After closing up. row/timeline                 |
| SSE-ST-02 | Thinking block, already `thinking_delta`                                                                      | reasoning-only visible boundary                     | (a) Final success; The Lord ' s request coincided with two; Incomplete recovery does not enter the recovery request history; No tools to call                                    | Thinking marker how to project if the operational state is visible and restored          |
| SSE-ST-03 | text block, already in `text_delta`                                                                           | user-visible text boundary                          | Partial marker appeared at the Live UI; #Stall has to exit #If recovery occurs, it will eventually succeed; No tools to call                                                     | Partial Current Behaviour to Retain/ Collapse/Remove after Recovery                      |
| SSE-ST-04 | In the Tool block, `input_json_delta` It's not closed. JSON                                                   | tool not yetcommit                                  | #Stall has to exit #The tool was not implemented; Request does not contain incomplete request if restoration occurs                                                              | Unclosed tool block entry UI/store                                                       |
| SSE-ST-05 | Tool block already `content_block_stop`But no. `message_delta/message_stop`                                   | committed tool block / uncommitted message boundary | `content_block_stop` The post-tool is implemented once; Resume request successfully carried `tool_result`; The same. toolCallId No duplicates                                    | I'm not sure I'm gonna be able to get a chance to get back to you. UI/runtime Projection |
| SSE-ST-06 | The first stream is normal and read-only `Read` Implemented successfully; Next model in `message_start` Stop. | post-tool continuation boundary                     | The tool is implemented only once; Three main requests in order are: Tool call, stalled communication, recovered communication; The last two were both successful. `tool_result` | Stall after the tool is finished loading/runtime Projection                              |

Each stalled response is after the cutoff one is later than E2E I'm sorry, sir. The client should cancel the attempt first because of idle timeout; Next fixture returns the only completed marker immediately. E2E working to shorten the pattern stream to `1000ms`, not entering production configurations, and not proliferation to other workers.

## Evidence and determination

Each case must collect simultaneously:

| Layer         | Evidence                                                                                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | cutoff marker,`canStop`, Timeline text,,,,,,,,,,,,,,,,,,,,,,,,,,,,,, and,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,, and,,,,, and,, and, and,, and,,, and and, and, Restore marker and idle state |
| Network       | Main Request Sequence, `fixtureId/status` The history of information about the restoration of the request                                                                                                                        |
| Runtime/store | `runtimeStatus/state/activeInputId` A snapshot of the ball after completion                                                                                                                                                      |
| Tool          | DOM/store Medium toolCallId Number; Provider actually received `tool_result` and `isError`                                                                                                                                       |

The failure was based on the failure to trigger a real recovery, the inability to complete the restoration, the contamination of the old partial restoration request, the non-submission of the tool, the non-implementation of the instrument submitted, the repeated implementation of the tool successfully implemented, or the failure of the tool to return the anchor. The current UI displays disclaimed parties, whether or not to eventually show an interrupted history, only to record the facts, and not to let the diagnostic fail.

Replay Capture only fills back at normal end `responseEvents`. This group will be kept by the client first because of this record. `pending` and `responseEventCount=0`; That doesn't mean cutoff event didn't arrive. Cutoff Whether to get by fixtureId Live UI cutoff marker, runtime streading state and Agent Stiming log cross-certificates, and the subsequent emergence of a new proviader review confirms that watchdog has canceled the old attempt and entered the recovery.

The official isolation release found that recovery requests also had a window to build: SSE-ST-06 \_Other Organiser `06:28:53.931` Create, on `.960` Normal completion; Just waiting for the increase in the number of requests to read `fixtureId=null`. The restoration result must wait for the requested capture status to exit `pending` ) was later determined and asserted to be 200; Do not wait for the old stall request to be cancelled by watchdog. The original 5-second sentry line, number of requests, history and instrument side effects assertion remain valid without any further delay or retry.

## Fixture and spec

- provider fixture:`packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-sse-stall-diagnostic.json`
- case manifest:`packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-sse-stall-diagnostic.json`
- pending spec:`packages/desktop/test/e2e/conversation-session/runtime/conversation-session-sse-stall-diagnostic.test.ts`

Run command:

```bash
desktop_dir="$PWD/packages/desktop"
E2E_PROVIDER_REPLAY_FIXTURE_PATH="$desktop_dir/test/e2e/fixtures/upstream/common.json,$desktop_dir/test/e2e/fixtures/upstream/conversation-session/conversation-session-sse-stall-diagnostic.json" \
  pnpm --filter @pixcode/desktop test:e2e:serial -- \
  --spec ./test/e2e/conversation-session/runtime/conversation-session-sse-stall-diagnostic.test.ts
```

## Actual results

2026-08-27 macOS Finish Real WDIO Run, 6/6 through. Test the base idle timeout for the worker `1000ms` Every sentry stalled fixture `5000ms`; Six cases all entered recovery and eventually returned to idle before the sentry arrived. Watchdog in this round to resume request/terminal about `0.9s~2.8s`, the difference includes the event cut, runtime schedule and retry backoff, which should not be interpreted as production SLA.

| Case      | Current reality                                                                                                                                                                                                                                             |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SSE-ST-01 | Only received. `message_start` When UI maintains streaming/Stop; The second model request was launched from the security anchor of ours and succeeded and eventually returned to the idle.                                                                  |
| SSE-ST-02 | Thinking partial in live UI; Resume request does not carry the incomplete response, partial does not show after completion, and the second model request is successful.                                                                                     |
| SSE-ST-03 | Text partial is visible in live UI; Currently achieved is still automatically initiating the 2nd model request and successfully completing it without the partial display. The abandonment remains a pending product.                                       |
| SSE-ST-04 | Unclosed `input_json_delta` Not submitted, not implemented `Read`, the request for reinstatement does not carry that tool call; Sub-model 2 request successful.                                                                                             |
| SSE-ST-05 | Copy that. `content_block_stop` After that, even ansistant doesn't. `message_delta/message_stop`,`Read` (a) It is still immediately implemented and successful; After 2nd request for successful transport `tool_result`, No duplicated.                    |
| SSE-ST-06 | The first model stream is properly submitted and successfully implemented `Read`; Carrying successful `tool_result` The 2nd meeting, when the reference is stuck, only the model is tested, and the 3rd session is requested, and the tool is not repeated. |

All the struts, all the stats. `canStop=true/state=streaming` Both. `canStop=false/state=idle`. SSE-ST-05 It's... Agent Logs further confirm `content_block_stop` is the actual instrument for submission to the boundary: the same toolCallId Only once. `tool.call.started/completed`, and then the successful result becomes the stread full anchor.

Create default case adle timeout Yes `600000ms` First time out of every request `630000ms`, every addition after `30000ms`. Ben. E2E Only shortens the current case value of the worker, which is verified as the status machine 's border with the side effects, which does not mean that the line will recover in 1 second.
