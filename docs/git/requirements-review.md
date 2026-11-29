# Git Requirements Review and Acceptance Checklist

Updated: 2026-04-09

## Document Notes

This document organizes the current results of this Git integration development.

The review baseline comes from:

- `docs/git/requirements.md`
- The currently landed code implementation

This document records only two states:

- `Implementation status`
  - `Completed`: the code is implemented and the main feature path can run
  - `Not completed`: the current implementation does not match the requirement, or has not landed yet
- `Acceptance status`
  - Currently uniformly recorded first as `Not accepted`
  - Acceptance needs to be completed manually by the user
  - After the user accepts successfully, update it to `Accepted`

## Scope of This Integration

The core work already completed in this integration:

- The Git UI is connected to the real `IGitService`
- `Unstaged` / `Staged` / `All branch changes` switch to real repository data
- `Previous turn changes` keeps the PixCode task per-turn snapshot path
- The Git pane supports real single-file diff loading on demand
- The top Git entry and the Git pane reuse the same Git state

Current overall judgment:

- The main path between the Git UI and the real service is working
- The feature has entered the "ready for manual acceptance" stage
- A small number of requirement items still deviate from the original `requirements.md` and need later confirmation

## Requirements Checklist

| Requirement item                                                                                       | Implementation status | Acceptance status | Notes                                                                                     |
| ------------------------------------------------------------------------------------------------------ | --------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| The top Git entry is in `WorkspaceHeader` and supports opening/closing the right Git pane              | Completed             | Accepted          | Top entry and toggle logic are connected                                                  |
| The top shows a `Git + +/-` capsule statistic when changes exist                                       | Completed             | Accepted          | Visible even when the Git pane is not open                                                |
| The Git pane reuses the right shared pane and shares the slot with Browser / Code Viewer               | Completed             | Accepted          | Connected per the existing main layout                                                    |
| The Git pane keeps a lightweight structure: title bar, source switcher, main content area              | Completed             | Accepted          | Still a lightweight read-only layout                                                      |
| Supports the four sources `Unstaged` / `Staged` / `All branch changes` / `Previous turn changes`       | Completed             | Accepted          | All four sources can switch                                                               |
| After source switching, the file list, directory filter, and diff content switch in sync               | Completed             | Accepted          | Top statistics follow the same dataset                                                    |
| `Unstaged` / `Staged` / `All branch changes` connect to real repository data                           | Completed             | Accepted          | Connected to the real `IGitService`                                                       |
| `Previous turn changes` preferentially reuses the current task's per-turn file snapshots and summaries | Completed             | Accepted          | Currently keeps a read-only view                                                          |
| The file list shows full workspace-relative paths                                                      | Completed             | Accepted          | Shown per list item                                                                       |
| The file list shows `+/-` statistics                                                                   | Completed             | Accepted          | Line-change counts are shown                                                              |
| Non-`Unstaged` items can show status badges                                                            | Completed             | Accepted          | Including `Staged` / `Untracked` / `Conflict` / `Branch compare`, etc.                    |
| File items support expand / collapse                                                                   | Completed             | Accepted          | Inline diff expansion is supported                                                        |
| Supports the four diff types `Unstaged` / `Staged` / `All branch changes` / `Previous turn changes`    | Completed             | Accepted          | Diffs are currently loaded on demand                                                      |
| Binary files show a cannot-preview notice                                                              | Completed             | Accepted          | Fallback text exists                                                                      |
| Oversized diffs show a truncation notice                                                               | Completed             | Not accepted      | Fallback text exists                                                                      |
| When a patch cannot be generated, an unavailable notice is shown                                       | Completed             | Not accepted      | Fallback text exists                                                                      |
| After opening the file tree in the Git pane, a directory sidebar expands on the right                  | Completed             | Accepted          | The right tree can currently expand                                                       |
| The file tree supports directory collapse / expand                                                     | Completed             | Accepted          | Currently supported                                                                       |
| The top of the file tree supports filtering files within the current directory tree                    | Completed             | Accepted          | The "All directories" entry was replaced by a search box supporting instant filtering     |
| After selecting a directory, the main area shows only file changes under that directory                | Completed             | Accepted          | Directory filtering is currently supported                                                |
| The current version does not include a repository summary header                                       | Completed             | Accepted          | No repo root, branch, ahead/behind, or similar info blocks are shown                      |
| The current version does not include a bottom commit area                                              | Completed             | Accepted          | The commit area was not restored                                                          |
| The current version does not include a commit identity notice area                                     | Completed             | Accepted          | The UI does not show an identity area                                                     |
| The current version does not include a batch-operation button area                                     | Completed             | Accepted          | The UI does not show a batch-operation area                                               |
| The current version at least handles the "current source has no changes" empty state                   | Completed             | Not accepted      | Supported                                                                                 |
| The current version at least handles the "diff cannot be previewed" empty state                        | Completed             | Not accepted      | Supported                                                                                 |
| The UI layer needs to keep Git pane logs                                                               | Completed             | Accepted          | Source switching, file expansion, file-tree opening, directory selection, etc. are logged |
| Opening / closing the Git pane needs logging                                                           | Completed             | Accepted          | Logged by `useAppPanels`                                                                  |
| Keep internationalization compatibility                                                                | Completed             | Accepted          | Chinese and English copy is complete                                                      |
| Keep dual-theme compatibility direction                                                                | Completed             | Accepted          | The current implementation introduces no theme-breaking fork                              |
| Keep local / remote / multi-OS compatibility direction                                                 | Completed             | Not accepted      | Connected through the unified `IGitService` path                                          |

## Current Conclusion

The conclusion is as follows:

1. The main integration between the Git UI and the real service is complete.
2. The main feature path basically runs and is ready for manual acceptance.
3. All requirement items currently have `Acceptance status` uniformly set to `Not accepted`, awaiting manual user confirmation.
4. After the user accepts item by item, update the statuses in this file according to the acceptance results.

## Update Rules After Acceptance

Updates can proceed as follows:

- User confirms pass: change the corresponding entry's `Acceptance status` to `Accepted`
- User confirms fail: keep `Not accepted` and add the problem in the notes
- If the user asks to adjust the implementation: change the code first, then update the corresponding entry's `Implementation status` and notes
