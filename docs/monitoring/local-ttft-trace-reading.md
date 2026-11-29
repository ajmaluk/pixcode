# How do you read a local one? TTFT Trace

Status: ready

[Father ' s contract](ttft-stage-telemetry.md) [Query and diagnostic contracts](local-ttft-queries.md) [The board template.](dashboards/local-ttft.json) [Checklist](local-ttft-rollout-checklist.md)

Open for First `pixcode-local-ttft` Falls Chart, man. The search entrances and indicator calibrations can be found in the search contract, and only one Trace will be read as a conclusion in this paper.

## Three first-rate common senses.

**1. `duration` It's nanoseconds. ** Root span display `701699951` **701.70 ms**, not 700 million. Look at the original fields. `duration / 1000000`.

**2. One message is a whole span tree, not a record. ** Sent dozens of spans at once, all of them the same track, `observation_id` Remove the hyphen is the track ID.

**3. Conclusions at root `attributes` fields. ** It's one JSON blob, not a predefined column; SQL It's in there. `select attributes.observation_id` The Column cannot be retrieved by searching the full text of the hit.

## span Naming Pattern

| span Name                       | What is it?                                                                    | Whether it means time-consuming     |
| ------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------- |
| `local_ttft`                    | Roots: total once sent TTFT Only 1 message per message                         | Yes.                                |
| `local_ttft.<main stage>`       | One of the six main stages                                                     | Yes.                                |
| `local_ttft.prepare.<substage>` | Request for internal breakdown                                                 | Yes.                                |
| `local_ttft.attempt`            | A physical model request.                                                      | Yes.                                |
| `local_ttft.retry_wait`         | Waiting between two attempts                                                   | Yes.                                |
| `local_ttft.user_confirmation`  | Queue twice to confirm user stop in the bullet window                          | Yes (but not system time-consuming) |
| `local_ttft.checkpoint`         | The state of the process is a snapshot. There may be dozens of messages.       | ** No**                             |
| `local_ttft.start`              | Start mark at submission time                                                  | ** No**                             |
| `<arbitrary>.started`           | Records of points where this phase has been initiated and is not yet completed | ** No**                             |
| `local_ttft.first_text`         | Independent observation of the first text                                      | Yes, but not the Lord. TTFT         |
| `local_ttft.no_text`            | There's no text at the end of the round.                                       | Yes                                 |

Before you look at the waterfall. `checkpoint`,`start` and `.started` Leaching, the rest is time-consuming. `.started` The fact that this phase is zero does not mean that this phase is zero-hour and that it has not received the end of the border.

## Six main phases

In real time order, the boundary is defined as [Phase and time contract of the father](ttft-stage-telemetry.md#phase-and-time-contracts).

| Phase               | What's going on?                                                                               | Bigger means...                                            |
| ------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `renderer_prepare`  | Interface receives a click/Enter, disables and assembles the command by sending the door       | Local processing delay before sending                      |
| `command_admission` | Orders sent. CLI and accepted by authority, including admission date waiting                   | Delay in communication or admission competition            |
| `execution_wait`    | We're done. We're waiting for this entry to run.                                               | There's a line up ahead.                                   |
| `request_prepare`   | Start of implementation: books, context loading, durability, compression, request for assembly | Expand `prepare.*` See what it is.                         |
| `model_request`     | Request sent. CLI Creates the first effective output of this input                             | Look. `attempt` Distinguishing numbers slowly and retrying |
| `output_return`     | First Output From CLI Go back to the launch interface via Host                                 | Backlink bottlenecks                                       |

## Example: A real sample

`observation_id = 820f1085-7bf1-4b04-9229-c2625b11da47`(2026-09-15 Platform sample, 62 span). ** This is... E2E Replay the sample, where the order delay and the first text delay were intentionally injected by testing and did not represent online performance.**

```text
0        7.5                        303   310        383            669    701.7 ms
├────────┼──────────────────────────┼─────┼──────────┼──────────────┼──────┤
│renderer│   command_admission      │exec │ request  │ model_request│output│
│_prepare│        295.48            │_wait│ _prepare │    285.38    │_return
│  7.50  │                          │6.77 │  73.81   │              │32.75 │
└────────┴──────────────────────────┴─────┴──────────┴──────────────┴──────┘
   ↑                                                                    ↑
 Click send and see the first output
```

Six paragraphs total 701.69 ms, root 701.70 ms -- that's exactly what happened. `unattributed_ms=0` Meaning:** The total length of time is explained in its entirety, and it is not unclear where it went.**When the value is not 0, the difference is not attributable, and does not press the model or network.

`request_prepare` Intra-house: `prepare.context` 10.48,`prepare.hooks` 5.86,`prepare.persistence` 3.21,`prepare.request_assembly` 3.82,`prepare.mcp` 0.14,`prepare.tools` 0.10. The sum of the children is normal and the unsubdivided parts are not filled in zero.

`local_ttft.attempt` 285.39 ≈ `model_request` 285.38: This time only once. You'll see more if you try again. `attempt` Add `retry_wait`.

## Lord TTFT It's two things with the first text.

In the same sample. `local_ttft.first_text` = **8450ms**, more than ten times the root. It's not a contradiction: root `first_output_kind = reasoning` The user sees the content of the reflection in 0.7 seconds, and the real text answer is 8.45 seconds.

Only the master. TTFT It's a good experience to judge. Match it. `first_text` It's only eight seconds before the user finds the answer. The two statistics are separate and do not replace each other.

## Root attributes Checklist

| Properties          | This sample value     | How?                                                                                                                                                  |
| ------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quality`           | `complete`            | Only complete can go into full-scale distribution; `missing` It's a calibration missing/expired. `clock_invalid` It's a detection of a clock anomaly. |
| `visibility`        | `background_returned` | Default experience only `foreground`; This sample cuts back in the middle and returns.                                                                |
| `send_mode`         | `idle`                | `idle`/`queued`/`guided` Group statistics, don't mix.                                                                                                 |
| `first_output_kind` | `reasoning`           | The first output is the text, the thought or the tool call                                                                                            |
| `unattributed_ms`   | `0`                   | Time of non-attribution; Reconciliations between reliable areas** and collection** without double counting                                            |
| `clock_error_ms`    | `5.02`                | Cross-process alignment error, threshold 10 ms                                                                                                        |
| `truncated`         | `false`               | Whether the capacity cap is cut off                                                                                                                   |
| `missing_stages`    | Empty                 | (a) What stages are missing; Missing does not equal the time-consuming phase to 0                                                                     |

Link ID()`command_id`/`input_id`/`query_id`,`turn_id`,`product_turn_id`,`logical_call_id`,`request_id`,`cli_instance_id`) is used only for track-linking, without indicator labels. `request_id` Change with a retry, not as the primary key of the whole time.

## It's a symptom-based approach.

First look at the root, the total time and the time. `first_output_kind` Let's see which main stage is the big one:

- `command_admission` Command transmission or CLI It's not a slow model.
- `execution_wait` Line up for business, co-operate. `send_mode=queued` It's normal to judge.
- `request_prepare` Large roll-out `prepare.*`, often books or context loading
- `model_request` General `attempt` Number of requests: one slow request or multiple failed attempts cumulative
- `output_return` Big, backlink.
- `user_confirmation` Large user stopping to confirm bullet windows, not system processing time-consuming

## Failure does not mean failure.

Just... `local_ttft.start` and several `checkpoint`, no root span is recorded as** unaccepted**: may still be in operation or may be lost.

- Only if there is evidence of definitive withdrawal or interruption `interrupted`;5 minutes to watch the clean-up and no results. `unclosed`
- The failure of the query window to overwrite the first submission would cause inconsistencies in the start/termination of the collection, which is a break in the window, not a timeout
- Don't put that on me. `start` The difference with the final quantity is explained by the timeout rate.

## Common error

- Take it. `checkpoint` or `.started` Consider it a time-consuming phase.
- Take it. `first_text` Consider TTFT Or the other way around. TTFT Ignore First Body
- Take it. `attempt`,`prepare.*` Number of spaces to be used as user messages
- Time-consuming parallel sub-stages added to the main wall clock
- Adding different stages P95, or with the total P95 Less model P95 Insulation of other stages
- Take it. `background` / `background_returned` / `quality != complete` The sample blends into default experience statistics
- Take it. `unattributed_ms` The difference is attributed to the network or model
