# Composer Sends Funnel Burial Point ARMS: send_input_focus / send_click / send_result)

** Status**:** Achieved**, combined with MR!2000 — three events and `send_result` End-to-end time-consuming caliber landed in the same MR (new) `sendFunnelArmsTelemetry.ts`; It's from Supervisor. `awaitSendRender()` / `notifyUserInputRendered()` and `resolveSendAckSettlement()` It's... `awaitRender` Branches;`SessionPane` The rendering signal; I'll see you later. `v4ComposerSendFunnelTelemetry.test.ts` This post is part of our special coverage Global Voices 2011. The time-consuming caliber has been "ACK Accepted to "User message to dialogue history" with a desktop** real machine** to verify the end-to-end 230 ms ACK Paragraph 55 ~ 100 ms; ** Not yet available**, online fractions to be read on line. ** To be observed**: press two weeks after starting the line ARMS Two things in the fraction. First, calibrate § 5.4 for 30 s `render_timeout` Threshold - Real P50 is only 230 ms, 30 s, probably too wide, but narrow only if supported by long end of line. Two, look. `send_cost_ms − ack_cost_ms`(Photo echo + rendering) Whether the ratio of low-asset equipment is the same as the real machine; If the paragraph expands significantly, the optimal focus is on rendering rather than networking. ** Known Gap**: Composer's slash command path has not yet been plugged in -- `dispatchSlashCommand()` Not answered `telemetrySeed`, already in the session `/compact`,`/goal`and `emptyGoal` / `unsupportedGoal` The local sync refused to do so, and they only reported. `send_click` ♪ Not set ♪ `send_result`. ARMS Side press `send_click_id` (b) When the success rate is calculated, the sub-assembly is counted as a waiver by the denominator and must be excluded; The repairs are followed up. ** Report channel**:** Aliyun only ARMS RUM Custom Event**`platform.reportArmsCustomEvent`). No self-study. `/event/report`. ** Entry into force end**: ** Electron desktop end only** (`isDesktop`). Web / Cell phone is far from being loaded reporter, no report. ** Range**: UI Level only (`packages/ui`). No change. Host/RuntimeNo change. `send_btn` Semantics.

## Objectives

Completing the funnel between the "see input box" and the "message really sent out" section, the user answered three questions:

1. How many of the people who ordered the input frame did actually press the dispatch? (Input intent, poignant loss of transmission intent)
2. How many of the people who pressed the message did it actually work? What's the distribution of failures? (transmit channel success rate)
3. ** How long does it take to get your message from the click to the history of the conversation? ** (User-sensitive dispatch time, excluding model queues and reasoning)

## 2. Current status and gaps

Statusline link (all already in place, no change required):

```
Click the input box focus ─► recordComposerFocus() only writes inputStartTime to the memory and does not report it
Input the first character ─► recordComposerInputStart() only writes inputFirstCharTime to the memory and does not report it
Text publishing/normal input ─► recordComposerTextChange() is compatible with old entries and does not overwrite the recorded time
Click to send/Enter ─► submit() freezes sendTime + input timing, no event
                     │
                     └─► sendCommand(envelope) etc. ACK
                           accepted ─► acceptPromptSeed() ─► Report send_btn (/event/report)
                           Rest ACK / throw exception ─► completely silent
```

**IME and procedural updates**: `input_first_char_time` Take the first real user of the current round. IME Sends only text-ticing signals at the candidate stage and does not wait for submission; Processed drafts are restored, external prefilling and Prompt History is not included in the navigation. Reset when user manually emptys the body but the input box remains focused first-char, and then re-entry the new time into the record; programmable send empty without reset. The starting point for focus remains the same. Click to send a message to freeze this round into the telemetry seed and open the next input cycle to empty the program. ACK Wait and the next text cannot be rewritten for this payload.

Three gaps:

- Click input box "Click sending" only keeps memory timestamps as `input_start_time` / `input_first_char_time` / `input_send_time` Three fields. `send_btn` The car's reporting. ** No clicks sent no `send_btn` The funnel only has molecules without denominators.**
- ACK Yes. `rejected` / `stale` / `failed`and `sendCommand` Drop Unusual transport-error It's completely silent. It's just written. `recordV4CommandAck` Local debug buffers are not visible on the side of the report.
- Sending channel is time-consuming and field-free. `message_completion.duration_ms` It's "send to the end of the round" and it's "send to the end of the round."`time_to_first_token` It's "token at the head" and both contain models and reasoning that cannot measure the transmission channel itself.

** The user message is not optimistic.** `conversationProjectionStore.markCommandPending()` Just write the order in. `optimisticCommands`, the field with `pendingCommands` No UI consumers\*\* (in u. u.)`reconcileOptimistic` Only use it to clean up. User bubbles must wait for service-end projection, `snapshot.rows.window` There's something in there. `row.kind === "userInput" && row.sourceCommandId === commandId` I'll draw it out. "and so on."ACK "Acceded" is much earlier than "information is visible" and there is a projection and a react rendering in between.

## 3. Design decisions

### 3.1 Channels: reporting only ARMS

| Decision point                           | Conclusions                                          | Rationale                                                                                                                                                                                                                                                                                             |
| ---------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which way?                               | ** Just go. ARMS** Not double-haired `/event/report` | The most central of the three indicators is the time-consuming distribution\*\*; ARMS Custom Event `value` It's numerical. Natural support. avg/p50/p95/p99 and press `app_version` / `platform` Down the drill. `/event/report` It's... `event_extra_detail` It's a string. It's a silo and a layer. |
| Entry End                                | Electron desktop only                                | `packages/web/src/main.tsx` It's... `reportArmsCustomEvent` It's empty. Web won't get it. Continue `setUiPerfArmsReporter(isDesktop ? platform : null)` It's a door-control, semantic form.                                                                                                           |
| ♪ With the old ♪ `send_btn` Relationship | `send_btn` Semantics, fields, timing, corridors\*\*  | We've got the numbers. `send_btn` Consider `message_completion` It's a match, seed; The two corridors are separate. This is the change. `/event/report` Zero impact                                                                                                                                   |

** Reason for double-shots**: the same action leaves one in each corridor, the indicator calibration moves over time (one is changed to another), and `/event/report` Side already has. `send_btn` Covering a successful path, double counting only contaminates the existing panels.

### 3.2 Semantics of Events

| Decision point                                     | Conclusions                                                                                                                                                                   | Rationale                                                                                                                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Send successful" for which moment?                | ** User message first appeared in the history of the conversation** (`snapshot.rows.window` It's the first time. `kind === "userInput"` and `sourceCommandId === commandId` ) | The measure is that the user can sense that "my words have been sent out."ACK All I'm saying is that Host took the order and there's nothing on the screen. |
| ACK Is that paragraph left alone?                  | Stay. Leave it. `ack_cost_ms`                                                                                                                                                 | The end-to-end slows down, and you can tell whether it's a slow up or a slow backstream, and the two are reduced by the second half.                        |
| ACK Accepted but row delayed returning to the flow | 30 s. Overtime. Report. `status=fail` / `reason_code=render_timeout`                                                                                                          | If you don't, you'll leave a gap. `send_click` (a) The pollution success factor; 30 s, far beyond normal flow time. It's a real problem to be here.         |
| If you fail or not, you'll have to report it.      | Yes, share it with success `send_result` Shit. `status` + `reason_code` Distinction                                                                                           | The success rate is the core indicator of the site, reporting success is the only molecule.                                                                 |

**　ACK ** The only real measure of this caliber is 66 ~ 142 ms, measured by the number of traffics on the command to the point where it is accepted, is not the same as when the user sees his own message - see § 2 "The user's message is not optimistic." Retain original caliber as `ack_cost_ms`♪ No more acting ♪ `send_result` The drop signal.

