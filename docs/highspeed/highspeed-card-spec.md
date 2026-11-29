# Highspeed Accelerator card functional specifications

> Status: MVP Under development (2026-08-20)
> Range: Sends a tick card, 1 second fallback, cooling, fixed models, message tags, sharing and scalable global notification. Highspeed The input box contains violent activity effects; The sharing card remains static.

## 1. Product semantics

- The client first tries to be current when the user clicks to send Task Ready. Highspeed Cut.
- Time job/Automation Sending input wheels is off limits. Highspeed \_Other Organiser `automationId` It is neither called nor re-used and sent directly through the ordinary reasoning chain. It depends only on the attribution of the current cycle. It's forbidden. Task It's persistent. `cronAutomationId`, otherwise the following manual input of the user in the same session will be miscalculated as a time job.
- \_Other Organiser Highspeed Turn Adopted `CronCreate` Create a time job; You must have a permanent session while creating `modelSelection` It's forbidden to use a speed card. Provider(`account:*-highspeed-card`) Write Automation. Follow-on triggers continue to use the original model in the ordinary reasoning chain, without failure or acceleration as the creation action occurs during the acceleration period. Highspeed Not by itself to the current user Turn It's... `toolDisallowlist` Add `CronCreate`; On the other hand, actual Automation For the executive wheel. `automationId` It's the final lockdown, even if it's received at the same time in error. `modelExecution`, CLI It is also necessary to ignore the single-cycle execution material and continue to hide it Automation Writing tool.
- Tiled card returns in 1 second and the card is current Task This round is bound by a card. provider/model and Highspeed runtime endpoint.
- 1 second after return, this round is sent normally; Request continues to be completed in the backstage and, if drawn thereafter, next current Task Sends automatically.
- `next_draw_at` It is the service-end cooling authority time; Draw cards shall not be repeated during cooling periods.
- One card, only one card. `task_id/provider/model`. Task B observed Task A's card is normally reasoned without hints.
- The card is valid and current Task , when the model selector locks; Unlock automatically after expiry.
- accelerated Turn . The user input maintains a normal message style without displaying a Budge, base colour, border or other decoration.
- accelerated output reuses the existing "worked {duration}" control, press Figma only long-state text `6076:8300` Show it as purple emphasis; Do not add an independent output bagge.

## 2. Back-end contracts

### 2.1 Drawcards

```http
POST /api/v1/highspeed/draw
Authorization: Bearer <pixcode JWT>
X-Account-Authorization: <Business JWT of the current Coding Plan provider family>
Account-Target-Type: PERSONAL | TEAM
Account-Organization: <TEAM only>
Account-Project: <TEAM only>
Content-Type: application/json
```

```json
{
  "task_id": "task-abc123",
  "provider": "zai",
  "model": "glm-5"
}
```

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "card": {
      "card_id": "hsc_xxx",
      "task_id": "task-abc123",
      "provider": "zai",
      "model": "glm-5",
      "issued_at": 1786413600000,
      "expires_at": 1786414500000
    },
    "next_draw_at": 1786417200000
  }
}
```

When not pumped, cooled or not available `data.card = null`but still back `next_draw_at`. Reuse existing card Plan Double JWT Contract:`X-Account-Authorization` Pass to Current PixCode/account Project policy family matching operations JWTThat's not true. `Bearer`; Team's organizational/project identity is transmitted only through the corresponding header.

### 2.2 Accelerating reasoning

```http
POST /api/v1/highspeed/anthropic/v1/messages
Authorization: Bearer <pixcode JWT>
X-Account-Authorization: Bearer <Business JWT of current Coding Plan provider family>
Account-Target-Type: PERSONAL | TEAM
Account-Organization: <TEAM only>
Account-Project: <TEAM only>
X-Highspeed-Card-ID: hsc_xxx
```

Expeditious reasoning is the same as a draw card. `/api/v1/highspeed/` Gateway, same set of intermediates, therefore reused with §2.1 ** fully consistent Coding Plan Double JWT Contract**pixcode JWT Identified session identity,`X-Account-Authorization` Carrying current business matching with current projecter family JWT, Team Organisation/ Project is passed by corresponding header) with additional attachments `X-Highspeed-Card-ID` Mark the card for this execution. Regression constraints: Once only `Authorization` + `X-Highspeed-Card-ID` The gateway cannot verify Coding Plan Equity, return. `401 auth_failed`. Coding Plan The head and card ID must come from the same self-destruct analysis that forbids cross-Family collage.

Body for Anthropic Messages,`model` Must be consistent with the card binding model. Client points the current cycle to hidden Accelerator Card-building Provider(`account:pixcode-highspeed-card` / `account:pixcode-highspeed-card`, endpoints and models Built-in Provider Config. `modelExecution.requestAuth` (a) Release; `modelExecution.selectionScope = "execution"` Ensures that only the current round does not modify the session 's permanent presence `modelSelection`.

The power of the acceleration endpoint model is the same thing that comes from... Built-in Provider Config and with Coding Plan Site-by-Set (Pilot)mid-conversation system, provider-native WebSearch, Photo/Video Input). The acceleration only changes the speed, and the ability of the same session shall not shake with the speed of the current round.

Highspeed and Off-Peak Provider Current Plan The derivative implementation portal of the connection does not have an independent interest. Their release status must be inherited from the chosen parent. Provider Same round, Account. Provider ** The final equity result after resolution** is published when the parent ' s current wheel is clearly available and when it is clearly unavailable; Matrix Query As `unknown` , press Account Provider It's... last-known-good The rules resolve the Matrix, and project the final result to give birth. Provider. It's forbidden to direct the original. `unknown` If you don't, you'll still be able to draw cards and give birth. Provider From Registry down to the split. last-known-good Just one account number, same number, Team. `organization/project/product` (a) Valid within their status; After a change in account number or Team identity, both the Matrix and the derivative entry must be required fail-closedNo old rights shall be resurrected.

```text
Coding Plan Original query Parent final release result Derived execution entry
available                 -> available                 -> available
unavailable               -> unavailable               -> unavailable
unknown + old rights and interests of the same identity -> last-known-good available -> available
unknown + identity changed -> fail-closed unavailable -> unavailable
```

Once. Turn Could result in multiple Messages requests as a result of a tool call. Every time. Highspeed When the request fails - card expired `HTTP 400 / provider_code=3402`** Any failure ** —Agent The results of the completed tools and the context of the dialogue must be preserved, and Turn The remaining model requests to cut back the original session model before sending, and the failure of the accelerator request is not to be thrown up and down as a whole. Release structured when downgraded `TurnExecutionModelFallback` Event, Renderer only once: the card expired tip "Accelerator card expires and this round's follow-up content will continue to be generated using the original model" and other failure tips "Accelerator services will not be available for the time being and the current round's follow-up content will continue to be generated using the original model".

The demotion by `modelExecution.selectionFallback` Declaration expression: `{ providerId, rules: [{ reason, providerErrorCode? }], target? }`. The rules are matched in the order in which the declaration was made and the first hit rule determines the reason for return;`providerErrorCode` Default indicates any failure of this provider. The Accelerator Card states two rules for the request period: `3402 → highspeed_card_expired`The rest `→ highspeed_request_failed`. Core only downgrades (without prefixing, model name or hard code for wrong scripts) when failure comes from the current round of input security.

The same statement also covers the creation period prior to the request. When the current round is... execution-scoped Security, Management policy equals declaration policy, and creation error is strictly `ProviderNotFound` or `ModelNotFound` It's only then that Core created the return model in the same order and continues the current round with the reasons for it. `highspeed_selection_unavailable` It's... `TurnExecutionModelFallback`.(a) General sessions: Selection, other creation errors and failure to return the target to its own creation should not be swallowed; If all candidates fail, finish this round with the real creation error of the last common model candidate and record `warn` Don't you dare. Highspeed The Registry error is displayed to the user. This round of returns must be cleared after the creation period has been successfully returned and no subsequent failure of the ordinary model can be returned again.

Any of which has been attributed Highspeed , which means that the current card should not continue locking on Composer. Renderer observed `TurnExecutionModelFallback` after which the event must be entered according to `cardId` Call Highspeed Service's dead card. If we return the target, we can't create it, we can't create it, we can't create it. Turn It's... `TurnError` Published in `error.attribution.highspeedFallbackUnavailable=true` V4 projected to `control.lastError.attribution`; Renderer only `highspeedCardId` Equals the current card and cancels the current card when the field is true, without extrapolation by error code -- request period 3402/net failed `code` Could not close temporary folder:%sContext overwindows, user cancellation, local runtime failed not to participate in the return, nor to bring the field with you. Service clears cards only when the current card ID matches, and old events do not clear the new card that was subsequently drawn and keep `nextDrawAt` Cool the facts, and avoid sending the next one immediately to retick the cards into a failed cycle. Model locking and acceleration visualization is derived only from the current card status of Service and exits immediately after the matching card is disabled Highspeed Status and unlock. No error may be shown on return success, Banner, only once to refer back to the original model; The normal model after the return also fails to end the wheel by its real error, but the Composer is unlocked and the user can replace the model to continue working.

The error terminal clearing card must use the crediting factor of the execution fact. Highspeed By order. `intent.highspeed.cardId` (a) Is the sole card identity for the current round; CLI Generating `TurnError`, and then write it down. `error.attribution.highspeedCardId`V4. We'll see. `control.lastError.attribution.highspeedCardId`. Renderer only equals the current card ID at that value and `highspeedFallbackUnavailable` Invalid card for true, no more `rows.window` Recheck input rows. The model must also be published before it is created. `TurnStarted` and sustain the host user input and release it. `TurnError`; Visible error Attribution is still used to disable an accurate card and cannot include it in a historical window userInput As a basis for association. `inputId` Still a common input anchor for TurnError, but not assumed Highspeed Carbine. Nothing. `highspeedCardId` Old Fields Agent Just press it. `provider_not_found` / `model_not_found` Catalogue error code and use the time of issuer as a conservative card for the lower level.

Disruptive. `editUserQuery` / `retryTurn` A model access check must be completed before blancy cut and workspace rewind; Can not use variable again after submitting lanch cut Provider Registry rejects the same request input. If Registry changes after pre-checking, before Core creates the model, Core can use `model_creation` Failed to end the wheel, but first it has to be upgraded to recoverable authority user row. The final state can only be " new input + clear error ", leaving no more than a historical cut-off or retreating workspace.

Creates a failed wheel without copying the library process. Core only remembers the original creation error and follows the same life cycle of the ordinary wheel:`TurnStarted`, `UserPromptSubmit` Hook, attachment parsing and userrow library. The error ending is written only by the same catch of the main life cycle. Cannot initialize Context or run after model creation has failed `SessionStart` HOOK: Both rely on available models and are located before the input lasts, and the failure will overwrite the original creation error and again lose the accepted input;`SessionStart` And not to be consumed by a failed cycle. It has to be left for the next time to create a model. Turn.

```text
Core failed to create the model ───> Write down the original error (do not write the final state) ──> Skip Context initialization and SessionStart hook
  └─> TurnStarted ──> UserPromptSubmit hook ─┬─ Interception ──> completed(success, stopReason), the input will not be dropped into the library (normal round rules)
                                             └─ Release ──> Attachment parsing + user row drop ──> Throw original error
                                                                                       │
