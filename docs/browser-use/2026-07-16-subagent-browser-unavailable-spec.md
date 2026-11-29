# Subagent Browser Use session boundaries

> Since 2026-10-09 subagents can use Browser Use; the former restriction "subagents always fail closed, uniformly reporting
> `Browser is not available in subagent`" has been removed. This file keeps its original path, with content written to current actual behavior.

## Background

The host `node_repl` MCP is a general JavaScript kernel process shared by the main agent and subagents as one MCP process.
Browser Use needs host control of a desktop window or the CLI managed headless runtime, so tab ownership, workspace,
and clientMode must all trace back to some session the client recognizes.

The desktop determines tab ownership and which conversation expands the browser panel using the `sessionId` in the request. Specifically
`sessionId === the current conversation's ownerTaskId`, see `packages/ui/src/lib/workspaceSidePane.ts`
(`applyBrowserUseSidePaneEvent`). The desktop does not recognize a subagent's child session id. If a tab were opened with a child session id,
the panel would not expand and the tab would appear in no conversation, becoming an invisible orphan. Core `Agent` subagents' browser requests therefore take the **current conversation (parent session)** as tab ownership.

## Scope

- Core `Agent` subagents: `taskType: "subagent_child"`, `runtimeScope: "subagent"`, the subject of this document.
- Dynamic-workflow (dwf) subagents: `taskType: "workflow_child"`, still using the child session's own tabs, closed with the tabs at run dispose. See "Subagent sessions" in `apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md`, and contract 4 of `docs/pixcode-protocol-model-backed-control-requests.md`.

## Target semantics

- The main agent's Browser Use behavior is unchanged.
- Subagents can initialize, discover, read documentation, and operate Browser Use with the same API as the main agent.
- Subagents share the same set of tabs as the current conversation:
  - `tabs.list()` and `user.openTabs()` can see all browser tabs in the current conversation, including those opened by the main agent and by the user.
  - Tabs a subagent newly opens or selects expand automatically in the current conversation's browser panel, just as when the main agent opens a tab.
- Workspace (`workspaceIdentity` / `workspacePath` / `remoteSessionId`) and `clientMode` both come from the parent session,
  so desktop continuous and mobile replayable boundaries match the parent session.
- Subagents do not proactively close tabs:
  - When a subagent's turn ends or its run ends (completion, failure, or cancellation), no `turnEnded` / `closeSession` is sent to the desktop;
  - Tabs are handed to the parent session's own lifecycle (control is released at parent turnEnded; tabs do not close);
  - Subagent run end only revokes the child session registration; afterwards, Browser requests with that child session id are rejected just as if never registered.
- When a later `SendMessage` resumes the same subagent, it re-registers and can see the tabs still remaining in the conversation.

## Call path

```text
parent runtime                  shared node_repl MCP        bootstrap broker (one state per server context)     Desktop
  | Agent tool → spawn child          |                             |                                          |
  | forChildSession(child, parent,    |                             |                                          |
  |   tabOwner:"parent") ------------------------------------------>| childSessionParents[child]=parent        |
  |                                   |                             | parentTabOwnerChildren += child          |
child runtime                         |                             |                                          |
  | js(session_id=child,              |                             |                                          |
  |    runtime_scope=subagent) ------>| bridge only checks binding not expired |                                          |
  |                                   | list/execute(child) ------->| requireSession(parent) → workspace/mode  |
  |                                   |                             | issues sessionId=parent (tab ownership)------->| conversation tab; panel expands by
  |                                   |                             | connection recorded under parent        | ownerTaskId=parent
child turn / run ends                 |                             |                                          |
  | child-port turnEnded / closeSession -------------------------------->| sends no lifecycle; closeSession only revokes registration    |
parent turn ends                      |                             |                                          |
  | turnEnded(parent) --------------------------------------------->| sent to browsers the parent used (incl. child's) ->| releases control, tabs kept
```

## Implementation constraints

- The `node_repl` browser bridge and bootstrap node_repl broker no longer reject requests by `runtime_scope`. The broker
  still validates the private socket token first, and authoritative sessionId validation is left to `BrowserControlPort`'s `requireSession`.
- The ownership mode is declared in `tabOwner` of `BrowserControlPort.forChildSession({ childSessionId, parentSessionId, tabOwner })`:
  `"parent"` for core Agent subagents, `"child"` (default) for dwf subagents. Whether a child session can
  resolve depends only on whether the parent runtime called `forChildSession`; the parent session is never guessed from the session id's shape.
- In `tabOwner: "parent"` mode, the broker records connections under the parent session, so browsers a subagent used can also receive
  the parent session's turnEnded / closeSession.
- When the port has no `forChildSession` (CLI headless CDP), the subagent uses the parent port directly, tabs land in the child session's own scope, and
  the child session closes at subagent end. Headless has no UI panel.
- Cleanup failures only log warn and do not block the subagent result returning to the parent agent.
- A background subagent and the parent session may operate the same set of tabs simultaneously, consistent with the "shared conversation tabs" semantics, with no extra locking.
- Computer Use's subagent restrictions are unchanged (`docs/cua/2026-08-18-subagent-computer-use-unavailable-spec.md`).

## Acceptance

- Calling the Browser bridge under subagent scope no longer throws, and initialization entry points are usable.
- After `forChildSession` registration with `tabOwner: "parent"`, the child session's list/execute issue the parent session's sessionId,
  with workspace and clientMode both from the parent session; the child port's turnEnded / closeSession send no desktop requests; after registration revocation
  child session requests are rejected; the parent session's turnEnded reaches browsers the subagent used.
- The parent runtime calls `forChildSession({ childSessionId, parentSessionId, tabOwner: "parent" })` for the subagent,
  and after the subagent ends calls closeSession on the child port (revoking registration only).
- Desktop E2E (BAB01 / BU-E2E-012):
  - The child can list the main agent's Tabs, and newly opened Tabs are visible in the current conversation panel;
  - After returning to the main agent, the original Tab's state is still `parent-before`, and the Tab the child opened is still in `tabs.list()`.
