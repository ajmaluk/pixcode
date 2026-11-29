# Backstage session event

## Background

When deep search class jobs are running, multiple backstages are constantly generated `model.streaming`,`tool.updated:progress` And recovery of progress events. Even if the current interface displays only one task, renderer will be awakened by each protocol event in the background, continue to do projecting, Zustand writing and react updates, resulting in 5 simultaneous renderer CPU Visible rise.

## Policy

- Active task `desktop-continuous` Subscriptions in real time, retaining a fluent text, thinking, and tool-altering sense of body.
- Inactive challenge backstage monitor subscriptions `desktop-continuous` Statement on session event `background-summary` Merge mode.
- Enter tombstone content mode: backstage monitor only maintains running state, title, permission, usage, plan, queue, unread and final, and does not continue writing in React message tree.
- Merge only on the side of the subscriber, do not change share emiter, do not change agent/runtime The facts of the incident didn't change the cell phone. `/remote` It's... `web-remote-replayable` snapshot/gap Restore semantics.
- Backstage can merge events:
  - `model.streaming:text_delta`
  - `model.streaming:reasoning_delta`
  - `model.streaming:tool_input_delta`
  - `tool.updated:progress`
  - `streamRecovery.updated`
- Backstage non-delayable events must be joined by flush and delivered immediately:
  - turn start / terminal
  - tool scheduled / started / result / error / batch
  - permission / user input
  - snapshot / state update / provider runtime headers
  - Structured session changes for title, Mode, target

## Objective

The backstage is still able to maintain operational, permission requests, final, unread, and post-cut resilience, but does not see that the task is no longer pressed token/tool Progress frequency drives renderer. Synchronising folder failed:%s:%s snapshot/live stream retakes the whole UI; Backstage merger only carries low-frequency summaries and does not act as replayable to restore the boundary.

## Tombstone Content Mode

- Desktop backstage task received `agent_message_chunk`,`agent_thought_chunk`,`tool_call` Normal `tool_call_update` , do not call again `updateTaskMessages`.
- `tool_call_update:completed` It's still easy to fill in todo plan, for example. `Write/Edit <path>` Mark this step against a plan step file name as numbered.
- `task_complete` / `task_error` Only runtime, userage, error, unread and queue for unseeable desktop jobs, and do not actively pull resaidual snapshot for big messages.
- `task_snapshot_updated` Only as a reminder of recovery for invisible desktop tasks; Full message is not read backstage except for obvious release reasons such as archiving/deleting.
- Current active desk, active desk subscriptions to the front window before creation, and mobile phones `web-remote-replayable` mirror does not use tombstone and maintains the original real-time/restoration syntax.
- Batch session pressure does not automatically cut to the last successful task after the trigger has been completed; These tasks are held backstage tombstone, and complete content is restored when the user visible point opens.
- The start of the batch session of the session will be started by a small error peak of 1000 ms, with a delay of up to 5 s; This 5 SPDC will enter all run-states in 4s, 10 and send the triggers in 5s, and will not click all text creation, subscription and run-activation in the same seconds to renderer.
- Batch session start-up job with light initialization: tab list insert, optimistic meta, runtime=`streaming`,`activeInputId` Merge the binding with provider into a single Zustand writing, no longer writing for invisible tasks user/assistant optimistic messages.
- Backstage Monator's single event handling package is in Reactbatched updates, reducing the number of React committees that update runtime, usage, unread, permission, etc. at the same time as the final.
- Do not see desktop tasks title-only `session_info_update` Could not close temporary folder:%s The tape. `target` It's... goal/status Updates and terminal events start with flash pending bitle and then continue to notify and close.
- Tool input projection sampling, message writing sampling, backstage usage breakdown etc. must go `debug`, avoids deep search when renderer repeatedly does large object sequencing and production log drops.

## Boundary

- `clientMode` / `deliveryKind` Border Non-Proliferation: This strategy is only available on UI backstage Monitor `desktop-continuous` Enables subscription parameters.
- Remotely controlled cell phone not using the merge mode, still by `seq`, gap recovery and snapshot ensure recovery.
- app-agent Agreements `@pixcode/protocol` No new fields; Merge parameter is the internal subscriber policy for servicees, not passed on pixcode-cli runtime.
