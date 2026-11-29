# Subagent Blocing Interaction Delegate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. The current flaw is occurring on the subagent blocing input path, do not rely on it until repaired subagent-driven Execut to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When the semantics of subagent blocing integration delegate: child runtime produces general permission requests, AskUserQuestion, ExitPlanMode application, etc. parent-visible Inteaction Channel to display and return the package, keep it in the Payload child/subagent Attribution information, avoid subagent Bash/AskUserQuestion/ExitPlanMode Wait till the user enters a path without a bullet window card.

**Architecture:** Yes. PixCode Create layer adds profiler delegate, sidehands `PermissionBrokerPort` Interruptive requests to the outside world `sessionId` Renumber as parent session id, with `origin.kind="subagent"` Metadata. Bootstrap Press toolName Continue diversion. `interaction/requestPermission` or `interaction/requestUserInput`, service/task/UI Keep pressing parent task/session (a) Roadlines for sending missions and evictation; The user package returns child tool execuator along the existing protocol list. General powers request and PixCode Discovered elegation channel united to this proxy link with `origin` Metadata indicate which subagent is requested.

**Tech Stack:** TypeScript, Zod schema, PixCode Protocol, core AgentRuntime, services task projection, React UI permission/elicitation surface, Vitest, WDIO manual-review E2E, pnpm.

## Global Constraints

- (a) Write/update the document first, then achieve the code; This document is a plan for the implementation of this change, and should the semantics of the product change, it needs to be updated simultaneously or a new spec is added.
- Doing this time only blocing input delegate, no teammate/swarm/worktree isolation/TaskOutput/TaskStop/Full SDK control protocol.
- ♪ Routing education with palm ♪ session/task; I'll put it on the table. `origin` metadata, do not allow UI to subscribe directly to child session.
- Child runtime internal events, model-io, event store still uses child session id, and cannot replace child session for UI bullet windows with parent session.
- `toolCallId` Default retention of child tool call id; parent `Agent` Tool call id `origin.parentToolCallId`, avoid damaging the tool result back.
- However, it is not possible to find a solution to this problem. Delegate, proxy only. ask/user-input Route, do not replace the child permissions with the parent permissions.
- Disktop continuous with webremote replayable border unchanged: profile sending and election sending project snapshot/event, mobile `/remote` Still restore the parent task status through replayable.
- Modify `packages/shared/src/pixcode-protocol/index.ts` , which must be strictly schema and maintain compatibility with the old call.
- Modify `packages/ui` You must read the root directory first. `DESIGN.md`; UI log must be used `packages/ui/src/logger.ts` It's not direct. `console.log`.
- service/runtime Log follows the project log rule: request/resolution Low frequency life cycle events available `info`, article by article stream/tool Delta only `debug`.
- Fixes the bug in the code for the reason that the comment is in Chinese, which explains why the child blocing input is to be represented to the parent session.
- Eventually, it has to be implemented. `pnpm typecheck`,`pnpm lint` and implemented before submission `git diff --check`.

---

## Current reality snapshot

- Accident document: `ZCT-2073779059361222656`, user feedback subagent executes the Bash in " confirm before change " mode.
- Symptoms: Bash tool call, mission flow into ask, but the number of pending missions in parent task is 0, UI does not have a bullet window; User stop after parent `Agent` Tool to cancel the failure.
- Currently core has a similar design template: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts` Lee. `createSubagentProviderRuntimeHeadersPort()` The public of the provider runtime headers `sessionId` Change to parent session id, and keep the child runtime internal books.
- Current service sending key: `packages/services/src/pixcode-agent/pixcodeAgentService.ts` Use it. `workspace + sessionId + requestId` Recording the respective pending permission and pending user input; Therefore, as long as the blocing request is replaced by the parent session id, the existing restond path can continue.
- Current process: `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts` Convert mission request to `PixCodePermissionRequest` ♪ Stream event, turn ♪ `raw` Keep as original request.
- AsskUserQuestion and ExitPlanMode application not normal mission popup: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/interaction-broker.ts` I'll take them. special-case Present. `interaction/requestUserInput`, service projection `elicitation_request`. They will also be stuck in the subagent child session and must be represented with the normal mission to the parent task.
- And now, it's a barrier to interaction. `createSubagentProviderRuntimeHeadersPort()` Has done parent session wrapper. The plan includes it only in the regression certification and does not redesign the link.

---

## Targeted behaviour

1. start `Agent`♪ I'm in the middle ♪ Bash/Edit/Write/WebFetch . When tools need permission, UI displays permission popup on the parent desk.
2. In the middle of child runtime `AskUserQuestion` or `ExitPlanMode` When user input/schedule confirmation is required, the UI displays the emission dialog on the parent desk instead of waiting inside the child session.
3. This post is part of our special coverage Global Voices 2011. approve/deny/modify Can we just get back to the original national mission? I don't know what you're talking about. accept/decline/cancel Resolve original child user-input promise.
4. I'm going to give you a handout, and a handout. snapshot/replay Restart to press the plain task, and web remote still see unprocessed subagent blocking requests.
5. Provider runtime headers (including official version of security check) continue to pass the existing request parent-routed wrapper displays, not as a result of the current round of changes.
6. Child session. model-io, antefact path is not contaminated to the parent session.
7. Press when multiple subagents or multiple child making request while pending `requestId` Handled independently, without covering each other.
8. parent stop/cancel When, child pending permission/elicitation Can be abort, no more infinite await.

## Non-target

- Do not add a separate stdio permission controlwire protocol; Keep using the existing ones. `interaction/requestPermission` / `interaction/requestUserInput` Agreement request.
- Do not add direct subscriptions to the child session UI Tab, child taskrow or UI to the child session.
- No change. `AskUserQuestion`,`ExitPlanMode` (b) Interoperative semantics of products; This round changes only the attributions of the parent rooting and origin that occurred in the subagent.
- Do not change the permanent format or permission decision algorithm for permission ruleet, project application.
- Do not introduce a valid mission outbox; It's still working on the protocol requeasure and service pending Map.
- No fixation of neighbouring problems such as background idle wake, SendMesseage, subagent output food.

---

## Phase 0: Pre-check and boundary confirmation

**Files:**