Main life cycle catch (the only error final state writing point) <────────────────────────────────────────────────┘
  ├─ Ordinary failure (including failure to drop the library)──> TurnError(model_creation, original creation error); for drop-in errors, only warn
  ├─ User Stop ──> completed(cancelled), consistent with the normal round
  └─ Host fault (incoming via abort signal)──> TurnError (fault code), consistent with ordinary rounds
```

The wheel does not go into model step, so no guide()`turn_not_steerable`), guide to normal queue. The wheel also does not apply the submitted model selection, Mode and plan, excluding the goal rotation of the goal.`/compact` Do not generate user row: publish directly when creating failed `TurnError(model_creation)`Do not publish `TurnStarted`.

New Agent For each of them. `TurnError` All published tri-state attributions: strings are used to indicate the cards used in this round.`null` Means this round is not used Highspeed, the missing field means only old Agent. The normal queuing wheel's catalog error is therefore `null`, shall not clear irrelevant cards during the holding of the card; Can not delete folder:%s: No such folder Old Compatibility Agent: the behaviour of maintaining cataloguing cards at the bottom of the time when fields are missing; Under this path, a normal wheel directory error may still be missing a card, but it only exists in the new App connection Agent The transition period.

Reverting target sequentially: ** with declaration first `target`, and then pick up the permanent session copyed before the round is accepted `modelSelection`**.`target` It's the submission choice of the originator of the card (Conposer's current model and reflection slot), that is, if the current round does not speed up the one that would have been chosen for the session, the acceleration card must be filled in; The permanent selection of sessions is only a bottom-up - the normal submission option is bound when the user message is received, which is normally the same. The candidate shall not be for the current round as such; The target jumps to the next candidate when it cannot be parsed in Registry. There's no place to go when neither can be solved, and this is the time for real mistakes to fail, and Core has to record a cause. `warn`. Core saves it for the speed card. `highspeedFallbackSelection` Snapshot, follow-up user input update Session The target for the return of the old wheel must not be changed; I don't need it. overlay/Model restoration interface; Return the request to remove the user's own routine and no longer carry the executioner. `requestAuth`.

The regression constraint (the return target must be sent with the declaration): the return target had relied only on the permanent choice of runtime sessions. The cold recovery after the desktop is restarted Provider In windows where registry is ready and account rights are not yet resolved, a protracted session selection will fail to verify and unbound because the program has not been published; Then, if only the acceleration wheel is sent (execution domain does not bind session selection), runtime has never had a permanent option, drops silently when the card expires (3402), press the whole wheel `highspeed card is invalid` Failed to pop up the wrong banner. The originator clearly knows the original model at the time the card is drawn, so the target is stated by the sponsor and no more bets on runtime status.

ACK Access constraints: Highspeed (a) Exact Selection may be delayed to Core Parsing to allow the accelerated model to go back to the creation period if it is temporarily missing; Bootstrap has to confirm before accepting input that it has to be made or declared `selectionFallback.target` At least one of them exists at the moment. Provider Registry.(b) When access is available, it may not be refused solely because the target is returned missing; When neither can be solved, it must be. ACK Before `modelUnavailable` Refuse, not accept input before only publishing `TurnError(model_creation)`. Renderer, this time. Highspeed Access denied must be scrapped with matching cards, exit acceleration and unlock model selections, and allow Composer to restore text and attachments without displaying Turn Error or General Send error Banner. ACK (b) Indicates that the input has been reliably accepted; UI watchdog cannot be used to restore ungenerated `TurnStarted` / userInput Projection input.

`editUserQuery` / `retryTurn` It'll last forever.`workspaceMode=rewind` Changes will also be made to the workspace document. They must perform the same model access check before stop active turn, file retreat and brancy cut based on the materials that are about to be reissued this time. Access cannot fail to change the history of the activity or the work area. Pre-checks and actual re-issuances must be repeated in the same set of access rules that do not allow ordinary sendings and editors to re-issuance separately to judge " usable models ". Highspeed `editUserQuery` Accept and follow the definition protocol accepted-input Protection response: return to the same listed subscription, do not replay commands, do not repair messages, and do not restore old branches if the lanch cut is visible.

Declined boundary:

- ** Accelerating request for 0 retries**: band `selectionFallback` Execute the role area model handle binding `single-attempt` Re-test budget, match to stratification 429/5xx/An instant failure such as network/overtime is no longer subject to default 10 retreats and the first failure is returned to Core; Otherwise, it takes several minutes for the user to wait for the acceleration end to be downgraded. The default budget is restored to the return session model.
- ** Declared return takes precedence over the same model stread return**: reverts directly to the original model when the flow is interrupted and visible output is available, instead of retrying on the acceleration model; If the failure does not resolve any of the returned targets, then the failure will be based on the real error, and the acceleration model will not be allowed to do the same.`TurnExecutionModelFallback` It has to be abandoned. text/reasoning Flow Mark as `interrupted`, and will not be finalized `inputStreaming` Toolline Mark as `cancelled`, avoid aggregating two model outputs while the original model continues or mislabeling the waste output as complete. It's complete. `tool_call` It's... client-side Tools can't just be memory `tool_abandoned`: Schedules must stop and close before switching models; Completed results are submitted as the original result, active call priority is given to submitting clear access result, synthetic admitted result cannot be confirmed, and antist tool call with tool result must be entered in pairs live/cold provider-visible history. The return model can only be based on this stability. `pending`/`running` part. Even if all returned targets cannot be deciphered, the accepted tool's settlement must be completed first and the current cycle must be preserved after the original provider error has terminated; No request for an acceleration model cannot skip the tool at the same time, and cannot be released again after setting `tool_abandoned` Covers the end.
- ** Tool anchor replacement output renewal budget**: successful return of one or more of the tools results indicating that a new model has been established to implement the boundary, must be as clean as normal tool response and restoration of the model tool `outputTokenContinuationCount`; Discard only text/reasoning tail, no downgrading without a complete tool must not be zero, avoiding the failure of a pure text to bypass the extension limit of the same output.
- ** Failure not to downgrade**: users cancel (round-the-clock cancellation), context over-windows (presented to active company; Returning to the same model and window will only happen more than once, and local runtimes such as event permanence, projection and so on have failed. The 'any failure' of the bottom rule only means that it is clearly attributable to the current cycle provider/network The request failed and the non-attribution local anomaly could not be attributed to acceleration endpoint failure.
- ** In-cycle, failure or exit card**: all remaining requests for this round after demotion use a session model; If the return session model fails again, the current round ends by its true error. Highspeed Once the creation or request fails, the current matching card is immediately invalidated and cooled, and the same card cannot be reused in the next round; So even normal models fail, Composer quit. Highspeed , the user can choose another model to restore the job.
- ** cold restoration finality**: accelerated return attempt has to last and become unified stream-recovery Discarded Boundaries, not Normal `completed` assistant. If the process exits before returning the model to produce the final assistant, the cold recovery will take place. Turn (a) The portal is interrupted; If the follow-up is properly completed, resumes as access without error Banner. The tool anchor still restores in pairs with the previous one.
- **Strike**: when demotion CLI Recording of a reference to cause(s)providerId, modelId, statusCode, providerErrorCodeIt's from Reason's. `warn`, the return from the log can still be found when the credit class failure is masked.
- ** The statistical caliber remains unchanged**: downgraded Turn Still press full Turn Statistics `outputTokens/durationMs` and participate in sharing (§2.3). The first accelerated request failed. Turn Accelerating output to 0, but `highspeedMeta` (a) Long-duration with input, still according to accelerated rounds of presentation and statistics; This is a known trade-off that would require a separate definition of statistical rules to be excluded.

```text
execution Selection
        |
        +-- create ProviderNotFound / ModelNotFound
        |       +--> original session model created
        |       |       +--> emit selection_unavailable
        |       |       +--> invalidate matching card + unlock selector
        |       +--> no candidate created
        |               +--> fail with the ordinary model's real error
        |               +--> TurnError.attribution.highspeedFallbackUnavailable
        |               +--> invalidate matching card + unlock selector
        |
        +-- request failure --> preserve current Turn context/tools
                                +--> fallback target created
                                |       +--> notify Renderer once (card expired / request failed)
                                |       +--> invalidate matching card + unlock selector
                                |       +--> remaining requests use original session model
                                +--> no fallback target
                                        +--> fail with the original provider error (e.g. 3402)
                                        +--> TurnError.attribution.highspeedFallbackUnavailable
                                        +--> invalidate matching card + unlock selector
