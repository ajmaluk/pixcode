# Talk points for old and new versions of the differential and regression test plan

This text definition `z-code-2` The method of differentials during operation with the V4 conversion main link, and the automated return contract that must be retained after the difference has been confirmed. The target is not just one manual grab bag, but the old versions of the compatible caliber are converted to re-executable gold, integration and Electron. E2E, to prevent subsequent re-engineering to remove burial sites or operational triggers.

## Summary of changes

| Fields                   | Conclusions                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nature of change         | V4 conversion Compatible Recovery and Return Protection                                                                                                            |
| Compatible benchmarks    | `~/workspace/z-code-2` The actual desktop running behaviour; Confirmed V4 spec exception priority                                                                  |
| Main                     | V4 Composer, session pane, executive feedback, quata banner, error                                                                                                 |
| Actually, it's a report. | `/event/report` and ARMS custom event                                                                                                                              |
| Client Range             | desktop `desktop-continuous` (a) Practical reporting; Web/Cellular Authentication Only no-op And isolation.                                                        |
| Provider Scope           | Use any scripted site; Quota Use Start Plan (a) The equivalent category; Use of the official version of the security check case `pixcode-plan` Endpoint Equivalent |
| Non-target               | Purchase product/cycle/payment/outcome, start-up performance, input box Carden, ARMS Global stability/resources/network                                            |

## Clarification of records

| Round | Problem                                                                                    | User confirmation                                  | Fixed borders                                                                                             |
| ----- | ------------------------------------------------------------------------------------------ | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1     | Whether to start old and new applications through the same case and report more eventually | Yes.                                               | Create runtime differential instead of static code intersections                                          |
| 2     | Whether the timetamp, version number, etc. dynamic values require the same value by value  | Yes                                                | Fields exist, type and relationship must be correct; Visible dynamic values only allow for integration    |
| 3     | Whether to construct a case for overlaying the scene first                                 | Yes.                                               | Case catalog before cutner and E2E Code                                                                   |
| 4     | Need to restore the purchasing process                                                     | No, only the dialogue-related entrance is resumed. | Quata validate dialogue only banner, submit guard, Upglade panel open and context interface               |
| 5     | Whether or not to use GLM                                                                  | Yes                                                | The core. provider-neutral; Only quata and official version of the security check for business equivalent |
| 6     | Do you have to leave the regression code?                                                  | Yes, single or E2E It's all right.                 | Each accepted case must bind at least one automated contract                                              |

## Scope

### Must compare and return.

`/event/report`:

- `send_btn`
- `message_completion`
- `agent_step`
- `context_compaction`
- `assistant_message_feedback`

ARMS:

- `perf_ui_first_token`
- `perf_ui_message_complete`
- `perf_ui_turn_breakdown`
- `perf_ui_stream_stall`
- `perf_ui_tool_call_detail`
- `plan_request`
- `plan_ttft`
- `chat_error_banner`

Dialogue operational portal:

- In the past few years, the government has been able to provide information on the situation in the country, as well as on the situation in the country.
- The session display, Dismiss, submission guard, entitlement refresh and open the existing Upglade panel.
- The official version of the security verification is being used to recover the boundary within the mode of call (the official version is only applicable).

### Not explicitly included

- `purchase_product_select_ck`,`purchase_billing_cycle_select_ck`,`purchase_pay_ck`, `purchase_result` And his payback behavior. Purchase of telemetry achieved without missing due to V4 reconstruction.
- `perf_ui_launch_*`,`perf_ui_input_lag`, ARMS main stability/resource/network.
- Web/Cell phone real online reports.
- Real model output quality, suppliers SLA, online account number correctness.
- Supplement to history session, or write to telemetry status snapshot/transcript.

## Status and chain of evidence

