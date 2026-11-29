# 03 — Bot Talk: The next round of responses brings the previous round of fluent text

Status: done

## phenomena

`session-control/conversation-session-bot-continuous-worker.test.ts` "promotes a group queue itsem...": second article `om_queued`) The text is `E2E_GROUP_RUNNING E2E_GROUP_FINISHEDE2E_GROUP_QUEUED_DONE`, which contains the first round text, there is no separator between the two paragraphs.

## Static analysis (not confirmed by running-time log)

`packages/services/src/bots/botsService.ts`:

- The group chat path is in `task_run_started`(`:5571-5584`) Reset Only `assistantParts` and `assistantReplyBuffer` no reset `streamingCardBlocks`,`streamingCardHandle`,`streamingCardStatus`.
- Protracted private chat path(s)`:5449-5456`) will reset these fields.
- `task_complete` Set only the card path `status="completed"` Later `:5877-5879` I don't know, blocks.

## Direction of disposal (undetermined)

(b) Recapturing the log and confirming that the previous round of cards was used in the second round; And then we'll have the group talk path in line with the reshuffle of the private conversation path.

The same spec'delevers an IM turn and a later reason turn... 'when the time is not located and the time is needed to fail `platform.requests` With the Bot stream event.

## Source

mac conversation job `ci-conversation-341152-1138993`(ff3ec47) Failed referral.

## Comments

### Run-time evidence (mac rerun1, workingr 0-41)

- Failed message (%1)`mac Testing machine `triage-rerun1` artifact of failures/0-41/e2a18e15cd27f676/attempt-0/case.json` There are two of them in Bot's group. `sent`:
  - `om_running` That one. `text = "E2E_GROUP_RUNNING E2E_GROUP_FINISHED"`;
  - `om_queued` That one. `text = "E2E_GROUP_RUNNING E2E_GROUP_FINISHEDE2E_GROUP_QUEUED_DONE"`, which contains the full first round, with no separator between the two paragraphs. It's a "group chat." `task_run_started` No reset `streamingCardBlocks` The static analysis agrees: `appendStreamingCardMessageChunk` The adjacent message pieces are cluttered directly (in English)`botsService.ts` 5175-5195), the absence of separator is the result of a collage.
- Recheck the code: Group chat `task_run_started` Branch (approximately 5560-5575) reset only `assistantParts`,`assistantReplyBuffer` etc.;`streamingCardBlocks.length = 0` Only in `sealStreamingCardReply`(5381) and a long private conversation. `task_run_started`(5451) There are no channels for group chats.
- Note: Two Deliverys `providerMessageId` Both. `om_e2e_card` It's a trap. `createRecordingFeishuFetch` For All `/im/v1/messages` id, which returns on a fixed basis, cannot be used as evidence of "reuse of the same card".
- This log does not directly print Bot internal variables; The conclusion is from the text in status plus the code path. The second round has not yet been certified by the log. `streamingCardHandle`. Classification: Product issues (suspects) the repair is still being directed to "replacement rules for group and private channels" and requires product confirmation.

### Run-time facts with spec second-use (long-term private conversations)

- Agent Log(s)`failures/0-41/957c57148bca5284/attempt-0/logs/agent/pixcode-2026-11-17.jsonl`, UTC: First round `Turn started 04:12:27.144` / `Turn completed 04:12:27.889`; Second round `Turn started 04:12:27.913` / `Turn completed 04:12:28.050`.
- Network capture (%1)`network-capture/conversation-session-bot-continuous-worker.json`: Second main request `x-pixcode-query-source=main_turn` Hit the trap. `private-next` and returns 200, text `E2E_PRIVATE_NEXT_DONE`; Remaining 500 (%)`Missing Upstream e2e fixture` All of them. `session_title` Title request, not related to delivery.
- So model and... Agent The second round of sideways has been completed; Failed on the Bot side: No "just one" contains `E2E_PRIVATE_NEXT_DONE` The Platform POST. Not in the current log. `platform.requests`(Fake platform in the test process) Can't distinguish "Bot's not delivered" from "two" POST "Fighted at the same 500 ms round of inquiries, counting from 0 to 2."
- The root causes of the problem are described in the following section, and no change is required in spec.