** Named**: result event name `send_result` Not `send_success`. It's a custom of the project. `xxx_success` It's only a success story. It's a success story. `xxx_result`; ARMS It's a brand-new namespace. It doesn't exist. `send_btn` The problem of name-taking, direct alignment.

## 4. Target links

```
Click on the input box (user’s real focus)
   └─► ARMS send_input_focus ← New
Enter content…
Click to send/Enter (via send gate, freeze sendTime + input timing + send_click_id)
   └─► ARMS send_click ← New
        │
        ├─ Attachment pre-upload secondary access failed ───────────────────► send_result status=fail reason_code=attachment_not_ready
        ├─ onSendText product guard reject ────────────► send_result status=fail reason_code=blocked
        ├─ Queue secondary confirmation (ACK `reasonCode=guard.heldQueueConfirmationStale`)── Not settled, reuse the same seed after user confirmation
        │
        └─► dispatchCommand → sendCommand(envelope)
              ├─ ACK accepted / duplicate ─► send_btn (existing /event/report, unchanged)
              │ └► Remember ack_cost_ms, register "to be rendered" (hanging for 30 s timeout), **not settled at this time**
              │ ├─ Projection reflow appears userInput row (sourceCommandId matching)
              │ │ └► ARMS send_result status=success value=send_cost_ms (end-to-end) ← New
              │ └─ Did not wait within 30 s ────► send_result status=fail reason_code=render_timeout
              ├─ ACK rejected / stale / failed / noop ─► send_result status=fail (settled immediately)
              └─ throw ────────► send_result status=fail  reason_code=transport_error | provider_not_ready
```

Reporting exports:

```
supervisor ─► sendFunnelArmsTelemetry.emit()
   └─► platform.reportArmsCustomEvent(payload)
        └─► IPC PlatformChannels.ReportArmsCustomEvent
             └─► buildFinalArmsCustomEventPayload() inject app_version / arms_env / device_mid / platform / renderer_id
                  └─► RUM SDK sendCustom()
```

## 5. Definition of the event

The three incidents were the same. ARMS group **`send_funnel`**. ARMS Payload shape is `{ name, group, value, properties }`:

- `value` is ** numeric type**, is the event in question ARMS Main indicators on the side;
- `properties` Value allowed `string | number | boolean`, master process `buildFinalArmsCustomEventPayload` It'll be unified. `String()` (a) Rendering the reservoir;
- ** Value is `undefined` ........................ not to write** `""`), ARMS The side is shown as missing the attribute.

### 5.1 `send_input_focus` — Click input box

| Fields  | Value                      |
| ------- | -------------------------- |
| `name`  | `send_input_focus`         |
| `group` | `send_funnel`              |
| `value` | `1`(counting of incidents) |

`properties`:

| Keys             | Type    | Meaning                                                    |
| ---------------- | ------- | ---------------------------------------------------------- |
| `focus_time`     | number  | renderer clock (ms)                                        |
| `composer_scope` | string  | `session`(meeting already in progress)/ `draft`(New draft) |
| `talk_id`        | string? | Current `sessionId`; Draft state default not issued        |

** Reported only true focus by users and no procedural focus.** `ConversationComposer` Automatic focus (new task, cut-off session, mounted return cursor, removed context block and returned focus) `flushPendingFocus` Call `inputApiRef.current.focus()`, triggers the same DOM focus event; (a) Mark the disposal slot at the time of realization, `handleEditorFocus` Consumption tags are then bypassed for reporting. Already. `recordComposerFocus()` Timetamps** are not affected**, both of which go on record, `send_btn` It's... `input_start_time` The calibre remains unchanged.

Do not do the time window to weigh: a real Focus event, the word should be "click input box ". We need to do this by conversation. ARMS Side press `talk_id` Aggregation.

### 5.2 `send_click` - Click to send.

