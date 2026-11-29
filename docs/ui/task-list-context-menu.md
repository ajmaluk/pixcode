# Task List Context Menu

Adds a right-click menu to the task list entry, and consolidates the task level shortcuts, avoiding stacking all actions to the over button or Header more.

## Current Menu Item

- Pin task
- Rename task
- Archive task
- Mark as unread
- Open in Finder / File Explorer / File Manager
- Copy path
- Copy log path
- Go to config

## Interactive note

- `Pin task` (a) will last until the meta-data are updated or restored and remain on top; A topline menu will be displayed `Unpin task`
- A stand-alone job will be posted at the top of the list. `Pinned` In clusters, no longer associated with ordinary tasks; It's always visible in a folding pattern.
- `Rename task` Use the bullet window to do it. Support. `Enter` Submit, Cancel Close
- Renames two equal value entry points: the task line right-click menu, or double clicks (desktop mouse) on the task line. Both open the same renaming window and pre-fill the current title; Double-click not to add another title status
- The first double click opens the task immediately as it is done; The second click does not re-open, avoids repeated navigation or duplicates the remote connection. Line buttons, interactive capsules, workflow running lines and archive confirmations do not trigger double-click renaming
- Double-click renaming is not enabled in the Unread view: the first click clears the unread line and removes the line, and the second clicks have no hitable target; Keep this view with the right-click menu
- Touching device (%2)`hover: none`) Do not enable double-click renaming, keep one click open and long menus
- Read-only workspace (directories do not exist or are not accessible) does not open a renamed bullet window and is judged to be in line with the disabled right-key menu
- `Archive task` \_Other Organiser
- Archive is available only on the left sidebar (lines for archive, closed buttons for grouped rows, two right-click menus); Header's more menus do not display archives. Task in progress (the same criterion in the sidebar circle: sessions-index PHARE AS `prewarming` / `running` This entry is disabled at this time, with a hint "Close the task before filing". Reason: archive will only write task index, do not stop ant turn, angent will still use this task after running the archive sessionId New Browner tab, and the job has left the list, and no scope can show or close this tab. Header's task meta from tasks-index No real time case, leftover. `status=running` Can not get folder:%s:%s
- Displays a line-in-line archive entry when task line ends; Click for the second confirmation for the first time. Confirms the state of the visible waiting period for user decision, while the confirmation button is visible after the mouse moves out of the task; Click on the task blank or press `Esc` Unconfirmation.
- `Mark as unread` It lasts until it reaches the meta-data. Save blue dots after restarting app and clear the task automatically when opening
- Rename will last until `tasks-index.sqlite` & Synchronize the memory meta for running tabs; Recovering and flashbacks must be followed. [Task Title Authority](./task-title-authority.md) avoid raw session snapshot reverting to automatic header
- Pin / unread / archive will also synchronize the memory of the active task meta, avoid subsequent session and write back the old state
- `Copy path` Protracted snapshot path to tab
- `Copy log path` Point to the original birthday path of the task; PixCode Agent Use date scrolling to structure JSONL Log
- `Go to config` Reuses the current durable editor preference; If it cannot be opened directly with the editor, back to the file manager
