# managed-worktree-shared

Shared rules for managed worktrees, shared by Host (`services`) and CLI; see `docs/git/worktree.md` §5.3 and `docs/specs/workspace-hook-trust.md` D23.

- `layout`: Pure path calculation for the managed root `<dataBaseDir>/.pixcode/worktrees/<bucket>/<name>`, without IO.
- `resolveWorkspaceHookTrustIdentity`: Single source of truth for Hook Trust identity. Remote identities preserve the host namespace and use `workspacePath` as the path (reusing shared `remoteWorkspaceTrustIdentity`), bypassing local/worktree branches. Local managed worktrees map back to the corresponding source repository path after verifying `.git` file, gitdir backlink, commondir, source repo `.git`, and realpath; if any step fails, returns its own path (no inheritance).
- File reads are performed exclusively through the caller-injected `WorkspaceHookTrustIdentityFs` port; this module does not access the filesystem directly.
