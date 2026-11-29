# 02 — VP17/VP18 Top of Windows CI URL Source Server runs in Windows, far away cwd becomes `C:\C:\...`

Status: needs-triage

## phenomena

Windows CI `VP08/VP17/VP18 URL: Metadata None tab, remote task execution, restart and CLI cold recovery` Stabilization failed (pepeline 333740, 335767) with the assertion that remote requests should include additional root skill `E2E_VP17_REMOTE_EXTRA_SKILL`.

## Evidence

Local Windows Recapitulation (2026-11)`desktop-e2e-20261111-101721-987`):

- Remote Source Server Received `sendConversationCommandV4` Participation `workspacePath` It's the original path. `C:\...\url-server\work\repo`.
- Far CLI It's... `pixcode_protocol.session_create.started` Logging `workspacePath` Yes. `/C:/.../url-server/work/repo`,`bootstrap.app.startup.runtime_config.completed` It's... `workingDirectory` Yes. `C:\C:\...\url-server\work\repo`.
- In the captured remote model request, the list of skills is only plugins, and there are no project-level skills.

Reason chain: `normalizeWorkspacePathForIdentity` Take it. `C:\x` It's in. `/C:/x` Write in identity; CLI It's... `resolveWorkspaceRefFromId`(`apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace.ts`) No reverse conversion when retrieve path from identity, Windows `resolve("/C:/x")` Got it. `C:\C:\x`, items skill root and cwd point to non-existent directories.

## Decision

[Remote main chain entrance](../../remote/README.md) Provides that only Linux and Linux are supported at a remote end macOS, Windows host passes WSL Connect. Use example on Windows Runner to start the original URL Source Server, measured an unspecified configuration, not a return of the supported path.

## Pending

- Option A: VP17/VP18 The remote section of the execution skips on the win32 and says in case datalog, VP08 The control end part continues to run in Windows.
- Option B: Product supports the original Windows Source Server, adding reverse conversion of the original path to the original path and updating the remote spec in the shared.

Decision 2026-11: MR!3578 Leave this ticket unprocessed and follow up.