```

### 2.3 Sharing

- Share cards by client based on a sustained card level Turn Indicator generation, no longer calling backend share interface, nor relying on `share_id`,`share_url` Or share the response at a remote end.
- `token_usage`,`highspeed_tps`,`regular_tps` The equivalent values continue to be calculated from card-level local aggregates; Card level health usage still passed `/api/v1/highspeed/:card_id/healthy` Acquire for high speed TPS.
- Copies of pictures and copies of texts are generated using the client, sharing notifications only keep the latest local display snapshots and automatically close down according to the current 24-hour visibility rule.
- Highspeed Card's on the way. `expires_at` Previously only cumulative Turn indicator, do not call share, do not publish lower left corner sharing cards. All of the cards that expired and the cards started Turn When you're finished, press. `card_id` Aggregation indicators; Only when the aggregate data is complete and the overall acceleration rate is greater than `1.2x`, the current Renderer run cycle is used to automatically release a lower left-hand shared card at most, but not to meet the standard ()`1.2x`) or without credible data are not published (publishing doors § 9 and `highspeedTurnStore.listHighspeedCardAutoShareCandidates`).
- Any Turn If the request for acceleration fails to downgrade (calendar or other failure, see §2.2), press the whole Turn Statistics `outputTokens/durationMs`and engages in automatic or manual sharing of the card; Share statistics does not distinguish between output segments before and after downgrading.
- Automatic sharing failed without immediate re-trying for snapshot, store version or react rendering, avoiding requests for storm and 429; History Turn The manual sharing portal continues to be available.
- History Turn The sharing buttons always last from transcript. Highspeed Completed state metadata to generate shared content without relying on Renderer memory records; Duplicate successfully shared with the bottom left shared card; Toast "repeated shared content" does not pass or construct a remote shared link; nor does it change the current bottom left shared card.

### 2.4 Failed diagnostic logs

- `draw` Card-level health usage and Highspeed Normal, time-saving. TPS Health check-ups, any network, HTTP, business envelope or response failure must be recorded `warn`. The client must also record the corresponding UI warning and no longer record the non-existent share API Request.
- Logs contain at least operational names, dissensitisations URL, HTTP status/statusTextTime-consuming, incorrect information, and in response headers `x-request-id` / `x-trace-id` / `x-span-id`; Reply to body only saves a limited summary of errors.
- Log Ban Record `Authorization`,`X-Account-Authorization`, complete request header, JWT, complete request body or flow model output. Only non-sensitive summaries that can be used for positioning are recorded in the context of the request.
- Highspeed The reasoning goes on. Agent The model requests the wrong link; Host does not duplicate logs for streaming chunk to avoid extending failure diagnosis to high frequency communication logs.

## 3. Time series for dispatch

```text
User        Renderer coordinator       Highspeed service/API       Session command
 | click send        |                          |                         |
 |------------------>| prepare(task, model)     |                         |
 |                   |------------------------->| draw / reuse card       |
 |                   |                          |                         |
 |                   |<--- card <= 1s ----------|                         |
 |                   | sendText(modelSelection + modelExecution, card metadata) |
 |                   |--------------------------------------------------->|
 |                   |                          |                         |
 |                   |---- OR timeout at 1s ----|                         |
 |                   | sendText(normal fallback)|                         |
 |                   |--------------------------------------------------->|
 |                   |                          | draw continues          |
 |                   |                          |-- result cached --------|
 | next click        | consume cached card      |                         |