```text
case-local provider fixture / synthetic fault
                   |
                   v
        +----------+----------+
        |                     |
        v                     v
 legacy z-code-2        current z-code V4
 isolated E2E home      isolated E2E home
        |                     |
        +----------+----------+
                   |
          capture final boundaries
          |                    |
          v                    v
 /event/report HTTP body   ARMS main sendCustom
          |                    |
          +---------+----------+
                    v
          normalize explicit dynamics
                    |
                    v
 inventory -> keys -> types -> values -> relations -> order
                    |
                    v
        approved legacy golden + regression tests
```

Status owner with evidence:

| Status/facts                | Authority owner                                    | Mirror/Cache                        | Return evidence                                       |
| --------------------------- | -------------------------------------------------- | ----------------------------------- | ----------------------------------------------------- |
| session/turn/tool/terminal  | CLI V4 runtime                                     | host live fact, renderer supervisor | Provider play, protocol fact, finally payload         |
| prompt seed/sourceCommandId | renderer workspace supervisor                      | Memory Only                         | command ACK, talk/message Relationships, exactly-once |
| foreground session refs     | renderer workspace supervisor                      | pane visibility refs                | UI/pane Status, ARMS Yes.                             |
| `/event/report` body        | Finally, teemetry service                          | No business continuity              | Electron `net.fetch` mock calls                       |
| ARMS custom body            | desktop main IPC bridge                            | E2E-only bounded buffer             | `armsRum.sendCustom` Call parameters                  |
| feedback                    | assistant row + CLI Enduring                       | UI optimistic state                 | command ACK♪ Row, rerun, event body ♪                 |
| quota                       | usage entitlement service + session provider/error | hook local dismiss state            | banner DOM, composer guard, dialog context            |

## State dimension and equivalent

| Dimensions       | Inclusion in Value/Equivalence Category                                                     | Cut the branches.                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| prompt admission | draft create ACK, direct, queued, promotion, rejected                                       | No, no, no. Project merge with the original command                                  |
| terminal         | access, failed, interrupted, stop without term                                              | Stop no terminal only zero reporting case                                            |
| stream shape     | text, thought, generation, tool success, tool failed, permission wait, parented child chunk | Toolnames are not arranged in full to lifecycle/perf Equivalent class representation |
| visibility       | foreground, background, pane closed, split pane                                             | And the session is folded over once; Different session can stand alone foreground    |
| delivery         | live, duplicate live, initial, hydration, recovery                                          | ♪ Only live create fact ♪                                                            |
| timing           | First token negative, first 3000/3001, tool clears array, permission wait                   | Exact Border clock/recorded stread, do not copy all time-consuming values            |
| model network    | started, completed, failed, retry_scheduled, stream_stalled                                 | Never. accepted/queued/apiRetry Inference                                            |
| provider         | generic, custom hostname, Start Plan,`pixcode-plan` endpoint                                | Not arranged by specific model name or supplier brand                                |
| compaction       | success, failed, interrupted, non-terminal, duplicate                                       | I don't know. On the front and backstage. E2E                                        |
| error banner     | visible, suppressed, same-key duplicate, new key,3007                                       | Mount inner heavy; I can't see, I can't report.                                      |
| workspace        | Local, same path, different identity/remoteSession, service generation replacement          | The path display is not separated from identity.                                     |
| client           | desktop continuous, web remote replayable                                                   | Web/Cell phones only. no-op/Unsubscribe negative certificate                         |

## Cut the branches.

| ID      | Crop Group                                | No variables/causes                                                                           | Representative Overwrite                                                                                 |
| ------- | ----------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| TDP-P01 | All specific provider x all models        | No business with model brands                                                                 | generic + custom hostname; quota/Official version of the security verification special price equivalents |
| TDP-P02 | theme × locale × terminal                 | (a) Do not change the event status machine; locale/timezone Fields overwrited by builder gold | Single E2E locale, context golden                                                                        |
| TDP-P03 | OS x Every Electron case                  | Payload Platform Fields are covered by Shared Normalizer                                      | Current Platform E2E + shared/CI platform matrix                                                         |
| TDP-P04 | Tool family                               | Only care about lifecycle, permission, perf allowlist and paternity.                          | tool success/fail/permission/parented Representative                                                     |
| TDP-P05 | Web/Phone repeats all desktops            | The old caliber isn't here. Web/The phone's on the Internet.                                  | reporter no-op + telemetry subscription guard                                                            |
| TDP-P06 | purchase product/cycle/pay/result         | Purchase realization is not missing and does not constitute reconstruction                    | quota dialog contact is stopped                                                                          |
| TDP-P07 | background UI ARMS, background compaction | The old caliber was confirmed to be zero.                                                     | Special negative                                                                                         |
| TDP-P08 | accepted/queued Inference `plan_request`  | V4 spec has identified only consumption of real model network state                           | network status case + auxiliary status zero reported                                                     |

