# 01 — Send the first message immediately after a new task for the same item failed

Status: needs-triage

## phenomena

- In the view of task A, dot "New Job" enters a draft of the same item (the same workspace) and sends it in 0.5-1 seconds.
- Sending in about 10 ms failed, appearing SEND_FAILED Failed to send. Try again later."), the original text remains in the input box. Agent No news of this.
- We'll make it happen later.

## Time series (2026-10-27 desktop) E2E Run-time evidence)

```
Renderer (SessionPane)                                        Agent
0 Task A -> Same as workspace draft (readiness gateKey remains unchanged)
      The first frame inherits the old state "ready" -> createSession of warm-up session #1 is issued ──▶ Queue
      In the same commit, the readiness effect was changed to "checking"
+126 gate=checking -> preheating is disabled -> #1 mark retiring (the request is in progress and cannot be canceled)
+157 gate=ready -> Preheat and re-enable -> Wait for #1 to close
+305 The send button is clickable
+513 Click send -> waitForSession found current.retiring -> throw "The draft session has been switched, please resend"
+865  ◀── #1 ack -> deleteSession(#1) -> createSession #2 ──▶
+1209 ◀── #2 Binding (send successfully after this)
```

## Evidence

- The status of the file when it is not enabled in the task view is "ready": `packages/ui/src/v4/composer/useDraftModelReadinessGate.ts:68`,`:144`; When matching the workspace draft gateKey No change, the frame follows that state.
- Sending a preheating session directly failed: `packages/ui/src/v4/composer/useDraftSessionPrewarm.ts:227-228`,`:245-249`.
- Run records:`desktop-e2e-20261026-192330-465`,`desktop-e2e-20261026-195806-698`. Agent "B" preheat session #1 and "ack" is closed and new #2, "B" never happened. `v4 prompt admitted`; ARMS Buffer has `send_result status=fail reason_code=composer_error`.

## Impact

The actual user sends a new task in the same project (including a key portal on the draft) shortly after it has been created, and a sending fails and needs to be repeated manually.

## Direction of disposal (undetermined)

- Reward gate never enabled to cut to do without the old "ready" when enabled; or
- Delivery is prohibited during preheating reconstruction or is delayed when new preheating sessions are tied.

## Source

2026-10-27 Development MCP Branch writing E2E MCPW09 It's discovered. Relevant documents are released from the release baseline `2a04205f08` No change from the beginning, not the introduction of the branch; The branch is not repaired.

## Comments

- 2026-10-27: User decisions MCPW09 No products fixed, no re-issuance changed to fixed waiting for 2 s after new drafts are created for re-issuing (`MCPW09_DRAFT_PREWARM_SETTLE_MS`). The competition is still in place, Ben Issue maintains `needs-triage`.
