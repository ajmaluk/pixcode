# Git Requirements Design

## Document Positioning

This document describes the current version's Git UI product-requirements baseline, following confirmed existing design without discussing low-level service, RPC, or Git CLI implementation details.

## Current Design Baseline

The current version's Git capabilities position as a "lightweight change-review panel", prioritizing users quickly seeing what changed in current workspaces inside PixCode.

This version emphasizes:

- Clear Git entries and change prompts at the top
- Lightweight top Git operation menus (commit / push / create branch)
- Viewing changes from different sources in the right shared pane
- Browsing files and diffs lightly, single-column, and low-burden

This version does not pursue complete Git workbench experiences.

## Product Goals

- Let users sense whether changes exist without leaving current workspaces
- Let users quickly view current workspaces' file changes from different sources
- Let Git UI share the right pane with existing Browser / Code Viewer, avoiding new main-layout complexity
- Keep dual-theme, internationalization, and local / remote / multi-OS compatibility directions

## Non-Goals

- No complete Source Control IDE
- No repository-summary large panels; repo root, branch, and ahead / behind information blocks are not displayed
- No bottom commit areas, identity prompt areas, or batch-operation areas
- No stage / unstage / discard, pull / fetch, rebase, stash, merge editors, or history graphs
- No GitHub / GitLab remote collaboration views

## Core User Scenarios

### Scenario 1: I Want to Know Whether the Current Workspace Has Changes

Users need not open the Git pane first.

Expectations:

- The top toolbar shows a Git entry
- When `+/-` change statistics are detected, the entry directly displays the Git icon and `+/-` summary
- Users know current workspaces have changes through this entry

### Scenario 2: I Want to Quickly Browse a Change Class

After clicking the top Git entry, users view changes in the right pane.

Expectations:

- Can switch `Unstaged`, `Staged`, `All branch changes`, and `Last round changes`
- Can view files in single-column file lists
- Can expand files to see inline diffs directly

### Scenario 3: I Want to Filter Changes by Directory

Users click "Show file tree" in the Git pane.

Expectations:

- A directory sidebar pops out on the right
- The sidebar displays only directory hierarchies, not files
- Selecting directories synchronously filters main-area file lists

## Functional Scope

## 1. Top Git Entry

### 1.1 Entry Location

The Git entry sits in the `WorkspaceHeader` top toolbar in the same interaction group as Terminal / Browser entries.

### 1.2 Display Rules

- When current workspaces have no displayable change statistics, the entry displays as an ordinary Git icon button
- When current workspaces have `+/-` change statistics, the entry displays as an integrated capsule button of "Git icon + `+/-`"
- Those change statistics do not depend on whether the Git pane is already open

### 1.3 Interaction Rules

- Clicking opens the Git view in the right shared pane
- Clicking again closes it
- Open states have clear selected states

### 1.4 Top Git Operation Menu

- A "Commit" capsule entry is added left of the Terminal toggle button
- Clicking pops a dropdown menu retaining only in the current version:
  - `Commit`
  - `Push`
  - `Create branch`
- `Commit` opens an independent dialog collecting uncommitted changes by current workspace scope and staging them uniformly before committing
- `Push` opens an independent dialog executing real `git push`; when current branches lack upstreams, first pushes automatically establish upstreams
- `Create branch` reuses existing branch-switching paths' create-branch dialogs without providing "switch existing branches" in this menu

## 2. Git Pane

### 2.1 Layout Positioning

The Git pane reuses the existing right shared pane in the same slot as Browser / Code Viewer.

### 2.2 Current Structure

The current version uses a lightweight layout in three layers:

- Top title bar
  - Git title
  - UI placeholder markers
  - Close button
- Toolbar
  - Left source-switch dropdown
  - Right "Show file tree / Hide file tree" button
- Main content area
  - Single-column file lists by default
  - Directory sidebars on the right after opening file trees

### 2.3 Content Explicitly Outside the Current Design

The current version excludes these areas:

- Repository summary headers
- Left multi-group status trees
- Independent right diff large panels
- Bottom commit areas
- Commit identity prompt areas
- Batch-operation button areas

## 3. Change Source Switching

### 3.1 Supported Sources

The current version supports these sources:

- `Unstaged`
- `Staged`
- `All branch changes`
- `Last round changes`

### 3.2 Interaction Requirements

- Source switching completes through dropdown selection
- After switching, file lists, directory filters, and diff content synchronously switch to corresponding datasets
- Currently selected sources simultaneously affect statistics sources used by top Git entries

### 3.3 Read-Only Constraints

The current version is designed overall for "change browsing":

- `Last round changes` is a read-only view
- Other sources currently also carry viewing responsibilities only, without promising real Git write operations

## 4. File Lists and Diffs

### 4.1 File Lists

The current version defaults to flat single-column lists rather than default tree file areas.

List-item requirements:

- Directly display workspace-relative full paths
- Display files' `+/-` statistics
- Non-`Unstaged` items may display status badges such as `Untracked`, `Conflicted`, and `Staged`
- Support expansion / collapse

### 4.2 Expanded States

After files expand:

- Full paths and `+/-` statistics are not redisplayed
- Diff content enters directly

### 4.3 Diffs

The current version supports:

- `Unstaged` diffs
- `Staged` diffs
- `All branch changes` diffs
- `Last round changes` diffs

Degradation requirements:

- Binary files give unpreviewable prompts
- Oversized diffs give truncation prompts
- Ungeneratable patches give unavailable prompts

## 5. File Tree Sidebar

### 5.1 Triggering

Clicking the toolbar's "Show file tree" button expands directory sidebars on the Git pane's right.

### 5.2 Display Rules

- Sidebars display only directory hierarchies
- Files are not displayed in sidebars
- Directory collapse / expansion is supported
- "All directories" entries are supported

### 5.3 Filtering Rules

- Selecting directories makes main areas display only that directory's file changes
- Switching back to "All directories" restores complete file lists

## 6. Data Source Requirements

### 6.1 Sources Allowed in the Current Version

The current version allows mixing mock data and existing session data:

- `Unstaged` / `Staged` / `All branch changes`: frontend mocks allowed first
- `Last round changes`: prefer reusing current tasks' per-turn file snapshots and summaries

### 6.2 Not Required in the Current Version

The current version does not require integration with:

- Real `git status`
- Real branch comparison
- Real file-tree services
- Real commit-identity reads

## 7. Write Operation Scope

The current version opens only the top menu's 3 lightweight write operations:

- `commit`
- `push`
- `create branch`

This version still does not require:

- Staging single files
- Staging multi-selected files
- Unstage
- Discard
- GitHub / GitLab PR creation

That is, this version's write-operation boundary is "top single-point actions", not complete Source Control panels.

## 8. Empty States and Errors

The current version must at least handle:

- Current sources having no changes
- Currently selected directories having no files
- Unpreviewable diffs

These more complete error states may be added at real service integration stages:

- Git not installed
- Current workspaces outside Git repositories
- Corrupt Git repositories
- Git command timeouts or execution failures
- Remote connection disconnects

## 9. Logging Requirements

Because the Git pane is a high-interaction area, the current version's UI layer needs retained logging.

Record at least:

- Opening / closing Git panes
- Switching change sources
- Expanding / collapsing files
- Opening / closing file trees
- Selecting directories

## 10. Follow-Up Extension Directions

Without changing the current UI baseline, later stages can extend:

1. Integrate real `IGitService`
2. Switch `Unstaged` / `Staged` / `All branch changes` to real repository data
3. Re-evaluate restoring commit areas, identity prompt areas, and batch-operation areas
4. Finally extend real stage / unstage / discard / commit capabilities