- Read: `docs/superpowers/plans/2026-07-06-subagent-permission-delegation.md`
- Read: Audit documents for historical differences (deleted)
- Read: `docs/cli-background-subagent-wake-plan.md`
- Read: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Read: `apps/pixcode-cli/packages/core/src/tool/executor/permission-flow.ts`
- Read: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/interaction-broker.ts`
- Read: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- Read: `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`
- Read: `packages/shared/src/pixcode-protocol/index.ts`

**Checklist:**

- [ ] Confirm that worktree is clean or only has unconnected user changes: `git status --short`.
- [ ] Reread `createSubagentProviderRuntimeHeadersPort()`, use it as a comment and route reference for blicking input delegate.
- [ ] Confirmed. `resolveToolPermission()` Normal Tool permission `deps.permissionBroker.requestPermission(...)`.
- [ ] Confirmed. `createProtocolInteractionBroker()` Yes, I will. `AskUserQuestion` Diversion to `requestUserInput()`Take it. `ExitPlanMode` Diversion to `requestExitPlanModeApproval()`♪ The usual tools go ♪ `requestPermission()`.
- [ ] Confirmed. `requestPermission()`,`requestUserInput()`,`requestExitPlanModeApproval()` There's no current transmission. `origin`.
- [ ] Confirmed. `pixcodeAgentService` It's... `pendingPermissions` Key with request params `sessionId`.
- [ ] Confirmed. `pixcodeAgentService` It's... `pendingUserInputs` Key also uses the list params `sessionId`.
- [ ] Confirmed. `pixcodeTaskServiceAdapter.respondPermission()` and `respondElicitation()` It's for ant service. `sessionId` Yes, parent. `taskId`.
- [ ] Do not change any code until the file plan for Phase 1 is clearly written.

**The acceptance criteria:**

- [ ] It's not like you're in the middle of a relationship, but it's not like you're in the middle of a relationship, and you're in the middle of something. desktop/service/UI pending permission/elicitation Press only parent task/session Routes, which cause the user not to see and not to respond.
- [ ] The design can be described in one sentence: Child session is maintained in the Child internal books, the interactive request is blocked through the parent session route and carried with the child origin.

---

## Phase 1: protocol and type extension

**Goal:** Yes. contracts/shared protocol/task Add optional to stread type `origin` fields, indicating subagent sources; All old permission/user-input Request does not pass the field and the behaviour remains completely unchanged.

**Files:**

- Modify: `apps/pixcode-cli/packages/contracts/src/interfaces/permission.port.ts`
- Modify: `packages/shared/src/pixcode-protocol/index.ts`
- Modify: `packages/shared/src/pixcode-task-types.ts`
- Test: schema/type Existing tests; Add a new shayed schema test if necessary

**Interfaces:**

- Produces: `InteractionRequestOrigin`
- Produces: `PixCodeInteractionRequestOrigin`
- Produces: `origin?: ...` on protocol permission request params, protocol user-input request params, permission requested event payload, pending permission snapshot, task stream permission request, task stream elicitation request

### Checklist

- [ ] Yes. `apps/pixcode-cli/packages/contracts/src/interfaces/permission.port.ts` Adds the origin type.

Suggested code shape:

```ts
export interface SubagentInteractionRequestOrigin {
  kind: "subagent";
  parentSessionId: SessionId;
  childSessionId: SessionId;
  agentId?: string;
  agentType?: string;
  description?: string;
  parentToolCallId?: ToolCallId | string;
  parentTurnId?: TurnId;
  childTurnId?: TurnId;
}

export type InteractionRequestOrigin = SubagentInteractionRequestOrigin;
```

- [ ] Here. `PermissionBrokerRequest` Adds optional fields.

```ts
export interface PermissionBrokerRequest {
  requestId: string;
  sessionId: SessionId;
  turnId?: TurnId;
  traceId: TraceId;
  toolCallId: ToolCallId;
  toolName: string;
  input: unknown;
  mode: CollaborationMode;
  ruleId: string;
  reason: string;
  riskLevel: RiskLevel;
  sideEffectScope?: ModelToolSideEffectScope;
  requestedAt: Date;
  origin?: InteractionRequestOrigin;
}
```

- [ ] Yes. `packages/shared/src/pixcode-protocol/index.ts` Increase `pixcodeInteractionRequestOriginSchema`.

Recommendation schema:

```ts
export const pixcodeInteractionRequestOriginSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("subagent"),
      parentSessionId: nonEmptyString,
      childSessionId: nonEmptyString,
      agentId: nonEmptyString.optional(),
      agentType: nonEmptyString.optional(),
      description: z.string().optional(),
      parentToolCallId: nonEmptyString.optional(),
      parentTurnId: nonEmptyString.optional(),
      childTurnId: nonEmptyString.optional(),
    })
    .strict(),
]);
export type PixCodeInteractionRequestOrigin = z.infer<typeof pixcodeInteractionRequestOriginSchema>;
```

- [ ] Add to the following schema `origin: pixcodeInteractionRequestOriginSchema.optional()`:
  - `pixcodePendingPermissionSchema`
  - `pixcodePermissionRequestedEventPayloadSchema`
  - `pixcodePermissionRequestParamsSchema`
  - `pixcodeUserInputRequestParamsSchema`

- [ ] Yes. `packages/shared/src/pixcode-task-types.ts` From `pixcode-protocol/index.js` import `PixCodeInteractionRequestOrigin`, and give `PixCodePermissionRequest` and `PixCodeElicitationRequest` Add:

```ts
origin?: PixCodeInteractionRequestOrigin;
```

- [ ] Check all structures `PixCodePermissionRequest` the old path does not need to be filled with forced origin.
- [ ] Check all structures `PixCodeElicitationRequest` the old path does not need to be filled with forced origin.
- [ ] Runs the type check fast subset.

Commands:

```bash
pnpm exec tsc -b packages/shared
pnpm --dir apps/pixcode-cli exec tsc -b packages/contracts
```

Expected:

```text
No TypeScript error
```

**Risk Point:**

- `z.discriminatedUnion` Only one member is available; If the current zod version or lint is not accepted, replace with `z.object(...).strict()` And it's called a single subagent origin scheme.
- Don't put that on me. `origin` It'll destroy all ordinary people. permission/user-input request.

---

## Phase 2: Core subagent blocking interaction delegate

**Goal:** Child runtime still uses child session as an event and tool to execute `PermissionBrokerPort` Regular missions, AsskUserQuestion, ExitPlanMode application are launched at the parent mission broker parent-routed I'm going to take a couple of things, and I'm going to take a little bit of a child origin.

**Files:**

- Create: `apps/pixcode-cli/packages/core/src/runtime/helpers/subagent-interaction-broker.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Test: `apps/pixcode-cli/packages/core/tests/subagent-interaction-broker.test.ts`
- Optional Test: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