```

Competing rules:

1. New Task Start with an empty session, get real `sessionId/task_id` Then we'll do the draw and use it. `sendText` Submission of the first round; Don't go. `createSession(firstInput)` Surround Highspeed admission.
2. Already Expired and Current Task Card: No draw, direct acceleration.
3. Unexpired but other Task card: no draw, no hint, regular dispatch.
4. `now < next_draw_at`: No draw, regular.
5. Only one user is allowed at the same time in-flight draw; and send the copy to return to the Promise.
6. 1 seconds to limit the current dispatch to waiting, without canceling the draw. But... draw/healthy ** Request itself must have bounds**: transfer in `HIGHSPEED_REQUEST_TIMEOUT_MS`(Default 20s, clearly larger than 1s to wait for the budget, allowing slow but legal drew to remain available for the next round)object trigger in-flight Draw's `finally` Release, next send can redraw. Do not let a "single" when the agent/service accepts the connection and never returns in-flight"It's just a permanent melting process that can only be restored again."
7. Carrying this round `automationId`: direct fallback before reading cards, cooling and launching draw; Do not change the current card,`next_draw_at` or in-flight Draw status. Task It's... `cronAutomationId` Do not participate in judgement.
8. Current Task New user input must still be done as it is running `queue` Semantic access, not for carrying `modelSelection` / `modelExecution` Rejected. The operating state must be Core `activeTurn` For the final facts; Even if the daapter controller or projection path has not been synchronized, as long as Core still has an active turn, you must join the team and not go wrongly. `startNow`.`QueueItem.modelSelection` The only semantic is the ordinary submission before sending. Plan Same durable, cold recovery and return to Composer when withdrawing the editing; Unable to write `account:*-highspeed-card` This type of single-wheel execution security.`selectionFallback.target` Only Provider -Family, no. Highspeed , which can only be submitted as ordinary Security; All Queue Writing Paths must be shared in the same normal Selement Resolution. If the target is contaminated with an old version or an abnormal payload Highspeed Provider, must be changed to regular Selection, which prohibits internalization Provider Writing `QueueItem.modelSelection`. Queue can last without proof. Highspeed (a) Carta metadata; Speed up. `modelSelection` and `modelExecution` must be used as the same evaluation booklet, press only `sourceCommandId` Presence CLI Process memory, and upgrade to new at this input Turn , the background of the current round is frozen. Queued access is only submitted to normal security and card metadata, not carried `modelExecution`. The host must return to QueueItem as a whole when it does not provide suspense capacity, without half-acceleration.
9. Highspeed Queue items must be verified again when they are raised `expiresAt`: Auto-consumption priority reuse when card is still valid CLI Retainable memory book; When the user clicks "Send Now", Renderer must reset with the same current valid card by QueueItem's own normal security `modelSelection` + `modelExecution` ♪ And with ♪ `sendQueuedNow` (a) Supplementary submissions to avoid the loss of temporary memory status leading to the wrong downgrading of the valid card; Supplementary material must be the same as card(s)`cardId`/`taskId` (As agreed) Cross-cards are ignored and the exchange of documents is avoided. Raise the border using acceleration in a bookle `selectionFallback.target` It must be fixed to QueueItem's ordinary security. Remove only the wheel when the card has expired, or after re-preparation is not available Highspeed Mark, using QueueItem as a permanent ordinary security; Do not look back on those that may have been modified by subsequent input Session Selection. Only for old versions has been wrongly sustained `account:*-highspeed-card` QueueItem migration compatible and only press Provider Family recognition, not dependent on the carrying of a card metadata (such items as the old version of contamination re-is likely to produce a non-calculable data): recast as a permanent session during the lifting; Retrieve Edit without restoring the Selement, Composer retains the current selection; It's forbidden to keep inside. Provider Exposure to wrong face or Composer. In either case, no user input should be lost or blocked from subsequent entry. FIFO.
10. When the user edits the last true input and re-issuing, a new active sending process must be followed: Renderer is submitting `editUserQuery` Re-execut Current Task It's... Highspeed Prepare, and compare the current card metadata with a single round `modelSelection` + `modelExecution` Together. CLI Side Accepts this session only (()`taskId` Equals to Current `sessionId`), not expired, and `modelSelection` It's really pointing to acceleration. Provider (a) Cards; The old card from the edited history cycle may not be used again; Redeal with normal models when the current card is invalid or prepare fallback and must not remain old Highspeed Mark.
11. Only Coding Plan User can call Draw: Before launching a new Draw must confirm that there is currently a available Coding Plan Connect (reuse) off-peak Coding Plan Support determination. Not Coding Plan The user fallsback regular send, does not initiate the draw, does not generate warn noise, and does not change the current card, `next_draw_at` or in-flight (b) Delaw status; When the process is determined to be abnormal, do not support it, and avoid using invalid proofs to reach the draw interface. Reuse of a valid card already in place (rule 2) is not affected by the door ban.
12. Sends the portal without waiting for decorative data. Read Normal After Spacing Decode TPS(Decides only to save time to show, not to determine assurance, selection or validity of reasoning) `min(300ms, 1s Send remaining budget)`: timeout or failure this round is not attached `regularTps`, do not show that the round saves time,`sendText` (a) Immediately; The request itself will not be cancelled, and the Service level will continue to be completed and stored for subsequent retrieving.`prepareHighspeedSendContext` The total waiting period must not exceed 1s to send the budget, which is prohibited. TPS 15s of query blocking submission of master business commands. Service side `prepareTurn` 1s waiting for budget entry `prepareTurn` Starts with the same cut-off time to cover the pre-launching door-ban decision (rule 11/14), the draw waiting, and the accelerated forensic analysis after a drawn or reused card, prohibiting any part of the await extra-budgetary time alone: this round fallsback when the door-barter is determined to exceed the budget `unavailable` Regular dispatch, no start-up of draw; Quickened forensic analysis beyond budget fallback `draw-timeout` Normal send, fallback, then carry the card and keep it for the next round. The time-out determination and assurance request itself will not be cancelled and, upon completion, will be preheated by the bottom cache The next round; They don't change cards.`next_draw_at` or in-flight Draw status.
13. Retry, edit redeals share the Que process with fallback result: if the current round is not valid when redealing/upgrading Highspeed Exection (not reticked, card expired, host not available for temporary storage) and history/ QueueSelect `account:*-highspeed-card`, must be visibly rewritten as a permanent session before sending; Only delete is prohibited `modelExecution` This post is part of our special coverage Syria Protests 2011. Speed up. Select only with the same round. requestAuth Only in pairs will a separate reservation be valid, allowing Core to fail with ModereReQuestAuth Missing and to be fixed into a new canonical intent so that the ordinary follow-up send continues to carry unserviceable accelerations Provider. This rewrite will only work on the intent of this round and will not modify the session resident model.
14. Only session models belong to the selected Plan Provider . Allows the launch of a new draw: before starting a new draw, Service Layer to select a view with a model ()`ModelSelectionView.providers[].models`, from Built-in Provider Config) Confirms current `providerId/model` The combination is real. Models are not in the directory (e.g., sessions restore older combinations such as offline models, Registry is not ready), or directories are not determined to be completed in the budget sent (e.g., Provider Direct fallback regular sending (reason) when Runtme initialize blockages, see rule 12 `unavailable`) do not initiate the draw, do not produce warn noise, and do not change the current card,`next_draw_at` or in-flight (b) Delaw status; When the process is determined to be abnormal, do not pass through the processing, avoiding an invalid combination to the draw interface. Reuse of valid cards already in place (rule 2) and in flight in-flight Draw is not affected by the door ban. Lock scene release to maintain local authentication syntax.
15. Submitted by the user on its own initiative (sendText with new sessions and preheat upgrades) Highspeed Prepare Model selection and current submission `modelSelection` Co-source: Prioritize the submission selection `providerId/modelId/reasoningLevel`, the missing field is projected by session Draft Initial draft is drop-by-field. The first dispatch after switching the model must be made according to a new selection provider/model The draw door ban (rule 11/14) is not met by initiating the draw, the current round selects normal delivery, and it is prohibited to overwrite the user ' s submission selection into a card model after using an old session combination. History edit redeals on a permanent session when no ordinary submission option is available; QueueItem's own normal security, which prevents retrospect may have been modified by a subsequent mission Session Selection.

```text
running Highspeed turn
        |
        +-- next user prompt --> queue(card metadata + ordinary submission modelSelection)
        |                        + retainQueuedTurnExecution(
        |                            sourceCommandId,
        |                            highspeed modelSelection + modelExecution
        |                          )
        |                             |
        |                             +-- auto promote while valid --> freeze bundle into turn
        |                             |
        |                             +-- manual promote ----------> refresh from queued ordinary Selection
        |                             |
        |                             `-- expired/bundle missing --> use queued ordinary Selection
        |
        `-- edit queued prompt --> restore ordinary Selection to Composer
```

```text
edit accelerated user input
        |
        +-- prepare current task/card again
        |
        +-- valid card + runtime --> rewind + rerun with new Highspeed metadata
        |
        `-- unavailable ----------> rewind + rerun with ordinary session model
```

```text
send admission
  |-- automationId present --> normal send (no card reuse, no draw)
  `-- user turn -----------> existing Highspeed prepare/draw flow
```

## Card-state machine

```text
                 draw miss / cooldown
        +--------------------------------+
        |                                v
  [idle] --draw--> [drawing] ---------> [cooldown]
                     | hit                  |
                     v                      | now >= next_draw_at
                  [active] -----------------+
                     |
                     | expires_at reached
                     v
                  [expired] ---> [idle/cooldown]

active + task mismatch => foreign-active (current Task silent fallback)
```

## 5. Message metadata and statistics

MVP No new session database physics column.`message.data` \_Other Organiser `metadata.highspeed` The card snapshots used in this round are fixed to:

```json
{
  "schemaVersion": 1,
  "cardId": "hsc_xxx",
  "taskId": "task-abc123",
  "provider": "zai",
  "model": "glm-5",
  "issuedAt": 1786413600000,
  "expiresAt": 1786414500000,
  "fallbackAt": 1786414500123,
  "fallbackReason": "highspeed_card_expired"
}
```

The metadata was only passed. Highspeed This post is part of our special coverage Global Development 2011. `sendText` Writing, Along `sendText.highspeedMeta -> TurnInputIntentMetadata.highspeed -> persistUserPrompt` Access to SQLite; The old message is handled on plain message when the field is missing. Renderer still has `sessionId + sourceCommandId` Recording statistics:

- `fallbackAt` Only Turn When internal acceleration request fails to downgrade (`fallbackReason` Also record the cause: `highspeed_card_expired` / `highspeed_request_failed` / `highspeed_selection_unavailable`So, Renderer chooses the prompts, and... `fallbackAt` The same event is written, the same rule lasts and restores) for cross-desk projectings of end-of-life hints consistent with mobile phones; It doesn't change what it should be. Turn Qualifications and complete statistical calibrations. It's an authoritative metadata field: CLI When it lasts, it takes time to project the life that has been created. `fallbackAt` It's written in the translation.`HighspeedMetricsUpdated` With Renderer `setHighspeedMetrics` Yeah. `highspeed` Only consolidates, adds or deletes fields, and final indicator updates are not cleared Turn Created `fallbackAt`; cold hydration restores the field as it is, live is the same as the cold projection.

- `cardId`
- `taskId`
- `provider/model`
- `expiresAt`
- `startedAt`
- After completion `outputTokens/durationMs`

`outputTokens/durationMs` Only the current Renderer memory is kept and the quantity is limited; Sharing statistics continues to pass `sourceCommandId` join. History news. Highspeed If you show your identity, you have to. CLI It's going to last. `metadata.highspeed` Projection to Match `UserInputRow.highspeed`, Renderer cannot rely only on processes `highspeedTurnStore` Adjudication of purple hours. This will keep the purple "worked" identification after the card has expired, the page has been reloaded, and the session has returned cold; The old message of missing metadata is handled by plain message. Highspeed Cardshot follows transcript while serving the desktop `continuous` With a cell phone. `replayable`, does not add an independent recovery message, snapshot or a second queue.

### 5.1 Permanent presence of derivative sessions

The speed recorded on the message. `selectionScope=execution` It's only the same one. requestAuth It's only effective when it's in pairs. The acceleration wheel never calls. `setSessionModelSelection`, so the parent speaks permanently during the acceleration period to the original model of the user.

Path to a new session from history message - stable fork()`forkAssistant`), edit fork, auxiliary dialogue - inherit a fork. The message type must be preceded by an acceleration Seleaction, which returns to the parent's permanent address:

```text
boundary message selection
  |-- account:*-highspeed-card --> skip ----> parent session resident selection
  `--ordinary selection ------------------> inherit (return to the permanent gear when the inference gear is missing)
```

Child's. `SESSION_ENTRY_MODEL_SELECTION` I'm sorry, but I'm sorry, but I'm sorry. `providerId/modelId` With host `runtimeConfig.model` It must come from the same results; Cold Resume Projection (%1)`sessionModelSelectionOfHydratedMessage`) The same filter already exists, live is the same as the result of the cold. Father's sessions are not available either. Leave room for acceleration. Provider Write Child -- otherwise the user sees the "Accelerator session after cross" model not coming in. Provider is the hidden inline item, which does not exist in the model list) and the first round of phild will also fail with the ModelRequestAuthMissing.

