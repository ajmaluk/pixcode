# Timeline Research Design - Structure/ Logical Review

> Status: ** Pre-History Proceedings**. The findings of the evaluation have been made by [16-timeline-authority-plan.md](./16-timeline-authority-plan.md) (a) Conceal and implement; The following path and findings describe the baseline at the time of evaluation.

> Subjects of evaluation:[`15-timeline-resolver-design.md`](./15-timeline-resolver-design.md) Nature of the evaluation: Only structure/logical review, without change of code or document under review. Review mode: Read design document + project/hydration/Endurance code + case catalog + coverable matrix and code-level verification of key empirical judgements.

## Conclusions first

The direction is right: CLI From "row append reducer" to "timeline authority" is the correct answer.

However,** the design document places authority on the level of control / resolution, while the most disempowered and easy to continue to swallow information is its upstream layer of "symmetrical integration + physical identity"** — this layer is today achieved in two sets of pathways, live and cold, lasting anchor coverage ~2 per cent, while the design document gives it only a field list without rules to attribute algorithms and identity.

Below are 10 founding sorted by severity, and last given to the invariant, mental-model award and E2E Supplementary.

## Need to correct a judgement in the document under review

**fork copy transcript does not bypass security writing.** `copySessionMessagesForFork`(`apps/pixcode-cli/packages/core/src/runtime/methods/workspace-checkpoints.ts:51-93` Let's go. `persistMessage/persistPart` → `sessionStore.saveMessage/savePart`(`.../methods/message-persistence.ts:331-364`), and saveMessage/savePart There will always be a distribution. `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/messages.ts:32-35,73-77`). So document "fork/copy ♪ And the paths like that go around the same ♪ saveMessage The speculation is not valid fork main path (see F5).

---

## Windows (in descending order of severity)

### F1 - [Blocker, hit Q1] hydration is a "disabling reverse mapr": goal reverse / model change / session_entry

** Question.** `synthesizeEventsFromMessages` ** timeline / subtask()`transcript-hydration.ts:627-651`;`synthesizeCompactPart` Only `context_compaction` returns true, `165-198`).`timelineType = goal_verification / model_change` Timeline part arrived `synthesizeCompactPart` After returning false** no branch consumption**; `session_fork` Message level `isForkTimelineMessage` Separately. More critical: real data, goal vital **`session_entry`(1,402 rows, subject `target_completion_verification`\*\*, and hydration reads: `messages()`(message+part), without touching session_entry.

** Why the message / marker drift / old data cannot be restored. ** Direct consequences:** Every desktop refreshed recovery, web remote replay, goal verify marker and model change marker disappear** (they only exist in live event streams and cold paths are not rebuilt). This is not a edge case, it is a universal return of all sessions with goal / model switching. And... `eventsCoverTranscript` - It's a constant sentence. `transcriptFootprint`,`807-862`) Only compact/subagent/fork** Not checked at all goalVerify/modelChange** and yes `>=` Subset Overwrite (`footprintCovered`,`907-917` So it's going to say "no, no, no, no, no, no."

** Suggested changes. ** This is precisely article 7 of the § "Consistent field and database relationship". But the document has to be visible **session_entry with goal_verification/model_change Timeline part to list input sources for Event Normalizer**, and L1/L2 Golden Riga's "transcript cold recovery live snapshot with Goalvery + model change"This is the most definitive and common cast of marker root causes in the current warehouse before it lands.

### F2 - [Blocker, hit] Q1/Q6)quie drain and background made in live "Current runtime turn" real-user Severation - the opposite of the two paths is the mechanism of "the last round of assistant swallowed"; And the design is missing "Same." runtimeTurn How do you cut inside? productTurn\* The algorithms

** Question. ** Runtime side verification: `drainPendingInput`(`.../methods/steering.ts:712-751` Fire! `TurnSteerDrained` It's... `.../methods/turn-loop.ts:39` **active turn Loop** called, drafted as `drainedSteerForNextRequest` Feeding the next provider request-- **drain does not create a new Turner Stared**. Projective side `onTurnSteerDrained`(`product-projection.ts:879-903`♪ And that's the way to draw ♪ userInput Row Add `turnIdOf(event)`= ** Current turnId**, no new turnHeader No new building. productTurn.♪ And the cold's back on ♪ `isRealUserTurnStarter` New turn(s) for every real user `transcript-hydration.ts:708,714-728`). So:

- **live**: Q1/A1/Q2(drained) / A2 all on T1 one turnId # Under # ui if press turnId Remove latestAssistantText, A1 is folded into history (design Case A);
- ** cold**: Q2 is real user star hydrate-turn-2, A2-to-T2- structures are not consistent with live.

I don't know what you're talking about. model-only No, sir. real-user-starter(`isRealUserTurnStarter`{\cHFFFFFF}{\cH00FFFF} Cold recovery will take care of it. `<task-notification>` A2 and last round of T1; Live may be built model-only Wheels. ** The two paths give a different turn structure to the same fact** and this is the structural source of "misplacement/swallow messages".

** Why the design hasn't really been solved. ** Design § "Queue Drain"/ "Background Bash" proposition drain/wake It has to be broken. `productTurnId` The right direction. ** The design only states that because Edge and Turn Edge does not give "more than one" productTurn Share one runtimeTurnId , how to allocate AssistantSegment from the linear event stream productTurn The rules**. A2 with A1 turnId And runtime turn, why did you give A2 to T2? The only available argument is `eventSeq`: drain/wake UserIntent eventSeq Later, same runtimeTurn Inline ansistant security productTurn. This rule is the core of Case A, but is missing in the document.

** Suggested changes. ** Write this split rule into first class invariant:_ the same runtimeTurnId I don't think so. productTurn Boundaries by Trigger Class model-only - Yes, yes, yes. eventSeq Delineation; All AssistantSegment / WorkActivity after the border and before the next border productTurn_. And ask that both live and cold go through this rule (i.e. live also produces in the dry) productTurn Boundary, not just add userInput row).

### F3 - [Critical, Hit] Q5/Q2) Entity identity cannot be deduced from the durability of facts: rowId It's a loss-prone counter, UserIntent. drained/model-only There's no such thing. messageId Invariant cannot keep

** Question.** `rowBase` It's... `rowId = this.nextRowId++`(`product-projection.ts:1612-1619`) is an increase in the process and cold recovery is rearranged,**rowId Not stable operational status**. And... `messageIdByRowId` Only in line (asistant)`openTextRow`,`597-599`(c) Writing; `buildUserInputRow`(user/drained/model-only** Never registered messageId**.

** Why does it make constant unenforceable / old data unrecoverable. ** Design § "Resistence and Nonvarience" inputId Must choose between QueueItem or UserIntent", which keeps relying on a stable `inputId`\_But the current UserIntent does not have any stable id available (rowId Easy to lose, messageId Missing, `sourceCommandId` Que item only, `onTurnSteerQueued:859`).fork/edit It's... `rowIdForMessageId` Invert (in)`303-309` So it's only valid for ansistant, user line "not yet" messageId* Yeah * `onRewindTriggered` Lee was given up directly. `287-289`). As a result, the core input constants, the fork target count, the "drained text into history or leave queue" double-checked decision,** all missing a keyy entity.**

** Suggested changes. ** Design must be given to each entity** `entityId` The certainty extrapolation. Priority: UserIntent entityId Should be durable **user message id\*\* (runtime) `persistUserPrompt` Existing `messageID`,`message-persistence.ts:44`(b) by birth; drained/queue Use it. `sourceCommandId`; It's for antlers. assistantMessageId; Compact operationId; Goalvery `targetId+iteration`; Fork `parentSessionId+targetMessageId`. The entity without stability id does not allow for a constant determination. This one is not going to die. F1/F2 The constant checks are all air towers.

### F4-- [Critical, Q6 goal verifiy] Goal verifiy verificationId Identity, no. targetId No anchor -- it's precisely the anti-prohibiting pattern that you're designing.

** Question.** `onTargetVerification` Use it. `goalVerifyMarkerRowIdByVerificationId.set(payload.verificationId, …)`(`product-projection.ts:1398,1430` I'm an identity, Marker payload only. `iteration + outcome`(`1396`) ** Not with targetId, without any anchor**-marker direct append `turnIdOf(event)` End of line(s)`1393-1397`).

** Why is it wrong? ** (a) Retry of the same itseration** verificationId** Generate** second marker** (design § "Goal Veriify"): `verificationId` It's only a lias; (b) No achor late event or trace turnId verified asistant turnId , when the marker falls to the end of the wrong wheel (design Case C); (c) New target's itseration from the 1 reset, and it alone crosses the target impact. Store document § "Update rule" already identifies the identity `targetId + goalIteration` In the contract. `GoalVerificationTimelinePart` Yeah. `targetId/goalIteration/anchorMessageId`** The design is correct, the current reducer lags behind the contract**.

** Suggested changes. ** Goalvery must be the identity of the restover. `targetId + goalIteration`,`verificationId` Down to one attempt arias; Placement has to go. `anchor = anchorAssistantMessageId || anchorTurnId || explicit fallback`(Design § "Goal Verify") And write this as a constant: _ Same._ targetId There's only one baseary entity.

### F5 - Sequence NULL Not from the Lord. runtime/fork Paths (verified) from unpositioned sideways; and on-conflict Semantics will put NULL "Saving again will float to the end of the line."

** Problem and verification. ** Two major entries verified: runtime paper and fork copy** saveMessage/savePart The latter is always used. `coalesce(max(sequence),-1)+1` Distribution Non-Squarement()`messages.ts:32-35,73-77`), on-conflict Time `coalesce(existing.sequence, excluded.sequence)` Keeps the old value. So document "NULL It's an old data bag. fork/copy **fork main path part of the judgment.**But 1,690 messages observed in the document NULL / 331 sessions / The growth after migration is a real sign that there is ** another unpositioned writing bypass\*\* SQL / Import / Fix Script / Migration Tool), which bypasses saveMessage.

** Hide risks (worthy of a separate nail).** on-conflict Branch `sequence = coalesce(existing.sequence, excluded.sequence)`(`messages.ts:41-44` / `84-88`: If an existing line** NULL** Has been again saveMessage(Asistant twice saves after completion)`existing.sequence` Empty `excluded.sequence`=The session `max+1`= ** Team end**. Which means, whatever. NULL-sequence Once the history line is saved again, it will be moved to the end of the time line to the wrong place. This is a specific data migration vector.

** Suggested changes. ** (1) Audit and close the sidewalk as per article 2 of the § "Recommended relocation" plus DB invariant()NOT NULL / Trigger) Prevent future re-production NULL;(2) Resolver reading period** always retain certainty tiebreak** (current order) `sequence is null, sequence, time_created, rowid`,`messages.ts:117` It's true, but it's a promise to make sure that "the same session multiple times has the same order" NULL It's also set up in a band - needing gold nails; (3) Repair on-conflict, so 'saved' NULL #Ambassadors #AbdashFail #AbdashFail #Fail pic.twitter.com/photos/ #Fail #Failer #Failer #Failer #Failer #Failer #Failer #Failer #Feb14

### F6 – A near-total problem is over-design; snapshot.resync The particle size is in conflict with the window; Fallback row placement not defined

** Question. ** The sorted skeleton is actually ** almost complete**: `(branchEpoch, eventSeq)` Only a small group of bundary (goal verifiy late, fork notice) can really be given the order of the majority. The design of § "authority sequence" is based on the idea of "deterministic topologic placement" in five categories. ** The risk of generic scale-up**: once the edge is missing or retry + fork copy easily creates hidden rings, the fail is hidden and "reuses the same position again" entityOrdinal"Determinism depends on each entity to get stability ordinal -- this goes back to the F3 identity issue.

Second, design § "Delta and Resync" says "visible entity" orderKey Drops in the middle of the sent window snapshot resync', but `rows.window` is ** windowized** (26,942 messages / 96,112 parts cannot be fully permanent). Document is not defined: Resonc is a full session or only a window? How do we put the anchors when they fall outside the unloaded window\*\*? Goal verifiy is very common and frequent full resonc creates a senseable screen in a long session.

Thirdly, the relocation proposal's diagnostics fallback row is good, but ** does not define fallback row orderKey/productTurn Attribution ** - The line "Unincorporated" still needs a place to replay, fallback just pushes the placement back.

** Suggested changes. ** (1) Description of ranking as "by `(branchEpoch, eventSeq)` Locally reset the main sequence + group** with bounds of anchor (re-parent)** instead of a generic map search; That's just what it's about. Which one does it hang? productTurn End, don't change the global scale. (2) Resync defines ** as productTurn Subtree's scoped resync**, and clearly defines the behaviour of "anchor outside the window to expand the window or delay placement". (3) Fallback row = clearly placed at the end of the known time line + Visible diagnostic marker + count in constant failure count and shall not be silent.

### F7-(Major, hit Q2) Four layers are not enough to split: branchEpoch(subdivision identity), delivery/snapshot revision, visibility/semantics It's all stuck to other levels.

** Question.** `eventSeq / runtimeTurnId / productTurnId / visualPlacement` Covered "Arrival / Runtime belong/ Logical Wheel / Visual Position" but:

- **branchEpoch** (rewind cut, fork after which linear history) `TimelineOrderKey` It's not being carried to first class "order level". Rewind rewrites history. `onRewindTriggered:275-301` First line whole from turn `row.removed`) Same as productTurnOrdinal The semantics of the rewind must be the most extreme of sorted primary keys.
- **delivery/snapshot Revision** mixed with timeline order. `visualPlacement` I'm not sure if I'm going to be able to do this, but I'm going to be able to do this. And "What edition has the client received?"revision/epoch,`attachRevision:181-192` Already available access) is delivery dimensions, and the visual sorting is positive, and should be in a separate column.
- **visibility/semantics** Independent unidimensional (visible / modelOnly / stateOnly) Now it's hidden into the Lane. Lane, "What swimway?" Weibility. rows.window– The two are in touch (see F8).

** Suggested changes. ** The sequence model was expanded to include: `branchEpoch`♪ (outside) `productTurnOrdinal` → `laneRank` → `entityOrdinal` → `lifecycleOrdinal`♪ And put `visibility` and `deliveryRevision` As two separate dimensions with the "order" are written into snapshot condition.

### F8-- [Moderate, Q6 hit] modelChange + rows.window There's no purity in it. stateOnly Swimway: Every marker is rows.window - What's going on? modelChange Cold recovery never happened.

** Question.** `onTurnStarted` Take it. modelChange Direct `row.appended` In. rows.window(`product-projection.ts:388-403`); In the projection. compact/goal/fork/model All of it. `timelineMarker` ♪ Row, ** Nothing stateOnly Channel**. Design § 'Model Change and § "Consistence and resonance" require "if" modelChange Not visible in transcript, should stateOnly I'm not going in. rows.window– But the current structure cannot be expressed stateOnly. Moreover, cold recovery is not synthetic in ModelSelected, nor in model_changetimeline part (F1), and modelChange Marker's alive again. `lastTurnModel` vs `config` Compared `381-410` Model change has no config event in cold recovery and no timeline anti-synthesis has never happened\*\*.

** Why is it wrong?** hidden/modelOnly/stateOnly Once the entity enters the window in the form of row, it contaminates virtual scrolls, turns grouping, history folds (design § "Lane and Placement" with a clear name). Current model-only Only " Skip visible" userInput row》(`416-421` Here. case-by-case Deal, there is no structural guarantee.

** Suggested changes. ** Introduction of real `stateOnly` Categorize and put "stateOnly/hidden No access. rows.window"　hidden/modelOnly This post is part of our special coverage Global Voices 2011. modelChange The timeline part of this document must also include cold restoration in reverse synthesis (joined F1).

### F9 - [Moderate, hit Q3 lasting judgment] 3-storey judgement is complete, but session_entry is the true source of authority for the Goal verify, which needs to be incorporated into the normalizer and heavy with the new timeline part

** Question/Yes. ** Document to Tricycle (in **)CLI `db.sqlite` = Transcript authority; app `pixcode.db` = metadata/notification; `tasks-index.sqlite` = List/search, unsequenced source) is consistent with the document stored and judged. But the document listed itself. `session_entry`(1,402 rows, subject `target_completion_verification`) is the fact that § "Read path"/relocation proposal reads the session_entry ink light, and § "hydration" does not read it at all (F1). In the real data. `timelineType=goal_verification` Only 10, session_entry is the main subject **goal verify at this stage is mainly in session_entry\*\*.

** Suggested changes. ** Lists the session_entry icon as a first-class input source for Event Normalizer; Goal Verifiy `targetId+iteration`♪ Over ♪ `session_entry`(legacy) and `timeline/goal_verification`(new) Merge. Fork side already exists `copyGoalVerificationEntriesForFork` Rewrite anchor to child message id `session-fork.ts:282-354`), which indicates that the anchor syntax of the session_entry is already in use, cannot be ignored by the resolver.

### F10 –Moderate, hit Q7 – dektoop continuous and web replayable only F1/F2/F3 We can't "share us" until we're united. The current "Equal Prices" test is a sub-set, disordered, unproven.

** Question. ** Design target 6 advocates two profile shared authority snapshot, deliv every influence only the meso frame. Structure Live()`applyEvent`) and cold()`synthesize→applyEvent` It's the same thing. `ProductProjection` That's right. But "shared" is now nominal: a sorting mechanism for splits (live) `TurnStarted.inputVisibility`/ Event payload; Come on, come on. `getConversationMessageProjectionPolicy` + `isRealUserTurnStarter`), the equivalence is only due to `eventsCoverTranscript` It's... `>=` Subsets, insensitive sequences, and yes. goal/model Blind footprint guarantee (for example)`907-941`). So it can pass through the cover, but it can't. F1/F2 - The structure is split.