## Accepted returns case

Below `TDP` Yes. `TEL01-TEL09` . The atomized execution case. 2026-07-18 TDP01-TDP19 Each article starts the old version/current with two real Electron examples, using the same controlled sequence of facts and comparing the final `/event/report` HTTP body with mine ARMS payload."Fertified" here is not equal to formal E2E Promotion: New score spec still held in pending review.

| ID    | Correspond TEL | Setup / Action                                                                                                     | Critical assertion                                                                                                                                                                                                                                    | Automatic contracts                                      |
| ----- | -------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| TDP01 | TEL01          | New draft first sent, Create ACK Then finish plain text                                                            | Send to keep the original action time; talkId Yes. ACK (a) Be determined; send/completion/step Shared sourceCommandId; Once each.                                                                                                                     | Electron E2E + full-payload golden                       |
| TDP02 | TEL01          | Same session two consecutive rounds of pure text                                                                   | talkId Same, messageId Different; Second round step/count First round without accumulation                                                                                                                                                            | Old and new, Electron. E2E; Reuse Existing TEL01 fixture |
| TDP03 | TEL03          | Queued program, program                                                                                            | Send only once at the time of initial admission; No re-issuance; No previous contact for terminar                                                                                                                                                     | controlled-stream E2E + supervisor fake clock            |
| TDP04 | TEL01          | %1%2%2 usage/model request/Text Final                                                                              | Full old field; token/model/provider/hostname Correct.                                                                                                                                                                                                | builder golden + service integration                     |
| TDP05 | TEL01          | program failed, terminal tape/ without usage and error                                                             | Fail fields, empty strings, cumulative usage is the same as the old version; None success-only Field Contamination                                                                                                                                    | full-payload golden                                      |
| TDP06 | TEL01          | interrupted terminal; Another way to stop no post                                                                  | Intractive command by old caliber; No terminar does not synthesize                                                                                                                                                                                    | full-payload golden + controlled-stream E2E              |
| TDP07 | TEL05          | thought -> text -> terminal                                                                                        | Ressoning with Generation Step Order, Loop_index, Duration, Tail Finalize Correct                                                                                                                                                                     | fake-clock golden                                        |
| TDP08 | TEL05          | tool-first, tool success, tool failed, permission wait, parented child text/thought, terminal                      | The first master tool can be the first token; tool step status/waiting; Comppletion summary; I've got tol detail; Parented text does not mean creation but keeps the old TTFT/stall I've been thinking about it, keeping it old. reasoning/TTFT/stall | fake-clock golden + representative tool E2E              |
| TDP09 | TEL02          | A flow running, cut to B, close A pane, over keep-warm A terminal, reopen.                                         | completion/step - One in each backstage; UI ARMS nil; Reopen Initial No Retrieving                                                                                                                                                                    | controlled-stream Electron E2E                           |
| TDP10 | TEL05          | text/tool/no-token first token,3000/3001ms gap, tool clear, split pane                                             | The negative number of first token is zero; No old token `-1` Still mirroring UI value=0, but no hair plan TTFT;3000 no report, 3001 no report; Tool tracker; Same session once more                                                                  | fake-clock + recorded-stream Electron E2E                |
| TDP11 | TEL04          | compact success/failed/interrupted/non-terminal/duplicate; custom model; Only compactReason; Back and forth switch | Three complete metral payload; Custom Model uses the old UI code; compactReason Not fill back in the old list; non-terminal/duplicate/background Zero extra events                                                                                    | full-payload golden + representative Electron E2E        |
| TDP12 | TEL05/TEL09    | Five real types of model network status, back and forth; Support accepted/queued/apiRetry                          | `plan_request` Number, status/value/Dissensitization hostname correct; Zero aid status reported.                                                                                                                                                      | full-payload golden + host live integration              |
| TDP13 | TEL05          | plan TTFT Normal, negative, provider missing, backstage                                                            | Only the validity values of the front desk are reported; Negative/deficit provider/background I'm not reporting.                                                                                                                                      | fake-clock golden                                        |
| TDP14 | TEL06          | Normal error is visible, it's visible. quota/Local error inhibition, Same key heavy rendering, new key             | It's real once. Zero inhibitions; Same number as key once; trace/detail Interrupt and Type Correct                                                                                                                                                    | component test + Electron E2E                            |
| TDP15 | TEL07          | Like, dislike, reaction toggle none, command fair, re-open                                                         | Immediately old payload; entityId messageId;(a) Failed rollback; Success and sustainability                                                                                                                                                           | component + command/projection integration + reopen E2E  |
| TDP16 | TEL08          | Start Plan quota snapshot/Error trigger Banner, Dismiss, block/non-block, refresh, Upgrade                         | (a) The threshold/priority is consistent with the old version; It's not a good idea. `upgradeSource=session_quota_alert`; Do not verify downstream purchase events                                                                                    | state/component integration + Electron E2E               |
| TDP17 | TEL06          | Inline Plan The model calls back 3007 (official version security check denied)                                     | Only the official version is applicable; Claim maintenance with official version of the security verification specifications                                                                                                                          | adapter/service integration + fault-stream E2E           |
| TDP18 | TEL09          | Live with duplicate/initial/hydration/recovery Co-exist; renderer reload                                           | live exactly-once; Zero reports from other sources; No reloading history seed/terminal                                                                                                                                                                | gateway/service integration + Electron reload E2E        |
| TDP19 | TEL09          | Same workspacePath Different. identity/remoteSession; service generation replace; Web reporter                     | (b) Segregation of the person, destruction of the old person; Web/Cell phone reporter no-op \_Other Organiser                                                                                                                                         | service integration + desktop/remote boundary test       |