The recovery period is also self-rehabilitated by this caliber:`readSessionModelSelection` Read pointing acceleration. Provider . The user re-selects the model. Until this is repaired, the broken session will not continue to project hidden identities as an interface selection with contextWindow.

The Renderer side worksspace level Composer Recent (first priority of the new draft task model seed) follows the same constraint: Accelerating wheel `sendText` Payload `modelSelection` already covered by the implementation material as an acceleration Provider, after acceded Recent must follow the original selection record frozen before sending (calling a factor for explicit inflow); default return payload) and `captureComposerRecentSubmission` Point to speed. Provider The choice is to jump through. Read Sides `readComposerRecent` The inventory records were found to be accelerating. Provider Time to throw away the leaves. `modelSelection`(Reservations `mode`) the default selection for the new draft to drop - otherwise the acceleration session "New Job" will leave the model selector empty (hidden identity in the model view to resolve to provider-not-found).

## 6. Global notification slots

```text
Domain Producer
  -> GlobalNoticeStore
  -> PresentationArbiter
  -> Desktop/Mobile Surface Adapter
  -> RendererRegistry(type + schemaVersion)
  -> constrained GlobalNoticeCard shell
```

generic:

- `noticeId`, `dedupeKey`
- `type`, `schemaVersion`
- `scope`, `priority`, `interruptPolicy`
- `createdAt`, `expiresAt`
- `payload`, `actions`
- `dismissPolicy`, `persistencePolicy`
- `source`, `revision`

Highspeed Map:

```text
type = highspeed-share
scope = user
dedupeKey = highspeed-share:latest
persistencePolicy = latest-only
dismissPolicy = cooldown 24h
dismissKey = highspeed-share
priority = normal
```

It's possible that the historical development version has `hsc_mock_*` or `mock.z.ai` Share notifications to write to user-level persistent storage. This memory must be automatically discarded when the official link is read, and the mock share address must not continue to be displayed or opened after restarting. Real. Highspeed The sharing of notifications is not affected.

Only the latest display snapshots can be sustained:`cardId/shareId/shareUrl/shareExpiresAt/dismissedUntilMs`. No new share history table, no changes to the session table.(a) The user does not present it globally within 24 hours of the active click X; If the user has never clicked on X, the share card must automatically disappear 24 hours after the release. The notification displays an earlier value of the " share link expiry time " and " notice creation time + 24 hours " by the deadline; The page continues to be opened with the initiative to refresh visibility after point and cannot rely on restart or other notification events. Do not automatically bomb after expiry and will be displayed after the next acceleration is completed. Historic sharing does not release silence or replace lower left cards.

The durability of the notification is a demonstration of enhancement, best-effort: Update memory first.`localStorage` Writing failed (QuotaExpeed, Storage disabled) only records controlled warn, subscribers receive updates as usual and are not allowed `publish`/`dismiss` Error - The caller has been automatically shared with the claim before the publish, the error leaves the claim untried, the user does not see the share card and cannot recover within the current Renderer life cycle.`localStorage` Revert memory memory when it is not accessible (private mode, sandbox) and the notification is still available for this session.

## 7. Mock Programme

By relying on injections transport/clock Provide certainty:

- `hit-fast`
- `miss`
- `hit-after-timeout`
- `existing-foreign-task-card`
- `expired-card`
- `share-success`
- `share-refresh`
- `share-expired`
- `hit-invalid-model`(Fallback special)
- `hit-queue-edit`(Highspeed Queue Edit Special)

Mark, replace only Highspeed draw/share transfer, do not modify the session deliveryKind It's not going to happen again. Agent runtime/host. Normal Mock still returns when it's drawn `accelerated` State of operations to validate card consumption, model locking, message marking, statistics and sharing; But it's not going to happen. Highspeed It's... `modelSelection` / `modelExecution`, the stream continues to use normal of the current session provider/model Interfacing with original reasoning, avoiding the mock card asking for truth. Highspeed No data returned after the reasoned endpoint. There's only two special exceptions that make it real. Highspeed `modelSelection` / `modelExecution`:`hit-invalid-model`, which will be used to verify the creation of the declaration fallback;`hit-queue-edit` Use directory models and controlled slow flow to verify that queues are only sustainable ordinary Selection, temporary Highspeed Exemplation only applies to uplifting borders. Neither exception changes the boundaries of the other Mark. Normal Mock card does not exist Task Enter when retransmitting is running and "butdle is not available" at §3 rule 9 when lifting to remove Highspeed Marks and uses QueueItem 's normal security. So the normal Mark message mark only covers the direct start. Turn.

To shorten the local manual validation cycle, the Moc Time window fixes as follows:

- Successful Draw and Miss Respond `next_draw_at = draw completion time + 2 minute`.
- Not `expired-card` The cut card. `expires_at = draw completion time + 5 minute`.
- `expired-card` Continue to return the expired time without being affected by the 5-minute window.

```text
Mock draw/share -> Highspeed card status, logo, statistics, sharing
Mock send -> current session ordinary provider/model -> original reasoning interface
Real send -> Highspeed modelSelection+Execution -> Highspeed inference interface
```

Desktop E2E Press the spec file to inject scene (wdio) before Electron starts `beforeSession` Writing `PIXCODE_HIGHSPEED_MOCK_SCENARIO`See the map. `test/e2e/helpers/highspeed-mock-env.ts`). The Mock scene is fixed within the Host process and has two minutes to cool after the draw, so a spec file corresponds to only one scene and finishes the draw only once; The new scene must add a new spec file and register the map. Unregistered specs does not fit the Mock to avoid an unexpected drawing of a card for a regular session. Common use of examples in tables and the same set of preparatory processes (Coding) Plan This post is part of our special coverage Global Voices 2011. `hit-fast` The example is also a positive comparison of the qualification chain. Model requested to maintain Team Coding Plan Built-in. HTTPS Endpoint, coding by wdio Plan Data face agent Playback: the official version of the request for security verification is processed by an unserviceable downgrade, and the last user message is taken per round case-local fixture. You can't. Provider Renumber as HTTP Mock Endpoint——Team Coding Plan Compulsing the official version of the request for security clearance and accepting only HTTPS, every round will fail at the motorization stage after rewriting:

| Example   | spec file                                                             | scene               | The assertion.                                                                                                                                                                                                                                                                                                                                                          |
| --------- | --------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HS-E2E-01 | `conversation-session-highspeed-card.test.ts`                         | `hit-fast`          | Enter box after hit Highspeed............. Highspeed Marking, press `activation` (a) Entry; Cut back. Task Press `restore` Presentation (§9.2)                                                                                                                                                                                                                          |
| HS-E2E-02 | `conversation-session-highspeed-card-draw-timeout.test.ts`            | `hit-after-timeout` | First round of draw in excess of 1s budget: regular, non-existent Highspeed (a) Marking; Late card retention, same Task Next round directly accelerator with Highspeed Marking (§ 1, § 3 rule 6). Unacclaimed input box status during the first round: the initial pane of the draft may bind the session later than the carddown. `restore` Showing the card is legal. |
| HS-E2E-03 | `conversation-session-highspeed-card-draw-miss.test.ts`               | `miss`              | The first untried round and the next round during cooling period are sent normally, and the input box is never entered Highspeed None Highspeed Marking (§ 3 Rule 4)                                                                                                                                                                                                    |
| HS-E2E-04 | `conversation-session-highspeed-card-admission-retains-draft.test.ts` | `hit-invalid-model` | ACK (a) Refusal to send, retain and resume the input body because the acceleration model is not available; Waste matching card, exit Highspeed, and unlock model selector (§2.2)                                                                                                                                                                                        |
| HS-E2E-05 | `conversation-session-highspeed-card-fallback-unlocks-model.test.ts`  | `hit-invalid-model` | Automatically return normal models and complete them when they fail to create them; Waste matching card, exit Highspeed, unlock model selector, show only one downgrade Toast, do not show errors Banner (§2.2)                                                                                                                                                         |
| HS-E2E-06 | `conversation-session-highspeed-queue-edit.test.ts`                   | `hit-queue-edit`    | Highspeed Re-transmitting into teams in operation; Revert Edit Restore Normal Coding Plan (a) Security, modified and reissued; Not in Composer. Session Or error Banner exposure `account:*-highspeed-card`(§ 3 Rule 8/9/15)                                                                                                                                            |

HS-E2E-04/05/06 Organisation `manual-review/pending/`, has not yet moved into the CI; Retrieve. `e2e-case-lifecycle` Process. HS-E2E-06 I'll have to put it before I turn it right. `hit-queue-edit` The first round slows down to the real request chain: the scene goes. Highspeed Access Security, request Highspeed The reason interface instead of Team Coding Plan Endpoint, only playback of the existing data face agent and not supported `chunks/offsetMs` Divisional delay; The lack of this playback is not supported by an example of a "flow-in-the-team" withdrawal re-issuing."