**Interfaces:**

- Consumes: `PermissionBrokerPort`, `PermissionBrokerRequest`, `PermissionBrokerRequestOptions`
- Produces: `createSubagentInteractionBroker(parentBroker, context): PermissionBrokerPort`

### Checklist

- [ ] Add a new task first: `apps/pixcode-cli/packages/core/tests/subagent-interaction-broker.test.ts`.

The test should cover:

```ts
it("routes child permission requests through the parent session with subagent origin", async () => {
  const parentSessionId = createSessionId("parent");
  const childSessionId = createSessionId("subagent_agent_test");
  const seen: PermissionBrokerRequest[] = [];
  const parentBroker: PermissionBrokerPort = {
    async requestPermission(request) {
      seen.push(request);
      return { decision: "allow", reason: "approved" };
    },
  };

  const broker = createSubagentInteractionBroker(parentBroker, {
    agentId: "agent_test",
    agentType: "general-purpose",
    childSessionId,
    description: "Run command",
    parentSessionId,
    parentToolCallId: "call_parent_agent",
    parentTurnId: createTurnId("parent"),
  });

  const result = await broker.requestPermission({
    input: { command: "date" },
    mode: "build",
    reason: "Bash requires approval",
    requestId: "perm_child",
    requestedAt: new Date("2026-07-06T00:00:00.000Z"),
    riskLevel: "medium",
    ruleId: "mode.build.sideEffect",
    sessionId: childSessionId,
    toolCallId: createToolCallId("child_bash"),
    toolName: "Bash",
    traceId: createTraceId("trace"),
    turnId: createTurnId("child"),
  });

  expect(result).toMatchObject({ decision: "allow" });
  expect(seen).toHaveLength(1);
  expect(seen[0]).toMatchObject({
    requestId: "perm_child",
    sessionId: parentSessionId,
    toolCallId: "child_bash",
    toolName: "Bash",
    origin: {
      kind: "subagent",
      parentSessionId,
      childSessionId,
      agentId: "agent_test",
      agentType: "general-purpose",
      parentToolCallId: "call_parent_agent",
    },
  });
});
```

Adjust to the current test utils when achieved `createTraceId` Such helper; Do not introduce production dependence changes for testing purposes.

- [ ] Add the second flying test: `AskUserQuestion` request must also be rewrited to parent session, but retain `toolName: "AskUserQuestion"` And child `toolCallId`.
- [ ] Add a third flying test: `ExitPlanMode` ReQuest must also be rewritten to the parent session, and `origin.childTurnId` From Child request `turnId`.
- [ ] Achieved `createSubagentInteractionBroker()`.

Suggested code shape:

```ts
import type {
  PermissionBrokerPort,
  PermissionBrokerRequest,
  PermissionBrokerRequestOptions,
  PermissionBrokerResult,
  SessionId,
  ToolCallId,
  TurnId,
} from "../deps.js";

interface SubagentInteractionBrokerContext {
  agentId: string;
  agentType: string;
  childSessionId: SessionId;
  description?: string;
  parentSessionId: SessionId;
  parentToolCallId?: ToolCallId | string;
  parentTurnId?: TurnId;
}

export function createSubagentInteractionBroker(
  parentBroker: PermissionBrokerPort | undefined,
  context: SubagentInteractionBrokerContext,
): PermissionBrokerPort | undefined {
  if (!parentBroker) return undefined;

  return {
    requestPermission(
      request: PermissionBrokerRequest,
      options?: PermissionBrokerRequestOptions,
    ): Promise<PermissionBrokerResult> {
      // Reason for repair: subagent events and model-io use child session, but desktop/remote control blocking interaction only subscribes
      // parent task. External permission / AskUserQuestion / ExitPlanMode requests must be proxied to parent
      // session, otherwise the user cannot see the pop-up window, and the child will always await.
      return parentBroker.requestPermission(
        {
          ...request,
          sessionId: context.parentSessionId,
          origin: {
            kind: "subagent",
            parentSessionId: context.parentSessionId,
            childSessionId: context.childSessionId,
            agentId: context.agentId,
            agentType: context.agentType,
            description: context.description,
            parentToolCallId: context.parentToolCallId,
            parentTurnId: context.parentTurnId,
            childTurnId: request.turnId,
          },
        },
        options,
      );
    },
  };
}
```

- [ ] Yes. `subagent.ts` Medium `createSubagentInteractionBroker`.
- [ ] \_Other Organiser `AgentRuntime` The permission broker in deps from:

```ts
permissionBroker:
  childMode === "yolo" ? createDenyPermissionBroker() : this.permissionBroker,
```

was replaced by:

```ts
permissionBroker:
  childMode === "yolo"
    ? createDenyPermissionBroker()
    : createSubagentInteractionBroker(this.permissionBroker, {
        agentId: request.agentId,
        agentType: request.agentType,
        childSessionId: request.sessionId,
        description: request.description,
        parentSessionId: this.sessionId,
        parentToolCallId: traceStringAttribute(request.traceContext, "parentToolCallId"),
        parentTurnId: request.traceContext.turnId,
      }),
```

- [ ] Confirm Explore `permissionService` It's still a read-only configuration. general-purpose/custom Still inherits the parent mission service.
- [ ] Confirmed. `childMode === "yolo"` Still in use `createDenyPermissionBroker()` Don't pop the window.
- [ ] Confirm the wrapper for all `PermissionBrokerPort.requestPermission()` (a) Call for uniform effect; Bootstream Follow-up Press `toolName` The decision to enter the mission popup is also an election dialog.
- [ ] Run for focused core test.

Commands:

```bash
pnpm --filter @pixcode/core exec vitest run tests/subagent-interaction-broker.test.ts
pnpm --dir apps/pixcode-cli exec vitest run packages/core/tests/subagent-tool-events.test.ts
```

Expected:

```text
PASS packages/core/tests/subagent-interaction-broker.test.ts
PASS packages/core/tests/subagent-tool-events.test.ts
```

**Risk Point:**

- `request.toolCallId` Do not change to parent `Agent` tool call id.
- Don't put the child runtime. `sessionId` Construct to parent session id.
- If... `request.agentId` It's not mandatory on the type. We'll catch up. `SubagentRuntimeRequest`/runner life cycle, guarantee delegate contact to get lifecycle ant id.

---

## Case 3: Protocol broker fax origin

**Goal:** core generated `origin` It's a way to get through the bootstrap protocol broker to service; Normal permission to go. `interaction/requestPermission`, AskUserQuestion/ExitPlanMode Come on. `interaction/requestUserInput` All three paths are reserved. parent-routed The session and the child origin.

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/interaction-broker.ts`
- Test: existing bootstrap protocol tests; Add as necessary `apps/pixcode-cli/packages/bootstrap/tests/interaction-broker.test.ts`

### Checklist

- [ ] Here. `requestPermission()` It's... `context.requestClient(...)` Params Add `origin: request.origin`.

Target Snippets:

```ts
const response = await context.requestClient(
  pixcodeProtocolMethods.interactionRequestPermission,
  {
    input: request.input,
    origin: request.origin,
    reason: request.reason,
    requestId: request.requestId,
    riskLevel: request.riskLevel,
    sessionId: request.sessionId,
    options: buildProtocolPermissionOptions(request),
    toolCallId: request.toolCallId,
    toolName: request.toolName,
    turnId: request.turnId,
  },
  pixcodePermissionResponseSchema,
  withInteractionRequestRecovery(options),
);
```

- [ ] Here. `requestUserInput()` It's... `interactionRequestUserInput` Params Add `origin: request.origin`.

Target Snippets:

```ts
const response = await context.requestClient(
  pixcodeProtocolMethods.interactionRequestUserInput,
  {
    input: request.input,
    origin: request.origin,
    prompt: request.reason,
    questions: parsed.data.questions.map(mapAskUserQuestion),
    requestId: request.requestId,
    schema: { toolName: request.toolName },
    sessionId: request.sessionId,
    toolCallId: request.toolCallId,
    toolName: request.toolName,
    turnId: request.turnId,
  },
  pixcodeUserInputResponseSchema,
  withInteractionRequestRecovery(options),
);
```

- [ ] Here. `requestExitPlanModeApproval()` It's... `interactionRequestUserInput` Params Add `origin: request.origin`.

Target Snippets:

```ts
const response = await context.requestClient(
  pixcodeProtocolMethods.interactionRequestUserInput,
  {
    input: request.input,
    origin: request.origin,
    prompt: request.reason,
    questions: [createExitPlanModeApprovalQuestion()],
    requestId: request.requestId,
    schema: { interaction: "plan_approval", toolName: request.toolName },
    sessionId: request.sessionId,
    toolCallId: request.toolCallId,
    toolName: request.toolName,
    turnId: request.turnId,
  },
  pixcodeUserInputResponseSchema,
  withInteractionRequestRecovery(options),
);
```

- [ ] If TypeScript Hint `PermissionBrokerRequest` No origin, go back to Chase 1 repairs export.
- [ ] Extension `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts` AsskUserQuesion Bridge Test: Construct the belt `origin.kind="subagent"` "brocker request, outgoing" `interaction/requestUserInput.params.origin` Reservations.
- [ ] ExtensionExitPlanMode bridge/reannounce Test: Claim the same for the first time and reannounce request `origin`.
- [ ] Run a bootstream related test.

Commands:

```bash
pnpm --dir apps/pixcode-cli exec vitest run packages/bootstrap/tests/subagents.test.ts
```

Expected:

```text
PASS packages/bootstrap/tests/subagents.test.ts
```

**Risk Point:**

- `origin: undefined` Yes. JSON-RPC Whether or not to appear after sequencing is not important; The schema option acceptable or undefined is discarded.
- Do not recreate origin in Bootstream, avoid agentId/parentToolCallId It's not in line with core.
- You have to follow the same business. `origin`, otherwise UI can recover the bullet window but lose the subagent attribution.

---

## Case 4: Service sending and task prevention

**Goal:** service continues press parent session/task Pinging Mission and pinging user input, while putting `origin` Projection to task stream and snapshot, supporting UI and remote recovery.

**Files:**

- Modify: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`
- Test: `packages/services/test/pixcodeAgentService.test.ts`
- Test: (a) Accompanying tests; Add a new version if no ready-to-do coverage

**Interfaces:**

- Consumes: `PixCodePermissionRequestParams.origin`
- Consumes: `PixCodeUserInputRequestParams.origin`
- Produces: `PixCodePermissionRequest.origin`
- Produces: `PixCodeElicitationRequest.origin`
- Produces: `PixCodeSessionStateSnapshot.projection.pendingPermissions[].origin`
- Produces: task runtime snapshot `pendingElicitations[].origin`

### Checklist

- [ ] Yes. `pixcodeAgentService` It's... `interaction/requestPermission` Branch confirmed Parsed Params with `origin`.
- [ ] Yes. `pixcodeAgentService` It's... `interaction/requestUserInput` Branch confirmed Parsed Params with `origin`.
- [ ] Sending key still using parsed `sessionId` That's... parent-routed session id.
- [ ] emit event while maintaining:

```ts
emitSessionEvent(workspace, parsed.data.sessionId, {
  type: "permission.request",
  request: parsed.data,
});
```

Don't change it. `origin.childSessionId`.

- [ ] Our input event also maintains the parent session:

```ts
emitSessionEvent(workspace, parsed.data.sessionId, {
  type: "userInput.request",
  request: parsed.data,
});
```

Don't change it. `origin.childSessionId`.

- [ ] If service has the snapshot project constructs logic to ensure that origin retains it from the event payload or from the pending request.
- [ ] Yes. `PendingPermissionRequest` or stand alone user-input Save in Structure `request`Jean. `pendingUserInputs` Recoverable in task snapshot `pendingElicitations`.
- [ ] Yes. `pixcodeTaskServiceAdapter.ts` It's... `permissionRequestToStreamEvent()` Add:

```ts
origin: request.origin,
```

- [ ] Yes. `pendingPermissionToStreamEvent()` Add:

```ts
origin: permission.origin,
```

- [ ] Yes. `userInputRequestToElicitationStreamEvent()` Add:

```ts
origin: request.origin,
```

- [ ] Yes. `pendingAskUserQuestionToElicitationEvent()` and `pendingExitPlanModeToElicitationEvent()` Add:

```ts
origin: permission.origin,
```

- [ ] If adopted task-adapter Local Map Record Live pending user suggestions:

```ts
const pendingElicitationsByTaskKey = new Map<string, Map<string, PixCodeElicitationRequest>>();
```

And we're on it. `userInput.request` Time, upsert, `userInput.response`, list technical, session close.

- [ ] `snapshotToTask()` Embedding input images from the printing mission with `pendingElicitationsByTaskKey` Merge, press `requestId` (b) Heavy weight; From the Live Map parent-routed Our input should be given priority because it preserves the real protocol request of origin and schema.
- [ ] `raw` Continue to keep complete request/pending Permission, easy for UI preview and log check.
- [ ] `respondPermission()` Path maintained. `sessionId: params.taskId`, do not add the Child Session branch.
- [ ] `respondElicitation()` Path maintained. `sessionId: params.taskId`, do not add the Child Session branch.
- [ ] Add service test: make an occasion `interaction/requestPermission`, params.sessionId It's parent. origin.childSessionId It's child; Claims event/session It's from an event. sessionId It's parent and request.origin Reservations.
- [ ] Add service test: make an occasion `interaction/requestUserInput`, params.sessionId It's parent. origin.childSessionId It's child; The assertion. `userInput.request` It's... sessionId It's parent and request.origin Reservations;`respondUserInput(parentSessionId, requestId)` Responds to the original protocol request.
- [ ] Add or expand a new or expanded version of the post(s) `taskId` It's the real deal. `origin.kind === "subagent"`.
- [ ] Add or expand a new or expanded version of the article `taskId` It's the real deal. `origin.kind === "subagent"`; When snapshot recovers `runtime.pendingElicitations` Also retain origin.

Suggest that make rest clips:

```js
send({
  id: "permission-request-1",
  method: "interaction/requestPermission",
  params: {
    sessionId: "sess-parent",
    requestId: "perm-child-bash",
    toolCallId: "call_child_bash",
    toolName: "Bash",
    reason: "Bash requires approval",
    riskLevel: "medium",
    input: { command: "date" },
    options: [
      {
        optionId: "approve",
        label: "Approve",
        response: { decision: "allow" },
      },
      {
        optionId: "deny",
        label: "Deny",
        response: { decision: "deny", reason: "Rejected" },
      },
    ],
    origin: {
      kind: "subagent",
      parentSessionId: "sess-parent",
      childSessionId: "sess_subagent_agent_test",
      agentId: "agent_test",
      agentType: "general-purpose",
      parentToolCallId: "call_parent_agent",
    },
  },
});
```

- [ ] Runed for service test.

Commands:

```bash
pnpm vitest run packages/services/test/pixcodeAgentService.test.ts
```

Expected:

```text
PASS packages/services/test/pixcodeAgentService.test.ts
```

**Risk Point:**

- Do Not Add `pendingPermissions` Key's child fallback, otherwise the approve may not be available for the original program request id.
- Do Not Add `pendingUserInputs` Key's child fallback, otherwise AskUserQuestion/ExitPlanMode An answer may not be found.
- Don't rely on service `origin.childSessionId` emit child session event; UI does not subscribe to child session, which will return to the original bug.
- The logic of reannounce remains the same. `requestId + parent sessionId` Register, not repeat windows because of changes in origin.
- AskUserQuestion/ExitPlanMode It's... `permission.requested` This post is part of our special coverage Global Voices 2011. parent snapshot recovery cannot rely on a parent session program, must take `pendingUserInputs` / `userInput.request` Paths also include the task runtime snapshot.

---

## Phase 5: UI Minimum Compatibility and Optional Sources Presentation

**Goal:** Existing missions dialog and international dialog can handle the tape `origin` It's the only thing that's ever happened. No UI subscription to child session is required. An optional subagent source is available, but the first phase is focused on not destroying existing bullet windows/question and answer experience.

**Files:**

- Read before UI edit: `DESIGN.md`
- Modify if needed: `packages/ui/src/...`
- Test: `packages/ui/test/permissionRequest.test.ts`
- Test: `packages/ui/test/permissionDialog.test.ts`
- Test: UI tests; Add a new version if no ready-to-do coverage

### Checklist

- [ ] Read the root directory first `DESIGN.md`.
- [ ] Search UI permission/elicitation request point.

Commands:

```bash
rg -n "permission_request|PermissionRequest|permissionRequest|pendingPermissions|respondPermission|elicitation_request|Elicitation|elicitationRequest|pendingElicitations|respondElicitation" packages/ui/src packages/ui/test
```

- [ ] Confirm UI for unknown `raw.origin` It won't crash.
- [ ] Confirmed UI, yes. `PixCodeElicitationRequest.origin` It won't crash.
- [ ] If... `PixCodePermissionRequest` or `PixCodeElicitationRequest` Yes, exhilaratedly required `origin` Optional fields.
- [ ] Optional display: Only short sources are shown in dialog's auxiliary files, for example `from subagent: general-purpose`. Do not show child session id, anent international id unless the debug UI has a similar entry.
- [ ] If UI copy is added, confirm i18n; Do not create hard-coding single-language visible scripts.
- [ ] If add logs, use `packages/ui/src/logger.ts`.
- [ ] UI test: tape `origin.kind="subagent"` It's... `PixCodePermissionRequest` Can open dialog, click approve and call parent `taskId/requestId`.
- [ ] UI test: tape `origin.kind="subagent"` It's... `PixCodeElicitationRequest` Opens elicity dialog, click accept/submit Later call parent `taskId/requestId`.
- [ ] Run by UI funded testes.

Commands:

```bash
pnpm vitest run packages/ui/test/permissionRequest.test.ts packages/ui/test/permissionDialog.test.ts
```

Expected:

```text
PASS packages/ui/test/permissionRequest.test.ts
PASS packages/ui/test/permissionDialog.test.ts
```

**Risk Point:**

- UI, don't take it. `origin.childSessionId` Rotation `respondPermission()`.
- UI, don't take it. `origin.childSessionId` Rotation `respondElicitation()`.
- UI don't put subagent permission/elicitation Turned into a new challenge row.
- If UI changes are not available for testing, this verse can be filled with type/test and not forced to change vision.

---

## Phase 6: Conversation E2E catalog/matrix Manual acceptance examples

**Goal:** Subject to project rules, conversion associated interactive bug prefix catalog/matrix And write more specifics. E2E pending case.

**Files:**

- Modify: `docs/conversation-session-case-catalog.md`
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`
- Create: `packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-subagent-blocking-interaction-delegate.test.ts`

### Checklist

- [ ] Yes. `docs/conversation-session-case-catalog.md` Add anecdoted cases, suggest id to subagent/permission Adjacent areas; Add a new sub-section if the existing catalog does not subagent `L. Subagent blocking interaction delegate`.

Recommendation case:

| ID  | Pre-state                                                                                   | User/system event                            | Rule number one.                               | Expected results                                                                                                                                | Review   |
| --- | ------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| L01 | `build/Confirm before changing`, parent task calling `Agent`, child needs to execute Bashir | \_Other Organiser                            | subagentPermissionDelegatesToParent            | Could not close temporary folder:%s Run and fill back after approve child Bash Agent Results; Then child received the mission; Stop cleaning    | accepted |
| L02 | Parent challenge call `Agent`, child calling `AskUserQuestion`                              | Child initiate user input request            | subagentAskUserQuestionDelegatesToParent       | I don't know. I don't know. After accept, fill in child tool, child; cancel/decline After Child was rejected; Stop cleaning                     | accepted |
| L03 | Parent challenge call `Agent`, child calls in plan mode `ExitPlanMode`                      | Child initiate plan application request      | subagentExitPlanModeDelegatesToParent          | I'm sorry, I'm sorry. Child exit mode after approve; After feedback/denial `plan_approval_feedback` returns child; Stop cleaning                | accepted |
| L04 | Child motor review trigger programr runtime heads (including official version security)     | Child launch program runtime headers request | subagentProviderHeadersAlreadyDelegateToParent | Reuse Existing parent-routed provider runtime headers wrapper; No child session independent UI subscription; The package only affects this time | accepted |

- [ ] Yes. `docs/testing/conversation-session-e2e-coverage-matrix.md` Adds test abbreviations `SBI`.

Suggested lines:

```md
| `SBI` | `packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-subagent-blocking-interaction-delegate.test.ts` |
```

- [ ] Add a new case in the matrix statistics/overleaf table as `missing` or `partial`♪ Until E2E File landed.
- [ ] Add manual-review pending WDIO Case, covering four branches:
  - Approve: parent mission dialog appears, click approve, child Bash has output, parent Agent It's not stuck.
  - dy: click Danny, child tool returns mission denied, parent Agent Normal closing.
  - ask-user-question: parent selection dialog appears, and the reply after submission will contain the user's answer.
  - exit-plan-mode: Parent plan application experience, approve/feedback Then Child gets right allow or `plan_approval_feedback`.
  - Provider Runtime headers: review child processer runtime headers still leave parent session and will not be compromised by the current round.
  - Stop: ping permission / exclusion stop parent task, dialog cleanup, child no more pending.
  - Replayable snapshot: if available helper supports remote/reconnect, asserting that the pending mission and the pending election resumed in snapshot; Marks as manual to be completed in spec if not supported.
- [ ] It's... E2E Put it on. `manual-review/pending`, do not enter the default door until replay/fixture Steady.
- [ ] Run coverage audit or at least run the relevant document to check the script; If this warehouse doesn't have a single script, run. `pnpm lint` . Override markdown discussion.

**Risk Point:**

- Do not mix this case background subagent make or project review cold-start.
- Do not change the product by default to create case status mode; Test fixture should be specified build/ask Mode.

---

## Phase 7: Integrated Return and Accident Ticket Validation

**Goal:** The card is lost in the form of funcused testes and real accidents.

**Files/Artifacts:**

- Existing ticket artifacts under `/tmp/ZCT-2073779059361222656/`
- Core/service/UI tests from previous phases
- Optional local runtime repro script or manual desktop run

### Checklist

- [ ] Runs all new/modified focused testes.

Commands:

```bash
pnpm --filter @pixcode/core exec vitest run tests/subagent-interaction-broker.test.ts
pnpm vitest run packages/services/test/pixcodeAgentService.test.ts
pnpm vitest run packages/ui/test/permissionRequest.test.ts packages/ui/test/permissionDialog.test.ts
```

Expected:

```text
All PASS
```

- [ ] Run full repo dates.

Commands:

```bash
pnpm typecheck
pnpm lint
git diff --check
```

Expected:

```text
pnpm typecheck no error
pnpm lint no error
git diff --check no whitespace error
```

- [ ] Manual or E2E Validation of the core path of the accident:
  - New tab, set " Confirm before Change " or equal price assk Mode.
  - Request `Agent` Let subagent execute a Bash, for example `python3 -c "from datetime import datetime; print(datetime.now())"`.
  - Watch the parent challenge showup permission dialog.
  - After the approve, Bash executed, Agent returns the result.
  - After Deny Agent Return permission denied, endless pending.
- [ ] Manual or E2E AsskUserQuestion path:
  - Request `Agent` Let subagent call first `AskUserQuestion` Clarify a question of choice.
  - Observe the appearance of an election dialog.
  - After accept child tool result contains user answers, Agent Continue.
  - cancel/decline After child is not infinite pending.
- [ ] Manual or E2E Authenticate ExitPlanMode path:
  - Let Child call after entering plan mode `ExitPlanMode`.
  - Watch the plan appearance of the parent challenge.
  - Child exits plan mode; Child after feedback text received `plan_approval_feedback`.
- [ ] Returns the path of the provider runtime headers (including the official version of the security check): child Mode review triggers headers trigger release still eject/sync with the current parent session without error.
- [ ] The parent session can be found in the validation log permission/user-input request/resolved, and there's child in origin session/agent id.
- [ ] Authentication Child model-io Still writes `model-io-sess_subagent_agent_*.jsonl`, did not write to the parent session article.
- [ ] Validate the parent task snapshot `pendingPermissions` / `pendingElicitations` The length of the corresponding dialog is zero after 1, response.
- [ ] Mobile if incomplete `/remote`, the submission note clearly lists the pending validation: web remote replayable snapshot/reconnect I'm going to give you a handout and a handout.

---

## Phase 8: Finalizing and submitting

**Goal:** Keep diff small and clear, submission of information consistent with the Conventional Commits/MR Normative.

**Checklist:**

- [ ] `git status --short` The check contains only documents relevant to this task.
- [ ] `git diff --stat` It was confirmed that the scope of the changes was in line with the plan.
- [ ] Checks if the new Chinese comment only explains the bug and does not repeat the meaning of the code.
- [ ] Check that the child session id was not used as UI review target.
- [ ] Checks that no direct cross-layer import or cycle dependence has been added.
- [ ] Check it out. `origin` Created as required.
- [ ] Run final dates:

```bash
pnpm typecheck
pnpm lint
git diff --check
```

- [ ] Submitted.

This post is part of our special coverage Syria Protests 2011.

```bash
git add docs/superpowers/plans/2026-07-06-subagent-permission-delegation.md \
  apps/pixcode-cli/packages/contracts/src/interfaces/permission.port.ts \
  apps/pixcode-cli/packages/core/src/runtime/helpers/subagent-interaction-broker.ts \
  apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts \
  apps/pixcode-cli/packages/core/tests/subagent-interaction-broker.test.ts \
  apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/interaction-broker.ts \
  packages/shared/src/pixcode-protocol/index.ts \
  packages/shared/src/pixcode-task-types.ts \
  packages/services/src/pixcode-agent/pixcodeAgentService.ts \
  packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts \
  packages/services/test/pixcodeAgentService.test.ts \
  docs/conversation-session-case-catalog.md \
  docs/testing/conversation-session-e2e-coverage-matrix.md \
  packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-subagent-blocking-interaction-delegate.test.ts

