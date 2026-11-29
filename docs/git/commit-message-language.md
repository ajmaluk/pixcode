# Git Commit Message language generation specification

Updated: 2026-07-07

## Background

When AI generates a Git commit message, it must follow the current UI language. When the user selects a fixed language, that language is used directly; when the user selects "system default", the caller must pass the already-resolved real language.

## Rules

- Only Chinese and English generation languages are currently supported.
- `zh-CN` generates a Chinese subject / body.
- `en-US` generates an English subject / body.
- When the current language cannot be obtained, or the language is not Chinese, fall back uniformly to English.
- Conventional Commit type / scope syntax stays in English, for example `fix(git): fix commit message language`.

## Data flow

- The UI reads the currently resolved `locale` through `usePixCodeIntl()`.
- The Git commit message generation request passes `locale` to the service layer.
- The same request also carries the current session's recent text context; the language rule still follows `locale`, and the session context serves only to understand the change intent.
- If the current session has a file-change summary, the UI also passes `currentSessionFilePaths`; the service layer generates the commit message only from the staged/unstaged changes and diffs matched by those files, avoiding other workspace changes polluting the subject.
- The staged/unstaged file list in the commit dialog is filtered by the same current-session file summary; when "include unstaged changes" is checked, only the unstaged changes corresponding to current-session files are staged and committed.
- The commit dialog's bottom action area uses a Command list carrying "Commit / Commit and push / Push"; the currently selected action can be triggered with the primary shortcut plus Enter — Command on macOS, Ctrl on Windows/Linux.
- The service layer normalizes the language and writes it into the model prompt.
- When a legacy call passes no `locale`, the service layer tries to read the runtime Intl locale; if still unavailable, it uses English.

## Acceptance

- Under a Chinese UI, the generation prompt contains `Current language: Chinese`.
- Under an English UI or an unknown language, the generation prompt contains `Current language: English`.
- When the current session has a file-change summary, the generation prompt's `Changed files` / `Diff excerpts` come only from current-session files.
- When the current session has a file-change summary and "include unstaged changes" is checked, the commit request's paths contain only current-session files.
- After switching the selected bottom action in the commit dialog, the primary shortcut plus Enter triggers the corresponding action.
- Model output must still pass first-line Conventional Commit validation.
