# V4 Conversation Cold Hydration Performance

## Feature Summary

| Field                 | Value                                                                                                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | It's the first time I've had a long session. `v4/conversation/subscribe` The cold recovery changes from an event-by-incident full projection service to a batch reset to eliminate repetitions with historical lengths |
| User-visible surfaces | Opens a long, enduring session; First waiting time before arrival of review snapshot                                                                                                                                   |
| Existing docs         | `docs/v4-refactor/02-projection.md`,`docs/v4-refactor/05-transport-and-backpressure.md`,`docs/v4-refactor/07-persistence.md`                                                                                           |
| Existing code owners  | CLI `V4Gateway`,`ConversationTopicPublisher`,`ProductProjection`                                                                                                                                                       |
| Out of scope          | Renderer Renderer Renderer Rendering Optimization, wreschema Change, SQLite Migration, Persistence Control Checkpoint, Cell Phone Independence Runtime, Change desktop/mobile delivery profile                         |

## Clarification Log

| Round | Question                                                                                 | User answer                                          | Boundary fixed                                                                                  | Follow-up needed |
| ----- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------- |
| 1     | Construct 2000 Wheels, Messages with Tools Called and Loaded                             | User requests direct measurement                     | The target is history, cold open, not just streaming.                                           | no               |
| 2     | A bottleneck at V4 or something? CLI Read Data                                           | User requests continued location.                    | SQLite/runtime Resume and V4 production evidence                                                | no               |
| 3     | Whether or not to accept the current level of N square complexity with historical growth | "The complexity of this N-side cannot be justified." | This is to achieve bug correction, not to add timeout or lower historical authenticity          | no               |
| 4     | Whether to enter worktree development                                                    | "If you have a plan, try it in the worktree."        | At the independent worktree; Default not included in current cycle persistence/schema migration | no               |

## Boundary Decisions

| Boundary               | Decision                                                                                                     | Includes                                                                             | Excludes / prunes                                                     | Source                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------- | --------------------------------------------------- |
| Cold semantics         | Hold `reduce(transcript) ≡ reduce(events)`                                                                   | Transcript continues to synthesize as canonical events, then enters the same reducer | Direct `message/part -> row` Second set of projectors                 | `docs/v4-refactor/07-persistence.md`                |
| Atomic                 | Candidate after full success                                                                                 | Reducer, abnormally old projection/log/subscription Reservation complete             | Replay on the authority of the publicsher.                            | current publisher contract                          |
| payload gate           | The normal batch path must prove impossible to cross 16 MiB; Unrevealed strict event-by-incident when proven | Follow-up, continue with the contract.                                               | Increase limit, cut snapshot, silent acceptance non-transmission      | `docs/v4-refactor/05-transport-and-backpressure.md` |
| delivery profile       | Optimization only CLI \_Other Organiser                                                                      | Disktop continuous obtains the same finalization as mobile replayable program        | Replayable gap/snapshot Spread the rule to desktop continuous         | conversation protocol                               |
| persistence            | Don't change the DB schema.                                                                                  | Reuse Existing message/part/session_entry Read                                       | projection checkpoint, row ordinal migration, store-backed lazy range | user-authorized scoped implementation               |
| Performance is closed. | Performance thresholds are retrogressive doors, not product functional contracts                             | Representative 2000 round tool-heavy fixture with sexthetic benchmark                | Tight cross-machine relying on a wall clock. E2E pass/fail            | catalog PERF scope                                  |

## Domain Scope

| Domain                        | Include?      | Why it can change behavior                                                                | Primary sources                      |
| ----------------------------- | ------------- | ----------------------------------------------------------------------------------------- | ------------------------------------ |
| Conversation/session behavior | yes           | cold/live Projection, row actions and standard target must be equal                       | conversation declaration, PV4-09     |
| Persistence/index/snapshot    | yes           | Transcript is referred body authority. Cold subscriptions need to be read and synthesized | `docs/v4-refactor/07-persistence.md` |
| Rendering/performance         | yes           | Front Frame CLI CPU Saturation, renderer has not yet received the text                    | 2000 Round Runtime Measurement       |
| Mobile remote/replayable      | boundary only | We share the same CLI No, no, no, no, no, no.                                             | trusted delivery invariants          |
| UI/render implementation      | no            | This time-consuming event occurs before the intimacy frame is created.                    | runtime trace                        |

## Concept Map

```text
persisted message / part / session_entry
                |
                v
loadPersistedConversationMaterialization
                |
                v
synthesize + merge canonical SessionEvent[]
                |
                v
ConversationTopicPublisher.rehydrate
                |
                +-- candidate ProductProjection (not externally visible)
                |      |
                |      +-- batch reduce through the same normalizer/reducer
                |      +-- materialize row actions once at the end
                |      +-- measure the bounded wire tail in fixed event windows
                |
                +-- success: one atomic adopt + snapshot recovery boundary
                `-- failure/uncertain size: discard or strict fallback
                                |
                                v
              desktop-continuous / web-remote-replayable subscribe
