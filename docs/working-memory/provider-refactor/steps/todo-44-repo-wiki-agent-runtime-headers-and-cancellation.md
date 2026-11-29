# Todo 44: Repo Wiki Agent Runtime Headers and Cancel Link Closures

> State: Finished
>
> The date of the event is 2026-08-28
>
> Source: MacBook Air Repo Wiki Survey of the long running of the unproduced product

## 1. Problem phenomena

The MacBook Air launched Repo Wiki for multiple warehouses and the interface remained in operation for a long time without the appearance of a Catalog, Pagedraft or final Wiki. The task may end up failing within an hour or so and record:

```text
Wiki modelrequesttimeout900000ms)
```

This is not a question of database, model speed or Wiki page projection. The evidence at the time of operation shows:

- The same account's Team Plan regular chat, Session Title and Web Search can receive the SSE model;
- Repo Wiki Agent has been started, Provider/Model Readiness and Active Model create;
- Repo Wiki request does not receive a corresponding Host Runtime Headers log;
- The Repo Wiki Agent process does not establish a model service TCP connection;
- Model flow without SSE chunk, text addition or tool call;
- Catalog success does not write `draft.json` before, so there is no intermediate product to be displayed at the current time.

Conclusion: The first model request card from Repo Wiki is in the accessmaterialspreparation stage of the account provider's execution period and has not yet been sent HTTP.

## 2. Normal model call links

```text
Repo Wiki Service
        |
        | workspace/generateText
        v
Desktop Local Host / Services
        |
        | PixCode Protocol over stdio
        v
repo-wiki Agent Process
        |
        | Registry -> ModelFactory -> Active Model -> Adapter
        v
Account Provider The following is a list of the main types of materials used in the manufacture of the product:
        |
        | interaction/requestProviderRuntimeHeadersThe reverse RPC)
        v
Host Account Credential Service
        |
        | Runtime Headers response
        v
Agent Adapter
        |
        | HTTP / SSE
        v
Model service
```

API Key Provider can be accessed by the Agent from the Personal Provider Config for static accessmaterials; the execution period accessmaterials of the account Provider for Team, Individual, Start Plan, etc. are provided by the Host account service. Host did not reconstruct the Model, nor did it form a second set of Provider Config; it only responded to the RPCs of the Runtime Headers issued by the Agent before the formal model request.

## 3. Root has been confirmed

### 3.1 Repo Wiki Client does not have Host Protocol Handlers installed

The normal Agent Client will execute `wireClient(client, workspace)` once it is acquired. The function not only consumes notifications but also registers the reverse RPC of Agent -> Host, including `interaction/requestProviderRuntimeHeaders`.

Repo Wiki is created for isolation-minute-level backgrounds using independent `repoWikiProcessManager`. Current `getRepoWikiClient()` is only executed:

```ts
const client = await repoWikiProcessManager.getClient(params);
repoWikiProcessManager.markReady(params, client);
return client;
```

The first is that the `wireClient(client, params)` is not called. The result is:

```text
Agent The release Runtime Headers Request
        |
        v
Host PixCodeProtocolClient The success of the analysis
        |
        v
requestEmitter.fire(request)
        |
        v
0 A monitor
        |
        v
No one respond,Agent Promise Keep it up pending
```

The existing `docs/repo-wiki/repo-wiki-agent-lane.md` does not include the Wire Notification Processor (which only requires request-response) in the default error, which only considers the response of the request from the Host -> Agent, and omits the reverse request from the Agent -> Host. Lane isolation should only isolate the process, queue and lifecycle, and not disconnect the host protocol capability.

### 3.2 Runtime Headers Reverse Request There is no default timeout

Agent `requestClient()` only creates a timer when the caller explicitly provides `options.timeoutMs`:

```ts
if (options?.timeoutMs !== undefined) {
  pending.timeout = setTimeout(...);
}
```

Runtime Headers Port only transmits the `AbortSignal` of the parent model request, not the `timeoutMs`. The Promise will therefore end only at the following events:

```text
Host Normal response
Father AbortSignal trigger
Protocol connectionclose
```

3 minutes or other default reverse RPC timeout that are not hidden. The default protocol client for Host -> Agent is 3 minutes; Repo Wiki also explicitly covers this layer as a buffer for the wiki deadline + 30 second cancellation, and cannot be confused with the reverse request for Agent -> Host.

### 3.3 `workspace/cancelGenerateText` can't get into the Agent that is being executed

The single model deadline for Repo Wiki is 900 seconds. After the deadline is reached, Host stoplocal waits for the currency to send `workspace/cancelGenerateText`, hoping the trigger agent will save the operation for the `AbortController`.

