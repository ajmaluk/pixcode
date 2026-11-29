# Highspeed Move To Provider Reconstructed model contract

> Status: In progress (2026-09-14) Highspeed Accelerator card single-wheeled reasoning route from decommissioned `turnRuntimeModel` Move To `modelSelection` + `modelExecution{selectionScope:"execution"}`, and requests for new to expedite `account` It's... `highspeed` Access mode. Association:[highspeed-card-spec.md](./highspeed-card-spec.md), `docs/working-memory/provider-refactor/steps/todo-142-start-offpeak-signing-exceptions.md`

## 1. Background and issues

Highspeed Earlier than Provider Reconstruct the ground. It works. `turnRuntimeModel`(`pixcodeModelRuntimeConfigSchema`"What model for the current round" and "What end point/certification to use" will be sent in a package to send and send:

```ts
// Retired contract: static facts and dynamic credentials mixed in one object
turnRuntimeModel: {
  revision: `highspeed-${cardId}`,
  model: { providerId: "highspeed", modelId: card.model },
  provider: {
    providerId: "highspeed",
    kind: "anthropic",
    baseURL: `${origin}/api/v1/highspeed/anthropic`, // static fact
    apiKey: { source: "inline", value: jwt }, // Dynamic credentials
    headers: { Authorization: `Bearer ${jwt}`, "X-Highspeed-Card-ID": cardId },
    models: [{ modelId: card.model }],
  },
}
```

Provider It's been deleted. `pixcodeModelRuntimeConfigSchema` / `pixcodeModelRefSchema` / `pixcodeModelProviderInputSchema` The whole family contract, replaced by the rule** static/dynamic separation**:

- Peer, API Form, model capacity, etc.** static fact** can only be derived from PixCode Built-in Provider Config;
- Only** dynamic assurance material for single execution** (in thousands of United States dollars)`apiKey` / `headers`) with sending down.

Meanwhile, the official version of the waiver for requesting a secure verification was reduced from the "endpoint path white list" to sharing Adapter, determined by Access Mode that Todo142 was explicitly prohibited from pressing Provider Exceptions to ID, model name, Key content or endpoint path. Highspeed The original endpoint path white list exemption was deleted with the reconstruction.

## 2. Migration decisions

Highspeed and Off-Peak Yes** The same category of issues**: single-cycle, non-sustainable, dynamic evidence, concealment Provider Share `pixcode.uthakkan.in` The Internet is a gateway and is exempt from the official version of the request for security clearance. Off-Peak The migration has been completed in the reconstruction, therefore Highspeed Direct re-use of the same mechanism and no new parallel pipelines.

| Watch it.                                              | Old Highspeed                          | After Migration (Alignment) Off-Peak)         |
| ------------------------------------------------------ | -------------------------------------- | --------------------------------------------- |
| End/API Form                                           | `turnRuntimeModel.provider.baseURL`    | Built-in Provider Config's `api.baseUrl`      |
| Model                                                  | `turnRuntimeModel.model`               | `modelSelection{providerId, modelId}`         |
| Evidence                                               | `provider.apiKey` + `provider.headers` | `modelExecution.requestAuth{apiKey, headers}` |
| Non-persistent syntax                                  | Install turn overlay, end of wheel     | `modelExecution.selectionScope = "execution"` |
| Immunity from security verification (official version) | Endpoint Path White List               | Press `access.mode` Decision                  |

`selectionScope: "execution"` The semantics are much stronger than the old overlay: it does not write the session permanent selection, so there is no time series for "installation/returning" and there is no need for cleaning, etc. Old. `applyTurnRuntimeModelForPrompt` / `host.applyTurnRuntimeModel` / `host.clearTurnRuntimeModel` We're going to retire together.

## Contractual changes

### 3.1 Add Access Mode

`pixcodeProviderAccountAccessSchema.mode` Increase `"highspeed"`:

```ts
mode: z.enum([
  "start-plan",
  "individual-coding-plan",
  "team-coding-plan",
  "off-peak",
  "highspeed",
]),
```

> Name boundary: Here `highspeed` Reference to ** Accelerator card** account type, with model name `GLM-5.1-Highspeed`(A normal fast model variant) and E2E It's in the trap. `e2e-glmhighspeed` It doesn't matter. It's only word for word.

### 3.2 Add Built-in Provider(static fact)

`config/provider/pixcode-builtin.json` It's... `providerConfigRules.providerRules` Press Off-Peak Add two hides to the same building Provider. Access's. `accountType` It's mandatory, and the acceleration card is the current account. Plan The extraction of entitlements, and therefore** must be divided according to account number Family** without moving in silence:

| providerId                       | accountType        | baseUrl                                                  |
| -------------------------------- | ------------------ | -------------------------------------------------------- |
| `account:pixcode-highspeed-card` | `zai`              | `https://pixcode.uthakkan.in/api/v1/highspeed/anthropic` |
| `account:pixcode-highspeed-card` | `account-provider` | Ibid.                                                    |

Both. `visibility: "hidden"`,`api.type: "anthropic-messages"`,`builtinModelIds` Coding with Family Plan Provider Consistency - Accelerator card echoes the model currently selected by the user (()`card.model` is the model submitted at the time of the request, the acceleration comes from a different endpoint instead of a different model.

** Site capability rules must be added simultaneously.** `modelConfigRules.providerSiteRules` Press `baseUrl` Match, the new end falls silently without rules. `modelRules`. The conservative default value. Accelerator End has to coding Plan Site(s)`api.z.ai` / `api.anthropic.com` / `pixcode-plan`) Item by item, thus adding two new rules:

| Match                                                 | Properties                                                              | Align with which station                                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `https://pixcode\.z\.ai/api/v1/highspeed/anthropic/?` | `inputFormat.supportsImage/supportsVideo = true`                        | The same `pixcode-plan`                                                                    |
| Ibid.+ `apiTypeMatch: anthropic-messages`             | `supportsMidConversationSystem = true`,`supportsNativeWebSearch = true` | The same `pixcode-plan`** Different from `off-peak`** (Todo140 closed only when searching) |

The reason is that the fact of capacity must be stable within the same conversation, not accelerate the shaking with the current round:

- `supportsMidConversationSystem` Decides whether the system block will remain in the dialogue segment. In the same transcript, the normal wheel is `true`, acceleration rounds to `false` It'll make the same history rewritten in two ways. All Zhipu Sites (inclusive) `off-peak`Both. `true`There is no ambiguity here.
- `supportsNativeWebSearch` Decision `shouldExposeWebSearch` Whether or not to expose WebSearch to the model(s)`apps/pixcode-cli/packages/core/src/runtime/methods/config.ts` It's the current round. Model\*\*). Remove `false` This will reduce the speed of the wheel to a tool set, which will translate "only change the speed" into "change the next tool set."
- `inputFormat` Decides whether or not the annexes will enter the current round. When a regular session wheel supports a picture and the acceleration wheel does not support, the already written photo input loses its validity in the moment you send it.

** Old behaviour before migration is different**:`buildHighspeedTurnRuntimeModel` I'll spell it myself. `baseURL`There was no site in the configuration, so the acceleration wheel got it. `modelRules` Default (%2)MCS, search, full picture `false`). It's not a design conclusion, it's just a side effect of no site rule. If the backend confirms that the acceleration end is not known, just change this attribute. `false`, without prejudice to the rest of the migration.

** The test environment release package must be synchronized.** Production documents `config/provider/pixcode-builtin.json` This post is part of our special coverage Global Voices 2011. `config/provider/pixcode-builtin.test.json` By `pnpm provider:config:sync-test` Mechanical derivative (M)`PIXCODE_ENV` Select which one to actually load. Scripts are rewrited by white endlist `account` It's... `baseUrl` and copy the site rules, so that the additional acceleration endpoint must register the test twin endpoint at the same time, otherwise `pnpm provider:config:check-test` Just throw it. `Unknown account Provider endpoint` I can't get the accelerator in the test environment. Provider:

| Location                                                                                    | Contents                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/sync-test-builtin-provider-config.mjs` It's... `accountEndpoints`                  | `https://pixcode.uthakkan.in/api/v1/highspeed/anthropic` → `https://pixcode.uthakkan.in/api/v1/highspeed/anthropic`                                                                                                                                                    |
| `scripts/test/sync-test-builtin-provider-config.test.mjs` It's... `pairs` Quantified claims | The test independently maintains an end-point list and the white list used to verify scripts has not been altered; Add an internal account number Provider Back `providerRules` Number to be updated with the number of copies of derivative site rules (current 10/9) |

### 3.3 Single-wheel execution material

`HighspeedPrepareTurnResult` It's... `accelerated` Branch does not return anymore `turnRuntimeModel`, replace the text with the following:

```ts
| {
    kind: "accelerated";
    card: HighspeedCardSnapshot;
    nextDrawAt: number;
    /** Mock only retains the acceleration business semantics; omitting this field will continue to use the session normal inference route. */
    execution?: {
      modelSelection: ModelSelection;
      requestAuth: { apiKey: string; headers: Record<string, string> };
    };
  }
```