git commit -m "fix: delegate subagent blocking interactions to parent task"
```

Do not add UI files if UI case does not need to be modified `git add`.

---

## Rollback Plan

- If Case 1 schema causes large-area type fluctuations: retain numbers first `origin`, only withdraw shared/task stream projector, confirm that core delegate can be compiled and then re-propelled.
- Case 2 core delegate causes child mission policy or exclusion routing anomaly: roll back `permissionBroker` Injecting into the original logic, and retaining the Failing test as a question to be fixed.
- Could not find pending: check parent-routed `sessionId` Whether it has been rewrited before the Bootslap protocol; Do not fill Child fallback in service.
- If UI does not show but service has senting: Normal mission check whether task stream event from `permissionRequestToStreamEvent(parentTaskId, request)` (a) Issuance; elicitation check `userInputRequestToElicitationStreamEvent(parentTaskId, request)` And runtime `pendingElicitations`.
- If mobile remote restores anomaly: confirm first that the main path is not reversed and then stand alone `clientMode` / `deliveryKind` snapshot restore path.

---

## Self-Review Checklist

- [ ] Each case has a clearly modified file and a authentication command.
- [ ] Plan does not require UI subscription to child session.
- [ ] Plan did not replace child call id with parent call id.
- [ ] plan specifies that child status policy remains unchanged, only proxy ask/user-input Route.
- [ ] Plan covers normal missions, AskUserQuestion, ExitPlanMode and programr runtime headers (including official version security checks).
- [ ] Plan covers approve, deny, accept, decline, stop, snapshot/replayable Category six acceptances.
- [ ] Plan overwrites docs catalog/matrix Project requirements.
- [ ] Plan, there's no one. teammate/swarm/worktree isolation into the scope of the current round.
- [ ] plan final dates include `pnpm typecheck`,`pnpm lint` and `git diff --check`.

---

## 2026-07-24 V4 Authoritative projection revision

### Run-time evidence and root causes

2026-07-24 has its logbook back. T01:

- main session `sess_fe2e609e-...` Normal `AskUserQuestion` Yes. `2026-07-24T05:23:21.849Z` Enter `decision=ask` And then... `2026-07-24T05:23:25.171Z` Normal `permission resolved`.
- Same national session started `sess_subagent_agent_a12c56f2-...` Yes. `2026-07-24T05:24:03.041Z` Yeah. `AskUserQuestion` Enter `decision=ask` But there's no match for it. `permission resolved`; Waiting until the user stops.
- Child's. `permission_requested` Writing event chain only by child session; Parent. Only received. `user_input_auto_resolution_updated`, did not receive the creation `ProductProjection.pendingInteractions` It's... `permission_requested`.

The restoration is guaranteed. `PermissionBrokerPort` Reverse RPC Use parent session, and carry `origin.kind=subagent`. V4 becomes a dialogue UI source of authority, and bullet windows can no longer rely only on reverse. RPC/task-local pending map;`ProductProjection` You must first see it in the parent review topic `PermissionRequested`. Current `mirrorSubagentToolEvent()` Mirror just plain tol lifecycle, missing `PermissionRequested`,`PermissionResolved` and `PermissionDenied`, therefore the broker process is waiting, but the Main task does not render and submit.

### Revised authoritative link

```text
child AgentRuntime
  |
  | child PermissionRequested(toolCallId=childTool)
  +-----------------------------> child event store / child projection
  |
  `-- parent live mirror
        sessionId = parentSession
        toolCallId = mirroredParentTool
        origin = { kind: subagent, childSessionId, parentSessionId, ... }
             |
             v
        parent ProductProjection.pendingInteractions
             |
             v
        V4InteractionDialogs (main task)
             |
             | resolveInteraction(requestId)
             v
        parent-routed interaction registry / broker promise
             |
             v
        child PermissionResolved
             |
             +-------------------> child event store / child projection
             `-- parent live mirror --> clear parent pending interaction