However, Agent NDJSON Transport is only allowed to pass through `session/stop` in flight request:

```text
workspace/generateText
└─ Wait for it. Runtime Headers,handler Not back.

workspace/cancelGenerateText
└─ The line generateText The following is a list of the most common types of
```

The result is:

```text
generateText Wait for it. AbortSignal
AbortSignal Wait for it. cancel handler
cancel handler Wait for it. generateText Back to the drawing board
```

The host side cancels RPC 5 after a second of timeout, but its best-effort timeout is clearly exempted by Process Manager; the `AbortController` inside the agent is not triggered, Runtime Headers Promise and the old physical requestcontinue survive.

### 3.4 Retry magnifies a single definitive failure to about an hour

Repo Wiki default `maxRetries = 3`, semantics for the first request plus three retry. The last time the Host Local Deadline was 15 minutes:

```text
attempt 1: 15 The minute
attempt 2: 15 The minute
attempt 3: 15 The minute
attempt 4: 15 The minute
-------------------
Finally 60 Failure after minutes
```

Since the old physical request was not canceled, the subsequent cancel and generate request stacked after the first flight request. The service layer repeatedly ends the local wait, and the agent queue actually does not progress.

## 4. Design decision

### 4.1 Lane isolation does not change the host capability

```text
Chat Lane
├─ Independent processes and requestqueue
└─ Full Host Protocol Wiring

Repo Wiki Lane
├─ Independent processes and requestqueue
└─ Full Host Protocol Wiring
```

All `PixCodeAgentProcessManager` output that allows the Client to execute the formal Model must have Host Protocol Handlers installed. No account authors, runtime headers or provider analytics logics are required for Repo Wiki.

### 4.2 Cancelmessage is controlled

`workspace/cancelGenerateText`, like `session/stop`, must enter the normal request in front of it into the handler, and after setting up the AbortController, pass the async of the request to wait. The cancelrequest cannot be sorted after the cancellation operation is completed.

### 4.3 Father-level cancellation is the main deadline for this round.

The game does not cover up the problem by adding a fixed timeout to Runtime Headers at will. The Team/Individual Host automatic response and the start plan execution time interaction may not have the same time-consuming semantics; the `AbortSignal` of the Runtime Headers inheritance of the parent model request can be retained, provided that the parent canceled can actually deliver the Agent.

If the automatic account headers need to be extended for a short period of time, the contract must be defined separately according to the Account Access behavior, and not included in the Todo.

### 4.4 Retry must end the old physical request before it can be completed

Before any Repo Wiki retry starts, the previous attempt's Agent operation must have been completed or explicitly cancelled acknowledgement. It is forbidden to continue the model request layer after the end of the Services local Promise.

Existing retry covers blank responses, illegal JSON, output interruptions and temporary Provider errors. This Todo first demonstrates that no biological request overlap is occurring; whether timeout, authentication, configuration and protocol error are further excluded from the retry set, based on the current error classification constraints exposed in the test, and the non-new generalized Retry Policy abstract.

## 5. Implementation plan

### 5.1 Test: Repo Wiki reversed to Runtime Headers

Expanded Repo Wiki Lane test to no longer return the success of the Mock directly with `client.request()`. The test client must actively send `interaction/requestProviderRuntimeHeaders` and assert:

1. Repo Wiki Client has installed the Host Request Handler;
2. Host responds with official Account Runtime Headers services;
3. The agent will continue to model the request after receiving the response.
4. No Host Registry Snapshot, Repo Wiki exclusive Provider Config or second set authentication is introduced.

### 5.2 Repaired the Client Wiring

- `getRepoWikiClient()` perform idempotency at `markReady` and before returning to `wireClient(client, params)`;
- maintaining the single-installation semantics of `wiredClients`;
- update `repo-wiki-agent-lane.md`, delete the error conclusion of the Repo Wiki without wire;
- Lane has not yet entered Chat's `activeClientsByWorkspaceKey`, and has not changed the process isolation and end-to-end recycling.

### 5.3 Test ahead: real Transport cancel

Using the real `PixCodeProtocolNdjsonConnection` instead of calling `server.handleMessage()` directly:

```text
generateText handler It's started and hanging
        |
        v
Send them workspace/cancelGenerateText
        |
        v
cancel Passing through on a flight request
        |
        v
Agent operation AbortSignal trigger
        |
        v
Runtime Headers request reject
        |
        v
generateText End and release queue
```

Asserts cancel response for `cancelled: true`, and the following normal request is still executable at the end of the flight request.

### 5.4 Repaired cancelqueue