### Roots for updates (live-time evidence + offline recurrence): `turn.started` Abandoned by App 's state scheme

The two above (coached text string, private chat second round not delivered) have the same upstream reasons, not the respective repositioning rules of the chat/podge:

- CLI Yes. `turn_started` It's new in the incident. `isFirstMessage`(Submitted) `8172e49580`,`apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts:536`,`contracts/.../session.events.ts:518`). Map Layer `mapSessionEventPayload` Yeah. `turn_started` It's all over the place.
- App side `pixcodeTurnStartedEventPayloadSchema`(`packages/shared/src/pixcode-protocol/index.ts:1615-1646` Yes. `.strict()` And there's no statement. `isFirstMessage`.
- Run-time evidence: `failures/0-41/957c57148bca5284/attempt-0/logs/agent/pixcode-2026-11-17.jsonl` Lee. `session_event.sent`(`turn_started` 04:12:27.146 and 04:12:27.915 rounds) `payloadKeys` Both. `isFirstMessage`.
- Offline recurrence: from the warehouse `pixcodeSessionEventSchema.safeParse` Parsing an event of the homogeneity without the key passing; The tape. `isFirstMessage: true/false` The blogger says: `unrecognized_keys: ["isFirstMessage"]`(in the middle of nowhere) `packages/shared` Import with tsx below `pixcodeSessionEventSchema`, Construct `type: "turn.started"` This post is part of our special coverage Global Voices 2011.
- The chain of consequences: `session/event` Validation failed `pixcodeAgentService.ts:2760-2777` Discard the whole event `pixcodeTaskServiceAdapter.ts:4056` It's... `task_run_started` No more generation. Boot, no execution. `task_run_started` resets the status in the branch.
  - Group chat: No reset second round `assistantParts`/`streamingCardBlocks` Wait, the first round of the Delivery text string (this is the phenomenon of this issue).
  - Protracted private conversations (insulated by code path, Bot internal variables are not in the log): Second round `resultSourceCommandId` It's still the first round. inputId Follow-up chunk/complete Yes. `botsService.ts` It's... `resultSourceCommandId !== event.inputId` The judges were abandoned, so no. `E2E_PRIVATE_NEXT_DONE` It's... POST. The first round passed because of this moment. `resultRunId` ♪ Empty, go ♪ `if (!resultRunId && runId)` Go to the bottom.
- And for the same reason, App. `readAppLiveSummary` Throw ZodError while reading events (see plugin-extension-sessions-\* Three examples) so three types of failures are the same.

Recommendation (required for product confirmation) `pixcodeTurnStartedEventPayloadSchema` Increase `isFirstMessage: z.boolean().optional()`(consistent with the same restorations in history) and add CLI The event returns from the App regulation scheme. Whether the grouping path should still be replaced by replacement rules should be used to determine the original rerun once the upstream repairs have been completed. Classification: Product problem (agreement schema drift), not test problem.

### Process results (2026-11-17)

- The upstream causes are of two sides of repair and have different effects:
  - Send Side (Current CLI): Stagging 148827e6dc to remove old protocol `isFirstMessage`Current CLI Don't send it anymore. `docs/pixcode-protocol.md`"Consistent Round Starts" back. `session-mapper-legacy-strip.test.ts`).
  - Receive side (compatible with old sender): Ben MR in `pixcodeTurnStartedEventPayloadSchema` Declaration of optional `isFirstMessage` 81772e49580 ~148827e6dc CLI It's from the remote device. `turn.started` and will not be abandoned in its entirety; Back in `session-mapper-turn-payload.test.ts` , and click the mapper's direct parsing line event.
- `Required<TurnStartedPayloadBase>` Use an example of a separate safeguard: CLI Could not close temporary folder:%s
- Mac Tester `triage-verify2`:`conversation-session-bot-continuous-worker.test.ts` Both examples are passed and the group conversations are no longer rounded. `task_run_started` Once restored, the existing reset of the chat paths is sufficient and no further changes are required. `botsService.ts`.