## Provider Policy with Account

- TDP01-TDP15, TDP18-TDP19 Defaultly use local scripted projecter; It doesn't need a real account number. API key or GLM.
- All we need is an endpoint. hostname/path , which is used to prove that only hostname is reported, not leaked path/query.
- TDP16 Use Start Plan I don't know. Do not depend on the real Quota account.
- TDP17 Use endpoint to `/pixcode-plan` or `/pixcode-plan/anthropic` end of the texter fixture; Secure validation configuration with 3007 simulated by local service, without requiring model name GLM(official version only).
- Real accounts/models are used only for optional post-automination protection smoke, not for CI contracts.

## Double capture and comparison contract

### Quit running.

Use old and current versions independently `PIXCODE_E2E_HOME_DIR`, network Capture, artifact and runtime log. The same case pair runs in a string that avoids interference between ports, protocol registration, protocol replay and machine loads. Every time antefact record:

- legacy/current git SHA, build version and case ID.
- fixture SHA With Timing Strategy.
- OS, locale, timezone, screen size.
- Captured target event inventory.

### Capture Point

- `/event/report`: Electron `net.fetch` Mock finally request body.
- ARMS Enderer: Current test to construct existing boundary ring buffer for positioning builder/IPC Previous variance.
- ARMS May: Yes. `armsRum.sendCustom` Add Before E2E-only The final parameter after the public dimension of the main is captured by the community.
- The old warehouse is only temporary. E2E instrumentation; Resume cleanness after running, without changing the test hooks as old behavior.