In Transport `shouldBypassProcessingQueue()`, the `workspace/cancelGenerateText` is placed on the same control border with the `session/stop`. Continue waiting for the first request to actually enter the handler and then bypass it, to avoid canceling the request before the AbortController registers to become an empty operation.

### The following is a list of the most commonly used methods of calculating the value of a currency. 5.5

Add the number of entries, exits and conversions of the Deadline/Retry test, record-based physical attempts:

```ts
maxConcurrentPhysicalRequests === 1;
```

It must be proven that after attempt N has been aborted and released, attempt N+ 1 will not start. If the current service can still retry immediately when cancel is unconfirmed, the minimum correction time sequence is not established.

### 5.6 Diagnostic trace

Keeping a low-frequency lifecyclelog is enough to distinguish:

```text
Runtime Headers requested
Runtime Headers applied / failed
HTTP request started
SSE first chunk received
attempt aborted / completed
retry scheduled
```

SSE and high-communication content continue to use debug, no log flooding, no record header or credential authentication.

## 6. Not exactly.

- The 15 Minutes Deadline for Repo Wiki is not updated;
- The number of default threads is not increased.
- Do not create Repo Wiki's exclusive Registry, Config, Model, Headers DTO or Account Auth;
- Host will not be allowed to rebuild the Active Model;
- Not to give all Agent -> Host reverse RPCs a single arbitrary fixed timeout;
- The event emitter does not have a large-scale modification of the aluminum protocol for the addition of aluminum;
- The session/task state boundaries of regular Chat, Desktop continuous or Mobile replayable are not modified.

## 7. Verify the program

1. Repo Wiki Lane Services is a directed test.
2. Account Runtime Headers Services is a directed test.
3. Bootstrap PixCode Protocol is a two-way request with real Transport canceltest;
4. Repo Wiki Deadline, Retry, and the end-to-end recycling test;
5. The API Key Provider and the Account Provider verify the local Repo Wiki alongside each other;
6. Confirm the account provider's runtime headers applied, TCP/HTTP and SSE model service first packet;
7. There is no residual operation in the stop or after-deadline confirm agent, and the next generation can start immediately;
8. The package includes typecheck, root `pnpm typecheck`, `pnpm lint`, formatcheck and `git diff --check`.

If HTTP is actually issued but the model is still failure, use the `/v1/messages` network to collect the positioning Provider, request object or SSE; no empty crawler packet can be used to replace the Protocol root veriy during the HTTP pre-set phase.

## 8. Finished the standard

- Repo Wiki Account Provider can runtime headers in real-time HTTP models that are reversed against RPC concurrency;
- The API Key Provider is not regressing;
- After Catalog success, write `draft.json` normally, generate pages and restore the process to `wiki.json`.
- `workspace/cancelGenerateText` can execute and trigger Agent AbortSignal during `workspace/generateText` flight;
- Deadline, user stop and task terminals do not leave a physical Repo Wiki request or Agent operation;
- The maximum underlying currency of retry is 1;
- Repo Wiki Lane documentation, test and implement the full description of the Host Protocol Wiring package;
- No new second set of Provider/Model/Account authority, no extension of timeout or increased retry cover up failure.

## 9. Implementing the record

The following is the list of the most popular websites in the world: 2026-08-28

- Repo Wiki Independent Client replicates `wireClient()`, the official `interaction/requestProviderRuntimeHeaders` of the Account Provider before entering Ready, and the has been responded to by the Host account service;
- `workspace/cancelGenerateText` enters the same side of the Transport control as `session/stop`, but still waits for the previous order `workspace/generateText` to have an operation controller set up to avoid early cancellation becoming an empty operation;
- Keeping the Services Deadline and Retry unchanged. The real NDJSON test shows that the cancel releases the old request first, and the subsequent ordinary request enters the handler, `maxConcurrentPhysicalRequests === 1`; thus there is no need for newcancelconfirmqueue or Retry Policy;
- Adding a low-frequency lifecyclelog where Runtime Headers requested / applied / failed, without recording a Header or credential form;
- Update Repo Wiki Lane current fact: Lane isolates the process, queue and lifecycle, without isolating the host protocol capability.

verifyresult:

- Repo Wiki Lane, Account Runtime Headers, Services Deadline/Retry are all tested;
- Bootstrap Transport has passed the 13 full-file item, and the Server workspace cancellation oriented test has passed;
- `@pixcode/bootstrap` typecheck, root `pnpm typecheck`, root `pnpm lint`, modified file lint and passed by `git diff --check`;
- CLI Full-Scale `format:check` still reports an existing format baseline file 296, the modified CLI file has been individually formatted and check-free.