| Fields  | Value                      |
| ------- | -------------------------- |
| `name`  | `send_click`               |
| `group` | `send_funnel`              |
| `value` | `1`(counting of incidents) |

`properties`: seed frozen model/mode/set field (and `send_btn` Same source, i.e. `buildV4ConversationPromptTelemetryExtraDetail` and add:

| Keys              | Type    | Meaning                                                              |
| ----------------- | ------- | -------------------------------------------------------------------- |
| `send_click_id`   | string  | This sent connection ID (uuid), with `send_result` Match             |
| `input_send_time` | number  | Freezing `sendTime`, with `send_btn` Same name paragraph is equal to |
| `send_trigger`    | string  | `button`(click sending key)/ `shortcut`(Enter Submitted)             |
| `composer_scope`  | string  | `session` / `draft`                                                  |
| `talk_id`         | string? | Current `sessionId`; Draft state default not issued                  |

** Time to report**`submit()` Sending door is off. `pendingRef` Position, freeze. `telemetrySeed` The moment. Call(s) blocked by door (empty draft, empty)`pendingRef` Not reported - Sending button book is disabled and does not constitute a valid delivery.

**Repeated seed No Restatement**: Queue Two Confirmations (`clearQueueAndSend` / `keepQueueAndSend` It'll be the first time. `existingTelemetrySeed` Again. `submit()`♪ And I won't repeat it now ♪ `send_result` Strict 1:1.

`send_trigger` The value of this is by sending the button. `onClick` Placemark Achieved - button is `type="submit"`, share with Enter `LexicalChatInput` It's... `onSubmit`, DOM The sequence of events ensures that click predates submit; Mark on each time `submit()` Reset position immediately after reading, the default value is `shortcut`.

### 5.3 `send_result` - Sending results (success and failure)

| Fields  | Value                                                                                                                  |
| ------- | ---------------------------------------------------------------------------------------------------------------------- |
| `name`  | `send_result`                                                                                                          |
| `group` | `send_funnel`                                                                                                          |
| `value` | **`send_cost_ms`**: Click to send this set **-end** time = set time = `sendTime`, fill in the same when failure occurs |

Put the time on it. `value` And not... `properties` This is the choice. ARMS Core cause of the channel: ARMS Sides can direct avg / p50 / p95 / p99 and split as follows.

`properties`: same as `send_click` , and add:

| Keys                   | Type    | Meaning                                                                                                                            |
| ---------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `send_click_id`        | string  | and `send_click` Matching Link ID                                                                                                  |
| `status`               | string  | `success` / `fail`                                                                                                                 |
| `reason_code`          | string? | Failure to deliver if successful; If failed, see the following table                                                               |
| `ack_status`           | string? | ACK Original status()`accepted` / `duplicate` / `rejected` / `stale` / `failed` / `noop`); Not received ACK It's not gonna happen. |
| `send_cost_ms`         | number  | and `value` Same value. Redundant one is easy to see directly in the property dimension.                                           |
| `ack_cost_ms`          | number? | Click to send. ACK Time-consuming = ACK Moment - `sendTime`; Not received ACK Failed path is missing                               |
| `send_queue_confirmed` | boolean | `true` It means you've passed the line twice to confirm the bullet window.                                                         |
| `talk_id`              | string? | Known at set. `sessionId`; Not started without promote                                                                             |
| `message_id`           | string? | ACK Corresponding `commandId`; Failed path not entered in dispatch default                                                         |

**`send_cost_ms` and `ack_cost_ms` Relationships**`send_cost_ms − ack_cost_ms` This post is part of our special coverage Global Voices 2011. When the end-to-end is slow, look at the margin and avoid miscalculating the rendering problem as a network problem.

`reason_code` Taking value:

| Value                           | Trigger Point                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `attachment_not_ready`          | `attachmentsApi.prepareForSend()` Back `null`, attachment pre-send secondary doorbar failed             |
| `blocked`                       | `onSendText` Back `"blocked"`, Product Guard Rejected                                                   |
| `rejected` / `stale` / `failed` | ACK status                                                                                              |
| `render_timeout`                | ACK Already `accepted` / `duplicate`, but the 30 s internal projection never came back. `userInput` row |
| `transport_error`               | `sendCommand` Drop abnormal (non-provider not available)                                                |
| `provider_not_ready`            | `sendCommand` Throwing problemr non-compliant abnormal                                                  |
| `composer_error`                | `submit()` Catch the rest of the anomaly.                                                               |

`attachment_not_ready` And 5.2 "Annexes are not ready to go." `send_click`_ It's not a contradiction: the former is when they click _ `hasUnreadyAttachments` It's real, but it's not working. `submit()` Subjects; The latter is the attachment that appears to be ready when clicking. `send_click` It's been reported, then `prepareForSend()` It's a failure. The last one, if it doesn't fall, will leave a gap. `send_click`, pollution success factor.

**`noop` ** The present document was not edited before being sent to the United Nations translation services. `CommandAck.status` There's one more. `noop`(The order was deemed not to be enforceable by Host). It's not separate. `reason_code`, remember as `failed`– It's not from the user's point of view, "Is the message sent out?"Save original value in `ack_status=noop`, when a distinction is required, drill down the field.

** Undetermined ACK**:`ack.reasonCode === "guard.heldQueueConfirmationStale"` It is a signal confirmed twice in the queue, and the synonym is that "the same seed is repeated after the user has ruled" and not final. At this time** shall not be transposed** `settleSendResult()`** Also not ** registered to be rendered — once it's settled, first-wins And it's gonna eat the real results. That judgment has precedence over `ack.status` This one. ACK The status itself is not `accepted`).