Production build should not create capture global variables, lasting buffer or exposure reading IPC. Test capture should not actually be sent to the line. `/event/report`/ARMS.

### Day TDP02 Return and Field Extension

Day `conversation-session-agent-step-message-scope.test.ts` Could not close temporary folder:%s The original mandatory field is missing, any detail field is not stringed, events are missing/duplicate, messages are mislinked, the second round cumulative first set failed. Top-level information and ARMS The shell remains under strict inspection. Two versions of coparator's key set remain unchanged; The sub-incorporated white list below only applies to double-version differentials.

The contract for this case field is maintained in `packages/desktop/test/e2e/fixtures/telemetry/agent-step-message-scope-fields.json`: `required` And shall fill it with a gathering, `optional` It's an optional field. `additions` is the verified new field and Git basis. Automatically combines only additions, does not upgrade the field observed once to mandatory, nor deletes or relaxes the original contract.

Check extension fields after daily return to all business assertions, heavy by event and field, and inform and write to the console during the current round `telemetry-field-audit.json`; The report records only the field name, the wrong category and the basis for the submission/document, and does not copy the values of the reported field. New fields are allowed to pass; If there is a missing field or type error, the contract is not renewed during this cycle.

Automatically verify only scan current HEAD The most recent 30 non-merge submissions concerning this field are accessible, and require that the same submission be met at the same time:

1. In production `packages/*/src` In the new line of the file, the value assigned to the field appears.
2. Yes. `docs/monitoring` This field appears in the new note and the corresponding event is explicitly mentioned in the same paragraph.
3. The current production document and document remain defined accordingly and cannot be used for statements that have been revoked or outdated.