```

### Impact Brief

| Field            | Value                                                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Restore subagent privileges and `AskUserQuestion` Show, respond and continue child in the Main task                                                |
| Capability       | Subagents + conversation blocking interactions                                                                                                     |
| Change layer     | validation + recovery                                                                                                                              |
| Operating mode   | planning                                                                                                                                           |
| Primary seeds    | `createSubagentInteractionBroker`,`mirrorSubagentToolEvent`,`ProductProjection.onPermissionRequested`,`V4InteractionDialogs`                       |
| Out of scope     | Do Not Add Child task/UI Subscriptions;(b) Do not change the determination of competence; Do not spread replayable semantics to desktop continuous |

#### UI Surface Matrix

| User scenario           | UI entry                       | Shared implementation                        | Display owner                                  | Validation/gating             | Commit action                   | Authority                                             | Mode boundary                                                                                    | Isolation                                     |
| ----------------------- | ------------------------------ | -------------------------------------------- | ---------------------------------------------- | ----------------------------- | ------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| child `AskUserQuestion` | main task elicitation dialog   | `V4InteractionDialogs` → `ElicitationDialog` | parent `ProductProjection.pendingInteractions` | Child Mission service `ask`   | `resolveInteraction(requestId)` | parent conversation projection + child broker promise | desktop continuous; Mobile only follows the existing playable snapshot/gap                       | child event store/model-io Keep child session |
| child general mission   | main task permission dialog    | `V4InteractionDialogs` → `PermissionDialog`  | parent `ProductProjection.pendingInteractions` | child permission ruleset      | `resolveInteraction(requestId)` | Ibid.                                                 | Ibid.                                                                                            | Ibid.                                         |
| child `ExitPlanMode`    | main task plan approval dialog | and user-input Interaction common            | parent projection                              | plan mode + child tool policy | `resolveInteraction(requestId)` | Ibid.                                                 | This round is only going back to the same projection link without adding independence. E2E Group | Ibid.                                         |

#### Shared And Divergent Behavior

| Concern          | Shared                                                               | Deliberately different                                                                     | Why                                                    |
| ---------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Request identity | `requestId` between child, parentmiror and interaction review        | When you use the mirror, you're gonna have to use the mirror. # I'm not gonna let you go # | UI can anchor the place and release the original child |
| Persistence      | Now, as you can see, you can't just write, but you can't just write. | Instead enter event live Mirror, rather event story                                        | Prevention of pollution                                |
| Delivery         | parent protection also serves both desktop and playable snapshot     | desktop does not spell Mobile                                                              | Maintain existing clientMode/deliveryKind Boundary     |

#### Ranked Relationships

| Rank           | From                               | Edge         | To                           | Evidence                                                                            |
| -------------- | ---------------------------------- | ------------ | ---------------------------- | ----------------------------------------------------------------------------------- |
| must-inspect   | child runtime event sink           | live mirror  | parent `ProductProjection`   | `runtime/methods/subagent.ts`,`subagent/tool-event-mirror.ts`                       |
| must-inspect   | parent `PermissionRequested`       | creates      | `pendingInteractions`        | `pixcode-protocol-v4/product-projection.ts`                                         |
| must-inspect   | `pendingInteractions`              | renders      | `V4InteractionDialogs`       | `packages/ui/src/v4/V4InteractionDialogs.tsx`                                       |
| should-inspect | parent `PermissionResolved/Denied` | settles      | pending interaction/tool row | `ProductProjection.settlePermission()`                                              |
| invariant-only | raw child event                    | persists to  | child session only           | runtime event store + detached child topic                                          |
| conditional    | parent conversation projection     | recovers via | web remote replayable        | Existing conversion topic snapshot/gap; This round is not changed. main/relay/owner |

#### Must-Preserve Invariants

- `requestId` (b) Not to change; Child breaker response remains the same as the original list.
- Child call id not written to parent row; id, parent mirror, and `childToolCallId`/`origin` Attribution of reservations.
- Instead Mirror only enters live sink, without repeating.
- legacy reverse RPC With V4 `resolveInteraction` It's not like we're going to be able to do this. No new resonese route should be added.
- desktop `desktop-continuous` With a cell phone. `web-remote-replayable` Still consumes the same parent canonical programme but restores the rhythm to remain isolated.

#### Codegraph Evidence

Not in current warehouse `.codegraph/` Indexes; Press skill to retreat back to `rg` and document by document. Expand Depth 2:

```text
createDefaultSubagentPort
  -> child AgentRuntime.eventSink
  -> mirrorSubagentToolEvent
  -> bootstrap onSessionEvent
  -> conversation topic ProductProjection
  -> V4InteractionDialogs
```

#### Graph Drift And Confirmed Delta

The existing functional synonyms only record the Subagent configuration form/Markdown for long periods, and no records are recorded to block interaction while running. This time I'm putting the parent blocking-interaction Write back: "Surface, Child Runtime owner and Interaction Broker `.agents/skills/feature-boundary-planner/references/pixcode-feature-graph.yaml`.

### Use an example to cut and connect.

| Candidate                                     | Status                         | Reason                                                                                                                            |
| --------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| T01 child `AskUserQuestion` parent projection | bug-candidate → accepted       | There are logs of product semantics and real failures. It has to be fixed.                                                        |
| T02 child Bash permission parent projection   | accepted                       | and T01 Share the same mission event Mirror, keep only the representative single measure                                          |
| child `ExitPlanMode`                          | accepted, representative-only  | Shared `PermissionRequested`/user-input broker; Do Not Add Status Arrange                                                         |
| concurrent/background child                   | pruned                         | You can't have to do that. You can't do that. agent/tool/request (a) Work on education; And it's not gonna change the root cause. |
| mobile reconnect                              | ignored for implementation E2E | Do Not Modify replay/snapshot schema; Keep the current parent canonical program                                                   |
| workspace/remote identity                     | pruned by invariant            | This time, workspace key, remoteSessionId Or attachment                                                                           |

Do not create new conversation for this round E2E case: T01/T02 and `SD` Exists. Pre-filled root input event Mirror regression test and fillage matrix from the wrong `covered` Amend to `partial`;`SD` Still `manual-review/pending` I'll finish the manual alone. review/promotion I can't recover until I'm done. `covered`.
