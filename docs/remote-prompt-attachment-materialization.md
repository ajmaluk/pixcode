# Remote prompt attachment materialization

> **Current status**: The `pixcodeTaskService.sendPrompt` description in the first paragraph below is retained as pre-V4 fault background;
> the current implementation follows the "V4 eager staging" section and `IPromptAttachmentTransferService`.

## Background

In WSL/SSH/Docker remote workspaces, the desktop renderer and host still run locally, while the PixCode Agent runtime runs remotely. `PixCodePromptAttachment.localPath` previously only expressed "a local path", without indicating whether that path belonged to the desktop host or the remote runtime.

This breaks the following chains under WSL remote:

- After long text paste exceeds the threshold, desktop main first writes to the Windows-side `.pixcode/tmp/paste-attachments/...`, then sends the Windows `localPath` as a file attachment.
- Desktop file selection, dragged files, and large images also prefer sending `localPath` to avoid base64 amplification.
- If image attachments with local cache paths enter the remote runtime, subsequent tools reading by that path will access the wrong machine's file system.

After the remote agent receives these attachments, it will `stat/read` that `localPath` in the remote runtime's file system. Reading `C:\Users\...` or other host paths in WSL will fail, manifesting as unreadable pasted content/attachments.

## Constraints

- Do not let agent/core runtime understand Windows paths; core should only read paths accessible on its own machine.
- Do not revert large files and long text to inline/base64, avoiding re-amplifying RPC payloads and prompt context.
- Desktop local workspaces continue using `localPath` as-is.
- Remote workspaces complete attachment materialization before crossing the host -> remote boundary, keeping the web remote shared-host chain without starting a separate runtime.

## Design

When the desktop host wraps the remote `pixcodeTaskService.sendPrompt`, it materializes prompt attachments:

1. Scan `attachments` for attachments with `localPath`.
2. Upload host-readable attachments to a user-private temporary directory readable by the remote runtime: `~/.pixcode/tmp/prompt-attachments/<trace>/<random>/...`.
3. Replace the attachment `localPath` with the uploaded remote path, then call the remote `sendPrompt`.
4. Retain `sourceKind: "clipboard-text"`; long text paste remains a deferred file reference, without stuffing it into the prompt body early.
5. If the prompt body contains replaced attachment paths, synchronously replace them with remote paths as well, avoiding scenarios such as cached images prompting the model to read host paths.

This is only a boundary fix. A more complete long-term protocol semantics could add an attachment locality field, explicitly encoding host-local, runtime-local, and inline sources.

## V4 eager staging

The V4 composer no longer waits until send is clicked to materialize. After selecting a host-local attachment, the renderer immediately requests staging from the Local/Remote Host carrying the current workspace scope through
`IPromptAttachmentTransferService`; the service publishes connection-level progress by operation id and supports cancel/cleanup.

```text
renderer composer (Desktop continuous / Mobile shared-host replayable)
  -> current window existing Host attachment
     ├─ local: local transfer, localPath zero-copy, staged=false
     ├─ SSH/WSL/Docker: attachment-scoped transfer
     │    -> file transfer capability of SourceServerConnectionManager current generation
     │    -> same Transport Adapter / backend exec + upload(progress, signal)
     │    -> Source user-private ~/.pixcode/tmp/prompt-attachments/..., staged=true
     └─ Server dev direct: keep original Source service; do not open desktop localPath staging

attachment close / Source generation change -> abort incomplete operations + cleanup unadopted files
adopted -> CLI-accepted ref lifecycle, not deleted by attachment close
```

### R3 Wiring and Lifecycle (2026-09-16)

Root cause: When R3 removed the old mixed service factory, it also deleted cross-machine staging; full forwarding pointed to the Source's
`createLocalPromptAttachmentTransferService`, which only returns the original `localPath` and `staged:false`.
This is missing file-system boundary conversion and cannot be fixed by restoring local JWT, removing composer protection, or faking staged.

Cross-machine staging is managed by the current Window Host's owning attachment, not an ordinary business RPC that Source Core can execute directly.
When the Host exposes an attachment it overrides `IPromptAttachmentTransferService`; the Source service in the RPC contract is retained for Source local path semantics. Only SSH/WSL/Docker attachments provide cross-machine capability.
The Transport Adapter exposes only narrow `exec/upload` capability, reusing the established backend; the Manager binds capability to the current
online connection, new operations on old generations fail-closed, without creating new SSH/WSL/Docker connections or Agents.
The Source's Provider, JWT, and file/session state remain remotely self-held, without reverting to the old mixed authority.

