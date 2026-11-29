# Repeating the result of an error during auto-compression

Status: needs-triage

2026-10-17 Batch E2E Recording during transfer. As requested by users, this round is maintained only E2E, business logic is not changed.

- Specifications:[K05](../../conversation-session-case-catalog.md) Requesting to refuse to repeat a contact during the same session compression.
- Revert: AutoSummary Summary request is sent again when hung under control `/compact`- the order was entered into the team; Automatic compression is completed and manual compression is initiated. text/goal Blocked.
- GEN:[compact admission](../../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/goal-compact.ts) Check Only `activeTurn.kind=compact`, manual consroller and lined up. Automatic compression is the internal phase of the prompt turn, which failed to repeat the check.
- Return:[compact-auto-actions](../../../packages/desktop/test/e2e/conversation-session/context/manual-review/pending/conversation-session-compact-auto-actions.test.ts). The reservation failed to assert that the artificial compression created by the error was not additionally released to bypass the problem.
- Evidence:`packages/desktop/.e2e-artifacts/pending-promotion-recheck-extra-2-1-20261016-02001f1247/`. Logs appear first. `compact.auto.completed` And then it came up. `compact.started`(`inputLength=8`); The web capture displays the second summary request to keep sending.

(a) Acceptance and acceptance: repeated orders during auto-compression are expressly rejected and no maintenance items are added to the queue; After releasing the original summary, pending input and text/goal The queue continues to consume.

2026-10-19 Officially replay the new independent site: `conversation-session-compact-timeline-projection.test.ts` Article 1. `pending-promotion-formal-isolated-186-20261019` Yes. `08:51:09.606` Records `compact.auto.completed`and then `08:51:10.026` Records `compact.started`(`inputLength=8`). Extra summary in `.240` Started and returned 500 without the clips. SDK Two subsequent requests; The default wheel misses the old shared response. Old E2E The UI asserted that it ended before the additional summary, so that both rounds of exit code were zero and could not be counted as passable. It's... E2E Changed to check duplicate lock rejection ACK, remove short-not requested observation windows; No additional response for the additional summary. The formal transition would have to be preserved, and the second projection would have to be independently judged.

## Moving 52cd1bc1d3

`pending-resume-52cd-e-186-pending-20261019` Reconfirm Article I as operational defect: Auto-summarization during controlled hang-up, single `/compact` Structured ACK Yes. `{"revisionAtDecision":20,"status":"accepted","type":"compact"}` No contractual refusal. The round immediately failed at the wrong access point, without adding a summary response or reissue the order; Network capture no Missing Fixture. The second historical projection of the same document, 1/1, was adopted, and the subsequent pending inspection portal of the first article remains unverified. Keeps pending, and does not modify business realization in this round.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-905-pending-20261019` This is the same link: Agent Yes. `16:18:15.343Z` Records `compact.auto.completed`and then `.689Z` Records `compact.started`,`inputLength=8`. Additional summary request hung up, resulting in UI waiting auto/success Timeout. The last timeout cannot be attributed to a lack of successful responses; The artificial compression created by error is itself in breach of the contract of access.