## 8. Multiple end and restoration of borders

- Desktop Maintain `desktop-continuous`, Highspeed Only as send admission pre-coordination and single wheel `modelSelection` + `modelExecution`.
- Cell phone. Web still through. shared-host Usage of attachment `web-remote-replayable`; No new runtime in the Web shell.
- A pair of cell phones is only trusted `local` Repeat this Local Host Highspeed Services; Visible Releases `getSnapshot`,`prepareTurn`,`invalidateCard`,`getCurrentOwnerKey`,`healthy` Five existing methods do not expand the white list of global mobile channels.`getCurrentOwnerKey` Just go back to stable anonymous affiliation, shared SsessionPane, depending on it. `healthy` Provision ownerKey; Cell phone-end acceleration statistics are not available when it is missing.`remote`,`source-settings` Neither the channel nor the unknown scope is published; The unmatched connection is still denied by the original pairing rights. The card status continues to be held by the same Host service without a new card status or runtime.
- Use complete model configuration commands and ACK (b) Doors are prohibited; The next admission request carries the confirmed slot. Channel access does not change the order acceptance, the active model object or the acceptance of the queue snapshot.
- Global notification UI provides both the desktop sidebar surface and narrow screen surface; This period is static.
- Remote workspace()SSH / WSL / Docker, with identified source Server and legacy mixed attachment)** Highspeed**, effective locally only (2026-10-21 product decision). Renderer assembles a remote workspace service with a remote unsupported service `highspeedCardService`:`prepareTurn` Return Now `fallback/unavailable`,`getSnapshot` No cards.`invalidateCard` Back `false`,`getCurrentOwnerKey` Back `null`,`healthy` Rejected; No, draw, do not display input boxes Highspeed Status, do not call local or remote Highspeed Services. Positioning must meet the full service interface to allow for the normal initialization of shared SsessionPane in remote drafts, new missions and historical recovery missions; None Highspeed Attribution does not affect ordinary model chats. There's no collection of remote services. `highspeed-card` Channel, which has allowed each remote transmission to wait for 1,000 ms of the unknown channel of Host Channel Server to run out of time. Highspeed User-level status is not valid `workspacePath` Pretending to be a key.
- Highspeed The input box enters the Renderer Local Presentation Status: Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` Each of them only plays the radical effects on the current end of the transmission path when a new hit occurs; Switch Task When reloading or viewing the cards from the other end, they all show a stable state (see § 9.2). Access is not synchronized without a session, protocol or remote control.
- Renderer RAM store presses from transcript `sourceCommandId` ** Merger of et al.**: authoritative completed state fields`outputTokens/durationMs/Time consuming splitting/highspeedTps/savedDurationMs`) overwrites the temporary run-time value and run-state row cannot empty completed fields; Repeated, late and partial metada updates produce only the necessary store notification, the exact same again without notification. Cell phone. Web/Remotely controlled Renderer must first register the active row, the desktop end is then lastingly completed and project to the transcript, and again the hydrazine must absorb these fields, card level TPS, saves time and automatically shares candidatures in order to stop, and may not be recalculated at a remote level. ] CLI Authoritative indicators are different.

## 9. Card-sharing visual compacts at the lower left corner

Figma node:`6430-11379`(2026-08-31 transliteration; Old draft `6012:18468` It's abandoned. Global Notification in Surface Highspeed The sharing card is based on the following static vision:

- The width of the card is full of sidebar activity slots, fixed at height `96px`, aligned with marketing Banner; No maximum width and extra padding for the frame. When the sidebar is scaled, only the background tailor is adjusted, text and button sizes remain the same, and the narrow screen is not allowed to spill over the sidebar.
- Use of cards `12px` Round corner. The light theme uses the near-market Banner `#FAFAFA` It's the bottom colour and the theme of the ash on the side. SVG (b) Keep only the low transparency Z watermarks, excluding silver ash gradients and noise; Save original synthesis for dark theme SVG Background.
- Use width on top left `52px`60% non-transparent `PixCodeWordmarkLogo` SVG (a) The label; Model Line Distance Top `34px`In the center of the city, on its own. `text-ui-lg`(Default 16px), 600 Rephrase Full Model Name `GLM-5.3-Highspeed`, a Zap lightning icon with 16 px, space 4 px, icons using the same theme purple; Text Use Highspeed Horizontal gradient of the purple system: light theme `#4830C8` → `#6041FF` → `#8955DB`Dark theme `#9B85FF` → `#B09AFF` → `#CEACFF`, the gradient is spread by text width; Back to the theme text colour when text background tailoring is not supported.below `text-ui-base`(Default 14px) Shows subtext "Sharing Your Accelerator" (English) `Share your speedup`). Keep Bottom Right `View` button, use `text-ui-base`(Default 14px), 24px height; The secondary case is a button reserved space, with a narrow screen spilling out of the omission.
- Bottom Right `View` Button with an eye icon, click to open the shared bullet window (`HighspeedShareDialog`) Shows the acceleration of statistics. Lower left sharing card only completes the card-level aggregate data and the overall acceleration rate is greater than `1.2x` Only when it's available; No data or not achieved ()`1.2x`Do not publish lower left corner cards (publishing doorbars and buttons to the same calibre). `highspeedTurnStore.listHighspeedCardAutoShareCandidates`). This is why the cards that have been issued must be qualified.`View` button will always be rendered. To ensure that this is done, the circular paysload must carry the indicator fact that it is the same precision as the release door**:`durationMs`,`savedDurationMs`(ms, uncorrected) and `tokenUsage`; The component remains the same `isHighspeedShareEligible` For these milliseconds to be rechecked as a deep defence, any untrustworthy or substandard data should not enter the shared bullet window.** Card rendering side may not be re-qualified on the basis of the display precision field (second-scale integer)\*\*: used to payload only `ceil(duration)` / `round(saved)`, the side of the rendering will be recreated by the second. `(1.2, ~1.25]` Systematic underestimation of border belts (e.g. 6100)ms/1225ms Actual 7325/6100 1.2008x re-established 8/7 1.14x) to hide released cards `View`. Second-scale display values can only be derived from millisecond fields during rendering; Only seconds left in 24h payload allowed `×1000` Read in the background. This is an intentional difference from group tail fouter(§10): Fouter displays and hides only buttons when it does not meet the standard, and the bottom left share card does not release the whole card. Share address, share id and corresponding shareUrl Duplicate link from Highspeed Share Removed (see `docs/highspeed-share-client-generated.md`).
- Turn off the top right buttons from the top and the right. `10px`, desktops and touch screens are visible; Share with Marketing Banner `ghost` / `icon-xs` Circle buttons and icon sizes, default no-base colour, hover increase margin, and keep keyboard focus rings. Continues to trigger the 24-hour silence rule for global notification.
- Only static layouts were achieved during the period.hover/focus, the base is available, and no action is achieved.
- Here's the card. Light/Dark/PixCode Use light watermarks under the theme. SVG (a) With dark-colour designs; The outer layout is still using the existing sidebar surface.

```text
card expires_at reached -------+
                               +--> aggregate card metrics --> GlobalNoticeStore latest-only snapshot
all accelerated Turns complete +
                                                                          |
                                                                          +--> View opens HighspeedShareDialog (copy image / copy text)
                                                                          +--> Close starts 24h display cooldown
```

### 9.1 Accelerated output hours

Figma node:`6076:8300`.

- The file continues to be used. `chat.history.workedFor` / `chat.history.workingFor` and has a long formatting logic.
- Highspeed Time text for turn `text-ui-base`,`font-medium`,`leading-5` and `icon/purple`(`#9E77ED`) semantic colour.
- The working hours style for normal turn is the same; Input message does not appear Highspeed Visual tags.
- Retain existing folding, keyboard focus, arrows and responsive behaviour, not Highspeed Copys the second set of history components.

### 9.2 Highspeed Input Box

Figma node:`6076:8306`.