** Suggested changes. ** (1) Event Normalizer becomes the only ** category entry, which is given the same typed category entry as the cold, then the ledger; (2) Upgrade the value equivalent from the footprint subset to ** node-level gold equivalent\*\*productTurn Structures, sequences of security for each turn, baseary anchor, visibility all right; The difference allows only the number of "middle frames" and not the final snapshot.

---

## Part in the right direction & must be frozen invarian

Directional confirmation: Raw acts **semantic recognition** smantic ledger contraint (recommended to be partially reset by anchor) resolved snapshot UI. To make it truly "no guess/no patch/no swallow", the following invariant must be frozen before it is achieved ( = the design already needs to land); Design deficit:

1. ** Enter constant**: every visible inputId Just in QueueItem or UserIntent, two or one --** as provided by F3 to give UserIntent stability entityId**.
2. ➕ **productTurn Severation rule**: same runtimeTurnId I don't think so. productTurn Boundaries by Trigger eventSeq Delineation, after border productTurn(F2).
3. **goal unique **: `targetId+iteration` The only one. verificationId Only liaas, must bring anchor()F4/F9).
4. visibility and Lane\*\*: stateOnly/hidden It's structurally unreachable. rows.window; Materializer Export Hard Validation (F8).
5. livecold Node Equivalent\*\*: two profiles equal to normal, node-level gold instead of footprint subsets F1/F10).
6. ** Identity can be derived from permanence**: entityId All by messageId/partId/operationId/targetId+iteration/sourceCommandId It's natural. It's forbidden to rely on it. nextRowId++ or DB dictionary sequence F3/F7).
7. ** Unsilent **: unincorporated visible message/part It is necessary to enter diagnostics fallback and count as constant failure (F6).
8. **Sequence primary key layer**: `branchEpoch` For the outermost layer, rewind/fork Epoch, no. productTurnOrdinal Mixed (F7).

