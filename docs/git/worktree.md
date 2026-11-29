# Git Worktree Tasks (First Version)

Updated: 2026-11-04
Status: Implemented in `feat/managed-worktree` per "worktrees are just session cwds"; the old model (one workspace per worktree) implementation was overturned per §14. Post-review additions on 2026-11-04: directory concepts and naming (§2.1), forks bringing uncommitted changes (§3.6), deletion leases (§8.3). Desktop E2E is in manual-review pending review (§12).

## 1. Document Positioning

This document defines the first worktree feature version's product behavior, responsibility divisions, data sources, timing, and acceptance scenarios. Implementations follow this document; after implementation, update this document to current facts without separate summary documents.

The first version does only three things:

1. When creating new tasks, choose to run in a new worktree.
2. When forking tasks, choose to place subtasks in a new worktree.
3. Manage PixCode-created worktrees: view, open, delete.

### 1.1 Core Model

**Worktrees are not new workspaces; they are just session cwds.** Workspace keys, CLI processes, tabs, drafts, and sessions-index all belong to original projects.

```text
Project workspace (workspace key = project main directory)
 └─ 1 project CLI process
     ├─ Session A  cwd = project main directory
     ├─ Session B  cwd = <managed root>/1298/z-code   ← worktree task
     └─ Session C  cwd = <managed root>/3f2a/z-code   ← fork-to-worktree subtask
Sidebar, tabs, drafts, sessions-index: all under the project
```

### 1.2 Not Done

| Not Done                                                                                      | Notes                                                                                                    |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Migrating tasks between local and worktrees                                                   | Task cwds are fixed after creation                                                                       |
| Creating new tasks in existing worktrees                                                      | Only when forks choose "fork in the current worktree" do subtasks share parent tasks' worktrees          |
| Bringing uncommitted changes when creating new tasks                                          | New tasks check out clean worktrees from selected branches; forks bring them (§3.6)                      |
| setup / cleanup scripts; special handling for dependency directories (such as `node_modules`) | Dependencies need users installing them in worktrees themselves; ignored files copy only per §3.4's list |
| Automatic cleanup, pre-deletion snapshots, recovery                                           | Only manual deletion is supported                                                                        |
| Worktree settings pages, custom root directories                                              | Root directories are fixed, see §6.3                                                                     |
| Persisting in-creation records to disk, post-restart recovery                                 | In-creation records live only in Host memory, see §3.9                                                   |
| Model-callable worktree tools, workflow isolation                                             | Responsibilities reserve ports per §5; workflows' `isolation: "worktree"` keep reporting unimplemented   |
| Creating in remote projects (SSH / WSL / Docker)                                              | Remote and phone hide creation entries; existing worktree tasks view and use normally                    |

## 2. Terminology

| Term              | Meaning                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| worktree          | Git linked worktrees PixCode creates under managed root directories                              |
| Source repository | Main checkouts where worktrees are created, i.e. Git repositories corresponding to project roots |
| bucket            | First-level random directories under managed roots; one bucket holds one worktree                |
| worktree task     | Tasks whose `root_path` (cwd) lies in a worktree; their workspace keys are projects'             |
| Creation record   | Host in-memory records describing one in-progress worktree creation (§6.2)                       |

### 2.1 Directory Concepts and Naming

Ordinary tasks' owning workspaces and cwds are the same directory, so past conflation caused no errors. Worktree tasks separate them. Taking project roots = `/repo` (main directory) + `/docs`, with tasks running in worktrees, as an example:

| Concept                        | Example Value                                    | Sole Data Source                                                 | Used Only By                                                                           |
| ------------------------------ | ------------------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Owning workspace               | `/repo`                                          | `tasks.workspace_key` / `workspace_path`                         | Selecting CLI processes; keys for tabs, drafts, stores, remote control, sessions-index |
| cwd                            | `<managed root>/3f2a/repo`                       | `tasks.root_path` (immutable after creation)                     | File trees, Git panels, terminals, editors, Agent working directories                  |
| Additional directories         | `[/docs]`                                        | `tasks.execution_directories`                                    | Directories Agents can additionally access                                             |
| Configuration source directory | `/repo` (cwd mapped back to source repositories) | Not stored; mapped each time from cwd through resolvers (§6.6.3) | Hook Trust, permissions, memory, CLI project ids                                       |

Rules:

- Fields named with `workspace` indicate only ownership, used only to select processes and build keys, never as directories.
- Real directories are only `cwd` (one) and additional directories (0..n). Host and renderer fields representing execution directories are uniformly named `cwd`.
- Their correspondence comes only from the same tasks-index row, never computed from one another.
- Per-session operations sent to the CLI (sending commands, closing sessions, fully deleting session data) select processes by owning workspaces, never by cwd.
- Exception: CLI-internal `PixCodeWorkspaceRef` keeps existing semantics: `workspaceKey` is identity, `workspacePath` is sessions' execution directories (remote sessions already have key ≠ path). Over 100 CLI places read it as working directories without renaming; cross-process identity always takes `workspaceKey`, never recomputed with `workspaceIdentity || workspacePath` (§9.3).

Multi-directory: when projects' other roots lie inside source repositories (such as `/repo/packages/ui`), worktree tasks' additional directories map to corresponding worktree paths (`<wt>/packages/ui`); when start points lack those directories, they are not added. Roots in other repositories or non-repository directories stay as-is, and writes to those directories are unisolated (§4).

Existing code names like `gitWorktreeChangeSummary` and `gitWorktreeReviewSourceId` refer to working-tree changes, unrelated to this document's worktrees. New code uniformly uses `managedWorktree` naming.

## 3. Product Behavior

### 3.1 Availability Conditions

Worktree checkboxes and "fork in a new worktree" display only when all conditions hold:

- Local desktop windows. Phone remote control and Web remote control do not display them.
- Current projects' main directories are Git repositories. Non-Git projects do not display them.
- Projects are not remote projects, and drafts belong to some project.

Repositories containing submodules work normally; new worktrees' submodules do not initialize (§4).

### 3.2 New Tasks: Project, Branch, Worktree

New-task composer headers (`draftComposerHeader`) arrange by "project → branch → isolation", with checkboxes fixed at the far right:

```text
[📁 z-code ▾]  [⎇ staging ▾]                              [☐ worktree]
[📁 z-code ▾]  [⎇ staging ▾]                              [☑ worktree]
```

| Control        | ☐ worktree (off)                                                               | ☑ worktree (on)                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Branch capsule | Existing branch switchers: selecting executes `git switch` on main directories | Records only which branch new worktrees check out from, without switching main directories; defaults to current HEAD; grouped local and remote |
| Send           | As now                                                                         | Creates worktrees first, then sessions (§3.3)                                                                                                  |

Rules:

- Capsule text is identical in both modes, showing only branch names. With worktrees on, branch dropdown bottoms add a hint line: "New worktrees will be created from selected branches without switching local branches".
- Checkboxes align right (`ml-auto`) without crowding project and branch capsules; project and branch capsules stay left-aligned.
- The three hover capsules share one height contract: project and branch capsules are `Button size="default"` (`h-7`), and checkbox labels must also be `h-7`, otherwise they visually stand 4px taller than the other two.
- Checkboxes default off per new task without remembering previous selections.
- Checkbox states and selected branches live in session stores' draft states (`draftWorktree`, alongside `draftProjectId`, the sole data source), belonging only to those drafts; body drafts do not save them, avoiding overwrite while typing.
- First messages' bodies, attachments, models, modes, and plans go to Hosts with `createSession.firstInput`. First messages that are slash commands are rejected with prompts (unsupported in the first version).
- `git fetch` does not execute. Remote branches use locally existing remote-tracking refs.
- Worktree-mode drafts do not prewarm sessions: sessions create only after worktrees build, with cwds fixed once. Slash commands, skills, etc. shown before sending are project main directories' configurations.

### 3.3 Creation Process After Sending

```text
User message bubble                                   ← shown immediately, from creation records
┌ Creating worktree ─────────────────── ▾ ┐    ← progress cards, expandable git output
│ Preparing worktree (detached HEAD 9e6d2f7) │
│ Updating files: 100% (19783/19783), done.  │
└────────────────────────────────────────────┘
Thinking                                        ← sessions created, models start running
```

- After sending, interfaces first show user messages and progress cards. Both come from Host creation records; sessions do not exist yet.
- After successful creation, Hosts create sessions in project CLIs (cwd = worktrees) and send first messages. Interfaces switch from creation records to real sessions.
- **"Worktree created" containers remain in session histories.** As first rounds' first items, CLIs write them into session histories, expandable to view git output. Desktops, phone remote control, and post-restart views all see the same items.
- Sidebars show "creating" task rows under projects before real tasks (from creation records) until session creation completes; clicking shows those records in main areas.
- During creation, main areas show creation views without composers. After sessions start, main areas switch to real sessions; Hosts send end events first, then push record lists, avoiding flashing empty drafts.
- During switching, real sessions mount first beneath creation views; creation views remain until those sessions receive first snapshots and timelines show first rounds, with no blanks between. Snapshot arrival governs, without timeouts.
- When composer headers toggle checkboxes, branch capsules' outer margins match in both modes, with header heights and other control positions unchanged.