This is a reversible source threshold and does not claim automatic judgment of product intent or full semantic correctness. If no basis is found, Git history is not available, only tests are modified or only non-incident statements are made, the records are subject to verification and continue to be communicated but not combined. Combined records keep complete submission numbers, production files and spec paths; For example: `ui_mode` Based on... `902e957af7e8d8cd46419e7d6a1b393dcc6143bf` and[Interface Mode Attribution](../monitoring/conversation-telemetry-v4.md#interface-mode-attribution).

The contract document is automatically updated by default, resulting in a reviewable workspace diff, which is not automatically submitted or forwarded. `PIXCODE_E2E_TELEMETRY_FIELD_SYNC=0` Available for reading-only CI; Still query and report on the basis. and update the use of the monopolistic lock, rereading after locking, and atom replacement; When the lock is occupied or a document is unwritten, only the current round is reported as not having been merged and other active writings are not covered. The daily running does not change a double version of gold or copy field values to a white list.

```text
Two rounds of business assertions passed → read field contract → missing field/type error: failed, not written
                              → Add new field → Query current branch Git + spec
                                            ├─ No basis: informed, reserved for verification
                                            └─ Based on: exclusive lock → reread contract → merge additions → atomic replacement → release lock
```

The contract documents are the only list of fields; The amalgamator is the only entry for writing and the test report saves only the results of the current round and does not constitute the second list.

You can also use the saved current cycle of Capture for independent execution maintenance:

```bash
pnpm --filter @pixcode/desktop e2e:telemetry:fields --capture <capture.json> --artifact-dir <report-directory>
# Only view the basis and suggestions, do not update the contract
pnpm --filter @pixcode/desktop e2e:telemetry:fields --capture <capture.json> --artifact-dir <report-directory> --no-sync
```

Use this example for input to a stand-alone command `PIXCODE_TELEMETRY_PARITY_CAPTURE_PATH` Generated `{ "eventReport": [...] }`. The caller should provide only the current round Capture, which has been asserted through the information relationship; Command to check field contracts, not substitute for real E2E. Reads unknown events or illegal details to report errors, which cannot be merged.

This example only validates normal source step; Offline Playback Available `PIXCODE_DYNAMIC_WORKFLOW_MODE=disabled` Fixed-closed dynamic working-flow greyscale. Default playback for 2026-10-27 on site, real `client/configs` The request takes longer than the first round of dispatch waiting, the input box is not empty and the field has not yet been checked. Fixed the irrelevant dimension does not extend the timeout, does not re-transmit the message, and does not mean that the dynamic workflow mode is overwritten.

(a) Receiving and inspection: a new legitimate string field was notified but passed; (a) The submission of production realization and correspondence is available and will not be repeated; Only code/test/not related event documents may not be merged; Field deletion/rename/type error still failed; Two rounds of information isolation claims retention; Double version comparator still reports discrepancies for extra fields.

### Consolidated White List

Allowing values to be different but fields must exist and types must be correct:

- event/request UUID, capture timestamp.
- `app_version`, build/git SHA.
- `device_mid`,`renderer_id`.
- session/message/turn/tool/request Wait for opacity ID.
- The actual implementation of the two-way process resulted in a fixed-wall clock that is time-consuming, including tool `total_ms` and recorded-stream `stall_ms`; Verify still on a case-by-case basis `> 3000ms`,`value=metric_value`, subdivisions do not exceed total etc.
- Quite a lot of water, but it's a lot of water. Old and new runtime prompt/template Can result in a small number of token differences, fields, non-negative types, `post/pre` ratio with `true_post` Relationships must still be validated. Normal main-turn `message_completion` We're not going back to the same place. sidecar/title Leakage continues to be treated as a failure.

ID does not delete, map to the first occurrence `SESSION_1`,`MESSAGE_1`,`TOOL_1` Continue to verify inter-incidental relationships, once the aliases are stabilized. `input_id`,`query_id`,`request_id` Use separate aliases to verify each. started/completed (b) Stability between them; It is not compared to whether the three IDs are equal to each other. Create UIs from old versions message/input/query ID, just approved V4 code with the same `sourceCommandId` As input/query anchor, which is a non-transparent value generation policy change, not a field or trigger relationship change. Unknown fields will not automatically be added to the white list; Adding a new rule of integration will have to update the spec and explain the reasons.

The following differences have failed:

- The event is missing, duplicated or unexpectedly added within the target range.
- Key set, field name, string/number/boolean Different types.
- `""`, missing,`null`, fixed zero values are different.
- status/result/model/provider, event region/type/text Different.
- talk/message/tool/sourceCommand The order of association or stabilization of operations varies. The old version of the same term `agent_step`/`message_completion` Through two. fire-and-forget (b) The stept transfer, the relative order of the completion of the two networks is already unstable; The difference is paired with the same name as the event and does not consider such alien alternal staggered as a caliber difference. Order of business phases within the same name (e.g., `plan_request started → completed` There is still a need for consistency.
- foreground/background, live/recovery The trigger boundary is different.
- Old version fixed zero was changed from V4 runtime new field to non-zero, or `compactReason` , and the new field changes the old empty string.

Time-consuming fields are not wiped out as a whole. (a) A comparison of the movements with non-variant using the fixture window; Fixed zero, negative-value clamp, line and total-line relationship, stick present and personal waiting must accurately satisfy the old formula. - Controled fixure will leave a positive gap in the graphics; But double-version double-runs prove the old renderer twice. `Date.now()` It's still possible to be recycled to the same milliseconds, so just... `reasoning agent_step.duration_ms` Allows consolidation within a non-negative integer. `generation`,`tool_call` The zero/positive difference of the step still fails.

### Discrepancies

```text
packages/desktop/.e2e-artifacts/telemetry-parity/<run-id>/<case-id>/
├── legacy/capture.raw.json
├── legacy/arms-final.raw.jsonl
├── current/capture.raw.json
├── legacy.normalized.json
├── current.normalized.json
├── diff.json
└── legacy|current/{home,network,wdio}/
```

`capture.raw.json` Save the target simultaneously `/event/report`, final ARMS (a) The capture phase; `diff.json` Save case/run, legacy/current (b) Compition, Capture path, capture phase and structured settings, so independent generation is no longer repeated.

Diff classification fixed to: `MISSING_EVENT`,`EXTRA_EVENT`,`MISSING_FIELD`,`EXTRA_FIELD`, `TYPE_MISMATCH`,`VALUE_MISMATCH`,`RELATION_MISMATCH`,`ORDER_MISMATCH`, `TIMING_INVARIANT_MISMATCH`.

The original artifact is left locally and cannot be submitted. Privately checked, I. D.'s unnamed payload was promoted to the current warehouse of gold. Prompt Body, Tool input/output, URL path/query, token/header Test failed directly if it appears in fact or in gold.

## Implementation and promotion order

1. **Vertic slice**: TDP02 Create double-barrel runner, final capture point, uniformator and structured diff.
2. **Golden Integrity**: completed TDP04-TDP08, TDP10-TDP13 Complete payload/fake-clock Test.
3. ** Life cycle E2E**: completed TDP01-TDP03, TDP09, TDP11, TDP14-TDP19 The pending specs.
4. ** Old version of authentication**: case-by-case running `z-code-2` Deals with all non-white lists with the current version.
5. **Legacy gold**: manual review submitted dissensitized; Regular CI only runs the current version and does not depend on `~/workspace/z-code-2`.
6. ** Official promotion** review/promotion -> Docker preset admission.
7. ** Final validation**: running used testes, desktop E2E typecheck,`pnpm typecheck`,`pnpm lint`, do another project desktop runtime smoke and record the external conditions that are still not covered.

### 2026-07-18 Implementation result

- `20260718-tdp-all-final/TDP01..TDP19`:19 cases from Electron `net.fetch` Catch final `/event/report` HTTP I'm sorry, buddy, but I'm sorry, but I don't know. `armsRum.sendCustom` ♪ Before you catch the final ♪ ARMS payload;19 copies `diff.json` Both. `equal=true`,`differences=[]`.
- Overwrite direct/queued/terminal, thought/text/tool/permission, foreground/background, 3000/3001ms stall, compact, model request, visible/inhibited error, feedback, quota, official version security check, live-only/ recovery, workspace/remote/Web no-op. TDP16/TDP17/TDP19 \_Other Organiser quota/The security check/Web state is asserting that it is prohibited to impersonate "empty both sides".
- `20260718-tdp02-final/TDP02` and `20260718-core-i/TDP-CORE` Keep it real. provider/replay Representative Run Evidence, covering two consecutive rounds, tool success, compact success, researching, 3001 ms stall and interrupt, diff remains 0. The atomic case uses a controlled sequence of facts in order to stabilize conditions of instability such as failure to create, permission to wait and precision millisecond borders.
- Target is consistent with old warehouse call point audit: `/event/report` Just... `send_btn`, `message_completion`,`agent_step`,`context_compaction`,`assistant_message_feedback`; ARMS Only five. `perf_ui_*`,`plan_request`,`plan_ttft`,`chat_error_banner`. The purchase of internal module events is not within the scope of the current round.
- Focused returns 14 documents, 152 adopted; Sixture check, full typecheck, full lint pass.

The double-wheel grab bag also proves the old version. `agent_step`/`message_completion` The order of completion of the network is interchangeable between the next wheel, so the runner only stabilizes the business order, not the fire-and-forget And it's vibrating and miscalculating to a different calibre. Spec is still in `manual-review/pending`, only automated evidence of implementation, not advance count. Original artifact only stays locally.

## Completed Definitions

- TDP01-TDP19 Each article has an old version/current double Electron final export capture and independence diff; The zero-reported case and the positive assertion that the situation has actually arrived.
- `/event/report` and ARMS The old version of the target event is not missing, not repeated, not field/type/relationship error in the current version.
- Web/Cell phones, initial/hydration/recovery, background UI ARMS The negative boundary has an automated certificate.
- Quata returns at the conversion Upgrade entrance and does not disguise the purchase process to recover the result.
- Case catalog, coverage matrix, fixure climate in step with actual spec status; I'm not counting formal gate.
- Original difference doesn't submit, dissensitized gold passed the privacy test.