- Pre-send Highspeed The result was sent by the UI side coordinater unified: the same time `prepareTurn` At the same time, the output is both a card snapshot required for command payload coverage and Renderer statistics, and the normal transmission path may not call or reinterpret the results of the mission separately. The coordinator does not assume final enforcement access; CLI It is still in charge of the authoritative verification of the validity of events turn, queue, automation, runtime Model and cards.
- Reuse Existing `ConversationComposer` / `ChatPromptEditor`, does not add input, send or model status.
- Highspeed Use input box when the card takes effect `16px` round corners, Highspeed violet luminous light on the edges of purple and restraint; Background continues to use the theme `input` Surface, bright, dark and mobile.
- Highspeed Hides the context token usage circle in the input box toolbar while the card is valid; Resumes with the normal input box after the card expires or expires. This rule changes the display only, does not understand the empty usage data, and does not affect the statistical link between the desktop end and the cell phone Web.
- No extra display `Fast` tab, avoid changing the starting point of the input body. The normal state continues to be rendered interactively. `ModelConfigSelect`; Highspeed Replaces the visual interface with a stand-alone read-only model identifier with no drop-down menu, toggle shortcuts or fake disabled interactives. Read-only identifiers used `packages/ui/src/assets/highspeed/lightning.svg` As a lightning icon and with a purple emphasis, the file shows a draw response `card.model` and add `HighSpeed`; hover model only displays "old model: {model}" by internationalizing Tooltip only `model` Remove Highspeed Full model display name for session / draft config before effective. Press Figma for the rest of the time `6076:8334` Show as Fixed Width `HH:MM:SS` Controls, in order fixed to "Model Countdown "; An alarm icon does not perform shaking animations, using a width and fixed width, such as time scripts, only a clear text is rendered and no external light is added, avoiding a layout shake caused by second updates. Composer is less than `xl` Synchronized folding of container breakpoints with Think: the model only keeps lightning icons and the countdown only keeps clock icons and hides `HH:MM:SS`; Over the clock displays the time remaining in real time and avoids overlapping toolbar controls.
- The normal input box style remains unchanged; Highspeed Automatically restores normal styles after expiry with authoritative card status.
- Highspeed Expiry or card is not current Task , the model entry resumes the model showing session / draft config; The display should not be rewritten for the session resident model.
- Delay in the entry into force of the card `500ms` Plays a low-resolution purple pixel material that spreads from the center of the input frame around it once; The diffusion tail triggers the model's name up the page, and then the interface is completed by fading out of Canvas and faded into particles. The stable state continues to show purple particles,`#6041FF` Scratch side with four layers of purple light without changing input frame height or business DOM Order. Particle brightness must be predemonstrated in offscreen Canvas and repeated as sprite, stable-state frame-by-frame-to-frame-to-be-to-call `shadowBlur`, avoid the software shadow grids embedding the Renderer main thread for a long time.
- Underground Colour of Pixels `--color-highspeed-composer-surface`(Slight color) `#FFFFFF`Dark `#151515`), Purples `--color-highspeed-accent`, the proliferation process of light themes should not occur in dark-coloured mosaics. Return constraints: Production construction by Lightning CSS Compressed colours (e. g. `#ffffff` → `#fff`) Canvas reading token must be submitted to the browser to regularize and decipher, not handwritten to a 6-bit hex resolution; Token uses dark-coloured background only when it is missing or unable to resolve. Canvas for unresolved values (e.g.) `var()`,`CSS.supports` # But I'll accept # # I'll ignore and keep # `fillStyle`, the solver cannot read only after a single grant, otherwise the default black or the previous token colour will be taken as the result.
- Activate the transition period without flashing anything. `currentColor` Pioneer on the side. Return limit: Tailwind v4 Enter shell undisclosed declaration `border-color` It's like, "Oh, yeah, yeah." `currentColor`(Dark theme near white) Activate instantaneous `border-width` By `0` Jump to `1px` I'll let you. `border-color` From the near white to the white. `transparent`Fly out of the white side. It has to be. `.chat-composer-input-surface` It's... `border-color` The anchor is set. `transparent` As a starting point for the transition, make sure that the pre-activation and pre-activation are always transparent, only after entering the stable `transparent` Smoothly to the side of the purple picture.
- Switch to Highspeed The moment is not a flash of the corner. Regression constraints: from the inner layer input shell when activated `rounded-2xl bg-input` Switch to `!rounded-none !bg-transparent`, where `rounded-none` Accelerator, Base Category `transition-colors` It'll get background. `bg-input → transparent` Gradients `150ms`; This instant inner shell is a square that still has a background colour, with a four-angle poking out of the input shell and forming a flash angle, which disappears after the background has faded. Highspeed The inner shell covers must be attached. `!transition-none`, to switch the background instantaneously, and to switch instantaneously without a square angle ()Highspeed The lower inner shell is always transparent and does not need a colour transition.
- Model over pages used `400ms cubic-bezier(0.55, 0, 0.45, 1)` (a) Vertical shift, x-axis flip and transparency transition; Finish and Still `1500ms` Then a purple horizontal sweep is played. The countdown is done only once with a slight upscaling and does not involve updating animations per second.
- Thrust active effects are only a draw of the current sending path. `prepareTurn` returns accelerated, and `cardId` It was only once that the above-mentioned pixel proliferation, model flipping, dusting, countdown entry, and mapping and light evolution (the way in which you enter the field) were shown without the current sessionPane becoming obsolete. `activation`). The rest of the show is the same. `restore`, direct display of stable state: non-mounted proliferation Canvas, immediate static presence of model markings and countdowns, non-sweeping, non-transformation of borderlines and bright light, particles directly drawn from circular steady state, rather than coming out of empty fields.`restore` Covers the following acceptance scene: Cutback Highspeed Task; The same. Task Internal coposer remount (e.g. exit sharing mode); Renderer after reloading `getSnapshot` Recovery; Repeated displays of cards sent from the same card consecutively, cut back and then sent back; Other ends (e.g. mobile phones, Web) or cards drawn from the backstage that are restored to the end for the first time. Return to constraints: restore the link to share the same card-spinting path with the draw hit, coposer crosses Task Reuse the same example; If you press the card to trigger the action, the background layer will be drawn from `diffusing` Remount, already entered shells can be re-activated as an animated replay. Therefore, a one-time activation request is registered by SsessionPane on the delivery path, by which the user presses `cardId` Consumption immediately upon lock-in and subsequent remounts are not replayed. Sends the starting point to freeze at the time of synchronisation when the user triggers the sending (below configuration barrier, draft model ready, Start package recommendation, empty session creation etc.): record all distance waiting: then tape bound Task Or a draft. When the result returns, only when pane is currently showing which card belongs Task, or send a draft from which the pane remains in the same draft (the first created session has not yet been tied back to the pane) and register for activation according to the above rule; Otherwise the returned card will still be used for the current round, but will not be displayed in the current pane, not registered to activate, to which it belongs Task Timeshot. `restore` Present. Acceptance scene: A is sent and cut to B, B before the result returns without A card, without playing active; A B A and the result returns back to A, which is the first display of the sending path of this end, press `activation` (a) Play; And then back at B, and then cut back to A and press `restore` Present.
- `prefers-reduced-motion: reduce` (b) Skip pixel proliferation, page turns and polishing, directly presenting stable materials; The particles stop in the static segment. The above state is only current `HighspeedCardSnapshot` With the Renderer local one-time activation request, do not write a session, queue, protocol or share statistics, and do not change the logic of draw, send, fallback, expiry and sharing.

### 9.3 Accelerated output source

Figma node:`6012:18573`.

