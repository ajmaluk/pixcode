# CUA `request_access` live permission onboarding Spec

- Date: 2026-08-25
- Status: in implementation
- Related: producer `pixcode-cua` !576, consumer PixCode !2315

## Product contract

`request_access` is a read-only permission snapshot and does not directly trigger a native prompt. On macOS, the Producer provides versioned state in the namespaced `_meta` of a successful result; the Consumer generates one permission observation only when official-CUA authority, the exact tool name, the strict schema, and a local `desktop-continuous` live event all hold simultaneously.

```text
live official request_access
  -> typed metadata
  -> authority-gated CLI projection
  -> desktop-only live observation
  -> fresh Host status
  -> PixCode confirmation
  -> fresh Host status
  -> existing onboarding
  -> Helper restart + refresh

history / recovery / mobile / remote / ordinary error -> no side effect
```

## State and side effects

- Accessibility `denied` and `stale` and Screen Recording `denied` are definite permission gaps; `unknown` does not trigger onboarding for that permission.
- Any local live task managed by a current desktop window can trigger it; the task need not be visible or its workspace currently active.
- The same `workspaceKey + sessionId + turnId + missingPermissions` is confirmed only once; concurrent observations merge while confirmation or onboarding is in progress. A new `request_access` in a future new turn may remind again.
- Both before and after confirmation, `getStatus(..., {includeFunctionalProbes:false})` is called, and only fresh state decides the permission list.
- When both are missing, the order is fixed as Accessibility, then Screen Recording.
- User cancellation does not open system settings; after authorization returns, only the corresponding Helper is restarted and its status refreshed under the existing owner contract.
- No conversation command is called, no automatic continuation occurs, and neither `request_access` nor prior actions are replayed.

## Delivery and identity boundaries

- The Wire observation is generated only by a live `ToolCallResult` and enters no snapshot, transcript, or recovery.
- A trusted `desktop-continuous` renderer can subscribe; `web-remote-replayable` returns empty events.
- `workspaceKey = workspaceIdentity?.trim() || workspacePath` is used for isolation; execution and Helper queries continue to use `workspacePath`. A workspace carrying a `remoteSessionId` or remote identity is pruned directly.
- A third-party MCP with the same name, malformed metadata, an ordinary `permission_denied`, historical `CUA_PERMISSION_REQUIRED` text, and the Tool Card JSON parser can none of them trigger it.

## UI

The global ConfirmDialog and existing onboarding are reused; no new modal system is added. The copy explains that the running computer-operation task needs macOS permission, with actions "Go to authorize / Not now". A background window only queues the confirmation dialog and does not actively steal focus.

## Verification

- Producer: metadata schema, unchanged text, read-only/cross-platform fail closed.
- Core/Protocol: authority, tool name, strict schema, live-only, and clientMode boundaries.
- UI: fresh-state double check, concurrent merging, same-turn deduplication, cancel/confirm, Helper recovery, and zero task replay.
- E2E: background task, cold restore, mobile replayable, and ordinary-error representative cases.
