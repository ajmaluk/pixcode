# Design of the non-project dialogue workspace

## Objective

New users no longer have to select items first, nor create them automatically `~/PixCodeProject`. Apply a stable return workspace:

```text
workspacePath = <dataBaseDir>/.pixcode/workspace/default
workspacePurpose = conversation
selectedProject = null
```

Default `dataBaseDir` For user home, the default path is `~/.pixcode/workspace/default`. The directory is available Agent, session, metinal and file tools require real cwd, but not presented as a project. All non-project dialogues share this directory; Individual catalogues of dialogue not achieved during the period and corresponding Agent Recycling, cataloguing and GC.

## Status and boundary

Add `WorkspacePurpose = "project" | "conversation"`. Missing old data from the field by `project` Deal. Only the product classification, workspace identity:

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
```

Local conversion workspace is not synthesized `workspaceIdentity` No change. App/Agent It's... PixCode Protocol.♪ There's a need to exist ♪ app-owned The workspace session, tab, task meta, task-index and Web remote workspace description to restore, query and display the same use of facts.

Local desktop start-up ensures review back-up direction for non-project dialogue and arbitrary history of workspace Agent Spawn cwd fallback Only create directories when there are real items and do not activate as the current workspace. It was then divided into two paths:

```text
ensure conversation backing directory
  -> There is a recoverable workspace session
  ->Restore original descriptor and active index

ensure conversation backing directory
  -> No recoverable workspace session
  -> Main preheats the path
  -> Renderer activates the inner tab of purpose=conversation
  -> composer can be released directly
```

Main is the first Bootstream authority; Renderer only consumes complete description or esure when user-specifically switches to non-project mode. Main and Renderer may not assign different default directories each.

## Sidebar Information Architecture

Level I remains `Groups / Projects`. There is no additional "tasks" level. The `Projects + By project` view contains two sorted secondary sections:

```text
Already pinned Only data or displayed when loading
Project [drag] [chevron] [+]
  Workspace A
  Workspace B
task [drag] [chevron] [MessageCirclePlus]
  non-project tasks
```

- The first, old version of preference or bad data is shown by default by Project Task; Users can drag and drag through the handle of the title line in order renderer-local Preferably durable. Both titles are always shown and are developed/reassessed independently, with blank lists showing " not opened " and " not yet commissioned " respectively.
- Drag handles and fold triggers, right-hand action independent of each other; Supports mouse, touch and keyboard sorting. Empty or closed section still moves as a whole, expand and content following section, without cleaning workspace/task Sort or cache.
- The remaining title rows outside the title and right aaction are folding trigger; Expands the display of the down arrow, and closes the display of the right arrow. Arrow and action default only over, keyboard `focus-within`, menu opening and no hoover device retention visible retreat; Action is a trigger sibling, without trigger folding.
- Tasks right icon to call the same `startDraft` process, but target is fixed to review returning workspace and cannot inherit the current active item.
- Use normal single row row for tasks in "tasks", not showing internal backing workspaces `default` Catalogue name and do not show ordinary idle ash spots without business meaning; Unread, error and running state continue to share share shares.
- "Project" Right `+` The menu only contains Open Folders and Remote Connections, which are reused by Root; Press Capability to hide unusable entries.
- Two extension and `sectionOrder` Pass. renderer-local `pixcode-sidebar-purpose-section-preferences` Endurance, using default values when initial, bad data or status is not available; Right action does not change the spread. Local preference not to enter Host/Agent, other open windows are not required to be synchronized in real time.
- Top `Expand all` / `Collapse all` Controls both " project "section and all workspace lines by project view, without prejudice to " task "; Section closes without clearing workspace lines with extension, task cache or Dnd order.
- The top global " New Task " and shortcuts still use the current active workspace.
- Only non-pinned, non-archived lists are included in the review list `purpose=conversation` (a) Tasks; Use the list of single workspaces for the default folding number and " Show More ".
- Phenned conversation task only on top; Uncapture and return to "mission". Only the archive view is displayed.
- Original `by project / timeline` and `Created / Updated` (b) Prefer retention; Timelines continue to aggregate all propose.

There must be a split between two scopes, and it is forbidden to filter the task source in advance in order to hide the workspace:

```text
allTaskWorkspaceTargets = project + conversation
  -> pinned / conversation / grouped / timeline / archived
  -> sessions-index / service resolver / task actions

projectWorkspaceTabs = purpose=project
  -> project section / workspace DnD / expand-collapse / empty state
```

`workspaceTabs.length === 0` It cannot be a condition for early withdrawal throughout the mission area. Even if there is no real project, review backing target must be involved in the task query, and the Group view must be mounted.

## Group Semantic

- Ordinary non-item tasks are defaulted to group top levels without grouping tasks and can be entered into any normal grouping by drag or menu.
- Group membership, sorting, renaming, archiving and unreading are the same task service for the project.
- pinned/archived Still exclude from the active Group list according to the existing membership rules; Uncapped restore former group membership.
- ♪ Workspace Bootstream ♪ `purpose=project` The scope generation group is forbidden to generate names for the backing path `default` or an automated group of old/new user scripts "dialogue/task".
- Group sessions-index, structure, membership, optimistic overlay and service lookup `allTaskWorkspaceTargets`.

## Composer workspace interactive

- The workspace menu order is " Open Folder Remote Connection Do not work in the project."
- (a) Display " Select Items ", not close buttons, in the trigger for review status; "Do Not Work in Project" display checked, double selected no-op.
- project drafts in over, `focus-within` , and then displays the independent off button; Click to access backing workspace, not close item tab, not expand the menu.
- Turning off the button only works on the non-send draft; Created tab not to migrate workspace.
- Switches must ensure that the target workspace is available before changing an active target. Keeps the original workspace and drafts when it fails, and shows the error to try again.
- Project selection use `{ workspacePath, workspaceIdentity?, workspacePurpose }`, cannot just press the path to match the remote workspace.
- - I don't know. File tree, terminal, and copy path is still real workspacePath.

## Multiple end and life cycle

- Desktop continues `desktop-continuous`, version returning workspace to a local runtime.
- Cell phone. `/remote` Continue with `web-remote-replayable` and shared-host Attachment, do not create new local/remote Agent runtime.
- A new conversation can be created when a mobile phone is available; Action is not available when no attachment is available, and prompts to create first on the desktop side.
- Relay and desktop Main task/session/queue/snapshot Business status.
- Close tab, archive or delete tab without deleting backing workspace or user files.
- Multi-window mkdir, repeat clicks and restoration must be made, etc.; Paths may not be semi-activated when occupied by a file, with insufficient privileges or when the disk is full.
- Task partition/workspace labels are shown as "tasks" and internal leaf names are not disclosed `default`; Other texts such as the conversation process, the workspace kind Budge, etc., are outside the scope of this renaming except for the path semantic UI.

## Accepted / Pruned

Accepted: Starting direct dialogue for the first time, stable sharing backpath, project/non-project draft switching, secondary "tasks" sections, unprojected pinned/grouped/timeline/archive Behavior, Desktop/Mobile shared-host Boundary.

Prened: Every dialogue stand-alone catalogue, existing task change projects, mobile phone creation of stand-alone runtime, disguise of communication as a workspace, and prefixing of the path instead of a visible project.