- Operation records exist only within the attachment; the Host trusted scope validates workspaceIdentity, workspacePath,
  remoteSessionId, rejecting cross-scope staging. Main/relay stores no progress, tasks, queues, or copies.
- Retries with the same operationId first invalidate the old record and abort; late results can only clean up themselves, not delete new records.
- cancel/cleanup/dispose first synchronously removes the record and aborts; even if upload succeeds late it must not publish ready and must reclaim the file.
- Attachment close performs the above closure for all unadopted operations; adopt removes the staging record, retaining CLI-accepted references.
  During network outage cleanup is best-effort, with the 24-hour janitor continuing to clean residual files; do not reconnect or switch lines for cleanup.
- Desktop uses continuous; mobile still only attaches to existing Hosts, with paste temporary files following the same staging contract;
  inline bytes continue through the existing V4 attachment transaction. Staging does not change stream/queue/replay semantics.

- Identity isolation uses `workspaceKey = workspaceIdentity?.trim() || workspacePath`; remote connection routing continues passing `remoteSessionId`.
- When the composer determines whether an attachment must be remotely materialized, any non-empty `workspaceIdentity` is treated as a remote target
  fail-closed, without requiring the identity to be recognizable by the current parser; `remoteSessionId` also directly proves the target is remote.
  When identity is established but session id is not yet injected, host-local attachments must stay in `waitingSession` until the
  session is ready before staging; non-canonical/new-format identities must not degrade to local `localPath` zero-copy during the injection window.
- SSH/WSL/Docker workspace session service accessors must explicitly use the remote
  `promptAttachmentTransferService`. This service must not be inherited from local `baseServices`, otherwise eager staging
  would complete on the desktop locally and hand host paths such as `/Users/...`, `C:\Users\...` as-is to the remote CLI.
- Remote host-local attachments calling `stage` must obtain `staged: true`. `staged: false` means the transfer service
  did not cross the host -> remote file system boundary; the composer must fail-closed and maintain the send gate, without wrapping the returned
  host path into a ready `AttachmentRef`.
- In-progress staging records belong to the Local/Remote Host carrying that workspace scope; relay/main maintains no mirror.
- After successful sending, mark the staged file as adopted for the runtime to read in the current session/queue; deletion or cancellation before sending cleans up immediately.
- Eager stages without explicit cleanup are reclaimed by the 24-hour janitor, avoiding residual files from renderer crashes/disconnects.
- When SSH SFTP fails and falls back to exec pipe, retain the same operation id with progress not regressing; WSL/Docker also use the same progress/cancel contract.
- After runtime generation change, unsubmitted refs are treated as invalid and the renderer re-stages per attachment retry budget; `AttachmentRef`s already in the CLI queue/transcript remain managed by CLI authoritative state.

Regression tests must inject different transfer service instances for local and remote accessors, and assert:

- Local workspaces select the window Local Host instance, `stage` returns `staged: false` and retains the local `localPath`,
  without calling `IRemoteBackend.upload`.
- Ordinary remote workspaces select the remote instance to trigger `IRemoteBackend.upload`.
- Server remote workspaces retain server-authoritative accessors, with all services provided remotely.
- When remote identity (including non-canonical/new-format identities not yet recognized by the current parser) is known but `remoteSessionId`
  is temporarily missing, host-local files remain waiting; after id injection only remote `stage` is called, without passing through local
  `attachmentPut`/zero-copy paths.
- When remote `stage` returns `staged: false`, the attachment enters permanent failed and `prepareForSend` returns null.

## State and Multi-Client Boundaries

```text
desktop remote composer (renderer-local draft)
  | workspaceIdentity=remote:*, remoteSessionId temporarily missing
  v
waitingSession --remoteSessionId ready--> queued/uploading
  |                                      |
  |                                      v
  |                              remote transfer stage
  |                                      |
  |                         staged:true  |  staged:false
  |                              ready <-+-> permanent failed
  |                                           |
  +-------------------------------------------+-> prohibit sendText admission

mobile /remote
  -> continues attaching to desktop existing shared host
  -> creates no new runtime, stores no attachment state in relay/main
  -> replayable only recovers admitted conversation intents, not renderer-local upload progress
```
