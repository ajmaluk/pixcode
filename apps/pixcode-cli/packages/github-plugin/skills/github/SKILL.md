---
name: github
description: Work with GitHub repositories, issues, pull requests, checks, and releases through the gh CLI. Use when the user asks to inspect or manage GitHub work from a local repository.
---

# GitHub

Use the GitHub CLI (`gh`) for GitHub work. Prefer read-only commands first, and confirm with the user before any write, merge, close, or release action.

## 1. Check setup

- Prefer the in-app connection: if GitHub is not connected, ask the user to open the GitHub plugin page in PixCode and click **Connect GitHub**. PixCode opens GitHub's authorize page in the browser; the user approves there and PixCode shows the connected account. PixCode prepares the GitHub CLI itself on first connect, so the user never needs to install gh or use a Terminal.
- Verify with `gh --version` and `gh api user --jq .login`. Never print, copy, or ask for tokens; do not run `gh auth token` or `gh auth status` output that includes token lines.
- Identify the repository from the workspace remote or `gh repo view`. If the target repository is ambiguous, ask before acting.

## 2. Inspect work

- Issues: `gh issue list`, `gh issue view <number>`, and `gh issue status`.
- Pull requests: `gh pr list`, `gh pr view <number>`, `gh pr diff <number>`, and `gh pr checks <number>`.
- Actions and releases: `gh run list`, `gh run view <id>`, and `gh release list`.
- Summarize findings with links or numbers from the CLI output; do not invent statuses.

## 3. Make changes safely

- Create or comment only after the user approves the exact text: `gh issue create`, `gh issue comment`, `gh pr create`, or `gh pr comment`.
- Request reviews, approve, merge, close, or reopen only with explicit user approval for that specific action.
- Never force-push, delete branches, edit repository settings, or change permissions unless the user explicitly asks and confirms the target.
- After a write, re-read the issue or pull request and report the resulting state.