Sends as already agreed fields, without adding protocol fields:

```ts
sendText({
  modelSelection: execution.modelSelection,
  modelExecution: {
    selectionScope: "execution",
    requestAuth: execution.requestAuth,
  },
  highspeedMeta, //The card snapshot still enters message.data with the input facts, without credentials
});
```

`highspeedMeta` (a) The semantics are unchanged: it is ** a card snapshot for projection** and is sustainable without proof and header; It's just evidence. `modelExecution.requestAuth` Inside, just idle. `startNow` Accept, not normal. `CommandInbox`As a result, the Queue remains the same - in line with the old rule that the Queue only perpetuates non-supported card metadata.

### 3.4 Exemption from security verification

Official version of the request for security verification `access.mode` Award of immunity:`highspeed` and `start-plan`,`off-peak` This is also an unverified account pattern. Do not restore endpoint path white list - Todo142 forbids an exception based on endpoint path. Realization exists only in the official version and is not carried out here.

### 3.5 Declaration single-wheel return:`modelExecution.selectionFallback`

** This is the new field of the current migration contract**`packages/shared/src/model-execution.ts`). (a) Old realization by overlaying the interface to remove the remaining requests after the card has expired to the original model;`selectionScope: "execution"` I've never changed it. Session There is no "restoration" of this step, and it is up to the initiator** to state what miscalculation ** "this round of execution certificates lapsed":

```ts
selectionFallback: {
  providerId: string,
  // Match in declaration order, the first hit rule determines the reason for return; providerErrorCode defaults to any failure of the provider
  rules: Array<{
    reason: "highspeed_card_expired" | "highspeed_request_failed",
    providerErrorCode?: string,
  }>,
  //Return target: the initiator's submission selection when drawing cards (original session model + gear); the Session candidate before acceptance is also retained.
  target?: ModelSelection,
}
```

Accelerator card statement `[{ reason: "highspeed_card_expired", providerErrorCode: "3402" }, { reason: "highspeed_request_failed" }]`: The card expired with a reason-specific reminder, and any other failure (acknowledge, limit flow, 5x, network, time out, flow interrupted) is similarly returned.

Returning target is frozen by the common option of sending the entry from the user message of this article `selectionFallback.target` And it's visible; Core copy normal before accepting this input Session A second candidate when the stated target is missing or irreconcilable. This is an exclusive retreat photo of the accelerator card. New input can be updated Session, error processing cannot read again Session We're going to have to change the target of the old acceleration wheel. Return the request and no longer carry the execution. `requestDependencies`, i.e., by taking the user's own conventional rights.