`ConversationSendFailureReason` and ACK Map by `resolveSendAckSettlement()` A pure function closing (`conversationTelemetrySupervisor.ts` This post is part of our special coverage Global Voices 2011. `dispatchCommand` Just call, not write branches. ** The function returns semantics for the current adjustment**: `accepted` / `duplicate` No more going back, but going back. `{ kind: "awaitRender" }` by the caller to register to be rendered; The rest ACK Return still `{ kind: "settle", status: "fail", … }` Set immediately.

### 5.4 Rendering waiting mechanism

ACK Yes. `accepted` / `duplicate` time, subvisor `commandId` Register a record to be rendered for key, containing seed, `ackCostMs` And a 30 s timer:

| Trigger                                                                                 | Actions                                                                  |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `snapshot.rows.window` Come on. `kind === "userInput" && sourceCommandId === commandId` | Set. `status=success`,`send_cost_ms` = Rendering Time − `sendTime`       |
| 30 s timer first arrived                                                                | Set. `status=fail` / `reason_code=render_timeout`,`send_cost_ms` = 30000 |
| `dispose()`                                                                             | Clear all timers, no backup.                                             |

Two paths**first-wins**: write-off of records as soon as either party has settled `clearTimeout`,`settledSendClickIds` We've got to go back and forth, one more time. `send_click` Just one. `send_result`.

Rendering Signals by `SessionPane` In the projection update session (in%2)`useEffect` Dependency `snapshot`) Generates: all over the world `snapshot.rows.window` All `userInput` Row, put every one of them. `sourceCommandId` To subvisor; Filter internally by a table to be rendered (for example)`Map.get` O(1), not registered commandId Directly ignores, so neither the backfilling of historical messages nor the reloading of sessions can be triggered by error.

** Can't just take the last one. `userInput`.** Backstage result line after the user message flow `origin=backgroundResult` It's possible to follow it to the end of the window, and just look at the end of it missing the user's own one, miscalculating a normal delivery. `render_timeout`. The cost of full window scans is the same as the file. `hasPluginReferenceUserRows()` Same, and only run once in effect.