### 3.4 Copying Ignored Files at Creation

`git worktree add` checks out only tracked files. Git-ignored files like `.env` do not appear in new worktrees, breaking many projects. The first version supports copying per repository-declared lists:

- **Trigger:** Source repository roots contain `.worktreeinclude` files (gitignore syntax, one pattern per line). Without those files, nothing copies. PixCode has no "local override notes"-like convention files, so no default copy lists exist.
- **Copy scope:** Files satisfying both conditions: git-ignored (`git ls-files --others --ignored --exclude-standard`) and matching `.worktreeinclude` (`git ls-files --others --ignored --exclude-from=.worktreeinclude`). Tracked files come from checkouts, outside copy scope.
- **Source:** Always source repositories' main checkouts, not parent tasks' worktrees (same for forks).
- **Copy rules:**
  - Preserve relative paths, creating directories as needed.
  - Copy only regular files; skip symlinks.
  - If any target-path parent directory is a symlink, judge failure, preventing writes outside worktrees.
  - Do not overwrite existing files.
  - Prefer copy-on-write (`COPYFILE_FICLONE`: macOS APFS, Linux btrfs / xfs, etc.), falling back to ordinary copies when unsupported.
  - Limit concurrency (for example 16).
- **Timing:** After `git worktree add` succeeds and before session creation, with stages still `creating`. Progress cards and "worktree created" logs show `Copied N files from .worktreeinclude`.
- **Failure:** Any file copy failure (insufficient permissions, full disks, via symlinks) fails whole creations, with errors stating file paths; users can "retry" after fixing.

### 3.5 Creation Failures

Card titles become "Worktree creation failed", showing reasons (localized by structured error codes) and git output. Three operations are provided:

| Operation           | Behavior                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Retry               | Deletes this attempt's residual worktrees and recreates                                                                       |
| Don't use worktrees | Creates sessions in project main directories and sends first messages, equivalent to sending with checkboxes off              |
| Abandon             | Deletes residual worktrees and discards creation records; bodies, attachments, and settings return to project composer drafts |

Before "Don't use worktrees" and "Abandon", Hosts first query project CLIs for last-issued session commands' results (`commands/query`, by commandId). "Session startup failures" include two cases: CLIs explicitly rejecting, and unknown results (request exceptions, connection interruptions). Only when CLIs confirm commands did not execute does processing continue:

- Command executed (session exists): delete nothing; end creation records as "session started" and open those tasks.
- Command not executed: first revoke this attempt's reserved task rows, then delete residual worktrees. Revocation has three outcomes: revoked (reserved rows deleted); rows absent (never reserved or already revoked); rows have CLI facts. Only the last indicates sessions exist, handled as "session started" without deleting worktrees. Revocation also deletes those sessions' creation receipts, avoiding receipts pointing at nonexistent rows.
- After choosing "Don't use worktrees", records switch to "project main directory" mode: session IDs become new, and later "Retry" and "Don't use worktrees" send in project main directories; "Abandon" revokes that session ID's reservation.
- Before any resend (both modes' "Retry", "Don't use worktrees"), likewise query CLIs for previous commands first: executed → end as "session started"; unconfirmable → fail without deleting or resending; confirmed unsuccessful (CLIs have no records, or records are terminal states like rejected / failed) → revoke old session IDs' reservations and send with new session and command IDs.
  - Changing command IDs: CLIs only replay failures for the same commandId recorded as failed; reusing old IDs leaves records permanently unrecoverable.
  - Changing session IDs: CLI `createSession` builds session records before sending first messages; when first messages fail, records are not cleaned (except Guarded), so failed does not mean "not created". Resending with old session IDs reports sessions already exist.
  - If rows have CLI facts when revoking old reservations → sessions exist; end as "session started".
  - In worktree mode, before changing IDs, ask CLIs to unload resident sessions in those worktrees (drafts left by failures), avoiding them counting as "tasks in use" during later deletion; busy → operations fail with prompts. Unload request failures → operations fail prompting "cannot unload tasks using this worktree", with records keeping original failure states.
- Before deleting residual worktrees ("Abandon", "Don't use worktrees"), ask project CLIs to unload resident sessions whose cwd lies in those worktrees (`session/releaseUnderDirectory`, same as §8.3). Failure-left draft sessions thus do not reside on deleted directories; any busy session → no deletion, operations fail prompting worktrees are in use. Unload request failures → no deletion, operations fail prompting "cannot unload tasks using this worktree", with records keeping original failure states. Failure-left sessions have no messages and CLIs will not clean them; this is known residue (§4).
- Unconfirmable: query requests fail, or CLIs return `failed` + `fault.command.queryUnavailable` (reading command records failed, not indicating commands did not execute). Operations fail with prompts, deleting nothing, with creation records keeping failure states for retries.

### 3.6 Forks: Choosing Subtask Locations

When §3.1 holds, assistant message action bars' "Fork" pops two-item menus. First items' text distinguishes parent tasks' cwd:

| Parent Task cwd        | First Item                                           | Second Item                                           |
| ---------------------- | ---------------------------------------------------- | ----------------------------------------------------- |
| Project main directory | Fork in the current directory                        | Fork in a new worktree (bringing uncommitted changes) |
| Some worktree          | Fork in the current worktree (sharing this worktree) | Fork in a new worktree (bringing uncommitted changes) |

Rules:

- When §3.1 does not hold, keep one-click direct forking.
- Subtasks and parent tasks belong to the same project workspace, with possibly different cwds. Interfaces need no cross-workspace navigation.
- **Forking in current directories / current worktrees:** Subtasks' cwd matches parents'. Whichever path first writes subtask rows (CLI first reports, or App Control `forkSession` ownership reservations), the same transaction inherits `root_path`, `worktree_root`, and additional directories from parent rows, with both paths sharing one inheritance function; parent rows are the sole data source.
- **Forking in new worktrees:** New worktrees are independent copies of parent tasks' cwd current states:
  - Start points are parent tasks' cwd HEAD (resolved to SHAs first).
  - Bring parent tasks' cwd staged and unstaged changes (preserving staging divisions) and non-ignored untracked files. Parent directories themselves undergo no modifications.
  - Ignored files still copy from main checkouts per §3.4.
  - These are snapshots at creation start; parent tasks' later changes do not carry over. Forking from earlier assistant messages also uses current file states, matching what "fork in the current directory" sees.
  - Progress output and "worktree created" records carry brought file counts: `Carried N changed file(s) from <parent task cwd>`.
  - Bring failures (unappliable patches, unreadable files) fail whole creations (`carry-failed`), rolling back worktrees for "Retry" or "Abandon".
- Creation processes match §3.3: progress cards first, subtasks open after success; subtask histories append "worktree created" items after copied conversations. Failures provide "Retry" and "Abandon".
- Subtasks copy only conversation histories without rolling back or restoring any directories' checkpoints. Parent tasks and directories are unaffected.
- When CLIs do not support worktree cwds (§9.3 capability probing), "Fork in a new worktree" shows disabled noting "the current Agent version does not support this".

### 3.7 Worktree Task Markers and cwd-Based Interfaces

| Location                                                    | Display                                                                                                                                                                                              |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sidebar task rows (grouped views, project views, timelines) | `GitBranch` icons (`size-3.5`, with `aria-label`) in right metadata areas, without text                                                                                                              |
| Task row hover cards / timeline directory names             | Titles become `<repository name> · <bucket>`, such as `z-code · 3f2a`; cards also show worktree paths, recent activity, and branches, see [Session Row Hover Cards](../ui/task-row-hover-details.md) |
| Session header project capsules                             | Icons become `FolderGit2`, names `<repository name> · <bucket>`; popover panels show worktree paths and branches                                                                                     |

Markers all derive from tasks' cwd (`root_path`) by managed layouts, without copies saved in task rows or UI stores.

**cwd-based interfaces must use tasks' cwd, never workspace paths.** Worktree tasks' workspace paths are project main directories; misuse operates on main directories. Check item by item during implementation:

| Switch to Task cwd                                                                                                                 | Keep Using Workspaces                                          |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Branch switchers, Git menus, diffs and change statistics, file trees, terminal initial directories, open in editors, file watching | CLI processes, tabs, drafts, sessions-index, project ownership |

### 3.8 Creating Branches in Worktrees

Worktrees are in detached HEAD at creation. To commit or push, users execute "create and switch branches" in sessions with existing branch switchers (header Git menus or conversation status panels). Per §3.7, they act on tasks' cwd—those worktrees—with main checkouts unchanged. Existing "branch already occupied by other worktrees" errors (`branch-in-other-worktree`) keep applying.

### 3.9 Closing Windows or Quitting Apps During Creation

Creation records live only in Host memory. Host processes follow windows: closing windows ends those windows' Hosts.

- **Prompt only when worktrees are being created.** Hosts report "exit-blocking items" to main (§6.4). When quitting apps, or closing windows whose Hosts have creating worktrees, confirmation dialogs add a line: "Tasks starting in new worktrees: N; closing will lose them." Without such items, behavior is unchanged. Failure-state creation records do not count.
- When users still confirm closing, creation records are lost and first messages do not send. On-disk results depend on progress:

| Interruption Timing                   | What Remains on Disk                     | Handling                                                    |
| ------------------------------------- | ---------------------------------------- | ----------------------------------------------------------- |
| Before `git worktree add` starts      | Nothing                                  | None                                                        |
| Checkout in progress                  | Registered but file-incomplete worktrees | Management dialogs show "no tasks"; force deletion possible |
| Checkout complete, sessions uncreated | Complete but taskless worktrees          | Management dialogs show "no tasks"; deletion possible       |

- Renderer refreshes (not window closes) have no effect: Hosts keep running, and renderers resubscribe creation records to keep displaying.

### 3.10 Managing Worktrees

Entry: project menus → "Worktrees", opening dialogs. Dialogs group by each Git root in projects, listing PixCode-managed worktrees under those roots.

| Column                                | Source                                                         |
| ------------------------------------- | -------------------------------------------------------------- |
| Names, paths                          | Directories                                                    |
| Branches or detached, HEAD short SHAs | `git worktree list --porcelain`                                |
| Whether changes exist                 | `git status --porcelain` executed on those worktrees           |
| Tasks using them                      | Tasks in tasks-index whose `root_path` lies in those worktrees |

| Operation                                          | Rules                                                                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Open tasks                                         | Opens directly with one task; pops submenus with multiple                                                          |
| Open in editors, show in file managers, copy paths | Reuse existing platform-service capabilities                                                                       |
| Delete                                             | See §3.11                                                                                                          |
| Remove records                                     | Shows when users manually deleted directories (`git worktree list` marks prunable), executing `git worktree prune` |

Empty-state wording: "No worktrees yet". Read failures show error information and "Retry" buttons. Entries show only on desktop local projects.

### 3.11 Deleting Worktrees

Confirmation dialogs state: delete worktree directories; ignored files (dependencies, build artifacts) delete together; tasks using them remain but become read-only.

| Situation                                                              | Result                                                                                                                     |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Tasks use them with uncommitted changes or untracked files             | Reject, prompting "worktrees have uncommitted changes", providing "Open in editor"                                         |
| **No tasks use them** with changes                                     | Allow force deletion: confirmations state "uncommitted changes will be discarded", executing `git worktree remove --force` |
| Using tasks have running turns, queued inputs, or pending interactions | Reject, prompting "tasks are running"; judged by project CLIs (§8.3), not Host mirrors                                     |
| Terminals have initial cwds in those worktrees                         | Reject, prompting "close terminals running in those directories first"                                                     |
| Currently creating (creation records exist)                            | No delete buttons in lists; handled by creation records' "Abandon"                                                         |
| None of the above                                                      | Execute deletion, see §8.3                                                                                                 |

"Force deletion allowed without tasks" cleans residue left by §3.9 interruptions. Hosts recheck all conditions at deletion.

### 3.12 Tasks After Deletion

After worktree deletion, using tasks remain in sidebars under original projects, becoming read-only per existing "workspace directory invalid" rules, reusing existing prompt wording (`docs/project-primary-root-availability.md`'s "read-only session input-area prompts"). Judgment rests on tasks' cwd nonexistence, not workspace paths.

- Open tasks become read-only immediately after successful deletion: availability requeries when project change events (published after deletion) arrive, without polling.
- Those tasks remain deletable and renamable: CLIs judge session ownership by creation-persisted `projectID`, independent of worktree directories still existing (Hook Trust strict validation serves only authorization).

Removing projects or fully deleting project data does not delete worktrees collaterally. When fully deleting project data, worktree tasks' sessions go to project CLI processes by owning workspaces for deletion (§2.1), judged by them for running sessions; their memory shares projects' and deletes with project roots.

## 4. Known Limitations

| Limitation                                                                                                                                                                                                                | Reason                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| New worktrees lack dependency directories (such as `node_modules`); projects may need dependency reinstalls to run                                                                                                        | The first version has no setup scripts; ignored files copy only per `.worktreeinclude`                        |
| `.worktreeinclude` listing large directories (such as `node_modules`) copies file by file, possibly slowly and consuming disk                                                                                             | Space savings only on copy-on-write filesystems; full copies on Windows                                       |
| Slash commands and skills shown before sending are project main directories' configurations, possibly differing from selected branches'                                                                                   | Worktrees exist only after sending; sessions read per worktrees after creation                                |
| Worktree-mode first sends are slower than ordinary sends                                                                                                                                                                  | Checkout comes first without session prewarming                                                               |
| Closing windows or quitting apps during creation loses first messages                                                                                                                                                     | Creation records live only in Host memory (§3.9)                                                              |
| Submodules do not initialize                                                                                                                                                                                              | The first version does not execute `git submodule update`                                                     |
| After granting or revoking Hook Trust in source repositories, running worktree sessions take effect only at next new or cold-restored sessions                                                                            | CLIs read Trust stores only at session creation; this limitation is accepted                                  |
| When source repository paths pass symlinks, worktrees do not inherit Trust                                                                                                                                                | Resolvers validate by realpath; falling back to no inheritance is the safe direction                          |
| Terminals that `cd` into worktrees inside shells do not block deletion                                                                                                                                                    | Terminal services record only startup cwds                                                                    |
| In worktree tasks' additional directories, roots outside source repositories are unisolated, writing to those directories themselves                                                                                      | Only source repositories check out as worktrees (§2.1)                                                        |
| After session startup failures, CLIs may retain messageless sessions. At first-message starts, sessions switch from drafts to immediate persistence, so whether CLIs save them and list them depends on failure positions | CLI `createSession` does not clean session records on first-message failures; unified CLI fixes (later tasks) |

## 5. Responsibility Division

### 5.1 Conclusion: Hosts Are the Sole Worktree Managers

Worktrees are application-level resources: they outlive sessions, have management interfaces, and bind to projects and task ownership. Hosts own their whole lifecycles; CLIs do not execute git themselves to manage worktrees.

Basis:

| Reference                               | Approach                                                                                                                               |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| PixCode scheduled tasks, idle tasks     | Host-owned. UIs call Host services directly; agent tools reverse-request Hosts through CLI ports (`automation-port`, `offpeak-port`)   |
| PixCode sessions, messages, checkpoints | CLI-owned. They are session-internal facts                                                                                             |
| Industry peer desktop apps              | Application processes (not through agents) reserve buckets and execute `git worktree add`; agent-side worktree tools come from clients |

| Responsibility                                                              | Owner                                                                        |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Directory layouts, bucket reservations, `git worktree add / remove / prune` | Host worktree services (sole executors)                                      |
| Creation records (stages, git output, pending first messages)               | Host memory (creation stages' sole data source), renderers subscribe         |
| Creating sessions and sending first messages after worktrees build          | Host orchestration: project CLI `createSession(cwd = wt)` + first messages   |
| Session histories (including "worktree created" items), messages            | CLI                                                                          |
| Task ownership (`workspace_key` = projects, `root_path` = wt)               | Host tasks-index                                                             |
| Listing, deletion, cleanup                                                  | Hosts + management dialogs                                                   |
| Exit-blocking items                                                         | Hosts report; main aggregates and confirms                                   |
| Trust identity (worktree → source repository)                               | Shared resolver `@pixcode/shared/managed-worktree`, shared by Hosts and CLIs |

### 5.2 Entries and Extensions

```text
Users create tasks (☑ worktree)     ─┐
Users "fork in new worktrees"     ─┼─▶ renderer ─▶ Host worktree services (sole executors)
                                │
Model tools (later versions)            ─┤
workflow isolation (later versions)  ─┴─▶ CLI ports ─▶ reverse requests ─▶ Host worktree services
```

In later versions, agent-created worktrees have two semantics, both Host-executed:

- Model-tool creation: worktrees serve as current tasks' additional directories without changing task cwds. Requires Host-side "task additional worktree" records because `root_path` cannot reverse-find them.
- workflow `isolation: "worktree"`: sub-agents' subsession cwds = new worktrees; auto-deleted without changes.

## 6. Architecture

### 6.1 Layering

`managedWorktreeService` is an optional capability of desktop base attachments. Only after local entries explicitly enable it do clients create proxies; remote workspaces, Source settings, phones, and ordinary Web connections create none. Creation-record and end-event UI subscriptions read fixedly from base services, same-source as sidebar management dialogs, without switching to Sources with current remote projects. Without that capability, empty records and no subscriptions persist, without requests to nonexistent `managed-worktrees` channels.

```text
┌─ Renderer (packages/ui)──────────────────────────────────────────────────┐
│ composer: worktree checkboxes, branch capsules (stored in drafts)                                  │
│ Creation views: user bubbles + progress cards (subscribe creation records); failure operations                           │
│ Sessions: Git / file / terminal interfaces working by task cwd (§3.7)                            │
│ project-sidebar: creating task rows, Worktrees management dialogs, task row icons                     │
└──────────────┬──────────────────────────────────────────────────────────┘
               │ MessagePort RPC (channel managed-worktrees registers only in local desktop Hosts)
┌─ Local Host (one per window)─────────────────────────────────────────────────┐
│ IManagedWorktreeService: creation records, creation, retry, abandon, don't use worktrees,          │
│   listing, deletion, prune, fork to worktrees                                         │
│ IGitService (managed-worktree-repo adapter)                  ──spawn git──▶ source repositories, managed roots
│ PixCodeAgentService: sendCommand to project CLIs; rejects commands with cwd in wt during deletion    │
│ tasks-index: reserveCreatedTask(workspace_key = projects, root_path = wt)    ──▶ tasks-index.sqlite
│ Exit-blocking item reports ──▶ main                                                     │
└──────────────┬──────────────────────────────────────────────────────────┘
               │ stdio, @pixcode/protocol v4
┌─ Project CLI (one process per project workspace)────────────────────────────────────┐
│ createSession(workspaceId = projects, cwd = wt, worktreeCreation)              │
│ Session history first items write "worktree created"                                          │──▶ ~/.pixcode/cli/db/db.sqlite
│ Reads directory-tree configurations by session cwd; shares workspace-level states by workspace key (§7.2)          │
└──────────────────────────────────────────────────────────────────────────┘
```

Managed modules: `managed-worktree-shared` (layouts and Trust identity resolvers), `managed-worktree-repo` (Git adapters), `managed-worktree-tasks` (orchestration services), `managed-worktree-ui` (renderer).

### 6.2 Sole Data Sources

| Fact                                                              | Sole Data Source                                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Whether worktrees exist and are PixCode-managed                   | `git worktree list --porcelain` plus directory-layout validation (§6.3)               |
| Worktree branches, HEAD, changes                                  | Those worktrees' git states                                                           |
| In-progress creations                                             | Host in-memory creation records                                                       |
| Whether worktrees are being deleted                               | Host in-memory deletion leases (same worktree services as creation records)           |
| Whether sessions are busy (in-flight turns, queues, interactions) | Project CLIs' session residency facts; Host sessions-index mirrors serve display only |
| Task cwds                                                         | tasks-index `tasks.root_path` (fixed after creation)                                  |
| Task workspaces                                                   | tasks-index `tasks.workspace_key` (project main directories)                          |
| Whether tasks run in some worktree                                | tasks-index `tasks.worktree_root` (§6.6)                                              |
| Which tasks use some worktree                                     | Exact matches by `worktree_root`                                                      |
| Draft worktree switches and selected branches                     | Session store draft state `draftWorktree`                                             |
| Which creation records main areas display                         | Session store `draftWorktreeCreationId` (view pointers only)                          |
| "Worktree created" records                                        | CLI session histories' timeline parts (§6.6)                                          |

Creation record structures:

```ts
interface ManagedWorktreeCreation {
  id: string;
  projectId: string;
  kind: "new-task" | "fork";
  phase: "creating" | "starting-session" | "failed";
  ref: string | null; // null = current HEAD
  worktreePath: string | null; // written after bucket reservations
  output: string; // git output, keeping at most the last 32KB
  error: { code: ManagedWorktreeErrorCode; detail?: string } | null;
  firstInput: unknown; // first-message commands (new) or forkAssistant commands (fork)
}
```

Records delete after sessions create successfully, abandonment, or "Don't use worktrees" completion.

### 6.3 Directory Layouts and Managed Judgments

```text
<Managed root>/                    = <Data root>/.pixcode/worktrees
  .metadata_never_index         macOS only: prevents Spotlight indexing
  <bucket>/                     4 lowercase hex digits, atomically occupied with non-recursive mkdir; re-randomized on conflicts
    <Repository name>/                    linked worktrees, `.git` is a file
```

- Data roots match Hosts and CLIs: `PIXCODE_DATA_BASE_DIR` first, otherwise homedir. Buckets have only 4 digits to control Windows path lengths.
- Managed judgments: paths match two-level layouts; appear in source repositories' `git worktree list --porcelain`; `.git` are files with `git rev-parse --git-common-dir` pointing at source repositories. Non-satisfying entries neither display nor allow deletion.
- Project main directories may be repository subdirectories (monorepos). Worktrees always check out whole repositories, with task cwds taking `<worktree root>/<main directories' paths relative to repository toplevels>`. When start points lack those subdirectories, creation fails (`start-ref-missing-subdir`).

### 6.4 Exit-Blocking Items

Hosts' existing run-count reports extend into item lists; the first version has one kind:

```ts
interface HostQuitBlocker {
  kind: "worktree-creating"; // later other Host items interruptible by closing may join
  count: number;
}
```

- Hosts report when creation records enter or leave `creating` / `starting-session`, event-driven without polling.
- Main stores per Host process. Quitting apps aggregates all Hosts; closing windows looks only at those windows' Hosts.
- Zero counts do not change existing behavior.

### 6.5 Git Command Constraints

- All git calls pass existing `gitCommandProvider` with argument arrays.
- Creation: `git worktree add --detach <path> <commit>`. `<commit>` resolves to SHAs first. Git stdout/stderr appends to creation records in real time.
- Deletion: `git worktree remove <path>`; only §3.11's "force deletion without tasks" adds `--force`.
- Forks bringing changes (§3.6) execute in parent tasks' cwd, all read-only: `git rev-parse HEAD`, `git diff --cached --binary <sha>`, `git diff --binary`, `git ls-files --others --exclude-standard -z`; `diff` external diff and textconv disabling appends uniformly through `GitCommandProvider`, rules in [Git Subprocess Safe-Invocation Contract](architecture.md#git-subprocess-safe-invocation-contract). In new worktrees execute `git apply --index` (staged), `git apply` (unstaged), copying untracked files per §3.4 copy rules. Based on the same SHA, patches do not conflict.
- Copy lists: intersections of `git ls-files --others --ignored --exclude-standard -z` and `git ls-files --others --ignored --exclude-from=.worktreeinclude -z`, executed at source repository roots (§3.4).
- `git worktree add` uses 10-minute timeouts; `remove` uses 5-minute timeouts.
- Repository-bundled hooks (such as `post-checkout`) execute per git defaults.

### 6.6 Data Design

After launch, database structures and derivation rules cannot change, so design follows: add-only (session-management I10); one writer per field; do not store what other data sources provide.

```text
┌─ Host tasks-index.sqlite (organizational states, Host-written)──────────────────────────────────────┐
│ tasks: workspace_key  workspace_path  root_path  worktree_root  project_id  execution_directories │
│        project main dirs      project main dirs       cwd        worktree roots     projects        explicit additional directories          │
└──────────────────────────────────────────────────────────────────────────┘
┌─ CLI db.sqlite (session facts, CLI-written)──────────────────────────────────────────────┐
│ session: directory = cwd   workspace_id = NULL (meaning unchanged)   project_id = derived per §6.6.3 │
│ part: timeline parts in first-round messages, timelineType = "worktree_creation"                   │
└──────────────────────────────────────────────────────────────────────────┘
Not persisted: creation records (Host memory), worktree lists (git), start branch names (only SHAs and refs recorded in history items)
```

#### 6.6.1 Host: New `tasks.worktree_root`

| Item       | Design                                                                                                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Column     | `worktree_root TEXT NULL`: managed worktree roots where tasks run. cwds may be subdirectories (monorepos), so it may differ from `root_path`. NULL means not worktree tasks                                                                    |
| Writers    | Only Hosts, written once with `root_path`, immutable after: written at `reserveCreatedTask`; same-directory fork subtask rows (CLI first reports or App Control fork reservations) inherit from parent rows in the same writing transaction    |
| Indexes    | `idx_tasks_host_worktree(host_id, worktree_root) WHERE worktree_root IS NOT NULL`, for exact "which tasks use this worktree" matches                                                                                                           |
| Readers    | Task row markers, deletion checks, and cwd-based interfaces (§3.7) read this column directly without deriving from path layouts; later layout-rule adjustments do not affect existing tasks                                                    |
| Migrations | New migrations adding only columns and indexes, declaring `touchedTables`, updating `schema.baseline.sql`, adding per-table hash verification. Old rows are all NULL; old-model implementations never shipped, with no data needing conversion |

Worktree tasks' other columns: `workspace_key` and `workspace_path` are project main directories; `root_path` is cwd (virtual-project specs define it as "bound directories = CLI directory, never changing"). **Local tasks first show `root_path ≠ workspace_path`.** Current `reserveCreatedTask` writes both columns identically; all readers defaulting them equal need §3.7 checks.

Cold recovery and ready-instance activation prechecks likewise observe this separation: retain workspace key / explicit identity validation, verifying through existing managed-worktree resolvers that cwds truly map to requested source projects. Never reject legitimate worktrees merely for differing cwds, nor treat arbitrary different directories as same projects; wrong-directory requests cannot start or replace original instances. Host fork ACKs and first fact ingestion share parent-row directory inheritance, retaining `worktree_root` so occupation and deletion checks see all subtasks.

#### 6.6.2 CLI: No New Session-Table Columns

Worktree sessions' `directory` = cwd, `workspace_id` stays NULL (that column stores only remote identity, meaning unchanged).

"Which workspace sessions belong to" is organizational state owned by Hosts:

- During session runtime, Hosts pass workspaces to CLIs at create / resume / subscribe (existing practice).
- In cold lists, task row sets are Host-decided (I5); Hosts use existing task id allowlists (`legacyTaskIds`) for CLIs to supplement worktree session summaries, without CLIs scanning them by directory.

Cost: CLIs running standalone (TUI) do not see worktree sessions in project main directories, only in worktree directories.

#### 6.6.3 CLI: Permissions and Memory Derive by Source Repository Paths

CLI `project_id` generates from directory paths (slugs), with `permission` tables stored by it; memory directories derive by working directories. Worktree sessions instead derive both from corresponding source-repository paths:

- Mapping uses Hook Trust's same resolver (§7.3): wt strictly validates mapping back to source repository paths.
- Result: worktree tasks directly share projects' remembered permissions and memory; no per-worktree data arises, and worktree deletion leaves no orphan data.
- When mapping validation fails (such as broken reverse links), fall back to deriving by worktree paths. This is the safe-direction fallback.

#### 6.6.4 "Worktree Created": Timeline Parts

It belongs with `session_fork` ("forked from..."), `model_change`, and `context_compaction`: markers displayed in conversation timelines, not session-level states. So it stores as timeline parts in first-round messages, without `session_entry`.

```text
CLI storage: { type: "timeline", timelineType: "worktree_creation", display: "worklog",
            worktreeCreation: { path, sha, ref, output } }   // output keeps only tails, at most 32KB
V4 projection: timelineMarker { type: "worktreeCreated", path, sha, ref, output }
Does not enter model contexts (like other timeline markers)
```

Auxiliary conversations (selection side chats) share parent tasks' cwd without new worktrees. Their copied parent histories also contain this item, hidden as inherited history without display in auxiliary conversations ([Auxiliary Conversation Spec](../ui/conversation-selection-side-chat.md) SSC19).

Layer validations:

| Layer                                          | Strict?    | Basis and Impact                                                                                                                                                      |
| ---------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI storage reads                              | Not strict | `decodePartRow` only does `JSON.parse` plus type assertions                                                                                                           |
| CLI history restoration projected into V4 rows | Not strict | `transcript-hydration.ts` matches per `timelineType`, skipping unknown types; on downgrade old CLIs do not produce this row                                           |
| Protocol schemas                               | Strict     | Legacy protocol `pixcodeTimelinePartSchema`'s `timelineType` is a fixed enum; V4 `timelineMarkerPayloadSchema` is a fixed union. New types modify both sides together |

To verify: whether legacy protocol schemas still validate CLI-issued history parts on any active path. Verify with downgrade E2E (§12 WT-24).

#### 6.6.5 Tables Not Built Now

These tables add later when needed, without reserving columns now:

- `task_worktree_attachments` (Host): model-tool-created worktrees attached to tasks. `worktree_root` describes only tasks' own cwd and cannot express attachment relationships.
- `worktree_creations` (Host): if post-restart creation-record recovery is supported later.

#### 6.6.6 Downgrades

| Data                                                  | Old-Version Behavior                                                                                                                                                               |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tasks.worktree_root` and new indexes                 | Old versions ignore them                                                                                                                                                           |
| Task rows with `root_path ≠ workspace_path`           | Tasks display under projects; opening takes cwd from `root_path` with usable sessions; old interfaces' Git / file panels work by workspace paths, showing project main directories |
| `worktree_creation` parts in CLI histories            | Old CLIs skip them when restoring histories, without displaying these items                                                                                                        |
| Permissions and memory derived by source repositories | Old versions derive by worktree paths, unable to see shared permissions and memory                                                                                                 |

## 7. Relationship with Existing Invariants

### 7.1 Session Management

| Invariant                            | This Feature's Approach                                                                                                                                                                                                                            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1 Identity and path separation      | Worktree tasks' workspace keys are project main directories; execution paths are `root_path` = wt. Workspace keys no longer equal local tasks' cwd                                                                                                 |
| I2 Fixed cwds                        | Sessions create only after worktrees build, with cwds fixed once and immutable after                                                                                                                                                               |
| I3 / I16 Additional directories      | Task reservations explicitly write `execution_directories`: roots inside source repositories map to corresponding worktree paths (not added if absent), other roots stay as-is; source repositories' main checkouts are not given to Agents (§2.1) |
| I4 CLIs unaware of projects          | CLIs receive only workspace keys, cwds, and directory lists                                                                                                                                                                                        |
| I5 Row sets decided by app libraries | Task rows are Host-reserved before session creation                                                                                                                                                                                                |
| I17 First ownership                  | Reservations write `project_id`                                                                                                                                                                                                                    |

Worktree tasks use project CLI processes, without "one process per worktree". Worktree tasks cannot move to other projects (`project.worktree-task-immovable`).

### 7.2 Which CLI States Follow cwds and Which Follow Workspace Keys

CLIs currently group MCP configuration pools, workspace configurations and displays, model runtimes, runtime preferences, and other states by workspace keys. Worktree tasks' keys are projects with wt cwds, needing explicit division:

| State                                                                                          | Follows                                        | Notes                                                                |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------- |
| Working directories, AGENTS.md, settings under `.pixcode`, hook declarations, skills, commands | Session cwds (worktrees)                       | These files change with selected branches' versions                  |
| Hook Trust records, permission records, memory                                                 | Source repositories (mapped through resolvers) | No reauthorization or rebuilding per worktree, see §6.6.3, §7.3      |
| MCP connection pools (including `isolation: "workspace"` shared connections)                   | Session cwds (worktrees)                       | stdio MCP processes' working directories are session cwds, see below |
| Model selections, runtime preferences, sessions-index, Settings workspace rows                 | Workspace keys (projects)                      | Workspace-level states                                               |
| CLI reverse requests to Hosts (including official MCP authorization headers)                   | Workspace keys (projects)                      | Hosts route by key, see §9.3                                         |

Worktree tasks thus read project files from their own branches, while authorization, memory, and workspace-level settings share projects'. CLI implementation checks this table item by item (§14).

MCP connection pools do not follow projects: stdio MCP processes work in session cwds, and worktree MCP configurations may differ from main directories'. Sharing connections by project would make worktree tasks reuse processes started in main directories, operating on wrong files. Sessions in the same worktree share connections; different worktrees and main directories start separately.

### 7.3 Hook Trust

Rules in `docs/specs/workspace-hook-trust.md` D23 stay unchanged: Trust identity computes through shared resolvers, with worktrees strictly validating and normalizing to corresponding source-repository paths; failed validation does not inherit. External fields (admission, review requests, V4 projections, Settings rows) use sessions' workspace keys—projects.

Effect: hook declarations read from worktree files, with trust records shared with source repositories. Hooks whose content matches source repositories' trusted versions run directly; only hooks modified in selected branches pend once. Granting or revoking trust in worktrees takes effect simultaneously for source repositories and all their worktrees.

Review entries (ZP-20261110-06, WT-41): Settings rows' workspace keys remain projects, but discovery directories must match Runtime. Clicking "Review" from worktree tasks carries session cwds in navigation intents. Hook settings pages under those project scopes discover declarations and compute digests by cwd, stating in review prompts above lists that "trust will apply simultaneously to source repositories <paths> and their worktrees". In-row "Trust" submissions' bundles and reviewItemIds match Runtime, so they use session review channels; after trusting, tasks' pending-review prompts disappear. This mode allows only trusting, without creation, editing, toggles, or imports, avoiding configuration writes into worktrees' `.pixcode/config.json`; nor is it auto-switched away by other projects' review requests. After users manually switch in scope menus, settings pages return to project-directory reads/writes. Other entries (including settings sidebars) opening hooks carry no cwd, with unchanged behavior. Phone remote control does not read worktree task metadata, still discovering by project directories.

```text
Worktree tasks ──[Review]──► intent {section: hooks, scopeKey: project keys, hookWorkspacePath: cwd}
                              │
Hook settings pages (scope = projects)     ▼
  loadHooks({workspacePath: cwd, workspaceIdentity: project keys})
    → Discovery and digests by cwd; Trust identity normalized to source repositories by resolvers
  [Trust] → respondWorkspaceHookReview (session channels, bundles identical to Runtime)
    → records write source-repository Trust identities → Runtime pendingCount reaches zero
  Manual scope switches → discard cwds, return to project-directory discovery
```

## 8. Timing

### 8.1 Creating Worktree Tasks

```text
Renderers click send (☑ worktree, branch = staging)
 1 managedWorktreeService.startNewTask({ projectId, ref, firstInput }) → Hosts
     Hosts: creation records phase = creating; report exit-blocking items
     Renderers: show creation views (user bubbles + progress cards), subscribe records; sidebars show "creating"
 2 Hosts: reserve buckets → git worktree add --detach wt <sha> (output written to records live)
     Failures → phase = failed (§3.5); delete this bucket
 3 Hosts: phase = starting-session
     reserveCreatedTask(workspace_key = projects, root_path = wt, worktree_root = wt roots, project_id, explicit additional directories)
     → Project CLIs: createSession(workspaceId = projects, cwd = wt, worktreeCreation = { path, sha, ref, output tails })
     → First messages
 4 CLIs: session histories' first items are "worktree created"; models start running
 5 Hosts: delete creation records; report exit-blocking items
   Renderers: creation views switch to real sessions (same workspaces, no cross-workspace navigation needed)
```

"Don't use worktrees": Hosts delete residual worktrees and execute step 3 in project main directories (without cwd or `worktreeCreation`). "Abandon": Hosts delete residual worktrees and records; renderers restore project drafts from records' first messages.

### 8.2 Forking to New Worktrees

```text
Renderer fork menus → managedWorktreeService.forkToWorktree({ workspace, forkAssistant commands }) → Hosts
 1 Capability probing: CLIs not supporting worktree cwds → unsupported-agent
 2 Parent tasks' cwd and projects come from tasks-index (UI input untrusted)
 3 Creation records kind = fork; resolve HEAD to SHAs in parent tasks' cwd, reading staged / unstaged patches and untracked file lists
   Create worktrees at those SHAs (as §8.1 step 2) → apply patches, copy untracked files → §3.4 copies ignored files
   Any step failing → roll back worktrees, phase = failed (carry-failed / git-failed / copy-failed)
 4 Preallocate childSessionId; reserveCreatedTask(child, workspace_key = projects, root_path = wt, worktree_root = wt roots)
 5 Project CLIs: forkAssistant{ target, targetCwd: { cwd: wt, childSessionId, worktreeCreation } }
     CLIs: copy conversations; subsession cwds = wt, workspace keys unchanged; after copied histories write subsession environment updates first
          (new working directories and wt-computed Gen UI directories, see docs/specs/gen-ui-output-directory.md),
          then append fork separators and "worktree created"
 6 Failures → phase = failed (retry / abandon)
Renderers ◀─ { child: { sessionId } } ─ open subtasks in the same workspaces
```

### 8.3 Deleting Worktrees

Deletion involves three states with unique owners:

| State                                     | Owner                                  |
| ----------------------------------------- | -------------------------------------- |
| Worktree lifecycles (creating / deleting) | Host worktree services (memory)        |
| Whether sessions are busy                 | Project CLIs (session residency facts) |
| Terminals                                 | Host terminal services                 |

```text
Renderer management dialogs → managedWorktreeService.removeWorktree({ projectId, path, force? }) → Hosts
 1 Managed judgments, with source repositories belonging to some project root
 2 Synchronously acquire deletion leases (no await between 1 and 2): existing creation records or leases on those worktrees → worktree-in-use
   While holding leases, these entries first check "whether target cwds lie in deleting worktrees", rejecting if so (worktree.removing):
   session commands (including same-directory forks), cold recovery at subscription, new terminals
 3 Wait for all session operations that passed gates before leases to end (commands ACKed, cold subscriptions complete)
 4 listTasksByWorktree(worktree roots) (read after step 3); tasks exist with force → worktree-in-use / tasks
 5 Terminals with initial cwds in worktrees → worktree-in-use / terminal
 6 Tasks exist with changes → worktree-dirty; no tasks with changes and force ≠ true → worktree-dirty
 7 Ask project CLIs to unload all resident sessions with cwd in worktrees: session/releaseUnderDirectory { directory }
   Use only existing project CLI processes without starting processes for deletion; without processes there are no resident sessions
   CLIs select sessions by their own residency tables (including same-directory fork subsessions not yet mirrored in tasks-index), judging busyness and unloading in the same step:
   Any busy session → unload none, return busy → worktree-in-use / running
   Request failures → session-close-failed; do not swallow errors or continue deletion
   With force, CLIs reporting any sessions (released or busy) → worktree-in-use / tasks: force deletion serves only taskless residue,
   CLI residency tables are authoritative "who is using" facts, while tasks-index mirrors may not have synced just-forked subsessions
 8 git worktree remove [--force] → delete empty buckets → publish project changes
 9 Release leases (released on success and failure)
```

- Leases record by worktree roots, not session lists: same-directory fork subtasks appearing after checks are likewise blocked.
- Gates read cwd only from tasks-index task rows. During deletion, sessions without task rows (such as unmirrored same-directory fork subsessions) have unknown cwds and are all rejected, without falling back to workspace directories. This affects only deletion's few seconds.
- Which sessions unload and their busyness are judged only by CLIs. Hosts do not use sessions-index mirrors to select sessions or judge busyness: mirrors may lag (same-directory fork subsessions are absent before CLI fact sync), and ordinary `session/close` directly closes running sessions.
- Sessions unloaded at step 7 with later steps failing stay unloaded, cold-recovering on next opening without side effects.
- Other sessions in project CLIs are unaffected.
- Leases and gates apply only within these Hosts. This relies on "one machine, one local Host": apps hold single-instance locks (`requestSingleInstanceLock`), main windows create and reuse existing windows only through `primaryWindowCoordinator`; renderer refreshes reuse original Hosts, with rebuilds ending old Hosts first; phone remote control attaches to the same Hosts. If multiple main windows are supported later, deletion needs main cross-Host coordination. Processes users run outside PixCode (standalone CLIs, editors, shells) are outside check scope.

## 9. Contract Changes

### 9.1 Shared Types

`ManagedWorktreeInfo { path, bucket, sourceRoot, head, branchName, state: "ok" | "missing", dirty, creating: boolean }`; `ManagedWorktreeErrorCode`: `not-repository`, `invalid-start-ref`, `start-ref-missing-subdir`, `bucket-exhausted`, `worktree-dirty`, `worktree-in-use`, `not-managed`, `local-only`, `git-failed`, `copy-failed`, `unsupported-agent`, `session-failed`, plus new `carry-failed` (fork change-bringing failures) and `session-close-failed` (session unload failures at deletion); new `ManagedWorktreeCreation` (§6.2). Errors judge only by structured codes.

### 9.2 Service Interfaces

| Interface                                   | Content                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IManagedWorktreeService`                   | `startNewTask`, `forkToWorktree`, `retryCreation`, `continueWithoutWorktree`, `dismissCreation`, `listCreations`, `onDidChangeCreations`, `onDidSettleCreation`, `listWorktrees`, `removeWorktree`, `pruneWorktrees`, `listStartRefs`, `isWorktreeAvailable`, `supportsWorktreeCwd`. Git operations no longer expose to renderers through `IGitService`; services use `managed-worktree-repo` adapters directly |
| `GitWorktreeRepo` (`managed-worktree-repo`) | `list`, `create` (`onOutput` / `onPathAllocated` callbacks, copying per `.worktreeinclude` after checkout), `remove` (`force`), `prune`, `listStartRefs`, `resolveManagedWorktree`; called only by Host worktree services                                                                                                                                                                                       |
| `ProjectRepositoryContract`                 | `listTasksByWorktree({ worktreeRoot })`; `reserveCreatedTask` supports differing `workspace_key` and `root_path`, writing `worktree_root`                                                                                                                                                                                                                                                                       |
| Host → main                                 | Exit-blocking items (§6.4)                                                                                                                                                                                                                                                                                                                                                                                      |
| `ITerminalService`                          | `listTerminalIdsUnderPath({ path })` (existing)                                                                                                                                                                                                                                                                                                                                                                 |

### 9.3 Protocol (`@pixcode/protocol` v4)

```ts
createSession: {
  workspaceId: string;           // project workspace keys
  cwd?: string;                  // default = paths corresponding to workspaceId; worktree tasks = wt
  worktreeCreation?: WorktreeCreationRecord; // { path, sha, ref, output }
}
forkAssistant: {
  target: ConversationRowTarget;
  targetCwd?: { cwd: string; childSessionId: string; worktreeCreation: WorktreeCreationRecord };
}
```

- Without new fields, behavior is unchanged.
- When CLIs persist sessions, `directory` = cwd, `workspace_id` stays NULL, without new columns (§6.6.2). Worktree sessions' workspace ownership comes from Hosts at create / resume / subscribe and cold-list allowlists.
- `worktreeCreation` writes through CLIs as timeline parts, V4-projected as `timelineMarker { type: "worktreeCreated" }` (§6.6.4). Legacy protocol `pixcodeTimelinePartSchema` enums and V4 `timelineMarkerPayloadSchema` add new types together.
- **Capability probing**: `runtime/capabilities` returns `worktreeCwd: true`. When old CLIs do not support it, Hosts reject worktree creation and UIs disable entries.
- **New `session/releaseUnderDirectory { directory }` → `{ released: string[], busy: string[] }`**: CLIs select all resident sessions with cwd in those directories; when any session is busy (in-flight turns, queued commands, pending interactions), none unload, returning busy; otherwise all residency-deactivate (without deleting persisted sessions), returning released. No await exists between judging and starting unloading. Provided with `worktreeCwd` capability; Hosts use it only for CLIs declaring that capability.
- **Identity fields**: Worktree sessions' workspace refs have `workspacePath` as cwd and `workspaceKey` as projects (same as remote sessions' existing key ≠ path semantics, §2.1). Host routing of CLI reverse requests and Host task-metadata reads always take `workspaceKey` / `workspace_key` as identity, never recomputed with `workspaceIdentity || workspacePath`. At cold recovery and subscription, Hosts pass project workspace refs, with CLIs retaining stored cwds.
- **Cold-recovery-triggering entries all carry workspaces**: Besides `conversation/subscribe`, parameters of `rowsRange`, `plans`, `fileChanges`, `fileRewindPreview`, `attachmentRead`, `conversationAttachmentRead`, `conversationAttachmentStat`, `attachmentPreviewSource`, `attachmentBegin`, and command envelopes all have optional `workspace`, trustily injected by Hosts per current attachments without renderer passing. CLI cold recovery uses it only to determine identity; without it, rebuilding by stored cwds turns worktree sessions' keys into worktree paths, with reverse requests Host-rejected. Hosts inject only for local workspaces: remote Source Servers may be old versions unaware of new fields, and worktrees support only local.
- **Ownership judgment** (one shared function for cold recovery / activation / local cold lists): session cwds and workspaces are the same real directories; or cwds are managed worktrees mapping back to those real directories through resolvers; or cwds lie in managed worktree layouts but directories are deleted (filesystem-unprovable), only then falling back to persisted projectID (§6.6.3). Directory comparisons use realpath, not strings: Host keys preserve project-addition casing, while resolvers return on-disk real casing. projectID is a lossy slug (lowercasing, character replacement, truncation to 80 characters) where `my project` equals `my-project`, so it cannot serve as general ownership proof. Request execution paths likewise must belong to those workspaces.
- Protocol documents sync-update `docs/conversation-product-protocol.md`; CLI designs sync-update `apps/pixcode-cli/docs/design/v2/session-persistence.md`.

## 10. Failures and Concurrency

| Scenario                                                                            | Handling                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two tasks creating worktrees simultaneously                                         | Non-recursive mkdir atomically occupies buckets, re-randomizing on conflicts                                                                                                                                           |
| `git worktree add` failures                                                         | Delete those buckets; creation records phase = failed, retaining git output                                                                                                                                            |
| Creation succeeding but session creation or first messages failing                  | phase = failed; "Retry" redoes only session creation without rebuilding worktrees                                                                                                                                      |
| Repeated send clicks / repeated submissions                                         | Creation records are idempotent by first messages' `commandId`; concurrent same-commandId calls register before first asynchronous checks, with later calls reusing the same results without creating second worktrees |
| Deletion concurrent with new inputs                                                 | Deletion leases acquire before checks, rejecting new inputs; CLI-accepted inputs make CLIs judge busy (§8.3)                                                                                                           |
| Session unload failures at deletion                                                 | Abort deletion, return `session-close-failed`, with worktrees and tasks unchanged                                                                                                                                      |
| Session startup request exceptions or timeouts where CLIs actually created sessions | Before "Abandon"/"Don't use worktrees", query CLI command results and open tasks as "session started" without deleting worktrees (§3.5)                                                                                |
| Parent tasks still running when forks bring changes                                 | Snapshots at creation start govern; later changes do not carry in                                                                                                                                                      |
| Closing windows during creation                                                     | See §3.9                                                                                                                                                                                                               |
| Windows file occupation causing deletion failures                                   | Return git structured reasons; worktrees remain for retries                                                                                                                                                            |
| Users manually deleting directories outside PixCode                                 | Lists show `missing` with "Remove records" available; using tasks become read-only per §3.12                                                                                                                           |

Logging: lifecycle events like creation, deletion, and rollback use `info`; git output lines use `debug`.

## 11. Platforms, Themes, and Internationalization

- Supports macOS, Windows, Linux. Paths use `path` standard libraries; path comparisons normalize first, case-insensitively on Windows.
- UIs follow `DESIGN.md`: checkboxes and capsules reuse existing components; progress cards' git output uses monospace fonts; only semantic color tokens, verified in dark and light themes.
- All wording enters `zh-CN` and `en-US` simultaneously.

## 12. Acceptance Scenarios

Desktop E2E: `packages/desktop/test/e2e/git/worktrees/manual-review/pending/git-managed-worktree.test.ts` covers WT-01, WT-05, WT-08, WT-09, WT-29, WT-30, WT-34, WT-35, in manual-review pending human review, formalized after review per `e2e-case-lifecycle`. Replay command: `PIXCODE_E2E_MANUAL_REVIEW=1 E2E_PROVIDER_HTTP_MODE=replay E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/git/managed-worktree.json pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/git/worktrees/manual-review/pending/git-managed-worktree.test.ts'`; fixtures are synthetic fixed replies, with cases independent of model content. 2026-11-04 macOS replay passed 4/4. Other scenarios lack desktop E2E; WT-31 / WT-32 races have only CLI-side `session/releaseUnderDirectory` standalone tests, without Host lease concurrency E2E. CLI sides have separate standalone tests (session cwds, history markers, fork to cwd, cold recovery, sessions-index, permission and memory derivation). WT-36 / WT-37 / WT-38 are covered by CLI integration test `apps/pixcode-cli/packages/bootstrap/tests/v4-worktree-cwd.test.ts` (WT-36 executes only on case-insensitive filesystems); WT-39 is covered by CLI `official-mcp-auth-port`, `mcp-connection-pool`, and `mcp-tool-bridge` tests for session key passing, without automated tests for Host workspace injection; none of these four have desktop E2E. No real Windows / Linux runs or light/dark theme visual acceptance.

| ID    | Scenario                                                                                        | Expected                                                                                                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WT-01 | Sending after checking worktrees                                                                | No worktrees create before sending; after sending, user messages and progress cards show first; task cwds are new worktrees (detached), workspaces remain projects                      |
| WT-02 | Non-Git projects, remote projects, phone remote control                                         | No worktree checkboxes display                                                                                                                                                          |
| WT-03 | Selecting other branches in worktree mode                                                       | Local checkout branches unchanged; new worktrees check out from those branches                                                                                                          |
| WT-04 | Worktree tasks' additional directories                                                          | Exclude source repository roots; include projects' other roots                                                                                                                          |
| WT-05 | "Fork in a new worktree" from assistant messages                                                | Subtasks open in the same project workspaces with new-worktree cwds; conversations copied; parent tasks unchanged                                                                       |
| WT-06 | CLIs not supporting worktree cwds                                                               | Worktree checkboxes and "Fork in a new worktree" disabled                                                                                                                               |
| WT-07 | Creating branches with branch switchers in worktree tasks                                       | Branches create in worktrees; local checkouts unchanged                                                                                                                                 |
| WT-08 | Deleting clean, idle worktrees                                                                  | Directories and buckets delete; related tasks become read-only                                                                                                                          |
| WT-09 | Deleting worktrees used by tasks with uncommitted changes                                       | Rejected; directories retained                                                                                                                                                          |
| WT-10 | Deleting while tasks run or terminals exist                                                     | Rejected; running unaffected                                                                                                                                                            |
| WT-11 | Opening worktree tasks after restarting PixCode                                                 | Cold recovery; first rounds still show "worktree created", expandable                                                                                                                   |
| WT-12 | Phone remote control viewing worktree tasks                                                     | Viewable and conversable, seeing "worktree created"; no creation entries display                                                                                                        |
| WT-13 | Concurrently creating two worktrees                                                             | Two different buckets, mutually unaffected                                                                                                                                              |
| WT-14 | Invalid start points or `git worktree add` failures                                             | Cards show failures with git output; "Abandon" leaves no worktrees or task rows, drafts restored                                                                                        |
| WT-15 | Users manually deleting worktree directories                                                    | Management dialogs show "directories missing"; "Remove records" removes entries                                                                                                         |
| WT-16 | Windows paths containing spaces                                                                 | Creation, opening, deletion all normal                                                                                                                                                  |
| WT-17 | Source repositories trusting committed Hooks, sending in worktree tasks                         | Those Hooks run directly without pending                                                                                                                                                |
| WT-18 | Worktree Hook declarations differing from source repositories, or broken reverse links          | Only changed ones pend; broken reverse links inherit nothing overall                                                                                                                    |
| WT-19 | Project main directories being repository subdirectories                                        | Task cwds are corresponding worktree subdirectories                                                                                                                                     |
| WT-20 | Clicking "Don't use worktrees" after creation failures                                          | Sessions create in project main directories sending first messages; residual worktrees delete                                                                                           |
| WT-21 | Closing windows / quitting apps during creation                                                 | Only then do confirmations show "tasks starting in new worktrees" lines; without creating records behavior is unchanged                                                                 |
| WT-22 | Taskless residual worktrees with changes                                                        | Management dialogs allow force deletion, with confirmations stating changes will be discarded                                                                                           |
| WT-23 | Opening Git menus, diffs, file trees, terminals, editors in worktree tasks                      | All act on worktrees, not project main directories                                                                                                                                      |
| WT-24 | New versions creating worktree tasks, downgrading, then upgrading                               | Old versions open tasks without errors; "worktree created" does not display in old versions; re-upgrading restores everything (session-management downgrade checks)                     |
| WT-25 | Source repositories remembering permissions, executing the same operations in worktree tasks    | No re-asking; permissions remembered in worktrees also apply to source repositories                                                                                                     |
| WT-26 | Source repository roots' `.worktreeinclude` listing `.env`, with `.env` git-ignored             | New worktrees show identical `.env`; logs show `Copied 1 file from .worktreeinclude`                                                                                                    |
| WT-27 | Source repositories without `.worktreeinclude`                                                  | No ignored files copy                                                                                                                                                                   |
| WT-28 | Symlinks among matched entries, or unreadable files                                             | Symlinks skip; unreadable files fail creation with paths in errors, retryable                                                                                                           |
| WT-29 | "Fork in a new worktree" with parent cwds having staged, unstaged changes and untracked files   | All three change classes exist in new worktrees with staging divisions unchanged; parent directories' git states unchanged                                                              |
| WT-30 | "Fork in the current worktree" in worktree tasks                                                | Menu text is "Fork in the current worktree"; subtask cwds are the same worktrees, task rows have worktree icons, headers show the same buckets                                          |
| WT-31 | Tasks running in worktrees during deletion, or CLI session unload failures                      | Deletion rejected, directories retained, tasks keep running                                                                                                                             |
| WT-32 | Sending messages to worktree tasks during deletion checks                                       | Messages rejected (worktree.removing), or deletion rejected for busy tasks; tasks never run in deleted directories                                                                      |
| WT-33 | Projects having another root inside source repositories                                         | Worktree tasks' additional directories are corresponding worktree paths, not source-repository paths                                                                                    |
| WT-34 | Checking / unchecking worktree checkboxes (including detached HEAD main directories)            | Composer header heights and input-box positions unchanged; both branch capsules' text identical                                                                                         |
| WT-35 | Successful worktree creation switching to sessions                                              | Creation views remain until session timelines show first rounds, without blank frames between                                                                                           |
| WT-36 | Project path casing differing from disk (macOS), opening worktree tasks after CLI restarts      | Normal cold recovery, sending continues                                                                                                                                                 |
| WT-37 | After worktree task runtime unloading, opening plan directories, attachments, or renaming first | Cold recovery uses project workspaces; later subscription and sending normal                                                                                                            |
| WT-38 | Worktrees deleted, viewing their tasks after CLI restarts                                       | Histories viewable (read-only)                                                                                                                                                          |
| WT-39 | Using official MCP in worktree tasks                                                            | Authorization-header requests route through Hosts, tools usable                                                                                                                         |
| WT-40 | Desktops connecting remote projects and switching between two directories' tasks                | Local worktree capabilities retained; creation records and end events still read base Hosts, remotes receive no `managed-worktrees` requests; phone/Web expose no creation capabilities |
| WT-41 | Pending-review Hooks in worktrees (WT-18), clicking "Review" in tasks and trusting              | Settings pages list those items by worktree explaining "and their worktrees"; after trusting, tasks' pending-review prompts disappear (§7.3)                                            |

Visual verification: dark and light themes, Chinese and English, desktop wide and narrow screens.

## 13. Verified Facts

| #   | Item                                        | Conclusion and Basis                                                                                                                                                                                                                             |
| --- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Branch switchers in worktrees               | Executing "create and switch branches" in detached worktrees succeeds with main checkouts unchanged (`createGitService` runtime verification)                                                                                                    |
| 2   | First sends depending on prewarmed sessions | `SessionPane` first sends call `waitForDraftSession()`; without prewarming enabled they error directly. Worktree-mode first sends are therefore Host-orchestrated without draft prewarming                                                       |
| 3   | Draft settings submitting with first sends  | Models, modes, and plans live in composer drafts, atomically submitting with first `sendText` without depending on prewarmed sessions                                                                                                            |
| 4   | Terminal initial cwds                       | Terminal services record initial cwds and provide `listTerminalIdsUnderPath`                                                                                                                                                                     |
| 5   | Exit confirmation paths                     | Hosts already report `runningTaskCount` to main, with main confirming only in production with counts > 0. macOS window closes do not confirm but end those windows' Hosts                                                                        |
| 6   | Host process allocation                     | `PixCodeAgentProcessManager.bind()` separates workspace keys from process keys, allowing multiple workspaces sharing processes                                                                                                                   |
| 7   | CLI grouping by workspace key               | MCP configuration pools (`mcp.ts`), workspace configurations (`v4-workspace-config.ts`), and model runtimes (`workspace-model-runtime.ts`) group by workspace key; local sessions-index currently lists by `directory`                           |
| 8   | Peer apps' creation records                 | Creation records live only in application-process memory; sessions create after worktrees build with cwds fixed once; exiting during creation prompts possible loss                                                                              |
| 9   | CLI-derived keys                            | `project_id` generates slugs from directory paths (`projectIdFromDirectory`), with `permission` tables stored by it; memory directories derive by working directories                                                                            |
| 10  | Timeline part validation                    | Storage reads only do `JSON.parse`; history projections match by `timelineType` skipping unknown types; protocol schemas (legacy `pixcodeTimelinePartSchema`, V4 `timelineMarkerPayloadSchema`) are fixed enums                                  |
| 12  | Renderer task-list caches                   | Session stores' `taskListCache` / optimistic layers exclude new worktree sessions and fork subtasks (2026-11-04 E2E runtime reads were empty); cwd-based interfaces instead read Host tasks-index task metadata (same-source as session headers) |
| 11  | Local override file conventions             | PixCode CLI has no `*.local.*` or override-like local note / settings file conventions, so copying has no default lists, recognizing only `.worktreeinclude`                                                                                     |

## 14. Rework List (Relative to `feat/managed-worktree` Existing Commits)

| Part                                                                      | Handling                                                                                                                                                              |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git adapters, directory layouts, Trust identity resolvers                 | Keep; `create` adds output callbacks and file copying, `remove` adds `force`; remove worktree methods from `IGitService`                                              |
| Hook Trust (D23)                                                          | Keep                                                                                                                                                                  |
| Management dialogs, task row icons, terminal cwd records                  | Keep; markers and deletion checks switch to reading `tasks.worktree_root`, deletion rules adjust per §3.11                                                            |
| "Select start points to create" runtime-location capsules, draft handoffs | Delete, replaced by checkboxes + branch capsules + creation views                                                                                                     |
| `prepareSession({ worktree })`                                            | Delete; creation orchestrates through `IManagedWorktreeService.startNewTask`                                                                                          |
| Managed-worktree special cases in `useSharedTaskRuntime`                  | Delete; worktree tasks use project processes                                                                                                                          |
| `forkAssistant.targetWorkspace` (cross-workspace forks)                   | Change to `targetCwd` (same workspaces, cwd changes only)                                                                                                             |
| `runWorkspaceRemoval` (releasing whole workspace processes)               | Change to marking "deleting" by cwd prefixes and unloading related sessions                                                                                           |
| CLI                                                                       | Add `createSession.cwd`, `worktree_creation` timeline parts, source-repository-derived permissions and memory (§6.6.3), §7.2 state division; no session-table columns |
| Host data                                                                 | Add `tasks.worktree_root` column and index migrations (§6.6.1); `listTasksUnderPath` becomes `listTasksByWorktree`                                                    |
| Ignored-file copying                                                      | Add (§3.4): read `.worktreeinclude`, compute lists, copy per rules, write output to creation records                                                                  |
| New                                                                       | Creation records and subscriptions, failure operations, exit-blocking items, cwd-based interface rework (§3.7)                                                        |
| E2E `git-managed-worktree.test.ts`                                        | Rewrite per §12                                                                                                                                                       |

## 15. Later Versions

Migrating tasks between local and worktrees; bringing uncommitted changes when creating new tasks; setup scripts and dependency-directory special handling; persisting creation records with restart recovery; automatic cleanup, snapshots, and recovery; remote project support; model-callable worktree tools and workflow `isolation: "worktree"` (Host-executed through ports per §5.2); extending exit-blocking items to other Host tasks; Settings "inherited from source repositories" prompts; submodule warnings; disabling sidebar worktree-task drag entries.

2026-11-05 release/staging merge regression: macOS Electron existing worktree candidates passed 4/4, artifact `packages/desktop/.e2e-artifacts/desktop-e2e-20261104213648488-p53754-680b01a8ded1a296`. Covered creation, change-carrying forks, old/new worktree positions, same-directory forks, and deletion occupation. CLI 7-file 208-item regression passed, with new assertions verifying ordinary directories cannot borrow project keys to activate worktree sessions; real SQLite verified ACK/fact orders inheriting cwd, worktree_root, additional directories, and occupation queries. Two independent 0010 migrations completed by ledger on empty old databases, release-upgraded databases, and staging-upgraded databases, without rerunning on restart. Candidates remain manual-review without claiming Windows/Linux, physical phones, or remote draft acceptance.

2026-11-06 service-ownership regression: remote connections no longer create worktree proxies, with creation records and end events fixedly read from desktop base Hosts. macOS → Linux arm64 Docker two-directory send/receive and switching passed, with `managed-worktrees` unknown-channel errors at 0 (`local-docker-20261106090515-21879d`); local creation, forks, and management passed 4/4 (`desktop-e2e-20261106-090648-416`). Phone/Web default client capability probes confirmed no service exposure, with phone shared-host home PRO02 passing 1/1 (`desktop-e2e-20261106-090742-065`); physical phones and other desktop systems uncovered.
