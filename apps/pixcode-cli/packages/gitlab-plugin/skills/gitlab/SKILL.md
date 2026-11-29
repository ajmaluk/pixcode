---
name: gitlab
description: Work with GitLab projects, issues, merge requests, pipelines, and releases through the glab CLI. Use when the user asks to inspect or manage GitLab work from a local repository.
---

# GitLab

Use the GitLab CLI (`glab`) for GitLab work. Prefer read-only commands first, and confirm with the user before any write, approve, merge, close, or release action.

## 1. Check setup

- Prefer the in-app connection: if GitLab is not connected, ask the user to open the GitLab plugin page in PixCode and click **Connect GitLab**. PixCode opens GitLab's authorize page in the browser; the user approves there and PixCode shows the connected account. PixCode prepares the GitLab CLI itself on first connect, so the user never needs to install glab or use a Terminal.
- Verify with `glab --version` and `glab api user` (read only the `username` field). Never print, copy, or ask for tokens, and do not surface raw `glab auth status` output. If the in-app connection is unavailable, the user may run `glab auth login` themselves as a fallback.
- Identify the project from the workspace remote. If the target project or host is ambiguous, ask before acting.

## 2. Inspect work

- Issues: `glab issue list` and `glab issue view <id>`.
- Merge requests: `glab mr list`, `glab mr view <id>`, and `glab mr diff <id>`.
- Pipelines and releases: `glab ci status`, `glab ci view`, and `glab release list`.
- Summarize findings with links or IDs from the CLI output; do not invent statuses.

## 3. Make changes safely

- Create or comment only after the user approves the exact text: `glab issue create`, `glab issue note`, `glab mr create`, or `glab mr note`.
- Approve, merge, close, or reopen only with explicit user approval for that specific action.
- Never force-push, delete branches, edit project settings, or change permissions unless the user explicitly asks and confirms the target.
- After a write, re-read the issue or merge request and report the resulting state.