** Why? `useEffect` Instead of store subscription echo**: `useEffect` Yes. DOM (a) The commission is then implemented, when the user bubble is actually painted on the screen; STORE subscription calls only represent data arrival, React is not yet rendered. The caliber is "presented in the history of dialogue" and must be followed by a commit.

** Time-consuming calibre**: `send_cost_ms` From ** the first time ** the click was sent. If a second queue of confirmation windows appears, the user ' s stay is counted and used `send_queue_confirmed=true` Mark, pure channel time-consuming analysis should remove the subset (ARMS Side-click on this property filter.

** Heavy**: press `send_click_id` first-wins Once. `send_click` Only one. `send_result`.`duplicate` ACK and `accepted` Also enter to be rendered waiting -- commands do exist on the host side, and users should still see their message in their perspective, until row remembers. `status=success`.

**Soft sample**: There are two sources at present. One, the second time in line to confirm that the bullet window was cancelled by the user, the second time `send_click` There's never gonna be a match. `send_result`– It's a real user abandonment. ARMS Side press `send_click_id` No pair identification, no complementary reporting. Second, the slash command path has not yet been accessed (see the first "known gap" in the text) and is a gap rather than a user's behaviour, and needs to be eliminated when calculating the success rate; The path is connected. `telemetrySeed` This article shall expire thereafter.

## 6. Unreported scene

The following scene\*\* must not result in these three events, consistent with the existing principle of not forging user actions:

- Non-desktop end (Web, cell phone remote control): reporter unassembly, whole group silent.
- Auto Tasks in Backstage Off-Peak, automation: no company, no food `sendClickId`, drops directly.
- Queue process (Queue message activated as current wheel): Not a new user click.
- Procedural automatic focus: see 5.1.

## 7. Failure must not take away the main process

ARMS It's an observational link, and it's already there. `uiPerfArmsTelemetry` Consistency: `emit()` Internal `try/catch` Wrap sync abnormal and hang on returned Promise `.catch()`♪ Lose only ♪ `logger.warn`\*\* In no case shall the main link of the transmission be blocked. Reporter direct when not installed (Web / not initialized) `return` No queue, no cache.

All three events are synchronized. fire-and-forget No, no, no. `enqueueReport` Serial Queue - The Queue is `/event/report` The sequence of the corridors is guaranteed. ARMS No such requirement (with) `reportUiFirstToken` When we've got it. ARMS The incident was written in the same way.

## 8. Achieving the drop-points

