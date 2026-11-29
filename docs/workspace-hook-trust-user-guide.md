# Workspace Hook Trust User Guide

Workspace/project Hooks come from repository configuration and can execute local commands, so they are untrusted by default. Opening a workspace,
enabling the ordinary Hooks master switch, or confirming a deep link does not automatically authorize them.

## Trusting in settings

When a natural event hits an untrusted Hook, the conversation continues as usual and the Hook stays fail closed. A Hook icon appears to the right of the composer permission selector, with a dot at the top-right indicating unread. Clicking the icon shows the pending-review explanation,
and the dot disappears immediately; clicking "Go to review" enters `Settings -> Hooks -> Workspace`, and clicking "Ignore" hides this reminder.
After closing the overlay, the icon can still be clicked to reopen it; a Hook configuration version change or a new session reminds again.

An untrusted row shows "Trust" only to the left of the rightmost configuration switch:

```text
Hook name and command                                      [Trust] [Switch]
```

- Clicking "Trust" establishes a persistent Trust for the current `workspaceIdentity + hookDeclarationDigest`; after success, the button disappears.
- The configuration switch controls only whether the Hook is enabled and neither establishes nor revokes Trust.
- The page provides no one-time authorization, batch trust, or inline revocation.
- Closing settings, timeout, and disconnection all equal "no decision" and do not change Trust.

Trust affects only naturally occurring events afterwards. A SessionStart already skipped due to being untrusted does not run retroactively on the current task's next
message; at the earliest it runs at the next real new task/session SessionStart.

When declared command, matcher, and other semantics change, the digest changes, the new declaration returns to untrusted, and the button is shown again;
unchanged declarations continue to hit the original Trust. `onError: "deny"` (intercepting tool calls when the Hook fails) also counts as execution semantics:
adding or removing it changes the digest; not writing it or writing it as `allow` does not change the digest.

Workspace scripts directly invoked by the declaration are also included, for example `./scripts/check.sh`, `bash .pixcode/hook.sh`,
or the process type `{ "command": "node", "args": [".pixcode/audit.mjs"] }`. After script content changes, that entry returns to untrusted,
and recovers after re-trusting. If a script is modified during a session, that Hook is blocked before every run in this session until the script is restored to the trusted content;
after re-trusting on the settings page, new tasks run with the new content. If it is a PreToolUse guard configured with `onError: "deny"`, tool calls in this session are continuously denied.
When a new task starts and the entry script no longer exists, that Hook cannot be trusted and is skipped, and the guard no longer intercepts tool calls; restore the script and re-trust. After an upgrade, such Hooks need to be re-trusted once.

When the entry script does not exist or cannot be read, there is no reviewable content: that Hook cannot be trusted and does not run, and the settings page explains the reason.
After the script is created or restored to readable, the "Trust" button is shown again according to the actual content. When a trusted script is deleted or becomes unreadable, that Hook likewise stops running.

Only entry scripts participate in the check. Files such as logs and state in the arguments do not participate, and a Hook rewriting them does not invalidate trust.
The following forms cannot identify the entry and keep the original declaration-level trust, with script content changes not triggering re-trust: pipes, `&&`, `cd` prefixes,
quotes, interpreter startup options, wrapper commands such as `npx`/`npm run`, and custom shells. When content binding is needed, move that logic into a script
and invoke it with the direct forms above. On Windows, the `command` type does not do script content binding; use the process form when binding is needed. For the complete rules, see the [Hook trust specification](specs/workspace-hook-trust.md#129-Direct entry script binding d24).

`Allow once` in ordinary tool execution permissions is a separate permission system and does not belong to Workspace Hook Trust.

## worktree tasks

worktree tasks share trust records with the source repository: a Hook trusted in the source repository with identical content in the worktree runs directly.
When a declaration or entry script in the worktree differs from the source repository (for example, the source repository has uncommitted modifications), that entry is pending review in the worktree task.
Clicking "Go to review" in a worktree task makes the settings page list Hooks according to that worktree's files, with a prompt above the list:
"Trust will apply to both the source repository <path> and its worktrees". After clicking "Trust", the task's pending-review prompt disappears.
After manually switching in the scope menu, the settings page returns to listing Hooks by the project home directory.

## Security and recovery

- Managed `deny` always ranks above user Trust.
- When the rollout gate is off, all project Hooks are hard-blocked; existing records are retained but not read.
- Stale task/run/remoteSession/generation/snapshot responses are rejected before writing the Trust store.
- Desktop continuous and mobile replayable use the same Runtime authoritative review binding; reconnection cannot expand authorization.

To revoke an existing record, use a trusted management/CLI entry to revoke by exact digest; the configuration switch does not carry revocation semantics.

### Trust store corruption (`workspace_hooks_trust_store_corrupt`)

The persistent Trust store (`~/.pixcode/security/workspace-hook-trust-v1.json`, redirectable by user config
`storage.dir`) is parsed by the complete strict schema: JSON syntax errors, a missing `schemaVersion`,
records missing required fields (`decision` / `grantedAt` / `digestAlgorithm`, etc.), illegal timestamps, unknown
fields, and the like are all judged corrupt and fail-closed —— all consumers (Settings UI, Runtime admission, CLI)
reach the same conclusion on the same file; under corruption no `trusted_persistent` is displayed, and all Hooks are skipped by the untrusted
soft gate.

`pixcode hooks trust status` explicitly returns
`reasonCode: workspace_hooks_trust_store_corrupt` for a corrupt store (rather than `pending_trust`), and `grant` /
`revoke` are rejected until repaired. On first read, the corrupt file is renamed to
`workspace-hook-trust-v1.json.corrupt-<timestamp>`; recovery: restore that file from backup, or after confirming
it need not be retained, delete the `*.corrupt-*` residual files to rebuild an empty store, then re-run grant.

## Manual acceptance

The repository provides a harmless fixture:

```bash
node scripts/create-workspace-hook-trust-uat-fixture.mjs
```

For the complete procedure and expected results, see
[`workspace-hook-trust-manual-acceptance.md`](./testing/workspace-hook-trust-manual-acceptance.md).