CLI Side only for pure matching (`turn-execution-fallback.ts`by `turn-model-step.ts` Called by: Current round of evaluation security `providerId` If you have hit the declared value, and the cause of the failure is not pointed to another provider, the first hit is returned once in the order in which it is required. ** Not using prefix, model or misfiled code**, which is the same discipline as Todo142. The reason for returning is given by the rules of the hit, CLI Do not interpret the wrong code.

Returning the target to take the declaration first. `target` It's fixed before re-entry. Session Selection. Allow user messages to bind normal submissions to Session Accelerator endpoint not entered Session; Follow-up information cannot change the current fixed candidate for the accelerated round. The old session selection at the time of cold recovery may not have been tied yet, so the sponsor must use the submission option at the time of the draw card. `target` Issued with statement. Return the request and no longer carry the execution. `requestDependencies`, i.e., by taking the user's own conventional rights.

Borders must remain:

- ** Reverted only once**: clean-up when returned `state.selectionFallback`; If the normal model fails again, the whole round fails by a real error.
- ** There's nowhere to retreat that must fail**: `target` Permanent Representative `modelSelection` When both are missing or incomprehensible, this round fails by real error.♪ Old realization ♪ `if (fallbackModel)` Hen-jin, bury this branch in another error; Now try to model in the order of the candidacy, and the candidate cannot be deciphered (do not exist in Registry) only skips uninterrupted, and all fails when recorded `model.execution_selection.fallback_unavailable` It's... `warn` And back to the original error.
- **Regression constraints (2026-10-09 log)**: Return target used to rely only on runtime session permanent choice. Recovering the cold after restarting the desktop Provider Registry ready after 600ms is finished at which pointer account still `entitled:false`Unpublished model, Protracted selection verification `provider-not-found` and does not bind; The next two rounds were all accelerated, runtime never had a permanent option, downgraded silently at 3402, and the whole round failed.`target` This time series is no longer relied upon after the sponsor ' s declaration.
- ** Failure not to downgrade**: users cancel any rule that does not match the context overwindow; Superwindows continue to be handed over. Endurance of events, projection, nothing. provider/network The local runtime failure of attribution must not be miscalculated by the bottom rule as an accelerated request failure.
- **stream return**: failed sequence Plan Could not close temporary folder:%s If the failure returns the statement but none of the returned targets can be deciphered, the failure must be based directly on a true error and cannot continue to be done on the acceleration model. If returned after recover, the flow interruption will be re-tested on the acceleration model until the budget is exhausted.`TurnExecutionModelFallback` We have to get rid of it when we get to the projection. text/reasoning Flow Mark as `interrupted`and will not be finalized `inputStreaming` Toolline Mark as `cancelled`; The following output of the original model must open a new line, cannot be adhesive to the acceleration output or mislabel the waste output as complete.
- ** Execute handle 0 retries**: strip `selectionFallback` and Sesection points to the execution domain model handle of the declaration program binding `ModelRetryBudget.SingleAttempt`(`createTurnModel(..., { retryBudget })`), the appropriate layer to request `maxAttempts` Concentrating to 1; Follow the log handle after returning taskType Default budget.

### 3.6 The agreement verifies:`modelExecution` You can't stand it.

`modelExecution` It's only about "how to fight," and "who to hit."After separation, you have to make sure that there are no "substantiated but unselected" requests on the protocol level, otherwise the execution period will be accompanied by an accelerator card to default on a session. Provider. `packages/shared/src/pixcode-protocol-v4/command.ts` One for each of the three orders. superRefine:

| Command         | Before moving | After Migration                                   |
| --------------- | ------------- | ------------------------------------------------- |
| `sendText`      | Existing      | Hold                                              |
| `editUserQuery` | None          | ** New** `modelExecution requires modelSelection` |
| `sendQueuedNow` | None          | ** New** Idem                                     |

`editUserQuery` / `sendQueuedNow` Yes. Highspeed Only two can re-launch the entrance to the acceleration wheel, and they'll depend on it before it moves. `turnRuntimeModel` The self-contained model is therefore not subject to validation.

### 3.7 Access Analysis: Accelerator cards are not a stand-alone package

`off-peak` and `highspeed` Not a stand-alone package, but a "connected individual/team coding" Plan Implementation portal: Requesting synopsis from ticket and accelerator JWT, does not have a calibrated package of Key itself. `accountProviderConnectionResolver.ts` Putting three places inside `mode === "off-peak"` Literally. Scratch. `isCodingPlanDerivedMode(mode)`, which covers two derived patterns:

1. Coding Plan The pool of candidates for verification of avilbility (the derivative mode is not part of the package);
2. avilability projector (associated) Provider Availability follows the current Coding Plan (c) Selection;
3. `resolveCurrentAccountAccess`: The derivative mode only requires the current selection to be individual/team Coding Plan No, you don't. `selection.kind === mode` Directly compared.

That's why the speed card. Provider ..the static `access.mode = "highspeed"` It'll be deciphered to the user** current** individual/team Coding Plan The fact of the interview does not freeze the old interest when the account numbers are switched.

### 3.8 Time-saving statistics:`CodingPlanRegularTpsRequest.accountAccess`

`packages/shared/src/usage-stats.ts` It's... `CodingPlanRegularTpsRequest` From `organizationId` / `projectId` \_Other Organiser `accountAccess`:

```ts
accountAccess: PixCodeProviderAccountAccess | PixCodeAccountAccess;
```

Bug Reason: Previously the request was only accompanied org/project, the request period is based on the host using the provider account. Provider Reconstructing Plan Delegation of authority `accountAccess` Parsing (Team scope is included), when missing `resolveAuthorization` I'm sure I'll be back. `null`"Save the time" will remain silent. Cache key is then changed to the whole access object instead of anymore org/project The binary group.

### 3.9 Event load:`TurnExecutionModelFallbackPayload` Field renaming

`ModelRef` The two fields of the returned event were synchronized with the deletion with the re-construction.`contracts/src/events/session.events.ts`):

| Before moving            | After Migration                      |
| ------------------------ | ------------------------------------ |
| `fromModelRef: ModelRef` | `fromModelSelection: ModelSelection` |
| `toModelRef: ModelRef`   | `toModelSelection: ModelSelection`   |

This is** a change in shape of the Protracted Event Load**, but the event is Highspeed Unique and only when the card expires, there is no cross-version compatibility: the highspeed branch before the migration was never published.

### 3.10 Renderer Sending Path

