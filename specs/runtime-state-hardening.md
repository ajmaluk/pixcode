# Runtime state hardening

Status: implemented with this change.

## Permission request mirror

Owner: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`.

- The service keeps a mirror of CLI permission/elicitation requests only to emit the legacy
  session event and to answer the protocol request.
- A request leaves the mirror when the client is invalidated, the runtime shuts down, or a
  V4 `resolveInteraction` command is accepted for that session/interaction. There is no
  timeout-based cleanup.
- Denied, allowed, and cancelled interactions all use the same V4 command, so all three
  paths remove the mirror entry. The memory diagnostic `agent.pendingPermissions` must not
  grow monotonically with handled requests.

Acceptance: run a permission request, allow it, then deny another; the memory diagnostic
returns to the baseline pending count after both commands instead of growing by two.

## Legacy task-index metadata

Owner: `packages/services/src/session/taskIndexRepo.ts`.

- Current `pixcodeTaskMetaSchema` validation stays authoritative for new rows.
- Legacy rows may lack `taskId`/`traceId`/`title`/`workspacePath`/timestamps or carry an old
  `mode`. Before validation, fill identity fields from the row's scalar columns and
  normalize the legacy mode. Do not accept unknown or invalid new fields silently.
- A row that still fails validation keeps the existing column-derived fallback and logs a
  warning, but a parseable legacy row no longer emits the schema error on every startup.
- Existing task titles, ownership, and rewind data are never rewritten by reading.

Acceptance: a legacy row with only `mode`/model fields is read as a task with the row's id,
workspace, and timestamps; startup does not emit `Reading task index meta_json is illegal`
for it.

## Client scenes availability

Owner: `packages/services/src/client-scenes/clientScenesService.ts` (and its UI caller).

- A 404 from `/api/v1/client/scenes` means the deployment does not provide the feature.
  Cache that negative result for a bounded interval (5 minutes) and return the existing
  empty/absent result without issuing another request or logging a stack for every poll.
- Successful responses clear the negative cache. Network errors keep their existing retry
  behavior; only a definitive 404 is treated as unavailable.
- The polling/subscription owner is unchanged.

Acceptance: with the production endpoint returning 404, the app makes one request per
negative-cache window and does not log repeated stack traces; a later successful response
restores normal behavior.

## Settings IPC fan-out

Owner: `packages/ui/src/hooks/useSettingService.ts`.

- Register one `platform.onSettingsChanged` listener per platform instance, not one per
  hook consumer. Fan out to the mounted consumers and dispose the IPC listener when the
  last consumer unsubscribes.
- Consumer behavior (refresh the shared snapshot) is unchanged.
- `MaxListenersExceededWarning` for `pixcode:settings-changed` must not appear with many
  settings consumers mounted.

Acceptance: open all settings sections; no max-listeners warning; unmounting settings
releases the single listener.

## File rewind dialog

Owner: `packages/ui/src/v4/ConversationFileRewindDialog.tsx` and its caller.

- After `applyFileRewind` is accepted, the dialog closes. A failed command keeps the dialog
  open and shows the error.
- The file summary panel continues to own the accepted/reverted state.

Acceptance: click Undo files on a safe turn; files revert, the dialog closes, and the
summary shows the reverted state.
