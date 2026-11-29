# Git UI Development Status

Updated: 2026-07-07

## Current Goal

The current stage has connected the Git pane's "read real repository changes" main path and restored top lightweight write-operation entries. The current goal lets users, without leaving current workspaces, both keep browsing changes and complete commits or pushes through top entries.

## Commit Message Generation Model Path

- The top "Commit" dialog uses compact lightweight operation panels with standard overlays: current branches and this selection scope's `+/-` statistics at the top, commit-message input areas in the middle, and commit action lists at the bottom.
- Dialog tops' current-branch entries reuse `GitBranchSwitcher`; clicking expands only switchable local branch lists; after successful switches, current branches' commit scopes are re-read, avoiding continued display of old branches' staged / unstaged snapshots.
- Dialog-top `+/-` statistics prefer reusing current conversations' file-modification summaries, avoiding amplification by other uncommitted workspace changes when current conversations changed few files; only without conversation summaries do they fall back to current commit scopes' Git statistics.
- Commit-message input areas support manual filling and click-icon generation first; if users directly click `Commit` / `Commit and push` with empty messages, the UI first generates Conventional Commit messages before continuing actions.
- Commit panels include unstaged changes by default; users can turn off `Include unstaged changes`, at which point commits, statistics, and generated messages reference only staged changes.
- Generated commit messages carry current sessions' recent user / assistant text context with requests, letting models understand this round's modification intent; context is trimmed by message and character counts, and generated results must not explicitly write meta-narration such as "according to the conversation" or "as the user requested".
- Commit-message generation reuses current workspaces' current model selections; Git services handle only reading Git status/diff, constructing constrained prompts, and validating Conventional Commit output.
- Model call paths unify as `Git service -> IPixCodeAgentService -> PixCode Protocol workspace/generateText -> AgentRuntime -> modelAdapter.generateText`.
- The UI no longer prefetches Start Plan / pixcode-plan request-period authentication material for commit-message generation, nor passes scoped runtime headers to Git services.
- Start Plan request-period runtime headers refresh automatically through `providerRuntimeHeaders.request` before each real `modelAdapter.generateText` request in AgentRuntime; this mechanism matches ordinary conversations, prompt enhancement, and other independent model requests.
- Git services no longer directly connect OpenAI / Anthropic compatible HTTP endpoints, nor parse provider responses / SSE; after protocol layers return plain text, Git services clean output and converge errors.

## Completed UI

### 1. Top Entry

- The `WorkspaceHeader` top toolbar has integrated Git entries
- When current workspaces can detect `+/-` line statistics, the top displays integrated capsule buttons of "Git icon + +/- statistics"
- Those statistics display even when Git panes are unopened, avoiding users needing to open Git first to know changes exist
- Clicking entries opens or closes right Git panes

### 2. Right Git Pane

- Git reuses existing right shared panes in the same slot as browser / code-viewer
- Pane tops retain titles and close buttons
- Body areas have converged to lighter single-column reading modes, avoiding stacking too many operation areas initially

### 3. Top Git Operation Entry

- In the `WorkspaceHeader` top toolbar, "Commit or push" capsule entries are added left of terminal toggle buttons
- Main buttons prioritize executing `Commit` by current Git states, executing `Push` when no uncommitted changes exist but pushable commits do
- Entries' right sides no longer provide three-dot / dropdown menus, avoiding splitting commit and push entries into two parallel paths
- `Commit` opens independent commit dialogs, staging and committing all current workspace-scope uncommitted changes together by default
- Commit dialogs additionally provide `Commit and push`, immediately reusing the same Git service to push current branches after successful commits
- `Push` opens independent push dialogs executing real `git push`; when current branches lack upstreams, first pushes automatically add `--set-upstream`

### 4. Source Switching

- Supports 4 sources:
  - `Unstaged`
  - `Staged`
  - `All branch changes`
  - `Last round changes`
- Currently selected sources are managed lifted by `App`, guaranteeing top-entry statistics and Git pane content always come from the same source

### 5. File Lists and Diffs