```

| Concept                | Why it matters                                                                                                                                 | Source                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| candidate publisher    | The outer layer has isolated the old state of authority, event by event.                                                                       | `conversation-topic-publisher.ts` |
| action materialization | Every event currently scans all rows and ansistant branch contains nests `find/some`                                                           | `product-projection.ts`           |
| immutable delta apply  | Every time during replay append/upsert Both copying growth                                                                                     | shared `apply.ts`                 |
| wire tail              | Initial snapshot only ends with 60 rows; The whole history is still the same. CLI Yes. range/targets Reservations                              | protocol limits / projection docs |
| recovery boundary      | Watch late delivery actions; In the middle of the posthydrate base must snapshot, new events after the current water level are still available | publisher retention contract      |

## State Owners

| State / fact                      | Authority                               | Mirrors / caches                       | Evidence                                              |
| --------------------------------- | --------------------------------------- | -------------------------------------- | ----------------------------------------------------- |
| persisted conversation facts      | CLI session store                       | runtime message history                | DB counts, cold resume log                            |
| canonical conversation projection | CLI `ProductProjection`                 | publisher snapshot/log, renderer store | strict-vs-batch golden                                |
| subscription ownership/profile    | CLI publisher + host trusted connection | renderer/mobile store                  | existing publisher/gateway tests                      |
| payload limit                     | shared V4 limits + CLI admission        | wire assembler                         | logical byte measurement and oversized fallback tests |

## Dimensions

| Dimension          | Values / equivalence classes                             | Include?            | Reason                                                                                                            |
| ------------------ | -------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| persistence source | durable transcript, existing healthy live publisher      | yes                 | You're the only one who needs a mass. Health Live Publicsher Skipped by Guard                                     |
| history size       | small,2000 turns tool-heavy Percentage of growth         | yes                 | Also verify semantics and complexity trends                                                                       |
| projection payload | safely bounded, uncertain/over limit                     | yes                 | determination past path or state fallback                                                                         |
| replay outcome     | success, ordinary reducer error, payload-too-large event | yes                 | Atomicity and fail-closed                                                                                         |
| delivery profile   | continuous, replayable                                   | representative only | Final program is the same, profile affects filter/restoration only, and does not repeat the whole order           |
| workspace kind     | local, SSH/WSL/Docker                                    | pruned              | hydration algorithms only consume session facts and do not perform path operations; No change in workspace status |
| tool shape         | text/reasoning + mixed terminal/pending/error tools      | yes                 | tool-heavy Fixture is the subject of this recurrence.                                                             |

## Candidate Combinations

| Candidate ID | State                                                   | Event                         | Expected guard/effect                                                     | Status                   | Notes                                                        |
| ------------ | ------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------ |
| V4HYD-01     | completed durable transcript, projection safely bounded | first subscribe               | Watch play, together with reducer, final                                  | accepted                 | Main performance correction                                  |
| V4HYD-02     | same facts                                              | strict replay vs batch replay | snapshot, row actions, command target, seq/revision Same                  | accepted                 | semantic golden                                              |
| V4HYD-03     | Hisory could cross 16 MiB                               | first subscribe               | {\bord0\shad0\alphaH3D}Fast proof failed per-event payload admission      | accepted                 | Keep skip bad event + later term                             |
| V4HYD-04     | ♪ Candidate reducer throw ordinary error ♪              | first subscribe               | Wrong and old. projection/log/subscription No change                      | accepted                 | Backtoextend                                                 |
| V4HYD-05     | healthy live publisher                                  | subscribe                     | Live publicsher, no cold play                                             | pruned                   | Existing Gateway Guard                                       |
| V4HYD-06     | desktop vs mobile same facts                            | subscribe/recover             | (a) Sharing the same fate; Keep separate continuous/replayable delivery   | pruned to representative | The protocol is not variable already specifically overwrited |
| V4HYD-07     | persist projection checkpoint/lazy rows                 | cold subscribe                | Dissociate the cost of the first screen completely from the total history | ignored                  | Follow-up architecture phase, needing migration              |
| V4HYD-08     | clint holds rehydrate pre-epoch middle base             | After rehydrate subscribe     | Let's go. New events after the current seq are still available            | accepted                 | action delta sequence is not open for old base               |

## Pruning Decisions

| Decision ID | Pruned combinations                             | Guard/invariant             | Product reason                                  | Representative coverage                         |
| ----------- | ----------------------------------------------- | --------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| V4HYD-P1    | client profile × history/tool Shape, set it up. | canonical projection shared | Profile does not change reducer                 | strict-vs-batch golden + existing profile tests |
| V4HYD-P2    | workspace kind × hydration                      | no path execution           | Session facts isolated from workspace transport | bootstrap unit representative                   |
| V4HYD-P3    | renderer CPU/render cases                       | initial frame not emitted   | It's the root of the cycle. CLI projection      | 2000 Round Runtime Trace                        |
| V4HYD-P4    | Increase subscribe timeout                      | complexity invariant        | Delay failure does not diminish CPU/RSS         | ignored                                         |

## Accepted Cases

| Case ID  | Setup                                                                                                                                                    | Action                                                   | Assertions                                                                                                                                               | Evidence layers                                         | E2E status                 |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------- |
| PERF03-A | Generate a lasting session of 2000 wheel, 4,000 messages, mixed tool state                                                                               | Cold Process First Subscribe                             | Initial snapshot arrived; CLI 180s timeout; tool/user/assistant Tail Visible; Time-consuming and RSS Stay Artificial                                     | CLI log + process CPU/RSS + protocol ACK/frame + UI/CDP | manual performance run     |
| PERF03-B | synthetic small/mid/large event logs                                                                                                                     | state with watch play                                    | Finally snapshot, message target, row action, seq/revision Exactly the same; The multiplication rate is not even.                                        | focused unit/perf test                                  | covered                    |
| PERF03-C | Normal history with super big history                                                                                                                    | batch hydrate                                            | Normal fast path; When found unproven 16 MiB Behavior Conformity                                                                                         | publisher unit                                          | covered                    |
| PERF03-D | Existing projection/subscription \_Other Organiser                                                                                                       | rehydrate                                                | Old projection/log/reservation Unmodified                                                                                                                | publisher unit                                          | covered/extend             |
| PERF03-E | For example, the number of workspace checkpoints is 939 messages / 3523 parts, UI active Blanch at least 10621 messages, and 1805 workspace checkpoints. | The first time since the cold merge rehdrate + subscribe | Also verify the size of provider tail and UI full active brancy; Full intial snapshot arrived; Record segment time-consuming and initial frame structure | opt-in CLI perf spec + production fixture               | fixed; production verified |
| PERF03-H | PERF03-E production fixture                                                                                                                              | V4 cold activation → initial frame                       | Normal path is read only once; and subscribe to share the same operation; Compact fix path refreshed once                                                | bootstrap/core focused tests + production A/B           | fixed; production verified |

## Matrix Backfill

| File                                                       | Change                                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `docs/conversation-session-case-catalog.md`                | Increase PERF03 cold hydration performance case                                    |
| `docs/testing/conversation-session-e2e-coverage-matrix.md` | Register used benchmark + official 2000-turn fixure to avoid impersonation GUI E2E |

## Implementation Contract

1. Transcript still synthesized as `SessionEvent[]` Could not initialise Bonobo cold-only row reducer.
2. `rehydrate` First, the bulk replay on the invisible candidate; Only one full line action is done at the end.
3. Fast path accurately measure the fixed 60 lines of the fixed event window, with only deltas in the window that are still in tail, and reserve full schema upper bounds for delaying actions; History slides out of tail and does not accumulate. When the upper world does not exist, clean candidate and walk the current strict path.
4. Ordinary reducer error does not fallback, no error, old publisher remains the same.
5. Watch with snapshot, row company targets, sequence/revision The field-by-field comparison must be made by gold test.
6. Watch delays accompaniments, and therefore successful snapshot reconstruction; The old base base does not continue the watch log, the live delta after the current seq continues normal.
7. Production of HF-by-event details not added `info` Logs; Phases that require time-consuming records must be combined into a hydration life cycle event.

## Performance Acceptance

- 500/1000/2000 turn for sample record wall time; The goal is to stabilize single-wheel costs, with a multiplier of significantly less than 4 in 2000/1000.
- The same 2000 round fixture does not trigger 180 seconds `v4/conversation/subscribe` timeout.
- Performance digital recording environment and artifact, not a cross-machine product SLA.
- \_Other Organiser responsiveness/Co-protection cannot be a substitute for eliminating duplication of efforts.

### PERF03-E Worksheet rectification contract (2026-08-11)

The example was initially reproduced only on a fixed basis; Continue to be used as an example of value-for-performance observations after repair. It's for work orders. `ZCT-2087119663734751232` Medium `hydrate_three_source_merge` After completion. `v4/conversation/subscribe` Return to Before CLI CPU (b) Intersections; Renderer auto-compensation history, file abstract query and programr requests are not included in the core time used in the focused example.

```text
SQLite full active branch (>= 10621 messages)
              |
              +-- runtime/provider history applies latest compact boundary
              |      -> 939 messages / 3523 parts
              |
              +-- UI cold projection retains the full active branch
                     +-- timeline + rows/range history
                     +-- checkpoint_created x 1805
                              |
                              v
                     three-source merge
                              |
                              v
             ConversationTopicPublisher.rehydrate
                              |
                              v
                     initial snapshot frame