---

## Mental-model Decision: Which level is least authoritative and most likely to continue to swallow information

** The least authoritative is the layer of "santification + physical identity"**, not constrint graph:

- ** It's two sets of realizations today** (live event payload vs cold programme policy) and cold path deficit (F1: goal/model So the same lasting fact gets different from the two paths -- downstream. ledger/graph/resolver Then, the semantics that feed have been cut.
- ** The long-lasting anchor site coverage it relies on is extremely low**: `semantics` 569/26,942,`anchor` 432/26,942, goal_verification timeline only 10. No, no, no, no. visible/modelOnly I'm trying to find acchor for the baseary. The bottom field is not here.
- ** The physical identity is not fixed** (F3), which leads to constant failure to keep, resolver determinism.

Instead, the first layer (F6) should be the least heavy: the sorted skeleton is almost complete, and the real difficulty is ** that each fact is grouped upstream into a stable identity, anchor, a typed entity with visibility**. The order of landing should be: make the netizer the only entry + complete session_entry/goal/model Anti-synthesis + Death entityId + Completion of 4 semantic fields for writing,** and further** on the status of the reporter.

---

## E2E / coverage matrix entries to fill (cut Q9)

Status: A09/E06/E08/F07/H08 missing, E10 failing, G01–G04 partial. Resolver special also needs to be added (first set) L1/L2 Golden, pick representative L4:

**L1/L2 golden(reducer/materializer Home. `LC`/ New abbreviations:**

- **QD-node**: queue dry two rounds productTurn The difference between A1 for T1 and A2 for T2 and all is visible; **Livecard productTurn Structured consistent**F2/F10).
- **GV-identity**: same targetId with itseration verifier retry verificationId) Single baseary (F4); Crossing the target itseration reset the no impact sign.
- **GV-late-anchor**:`TargetCompletionVerification` Late after the next round of start press ancher to turn tail (Case C; C); Current `P03` Only cover "marker arrives first"
- **MC-cold**: Transcript with model_change is still active after cold recovery (F1/F8).
- **GV-cold /session_entry**: goal rehabilitation can be rebuilt when session_entry exists F1/F9).
- **coverage constant amplification**: `eventsCoverTranscript` Bootprint Increase goalVerifyCount / modelChangeCount And it's changed to ** in order of sensitive equivalence** (F1 and F1)`807-941`).

**L4 Representative:**

- **BG-wake-turn**: background completion → model-only Make Independence productTurn A2 belongs to it, no user bubbles (now) `BG05` The only thing that can be done is "no bubble".
- **multi-segment**: round A1.1 + tool + A1.2 One regulation Turner and two AssistantSegment are all retained, fork/retry Only last paragraph (now) `E10` failing,`FM` Cover fork, but node claims).
- **modelChange stateOnly**: If the product is selected modelChange Yes. stateOnly Say it won't. rows.window without prejudice to turn count/ virtual scroll (F8).
- **fork/null-sequence** Contained in NULL Sequence or save path fork child, cold recovery sequence stable, no drift tails (F5).
- **resync-scope**: scoped resync behaviour (F6) when anchovies the sent window.

---

## Annex: Review of read codes/document anchors

| Layer                  | Path                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Design Document        | `docs/v4-refactor/15-timeline-resolver-design.md`                                                                        |
| Projector              | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/product-projection.ts`                                      |
| Cold Resume Anti-Synth | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/transcript-hydration.ts`                                    |
| message/part Warehouse | `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/messages.ts`                                  |
| Migration 0014         | `apps/pixcode-cli/packages/adapters/src/storage/session-store/migrations.ts`                                             |
| drain/turn Run-time    | `apps/pixcode-cli/packages/core/src/runtime/methods/steering.ts`,`turn-loop.ts`,`turn.ts`                                |
| fork copy              | `apps/pixcode-cli/packages/core/src/runtime/methods/workspace-checkpoints.ts`,`session-fork.ts`,`message-persistence.ts` |
| Storage contract       | `docs/chat/conversation-transcript-storage.md`                                                                           |
| case catalog           | `docs/conversation-session-case-catalog.md`                                                                              |
| coverage matrix        | `docs/testing/conversation-session-e2e-coverage-matrix.md`                                                               |