| Documentation                                                     | Changes                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/ui/src/lib/sendFunnelArmsTelemetry.ts`                  | ** New **. Export `SEND_FUNNEL_ARMS_GROUP` with three event name constants, `setSendFunnelArmsReporter()` / `clearSendFunnelArmsReporterForTest()`,`reportSendFunnelInputFocus()` / `reportSendFunnelSendClick()` / `reportSendFunnelSendResult()`. Structure copy. `uiPerfArmsTelemetry.ts`.`SendFunnelReasonCode` Increase `render_timeout`,`reportSendFunnelSendResult()` Add Optional `ackCostMs` → property `ack_cost_ms` |
| `packages/ui/src/Root.tsx`                                        | Yes, I do. `useEffect` Internal increase `setSendFunnelArmsReporter(isDesktop ? platform : null)`, Cleanup `null`(with `setUiPerfArmsReporter` Accompanying)                                                                                                                                                                                                                                                                   |
| `packages/ui/src/v4/telemetry/conversationTelemetrySupervisor.ts` | `recordComposerFocusClick()` / `recordSendClick()` / `settleSendResult()` Change to above ARMS ** Not anymore. `enqueueReport`**;`resolveSendAckSettlement()` Replace with returns `await-render` / `settle` Two states; Add `awaitSendRender()`(Register to be rendered + hang 30 s timer) with `notifyUserInputRendered(commandId)`(Rendering signal portals); `dispose()` Clean All Rendering Timers                        |
| `packages/ui/src/v4/ConversationComposer.tsx`                     | No change in the connection (method signature unchanged)                                                                                                                                                                                                                                                                                                                                                                       |
| `packages/ui/src/v4/SessionPane.tsx`                              | ACK Branch Press `resolveSendAckSettlement()` \_Other Organiser `awaitRender` Rotation `awaitSendRender()`,`settle` Rotation `settleSendResult()`; Add a dependent `snapshot` It's... `useEffect`♪ All over the place ♪ `snapshot.rows.window` All `userInput` Row, put `sourceCommandId` Give it to me. `notifyUserInputRendered()`                                                                                           |

`send_click_id` Generate reuse `globalThis.crypto?.randomUUID?.()` + Downgrade achieved (same) `codingPlanFunnelTelemetry.createPurchaseFunnelId`).

## 9. Test requirements

Press AGENTS.md, the test is completed before it is realized.

- `packages/ui/test/v4ComposerSendFunnelTelemetry.test.ts`: The asserted object is **ARMS payload**(`name` / `group` / `value` / `properties`), Overwrite - real Focus Report / `recordComposerFocus` Keep zero reporting. `send_click` and `send_result` It's... `send_click_id` Matches, `send_trigger` Two values, nine categories failed `reason_code`,`send_click_id` Go heavy. first-wins,`value` That's... `send_cost_ms` Quiet with queue confirmation, non-reporting of backstage tasks, silence when not installed by reporter, silence after dispose, and `resolveSendAckSettlement()` It's... ACK Map (includes) `noop` This post is part of our special coverage Syria Protests 2011.
- ** To be rendered and reserved** (core guard for this new caliber):
  - ACK `accepted` Not immediately\*\* `send_result`;
  - Report after receiving a matching rendering signal, and `value` / `send_cost_ms` Equals **end-to-end** time-consuming (render time) - `sendTime`),`ack_cost_ms` equals ACK That paragraph;
  - `duplicate` and `accepted` (a) Take the same waiting path;
  - 30 s Not Waiting `status=fail` / `reason_code=render_timeout` / `send_cost_ms=30000`;
  - Between rendering the signal and timeout first-wins and those who arrive first and those who arrive later remain silent (both directions are measured).
  - Unregistered `commandId` Rendering signals do not trigger any reporting (historical information backfills / reloading of sessions);
  - Second check in line. ACK Neither is it settled nor is it registered for rendering;
  - `dispose()` The latter timer no longer triggers the report (a false clock is used to push to 30 s and then the claim is zero).
- **`/event/report` Zero pollution**: It must be asserted that these three actions** are not called at all** `platform.reportTelemetryEvent` And already. `send_btn` The timing and the fields remain unchanged -- this is "no move." `send_btn`# And "Just go" ARMS"I'm not sure what I'm talking about.

** Does not include legacy V4 difference parity**: `conversationTelemetryParityScenarioDefinitions.ts` It's... `minimumReportInventory` It's called "minimal," actually. `conversation-session-telemetry-parity-all-cases.test.ts` Yes, sir. `toEqual` Accurately matched and the same expectation is to bind both legacy and V4 Bridge varant. These three incidents are only from V4 `ConversationTelemetrySupervisor` Generating, legacy re-drive without subvisor, without a corresponding event -- putting it in the expectation sheet would make the legacy variant inevitable failure. The duty of Parity is to prove the final export equivalence of the old and new editions, and the unique new incident of V4 does not fall within the scope of the mandate and is covered by the single test above. The table is bound by... `/event/report` The exit, this three incident, does not take that route and is not natural in its range.

This doesn't constitute a blind spot: there's only one room in the barn. `packages/ui/src/v4/ConversationComposer.tsx` A portal, Legacy. `queuePromptTelemetry` When the helper is only now used by V4 subvisor and the replay drive reference, there is no real sending path without a plug.