- Same one. Highspeed Cards are likely to cover successive multiple rounds; These turn forms one... `cardId` To speed up the area of identity. Only once will the cards end in countdown and the current round output enters its final condition will show "more than one by " Highspeed Generates the " and " share " buttons. Finality includes normal completion, user interruption and abnormal failure; The last round must not disappear because it is not a successful one.
- Footer determined whether the whole card produced output as long as any of the cards produced ansistant text, resoning, tool/subagent Output or Endurance `outputTokens > 0`The end of the group is shown; Only when the whole card is empty of output.
- When accelerated turn appears on the same card, the fouter moves from the old group tail to the new group tail; Different. `cardId` Keep one footer each. Normal turn with group tails still being generated turn not shown.
- The card countdown is still in progress without displaying fouter; The expired boundary is re-reduced by the session time clock, and the user is not required to send another message. Expiration clock based on renderer `setTimeout`, the window freezes the page while it is hidden/shielded, and the timer stops is a platform limitation. There are three complementary windows here that awaken and are wired. `visibilitychange`(Recover visible) with windows `focus`, immediately compensates for returning to the window, does not rely on new messages or snapshot events, and cuts to a hidden state do not trigger: first, the group tail footer clock of the ConversationTimeline ()`liveNowMs`) to hold up the current time when the window is restored so that the expired card will appear immediately; Second, SessionPane compensates for triggering a one-time expired polymer link (card level). TPS (b) Sampling of completed state durability & shared access to complete-state data for viewing/sharing buttons; Third, the speed-out clock of the SesionPane--`activeHighspeedCard` \_Other Organiser `setTimeout` (a) During the suspension period, immediately clear the card (entry box acceleration visualization, model lock exit) if the true clock has expired upon awakening, and re-set the remaining period at the length of timer; The timer trigger is also determined on the basis of a real clock, due to the deviation of a one-way clock from a wall clock (or NTP (b) The early trigger and the re-alignment of the wall clock at the end of the remaining period shall not be suspended.regression constraint: countdown is read every second `Date.now()` Interval, awakening, self-rehabilitation, and if the cards don't compensate for a zombie card "Clockdown at 00:00, but enter a frame of acceleration that doesn't disappear," you can only wait for the next message. prepareTurn Help. All the portals of the polymer chain (healthy sampling, indicator sustainability, automatic sharing) claim/Protection, etc., duplicate compensation has no side effects.
- Footer uses weak partition lines that cut through the width of the content, and text files and buttons cover online bars; Background, border, text and length use all theme semantics token, with bright, dark and cell phones.
- Document used `text-ui-base`; Buttons Reset Tighten `Button` and external-link icon, do not copy a new sharing interactive.
- Share button continues to call the current Highspeed Card's share logic. Press when Renderer has finished metrics `cardId` Aggregation; The persistent completion metadata of all turn cards is also aggregated when the cold is restored. The end of the group cannot be read only. Lack of credible metrics or overall acceleration rate not greater `1.2x` displays the footer, but hides the button, which prohibits the construction of untrustworthy statistics.
- Footer only corrects the entire card's ansistant output slot, and the user input continues to maintain a normal message style.
- Accelerated output is all reuses of "thinking...", running tools, retry etc. in turn while it is still being generated `animated-gradient-text` The Gradual Respiratory Text is used in the same way. `icon/purple` Semantic colours; Normal turn with accelerated turn to keep the current colour.

### 9.4 Accelerated output saves time

Figma node:`6079:8738`.

- Every one Highspeed Show "worked" to the right of output `HighSpeed` tag; Normal output doesn't show.{duration} only allows the round output to be displayed after the end and end-state meta lasts, and is not allowed to be displayed in advance.
- Normal velocity baselines prohibit the use of fixed constants. Sending accelerated turn before requesting only Coding by light health method Plan `/model-performance-day` 7 Days of Data, Read `proMaxDecodeSpeed` Recent active positive and write this sample value Highspeed message meta; It's forbidden to... TPS Quota, activity, usage detail or 30 days of health data.
- The light-weight health method caches five minutes on the Service level by provider, team context and time zone, and consolidates the same key 's simultaneous request; Renderer no longer maintains the second one. TPS Cache. This reading is only allowed on the sending path best-effort Wait. `min(300ms, 1s Send remaining budget)`(See § 3 Rule 12): Overtime, not this round `regularTps`, the request is not cancelled without showing time saved, and the Service cache is available for the next direct hit.
- The card was valid by CLI \_Other Organiser `turnHeader` Cumulative `outputTokens`♪ Renderer only ♪ Turn Read the authoritative value and the actual length of work upon completion and do not show savings in advance. Call once after the card expires `/api/v1/highspeed/:card_id/healthy`Press `highspeedTps = completion_tokens / duration_seconds` (a) Obtaining an average high speed at the card level; If the last round is still being generated at the end of the expiration date, this sample is retained and will only be rechecked once after the end of the final round if the sample does not have a valid positive number or if the request fails.
- Every one of them. Turn Preference for saving time CLI Real time-consuming calculation of permanence:`modelSpeedup = highspeedTps / regularTps`,`savedDurationMs = max(0, round(toolDurationMs + otherDurationMs + modelDurationMs × modelSpeedup − (modelDurationMs + toolDurationMs + otherDurationMs)))`. The caliber meaning: Tools and other waits are not reduced by the speed of the model, but are expanded to the normal calibre at a multiplier rate between the model's reasoning areas. Yes. `modelDurationMs` and `toolDurationMs` At the same time, the caliber is valid;`otherDurationMs` Press on default `max(0, durationMs − modelDurationMs − toolDurationMs)` Producing.
- Mixed Turn Only by actual `highspeed` Model requests executed by provider are time-consuming and accessible `modelDurationMs` It's... Highspeed (a) Calculation of savings; Normal provider requests after the card has expired, ordinary models retry and their waiting must not be counted Highspeed Models are time-consuming. `durationMs` Still complete. Turn The actual duration of the work, the tools and others to be retained in their original calibre.
- 20/80 estimates:`highspeedShare = 0.2 + 0.8 / modelSpeedup`(Assumpting that 20% of the general caliber tools and 20% of the other waits and 80% of the model reasoning)`savedDurationMs = max(0, round(durationMs / highspeedShare − durationMs))`. The estimate is used only as a cover and is prohibited from relying on the new chain.
- Same card Turn Common card level `highspeedTps`.`regularTps`,`outputTokens`,`durationMs`,`modelDurationMs/toolDurationMs/otherDurationMs` It's time-consuming.`highspeedTps`,`savedDurationMs` As the same. Highspeed The option for meta to complete the permanence of the state; `savedDurationMs` It has to be written in the same batch calculation as the split fields, and the ban on splits has been durable but remains in the 20/80 estimation library.
- `outputTokens` It has to come from CLI Authority `turnHeader` List in Projection Turn Cumulative value: per main link `ModelComplete` Add this output usage to its Turn, subagent, sidecar and other Turn You can't mix in. Renderer is prohibited from observing instantaneously. `running` Status or subtraction session level tab Turn token; The same result must still be obtained when the update is merged and the mobile phone is restored to its final condition for the first time.
- Factual Fields`outputTokens`,`durationMs`, real time-consuming) by CLI `turnHeader` (a) Authority provision;`savedDurationMs` Renderer, the first to complete permanence, calculated once by the above caliber, `setHighspeedMetrics` Commands are written in transcript, CLI Endurance and release the same user-row dynamic event. Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` The presentation only consumes the same projection and does not independently recalculate; Only historical messages that lack persistent fields are estimated at the bottom of the aggregate.
- Up to one additional check after the last round has been completed when the card level healthy fails or returns zero values; Could not close temporary folder:%s TPS. Do not show time saved when no valid positive or historical message is missing a finished field and do not allow backset TPS.
- Status Line Use `icon/purple` Text with 32 per cent weak dividing lines; Stay on the left side for hours. `text-ui-base`, right save time with tag `text-ui-sm`. A narrow screen allows the status line to be replaced and does not allow for the loss of core information.

### 9.5 Shared slot priority with lead token marketing Banner

Only one active display slot** at the bottom of the lower left corner column** Highspeed Sharing card (global notification) `highspeed-share`) and "token" marketing Banner`resource_position === "banner"`Action `claim_pixcode_plan`Common.(a) At the same time, ** at the same point in time of impact is folded into the same position and token is given priority coverage above **; Only when token Banner disappears or is shut down will the same location be displayed. Highspeed Share card.

- Fixed priority to ** lead token Banner > Highspeed Sharing card**. Both visibilitys are still monopolized by the respective store own: marketing Banner `marketingTouchController`, Highspeed Sharecard Return `browserGlobalNoticeStore`. The slot is only a read-only projection rendering and does not copy the second status and does not add a new timer.
- Banner "visible" decides to reuse the marketing side's only word. `isMarketingBannerRenderable`(`banner && resource_position === "banner" && (image || bannerHero)`), pick up `pending` In the meantime, Banner is still alive. Highspeed Keep moving.
- Banner Disappear Path`closeBanner()` Empty / Service Retrieval / Pending Undelivered) `bannerVisible` I'm sorry. I'm sorry. Highspeed The shared card is restored to the same slot\*\* if it is still in the 24h Visibility window of § 6 and is not cooled by Dismiss.
- Leave period** does not suspend** Highspeed 24h time: it lasts much longer than Banner's survival, after Banner closes `getVisible()` Still filtering expired/cooled under § 6, without introducing competition; Due and refreshed § 6 with `GlobalNoticeSurface` Existing logic.

```text
marketingTouchController.banner visible? ─┐
                                       ├─▶ SidebarBottomActivity (read-only arbitration)
browserGlobalNoticeStore.highspeed visible?┘│
                                                 ├─ Banner is visible → Rendering collar token Banner (covered on top)
                                                 └─ Otherwise → Render Highspeed share card
                                                            (Unified slot = footer banner slot)
```

## 10. Not done for the current period

- Move particles, action to be confirmed by UI material, and additional interactions in addition to the final visual draft.
- Notification history list, unread number, batch read, Doka rotation, service-end common Inbox.
- Shares a history table or a session table field.

## The historical card statistics account is attributed to

New card records `ownerKey=v1:<SHA-256(PixCode user ID)>`, with the sustained and cold recovery of highspheed metadata; It does not contain JWT, session proxy, family or team information, and re-entry of the same subject is still available. Host health interface requires card attribution, missing/unmatched HTTP; Read the same identity/JWT fax request and review it after responding, and the results of the old session are not published. This key is screened for local affiliation only, and the service provider JWT is still subject to oversight.

The record of a conflict between the old own card and the membership of the card is no longer available and is maintainedTPS/Share. UI is only in position after matching the current owner, and the noll results release the present position and the opportunity is not consumed; Actual failure follows the original budget. The tablet prevents the old Promise from releasing a new seat, and the session change cleans up the incomplete search budget and rechecks, and it is not clear that TPS already exists.

New CLI Statement `highspeedCardOwner` Capacity; Host versus the old CLI.sendText/sendQueuedNow/editUserQueryOnly the addition of the ownerKey will be removed without blocking or accelerating the news. The new CLI retains its ownerKey, lasting, final statistical consolidation and rehabilitation; The old CLI saves an unowned card according to the old card rules.

```mermaid
flowchart LR
  D[Subject when drawing cards] --> H[Stable anonymous ownerKey]
  H --> M[Message metadata and cold recovery]
  M --> V{matches current primary identity}
  V -->|Yes| Q[placeholder and capture JWT request healthy]
  V -->|No or unknown| P[Keep existing statistics, do not request]
  Q --> C [Identity review after response]
  C -->|Valid| T[Save TPS]
  C -->|Session invalidation| R[Release this placeholder]
```
