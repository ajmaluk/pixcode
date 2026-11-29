# Explore Subagent Provider Runtime Headers Routing Notes

## Background

Desktop subscribes to dynamic session events through the parent task's sessionId. An Explore subagent creates an independent child sessionId inside the CLI for child-session events, persistence, and trace archiving.

Start Plan / account-provider Start Plan needs to refresh `provider-runtime-headers` before each real model request, such as one-time headers required for official-version request security validation. This refresh is not an ordinary session event and does not pass through `mirrorSubagentToolEvent` to mirror back to the parent task; it is an independent PixCode Protocol request.

## Problem

Before the fix, an Explore subagent reused the parent runtime's `providerRuntimeHeadersPort`, but the refresh request was initiated by the child runtime, so the request carried the child sessionId.

After desktop agent service receives a `provider-runtime-headers` request, it dispatches a dynamic event by the sessionId in the request; the UI subscribes only to the parent task's sessionId and does not subscribe to `sess_subagent_agent_*`. As a result, the subagent's runtime headers request lands on an unlistened child session channel, the renderer does not process the request or call `respondProviderRuntimeHeaders`, and the subagent's model request keeps waiting until the user stops it or the request is canceled.

## Fix Principles

The Explore subagent's child sessionId is still retained for CLI internal ledgers:

- Child session event persistence still writes to the child sessionId.
- Subagent lifecycle / tool events still mirror to the parent task under existing logic.
- Trace context and parentSessionId relationships are unchanged.

Only when the subagent externally calls `providerRuntimeHeadersPort.refreshBeforeModelRequest` is the request sessionId changed to the parent task's sessionId. This routes the runtime headers request to the parent task channel already subscribed by desktop UI, consistent with existing `mirrorSubagentToolEvent` external semantics: user-visible blocking interactions from subagents belong to the parent task.

## Impact Scope

This fix affects only model requests requiring `provider-runtime-headers`, currently mainly Start Plan / account-provider Start Plan. It does not change session storage primary keys or write child session persistence data into the parent session.

If other independent blocking protocol requests for subagents are added later, it is also necessary to explicitly judge whether they should route to the child session or parent task session; do not assume eventSink mirroring covers protocol requests.

## 2026-09-08 Request Isolation

The desktop production consumer is now a workspace-resident controller; parent session routing continues to be retained.
Runtime headers responses return through a unique requestId to the subagent's current model call, and the Host no longer rewrites parent runtimeModel with the child model.
Each child/parent model call owns an independent request-period retry budget and does not share it; parent user input is not edited and completed tools are not replayed.