`packages/ui/src/v4/SessionPane.tsx` It's... `dispatchCommand` 6 Parameters `telemetrySeed` Insert 7th place after `highspeedCard`Stagging's old 7th place. `onEnvelopeCreated` Extends to bit 8. All call points have been checked and no back call is sent to the card snapshot site.

A draft session can not be restarted `createSession.firstInput`: The draw card has to be real `sessionId` (used for in-flight Draw belongings and card reuses) `createSession` + Independence `sendText`. ** Cost: One more round trip without an attachment.** This is to share a session identity between the draw card and the sending, avoid firstInput There is a hang-up on the path of the "Card has been extracted but the session id is unknown".

## 4. Time series (after migration)

```text
Renderer                       Highspeed service            CLI admission            Adapter
   | prepare(task, model)              |                          |                     |
   |---------------------------------->| draw / reuse card        |                     |
   |                                   |                          |                     |
   |<-- accelerated{card, execution} --|                          |                     |
   |                                                              |                     |
   | sendText{modelSelection, modelExecution{execution, auth},     |                     |
   |          highspeedMeta}                                       |                     |
   |-------------------------------------------------------------->|                     |
   |                                          selectionScope=execution                   |
   | => Do not write session permanent selection |
   | => No need to install/restore overlay |
   |                                                              |                     |
   |                                          resolve provider by providerId             |
   |                                          (Built-in Config: baseUrl/api/models)      |
   |                                                              |-------------------->|
   |                                                              |  access.mode=highspeed
   | | => No official version security verification required
   | | => Send request directly with requestAuth
```

## 5. No change in semantics

The following established rules are not affected by this migration and must be maintained:

- Automation Wheel of dispatch (merger present) `automationId`) do not participate in the draw card; Even if you have received the execution material wrongly, CLI We must also ignore and continue to hide. Automation Writing tool.
- 1 second fallback,`next_draw_at` Cooling authority, single. in-flight It's a regular delivery by Draw, a foreign card.
- It's stuck. Turn Expired (over)`HTTP 400 / provider_code=3402`) preserves the context, and the remaining model requests to cut back to the original session model before sending, and only hints once. The original model still needs to be analyzed from the current active workspace model datalog.
- Run state as Core `activeTurn` For the final facts; Carry the execution material without change `queue` Access semantics.
- Mock, it's still only coming back. `accelerated` Operational status, not applicable `execution`Message stream continues to pass session normal provider/model An interface with the original reasoning.

## 6. Known legacy deviations

The following two were found during the migration, but** are part of the status of its own established debt** and are not repaired within the context of the migration, and are recorded here to avoid subsequent mistaking as migration:

### 6.1 `v4-native-boundary` The no-bridge ban is red.

`v4-native-boundary.test.ts` The assertion. `pixcode-protocol-v4/` No further documents are allowed `pixcode-protocol/`. Staging already has three violations of its own.`session-flow.ts`,`goal-compact.ts`, `prompt-turn.ts`). This migration has allowed `fork-edit-retry.ts` and `queue.ts` From `../../../pixcode-protocol/model-execution.js` Remove `createModelExecutionContext`, add 2 rows to the list of violations.

Select to maintain the same Import writing method as statusing`session-flow.ts` It takes the same symbol, the same path) and does not create a single shim for the acceleration path; It's the right thing to do. `model-execution.ts` Move into the v4 tree and fix 5 at once, which belongs to the closing M4 of the status.

### 6.2 CLI Test file does not participate typecheck

`apps/pixcode-cli/packages/bootstrap/tsconfig.json` It's... `include` Just... `src/**/*`, test file not entered `tsc --noEmit`. The consequences have actually occurred:`transcript-hydration.test.ts` Lee. Highspeed The package's here. Provider Reconstruct to use deleted `providerID` / `modelID` Keyname, all senoration silently becomes `undefined`, the assertion that the "accelerator wheel does not participate in the normal model to switch the baseline" is passed over long periods\*\* (0 marker against 0 marker). The keyname is changed before the test actually takes effect.

## Validation

- `pnpm typecheck`,`pnpm lint`
- shared:`pixcodeProtocolV4Command.test.ts`
- services:`highspeedCardService.test.ts`
- provider-node:`builtin-provider-build.test.ts`(includes) `sync-test` Contract: Production documents are consistent with derivative test release packages)
- ui:`highspeed/highspeedSend.test.ts`
- CLI bootstrap:`v4-native-commands.test.ts`,`v4-native-queue.test.ts`, `v4-native-fork-edit-retry.test.ts`,`automation-port.test.ts`, `transcript-hydration.test.ts`,`session-persistence.test.ts`
- e2e:`conversation-session-highspeed-card.test.ts`