- List items display workspace-relative full paths
- File items support expansion / collapse
- After expansion, inline diffs display directly without redisplaying paths and `+/-` statistics
- Non-`Unstaged` items display status badges by section, such as `Untracked`, `Conflicted`, and `Staged`
- Diffs use existing `PatchDiff` components and reuse code-preview theme configurations

### 6. File Tree Sidebar

- Clicking "Show file tree" expands directory sidebars on Git panes' right
- Sidebar widths support drag adjustment and retain latest dragged widths
- Sidebar tops provide "Filter files..." search boxes, instantly filtering by current directory trees' file relative paths
- Sidebars display directories and file leaf nodes; filtering retains hit files' ancestor directories for continued hierarchical location
- Selecting directories filters main-area file lists
- Selecting file leaf nodes converges main areas to those single files; clicking currently selected directories or files again returns to complete lists
- File trees support directory collapse / expansion

### 7. Conversation Input Area Bottom Bar

- Conversation input boxes now retain only editing-related controls (input areas, attachments, send / stop buttons)
- Current agents, current models, mode settings, and token context statistics are split from input-box shells into unified bottom bars below input boxes
- Git branch-switching entries share that bottom bar with those state controls, fixed at the far right, reducing input-box internal horizontal crowding
- Current agent icons prefer following "currently viewed tasks' providers", avoiding display/real-session inconsistency when switching to historical / fork tasks

## Current Data Sources

### Real Git Data

These sources have integrated real `IGitService`:

- `Unstaged`
- `Staged`
- `All branch changes`

Wiring:

- `useGitRepository` uniformly reads `refresh / getChanges / getBranchComparison` through `services.gitService`
- `App` pulls real repository snapshots once, with headers and Git panes reusing the same state, avoiding repeated Git command execution
- Single-file diffs call `getDiff` on demand in Git panes, avoiding top-entry statistics triggering full diff reads

### Semi-Real Data

- `Last round changes` preferentially reuses current tasks' per-turn file snapshots and summaries in the PixCode task store
- This is the current UI's data source closest to real agent output

## Current Interaction Boundaries

The current version is still not a complete Source Control workbench, but the top has released lightweight write operations:

- Frontend `commit` integrated
- Frontend `push` integrated
- Frontend `create branch` integrated

Write operations still unreleased:

- No frontend `stage / unstage / discard`
- No commit areas or batch-operation areas

Integrated read-only capabilities:

- Real `git status`
- Real branch comparison
- Real single-file diffs
- Real `user.name / user.email` reads (current UI does not display them yet)

`packages/ui/src/hooks/useGitActions.ts` remains a placeholder extension point; later service integration can continue reusing this action abstraction layer.

## Key Implementation Files

- `packages/ui/src/App.tsx`
- `packages/ui/src/v4/ConversationComposer.tsx`
- `packages/ui/src/GitBranchSwitcher.tsx`
- `packages/ui/src/GitActionMenu.tsx`
- `packages/ui/src/WorkspaceHeader.tsx`
- `packages/ui/src/GitPane.tsx`
- `packages/ui/src/git-action-menu/display.ts`
- `packages/ui/src/hooks/useGitRepository.ts`
- `packages/ui/src/lib/workspaceSidePane.ts`
- `packages/services/src/git/gitService.ts`
- `packages/services/src/git/repo/gitCliRepo.ts`

## Current Verification Status

- `pnpm typecheck`: the current repository does not fully pass, with existing shared import / MCP typing errors not introduced by this round's Git UI changes
- `pnpm lint`: repository-level `oxlint` still has existing warnings; this round's changed files passed `oxlint` separately
- `pnpm exec vitest run packages/services/test/gitService.test.ts packages/ui/test/gitActionMenuDisplay.test.ts packages/ui/test/gitBranchSwitcherDisplay.test.ts`: passed

## Follow-Up Suggestions

1. Decide whether Git panes restore `stage / unstage / discard` and batch-operation areas
2. Add more empty states, failure states, and permission prompts for top commit / push menus
3. Continue polishing interactions for empty Git, non-repository, and Git-unavailable scenarios