```

Recurring data and observation requirements:

1. It's a work order. `session.resumed.messageCount=939 / partCount=3523` After Compact provider-active tail, not SQLite full. Subsequent rewind log records for the same session `keptMessageCount=10621`, at least 10621 message. The recurrence must be accompanied by the fixing of these two orders of magnitude and cannot be treated as full transcript.
2. Fixture uses real activity baseary, provider/runtime It's... `activeSessionMessages()` Accurate access to 939 messages/3523 parts; CD protection enters a fully valid branch that retains more than 10621 to restore UI timeline and `rows/range` History. It's a production syllabi: `loadPersistedConversationMaterialization()` Pass. `selectActiveConversationBranch()` Processing rewind/branch Cut, however, does not misapprove the historical boundaries of UI protection.
3. 1805 checkpoints distributed to history user message but not introduced subagent lifecycle; Keep worksheets for this dimension event-store shape, do not mix Child Query into the core count.
4. opt-in CLI spec executed sequentially `mergeColdConversationEvents`, `ConversationTopicPublisher.rehydrate` With the first time `subscribe` Output full/active number of messages and parts, merge/rehydrate/subscribe/total, event/row Number, initial rame bytes/hash; Not using absolute wall clocks as cross-machine assertions.
5. "Producing burn" app-server For end-to-end evidence only; Test and fixture tools left test/skill Range, do not enter production start-up path.

Status Group Crop: Overwrite Locally only `desktop-continuous` (a) The first time that cold subscribbe is represented; mobile `web-remote-replayable` The final equivalent is followed. PERF03-B/PV4 Already covered. UI Full History Pages, Remote Workspace, Provider Extension and Real Artificial Document content do not belong to this reproduction.

Restoration of the boundary: only `tryBatchHydration()` The old hydration accumulator that has been opened determines whether the subagent ecology is ineffective based on the delta of the reducer output. Only new, updated, fluent changes, any suffix deletions, and `pendingInteractions`,`backgroundWorks` Change before re-enforcement `materializeSubagentProjection()`; Other incidents are still normal. normalize/reduce♪ And push ♪ `snapshot.seq`, but no longer scan all numbers. live `ingest()`, payload program after failure, cold merge, EventStore, checkpoint file summary/rewind consumption and hydration store-verified Subagent seems to remain as it is. Before and after optimization bytes/hash, event/row Number, final seq and two final conditions must be equal.

In the same case `TurnComplete` There is also a need to consolidate the last fork's capability of ansistant. This search only allows the inverting of original arrays after the current project turn header to stop; Disables copying and reversing the entirerows window for each round. If the old history is missing turn header, search from the window starting point compatible. This optimization replaces only search algorithms and does not add variable indexes or change them cold/live, rewind, clone or stable-fork Semantics.

`TurnComplete` Foreground tool for missing metronic events still needs to keep the bottom stop, but not every round of scans of all rows. Projection maintenance `openForegroundToolCallIds` Derivative index: tool row in `inputStreaming`, `pendingApproval`,`running` and remove it when it enters an arbitrary terminal or background; `row.removed` Synchronizes the item that was rewinded. The index is only extrapolated by the physical tool row delta, and the authority remains snapshot; You must check with the current row before closing. clone/adopt, tomic subject, cold watch and state replay must remain indexed and eventually snapshot equivalent, and must be re-incorporated when late leads to closed open.

The exact sequence of a fixed 32-event window will no longer be ordered by the same cold bat. No delta events advance only `snapshot.seq`, the security growth of the field must be maintained with a digit change, and no wire tail must be constructed rowId A collection or sequenced empty delta; `state.updated`,`row.appended` It can be directly factored into conservative growth, only `row.upserted`,`row.delta` Inert construction required tail rowId Gathering to determine if it affects 60-rowwire window. `row.removed` It is possible to bring old lines into tail, which must be accurately rescaled immediately; The final event must be accurately recalculated after accumulation of the actions; Other events only touch on the current level terminal/non-terminal Payload limit is accurately re-measured, which, together with the security reservation of the unincorporated actions, cannot be shown to be transferable before returning to the mission. This optimization can only reduce the cost of proof and cannot change 16 MiB fail-closed, triminal reserve, individually oversized historic event and continues to be final, bytes/hash or cold/live Finally snapshot.

above cold-only Delta, growth still needs to be real. JSON UTF-8 Accurate measurement of bytes, but no temporary creation is required for this purpose `Uint8Array`: CLI Bootstrap for the same copy `JSON.stringify` Results with Node `Buffer.byteLength(json, "utf8")`. This replacement is limited to `tryBatchHydration()` (b) Growth counts; shared/browser Encoders, live delta, snapshot accurate measurements, 16 MiB limit and triminal judgement maintained. Test must be overwritten by value ASCII, Chinese, emoji, quote/reverse slash, control character and top layer `undefined` and prove that old and new results are equal; Payload section 1 byte, stract fallback and the final frame structure continues to be covered by the publicisher border test.

The subagent ecology needs to see the "Current snapshot application after delta" prospective state, but cannot copy a full rows array for each event. cold shared materializer should run directly through the currentrows and only relate to this event `row.appended`,`row.upserted`,`row.delta`,`row.removed` Create local overlay; `pendingInteractions` and `backgroundWorks` Read the last of the same bat `state.updated` Replaces the value. This optimization eliminates only group reproduction and retains the existing full-form scanning, latest-row-wins, ghost child filtering, waiting/blocked Priority, review and delta order. strect replay and cold watch must be spawn/message/stop, waiting, blocked, rewind, repeat child in combination with ghost child and eventually snapshot deep-equal; If scanning itself is still a hot spot, then the introduction of the index will be determined by independent profling evidence.

The same program fixure triggers 2180 times after removing duplicates of prospective arrays, leaving a full-scan median of 255.7 ms, exceeding the continuous optimization threshold of 50 ms. Next steps will only be reused. `subagentRowIdByAgentId` and `rowIndexById`\_Other Organiser rowId, in the current row index restores the original time line, supersume the new event append prospective row; No new second set should be added row/child Authoritative index. `row.removed` After application has been completed, the current snapshot must be used as authoritative one-time deletion target for an already non-existent stale image; No ordinary events are allowed to go through this. `subagentRowIdByAgentId`.synthetic/real You have to press it. rowId Heavy, `row.upserted` This partial overlay still needs to be included when converting non-subagent to subagent. The performance test should prove that the normal reviewrows no longer enter the prospective subagent calculation, repeat and do not allow the amount of arias to be deleted as history continues to grow.

## Measured Results

### 2026-08-14 exact byte length + indexed subagent overlay

The environment is Apple M4, Node 24.14.0. Save pre-modification file, use read-only backup database and the same fixure `sess_perf_large_20260811150224_4929c823`; Preheat each group once, then start 5 fresh each. `app-server --stdio` Process. Then forced reconstruction 15/15 CLI Practice questions, run exactly the same runner.

| Production boundary               | samples / median                                          | Final samples / median                                    |          Moderate change |
| --------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- | -----------------------: |
| process → provider-registry ready | 464.6 / 442.7 / 442.7 / 438.2 / 473.3 / **442.7ms**       | 441.6 / 453.4 / 445.2 / 442.0 / 457.4 / **445.2ms**       | +2.5ms; Noise activated. |
| ready → complete initial frame    | 1889.7 / 1950.2 / 1922.2 / 1927.9 / 1879.8 / **1922.2ms** | 1443.6 / 1497.7 / 1418.7 / 1463.2 / 1455.7 / **1455.7ms** |     **-466.5ms(-24.3%)** |
| process → complete initial frame  | 2354.2 / 2392.9 / 2364.9 / 2366.0 / 2353.1 / **2364.9ms** | 1885.2 / 1951.1 / 1863.9 / 1905.1 / 1913.0 / **1905.1ms** |     **-459.8ms(-19.4%)** |

Switch Only Exact `Buffer.byteLength` With no copy of prospective overlay, `ready → frame` The median number is first reduced to 1662.5 ms (-259.7 ms); Re-use already after proving full-scale scans are still hot subagent/row Index, eventually down by 206.8 ms. 157745-byte official sample, 157547-byte snapshot, 29950 total rows, 60-row wide window `seq=74164`; Remove Every Process Random `logEpoch` After that, snapshot SHA-256 Both. `5c8290e8489b2951be8cfc2fc03556f806a691200f4f3697ab5a0663b4b1e11d`.

(a) Temporary protection splits the hot spots of the same 74164-event replay as follows; Numbers include a little expense, which is used only for co-location.

| Implementation                 | subagent materialization (2180) | exact wire-delta Byte count (72357) | publisher rehydrate |
| ------------------------------ | ------------------------------: | ----------------------------------: | ------------------: |
| Record before modification     |                         324.1ms |                             354.5ms |            1014.0ms |
| exact Buffer + no-copy overlay |                         255.7ms |                             226.4ms |             781.3ms |
| Added added significance       |                      **68.2ms** |                         **225.3ms** |         **589.5ms** |

The index layer has removed the normal reviewrows scan; The remaining approximately 68 ms is a complete subagent-based ecological calculation and no longer adds new caches to the old "full-table scan" threshold below 50 ms. Byte count is still accurate and still about 225 ms hotspots, and the current round does not change to approximation or change 16 MiB/terminal reserve/strict fallback.

Without subagent row PERF03-E Separated fixture byte-count slice: before the amendment, rehydrate was 264.5 / 264.8 / 266.3 / 266.9 / 269.4 ms, median 266.3 ms; Amend to read 235.0 / 251.3 / 240.0 / 239.8 / 238.1 ms, median 239.8 ms (-26.5 ms, 10.0 per cent). Both groups 25016 bytes, 30500 rows, Hash `2ff4f3816dc88f2f050f1ec52c1772fa137f35192f3bd5ec6a55c42afdf8c881`.

After completion of clean-up patches, rewind funded fixture is rewinded to 235.6 / 233.8 / 237.7 / 235.8 / 236.0 ms, median 235.8 ms; initial frame bytes/hash Same as above. The cleanup should be done directly. Hang on. `row.removed` Branch, regular events do not add lias all over the world; The structure test also fixes a 16-event replay only once on two rewinds and, after repeated deletion, retains only the lias that still point to the current snapshot row.

Separated from below. PERF03-E Outside, the historical result environment is Apple M2 Pro, 10 logical CPU,16 GiB RAM, Electron 41.0.3; I'm sorry, I'm sorry, I'm sorry. CLI Use `PIXCODE_ENV=production`. The following numbers are proof of this machine's diagnosis, not cross-machine. SLA.

### PERF03-H Single cold recovery materialization (2026-08-12; 2026-08-13 Review)

Single-reading data from a one-time local read-only database back-up diagnostic; The probe is not kept in the warehouse production or test code, nor is it used as a portable CI doorbar.

This round starts with an integrated spy fixed call fact: make app not perform real runtime reading, a V4 cold subscribe call to father session `messages()` **4 times**; Real runtime read one more time, so the normal path of the program totals **5**. Subsequently, the read-only backup preheating of the same database once, with a sample of 5 single readings of 293.9 / 385.1 / 400.3 / 441.5 / 349.8 ms, median **385.1 ms**. Based on the same single reading cost, five complete readings of approximately 1925.7 ms, of which four repeat readings of approximately 1540.6 ms; The figure is used only to explain the upper boundary and does not force a peace with the end-to-end wall clock.

Realization is only at present cold-resume Transfer of first read from within messages/parts; Settings, Runtime REUME, V4 Transcript, parent subagent humanist and late usage sawd to reuse the same array. No additional session Cache, TTL Schema or stock API. If runtime is fixed when it recovers `started/retrying` Compact timeline, which is updated and handed over to V4; Only interrupted repair path allows refreshing to a second reading.

Same project fixure, Node 24.14.0, file cache preheat, every time you start a new one `app-server --stdio` 5 times, the results are as follows:

| Achieved                                   | 5 subscribe                                  |       Medium |                                      Change |
| ------------------------------------------ | -------------------------------------------- | -----------: | ------------------------------------------: |
| Pre-optimization: Father completes 5 times | 4131.1 / 4121.8 / 3849.3 / 3818.9 / 3991.9ms | **3991.9ms** |                                           - |
| Optimizing: normal path one time           | 2874.4 / 2714.3 / 2517.5 / 2681.6 / 2531.7ms | **2681.6ms** | **-1310.3 ms (32.8%, approximately 1.49x)** |

158038-byte Physical frame, 29950 total rows, 60-row wheel window, `toSeq=74164`, zero running subagens, stderr is empty. Random within rame `logEpoch/subscriptionId` Make the whole frame SHA-256 Each process is different, so the structural equivalence is from the above stable field to the focused cold-resume snapshot deep-equal Test co-validation, do not use random envelope Hash as a return doorbar.

Eventually, you can do five after the warmup. fresh-process Review, sample 2162.3 / 2019.0 / 1887.3 / 1980.7-2020.9 ms, median **2019.0ms**; The initial frame structure remains the same. As this group is not in the same cache status as the pre-optimization baseline, it is only used as the final smoke and is not a substitute for the same condition on the above table A/B Conclusions on proceeds.

2026-08-13 Node 24.14.0, using the latest source code for the workspace and warehouse declaration CLI Re-examine the same after using all the drawings to enforce mandatory protection (15/15 built tasks successful, 0 size hit) PERF03-E fixture. The database starts with a read-only backup, from which each sample creates a separate copy; Preheat first, then start 5 flash `app-server --stdio` Process. fixture remains 10622 messages / 35811 parts / 1805 checkpoints.

For the history of Table 3991.9ms / 2681.6m A/B Strictly align, following the order of the then-runner request: Write successively after the process has been started into provider registry and subscribe, and write from subscribe to complete input frame. 5 samples are 2615.2 / 2612.1 / 2663.0 / 2649.4 / 3637.6m, median ** 2649.4m**. Relative 2026-08-12 post-fix The median of 268.1.6 ms is low of 32.2 ms (-1.2 per cent), confirming an optimized level of stability; 3991.9ms is still history. pre-fix Baseline, this time no re-engineering of old realizations, so the two cannot be written into a new same wheel A/B. For historical reference only, 3991.9 ms 2649.4 ms corresponds to -1342.5 ms (-33.6%).

Also follow the actual preflight order of the current project -- wait for processr registry ACK After that, subscribe - measured:

| Production boundary               | 5 samples (ms)                             |       Median |
| --------------------------------- | ------------------------------------------ | -----------: |
| process → provider-registry ready | 450.4 / 538.9 / 442.5 / 441.4 / 453.0      |  **450.4ms** |
| ready → complete initial frame    | 2006.4 / 2063.9 / 1785.4 / 1781.1 / 1775.3 | **1785.4ms** |
| process → complete initial frame  | 2456.8 / 2602.8 / 2227.9 / 2222.6 / 2228.3 | **2228.3ms** |

Two calibers of 29950 total rows, 60-row wire window, `toSeq=74164` 0 running subagents, stderr is empty. PHYsical NDJSON It's 158037 bytes, history. A/B Record 158038 bytes; The old PHysical fame artifact was not retained to locate this byte difference, so this time it only confirms the above-mentioned stable structure with the same price, does not claim to be the same byte across the fresh process and does not use random/dynamic envelope Hash as a return doorbar.

### PERF03-E compact full-history reproduction

2026-08-11 at Apple M4, 10 logical CPU,16 GiB RAM, macOS 15.3.1 Measurements above. focused spec `compacted-full-history-cold-hydration.perf.test.ts` Each time an independent Vitest process is initiated, the results are five times as follows:

| Metric                | Samples (ms)                                    |     Median |
| --------------------- | ----------------------------------------------- | ---------: |
| cold merge            | 119.8 / 135.1 / 130.5 / 120.3 / 121.6           |   121.6 ms |
| publisher rehydrate   | 10067.3 / 12876.1 / 10061.3 / 9997.1 / 10392.3  | 10067.3 ms |
| merge → initial frame | 10189.4 / 13013.9 / 10195.5 / 10119.8 / 10516.2 | 10195.5 ms |

Examples used to fix 10623 messages / 35811 parts, 939 active messages / 3523 parts, 1805 checkpoints, 77372 Meged events and 30500rows; Five of them are 25016 bytes, both. `2ff4f3816dc88f2f050f1ec52c1772fa137f35192f3bd5ec6a55c42afdf8c881`.

2026-08-11 Reruns on its own again five times before the immediate restoration, merge independent route is 10.28-13.63s, median 10.92s; of which rehydrate median 10.79s. Only cold catch hydration for subagent raw input dirty-check After that, the final code is repeated at 2026-08-12 for each independent Vitest process 5 times:

| Metric                | Samples (ms)                          |   Median | Medium before relative proximity to repair |
| --------------------- | ------------------------------------- | -------: | -----------------------------------------: |
| cold merge            | 117.9 / 135.2 / 119.9 / 119.3 / 120.9 | 119.9 ms |          It's not part of the repair zone. |
| publisher rehydrate   | 756.8 / 775.5 / 767.4 / 767.6 / 762.0 | 767.4 ms |               -92.9% (approximately 14.1x) |
| merge → initial frame | 876.9 / 913.0 / 889.5 / 889.2 / 885.2 | 889.2 ms |               -91.9% (approximately 12.3x) |

The five outputs continue to be 77372 merged events, 30500 rows, 25016-byte inductive rame and the same Hash; Indicates that the proceeds come from skipping the repetition of unrelated events, subagent, and are not cropping events, lines or snapshots.

And then I just... `markStableForkAssistant()` From Copy & Invert Complete Rows to "Current original array after current turn header in reverse, stop at impact ", run 5 independent Vites processes before and after changes in the same working area. At present, shell uses Node 25.6.0, the warehouse states Node 24.14.0, so the following is only as a co-cavalent cumulative diagnosis:

| Metric                | Samples (ms) / median                             | Modified samples(ms)/ median                      |  Moderate change |
| --------------------- | ------------------------------------------------- | ------------------------------------------------- | ---------------: |
| publisher rehydrate   | 777.0 / 767.7 / 773.2 / 809.6 / 783.5 / **777.0** | 643.8 / 641.4 / 652.9 / 642.2 / 644.6 / **643.8** | -17.1%(-133.2ms) |
| merge → initial frame | 902.1 / 889.5 / 895.5 / 926.8 / 902.5 / **902.1** | 809.7 / 770.4 / 774.0 / 786.5 / 762.6 / **774.0** | -14.2%(-128.1ms) |

Both groups are maintained at 77372 events, 30500rows, 25016-byte inductive rame and the same SHA-256; The slace has not changed the tool final scan or any projection status machine.

Keep going. `closeOpenToolRows()` Allrows scan replacements maintained for tool row delta foreground-open After the derivative index, the same 5 independent processes are repeated:

| Metric                | Samples (ms) / median                             | Modified samples(ms)/ median                      |  Moderate change |
| --------------------- | ------------------------------------------------- | ------------------------------------------------- | ---------------: |
| publisher rehydrate   | 643.8 / 641.4 / 652.9 / 642.2 / 644.6 / **643.8** | 352.6 / 354.6 / 351.8 / 355.5 / 358.0 / **354.6** | -44.9%(-289.2ms) |
| merge → initial frame | 809.7 / 770.4 / 774.0 / 786.5 / 762.6 / **774.0** | 470.4 / 479.3 / 471.6 / 481.3 / 482.4 / **479.3** | -38.1%(-294.7ms) |

Maintained 77372 events, 30500 rows, 25016-byte initial rame and same SHA-256; Late, rewind, tomic reject/adopt, cold batch/strict The equivalent is covered by the independent status test. 10.79s rehydrate / 10.92s merge aggregate freme, which is close to the full restoration, has fallen to 354.6 ms/ 479.3 ms, which is approximately -96.7 per cent (30.4 x) and -95.6 per cent (22.8 x) respectively.

Continue to remove fixed 32-event measurements from the cold catch payload program and for no-delta Node 24.14.0 of the warehouse declared after increasing the conservative valuation near the limit by following 5 separate Vitst processes:

| Metric                | Samples (ms)                          |       Median |
| --------------------- | ------------------------------------- | -----------: |
| cold merge            | 112.4 / 115.4 / 129.6 / 117.5 / 115.7 |     115.7 ms |
| publisher rehydrate   | 257.9 / 257.3 / 261.7 / 257.8 / 256.1 | **257.8 ms** |
| merge → initial frame | 374.8 / 375.0 / 393.7 / 377.6 / 374.1 | **375.0 ms** |

354.6 / 479.3 ms relative to the previous paragraph recorded in Node 25, with a decrease of 96.8 / 104.3 ms in median direction; Because the Node version is different, the margin is not considered strict A/B. Maintained 77372 events, 30500 rows, 25016-byte initial rame and same SHA-256.

2026-08-12, yes. CLI All dependent on the graphics to enforce enforcement after the same PERF03-E Fixture repeats 5 independent Node 24.14.0/Vitest processes. cold merge stands at 123.2 / 115.8 / 118.8 / 145.4 / 137.7 ms, median **123.2 ms**; Publicsher rehydrate is 384.5 / 260.6 / 282.5 / 341.4 / 302.3 ms, median ** 302.3 ms**. Only 384.5 ms when the first process is cold; So about 0.95s from the previous diagnosis no longer represents the current rehydrate hotspot. Maintained 77372 events, 30500 rows, 25016-byte initial rame and same SHA-256.

Use read-only backup database to preheat and start 5 fresh `app-server --stdio` Process; Every time we finish the program, we finish the program first, then count. `ready → v4/conversation/subscribe → initial frame`. Official sample 1875.7 / 2992.4 / 1899.5 / 2875.8 / 2043.0 ms, median ** 2043.0 ms**; `process → initial frame` Medium **2531.8ms**. (a) The current cycle has a visible dispatch noise, with five samples and medians retained in the following table; Lines are logs/agreements Boundary, which should not be added directly to a single fiction timeline:

| Production stage                                        | 5 samples (ms)                            |     Median | Annotations                                                                                      |
| ------------------------------------------------------- | ----------------------------------------- | ---------: | ------------------------------------------------------------------------------------------------ |
| process → provider-registry ready                       | 455.7 / 427.8 / 463.4 / 454.4 / 488.7     |  **455.7** | Fresh process and protocol/registry preflight                                                    |
| subscribe → runtime preferences request                 | 309.6 / 590.9 / 306.3 / 322.1 / 307.9     |  **309.6** | First complete message/part Materialization and settings extrapolation occurs before the request |
| runtime preferences response → app startup start        | 2 / 20 / 2 / 2 / 2                        |      **2** | Construct an app as soon as the response is received                                             |
| app startup                                             | 116 / 567 / 141 / 125 / 123               |    **125** | config/plugins/adapters/runtime (b) Construct; A round affected by movement vibrating            |
| app completed → user-execution preferences request      | 56 / 107 / 59 / 72 / 58                   |     **59** | model/settings Reconcile enters later                                                            |
| user-execution preferences response → `session.resumed` | 187 / 291 / 157 / 178 / 157               |    **178** | Initialize and reuse physical tail, restore 939 messages / 3523 parts                            |
| `session.resumed` → three-source merge completed        | 197 / 322 / 181 / 198 / 257               |    **198** | durable transcript/event Synth with cold merge; Log point after merge                            |
| merge completed → subscribe ACK                         | 995.7 / 1088.4 / 1040.3 / 1961.6 / 1125.4 | **1088.4** | Complex interval: rehydrate, subagent/usage seed, snapshot/ACK Encoding; Not pure, rehydrite.    |
| ACK → complete initial frame                            | 13.0 / 15.1 / 13.1 / 17.2 / 13.6          |   **13.6** | physical NDJSON frame exit                                                                       |

Five initial frames are 157746 bytes, 29950 total rows, 60-row wide window, `toSeq=74164`,0 running subagents; Random `logEpoch/subscriptionId` Still make the envelope Hash different from each process. Single SQLite `messages()` Read-only back-up samples are 315.9 / 340.4 / 312.4 / 366.0 / 296.1ms, median **315.9m**, which corresponds to the first inter-chemical scale before subscribbe. The maximum visible remaining area of the current program is about 1.09s after the mass, and it can no longer be marked as 0.95s rehydrate; Focused rehydrate shall be recorded in the current round ** approximately 0.26 ~ 0.38s, median 0.30s**.

The following is a record of only three projects prior to optimization of this round, which is not currently achieved. Enduring fixture `sess_perf_large_20260811150224_4929c823` Including 10622 messages / 35811 parts, exactly 939 messages / 3523 parts and 1805 checkpoints. production `app-server --stdio` After the preheating of the file, the new process is initiated five times at 17523.7 / 16875.4 / 17984.8 / 17560.2 / 17101.6 ms, median ** 17523.7 ms**. Each time, the completes were received: 157,745-byte snapshot, 29950 totalrows, 60-rowwire window, 0 running subagents. Runtime logs also confirm that only 939/3523 active tail should be applied, while cold merge retains 1805 checkpoints; This fixture thus stabilizes the same carton as the user perception about 20 seconds on the real SQLite + protection protocol path.

After three optimizations have been completed, run the same project book; After the file cache preheat, every time you start a new one `app-server --stdio`, 5 cold subscribe initial zone is 5802.0 / 5721.8 / 5449.4 / 5467.4 / 5356.8 ms, median ** 5467.4 ms**. 12053.3 ms (-68.8%, approximately 3.2x) relative to the median before the above-mentioned restoration. Maintained 157745-byte snapshot, 29950 totalrows, 60-rowwire window, 0 running subagents and `toSeq=74164`, production fresh-process End-to-end results are validated. Focused 479.3 ms still contains the difference with regulation 5467.4 ms Agent Runtime action, real SQLite reading, transcript/event The synthesis and protocol process is initiated and does not constitute the remaining time-consuming assertion of the three hot spots of the current round.

### Persisted 2000-turn fixture

fixture `sess_perf_large_20260714130421_2dee7a7b` Contains 2000 turns, 4,000 messages, 13339 parts, 4,000 tool parts and 60 todos. Baseline artifact `packages/desktop/.e2e-artifacts/large-task-2000-turns-20260714/`.

| Implementation checkpoint                                            | `subscribeConversationV4` | Observation                                                                                                       |
| -------------------------------------------------------------------- | ------------------------: | ----------------------------------------------------------------------------------------------------------------- |
| Realization                                                          |             > 180023.4 ms | 180 s timeout; Enduring resume/read It's just 737 ms. CLI Single full load, renderer has not received review body |
| Remove action embedded scans only, payload program back strict paths |                67913.4 ms | Prove that the main remaining costs are still event by event apply/serialization                                  |
| Accurate measurement for each event 60-row Wire tail                 |                12571.5 ms | The historical snapshot sequence has been eliminated, but the frequency of measurements is still too high         |
| Fixed 32-event window measurement                                    |                 1817.2 ms | I'm sorry, I'm sorry, sir. CDP The front screen has received the body, 21 virtualrows exist in the viewport       |

Compared to 180 seconds below the lower boundary, eventually about 99 times as fast as the fixture; The V4 subscribe phase no longer hides the cost of lasting reading for about 0.6-0.7 seconds.

### Synthetic tool-heavy scaling

8 events per turn synthesizer user, ansistant text, tool input, tool scheduled, tool result and terminal; First. warm-up, run three times each to take the median.

| Turns | Events |   Median | Samples (ms)          | Growth ratio |
| ----: | -----: | -------: | --------------------- | -----------: |
|   500 |   4001 |  37.4 ms | 39.5 / 37.4 / 35.8    |            - |
|  1000 |   8001 |  68.2 ms | 70.7 / 68.2 / 66.7    |        1.82x |
|  2000 |  16001 | 137.6 ms | 142.7 / 136.8 / 137.6 |        2.02x |

turn/event The time taken to double is about double, and no earlier trend of square growth has been observed. synthetic numbers only `ConversationTopicPublisher.rehydrate`, thus less than including SQLite, RPC, the end-to-end number of the Electron Scheduler and the Renderer frame.

### 2026-07-24 Runtime Action / Legacy snapshot

Another 1000-turn fixture `sess_perf_large_20260724034221_af2e36b8` Including 2,000 messageages, 6,671 parts, 2,000 tool parts, 334 receiving, 200 patch and 60 todos. Start a whole new project at each measurement `app-server`; Before Change HEAD Builds independently from the current source code and takes the file preheats three times after cache.

| Achieved                                  | Three times, cold subscribe. |    Medium | frame bytes |
| ----------------------------------------- | ---------------------------- | --------: | ----------: |
| Full legacy snapshot x 2                  | 3352.1 / 3169.5 / 3070.2 ms  | 3169.5 ms |     143,690 |
| activation-only + usage narrow projection | 2704.8 / 2701.5 / 2607.6 ms  | 2701.5 ms |     143,690 |

The median has decreased by 468.0 ms (14.8 per cent) and is fully consistent with the first frames. The result only proves the removal of the current proceeds of the repetition of legacy program; Remaining approximately 2.7s still contains Agent Runtime action, persistent transcript reading/synthesis, V4 programming encoding with fire, should not be attributed to a single phase. The boundaries and functions of a specific function are not variable [`17-cold-resume-runtime-activation.md`](../v4-refactor/17-cold-resume-runtime-activation.md).

## Local Workspace Identity for Fixture

`pixcode-large-task-fixture` The local session generated must be agreed with the same identity as the real local session: CLI `session.workspace_id` Leave it alone. `directory` / `path` (b) Saves the absolute path of the working area; App Job Index `workspace_identity` Leave it alone. `workspace_key` / `workspace_path` Use the same path. From the top of the list `workspaceHash` For fixure identification only, not write to the visible workspace identity field, otherwise the cold recovery will compare Hash with the local path and report `project.session-lineage-invalid`.

Return to scene: Use the current two libraries of schema in the temporary directory to generate fixture, check the two libraries of working areas with identical identities and a normal dropout of messages and content segments. (a) Refurbish the old fixure first, only correct the identified wrong identity and do not change the session directory, body or project organization; And then it's real. CLI Verify cold recovery.

## E2E Handoff Notes

- Provider fixture: Not required; Use `pixcode-large-task-fixture` Directly constructs a durable conversion.
- File-system fixture: None.
- Timing strategy: Individual personnel run; Focused benchmark only follows the trend of complexity and avoids CI absolute wall clock shaking.
- Docker preset: Do not enter the regular review site.
- Review risks: payload fallback, snapshot recovery boundary, row actions/command It's from target. strict-vs-batch Equivalent.
