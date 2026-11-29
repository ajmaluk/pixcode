# Remote Directory Browser

Reuse directory selection page after a successful remote connection `DirectoryBrowser`, by the current remote workspace session `systemService` and `fileService` Browses the remote file system.

## Start Path

- When you first enter the directory selection page, `DirectoryBrowser` Call the current group of services. `systemService.info()`.
- Start path with returned `homedir`. SSH Login User As `root` Usually. `/root`; Normal users are usually `/home/<user>`.
- Path input box displays and submits the absolute path to the remote end, without displaying its own path.

## Table of contents presentation

- Contents adopted `fileService.readdir({ path })` Reads the current path on demand.
- Directory Select Pages Only `type === "directory"` the entry; Can not get folder:%s:%s
- The soft directory link is returned from the service level following the target type; Back when the soft link target is directory `type === "directory"`, the directory selection page must therefore be displayed and allowed to enter.
- Only list icons are changed by the soft directory link: `isSymbolicLink === true` , and clicks and selections are still done by directory.
- Click the directory entry to enter the directory and refresh the list of path input boxes and subdirectories; At the bottom of this directory Opens the working area to confirm the current browser path. The directory entry cannot be changed only to the selected style, otherwise the user will lose the entry to the subdirectories by level.
- `..` It's UI's offer to return to the superior entrance, no. `readdir` returns the real entry.
- Show " No subdirectories " when filtered without a directory to display.

## Hide Directory

- Default to keep old behavior: untempered `includeHidden`, Hide `.ssh`,`.config`,`.cache` Wait for dot directory to avoid too much noise from the initial view of the remote home directory.
- The directory input area provides the Show Hidden Directory button.
- The current path will be reread as `fileService.readdir({ path, includeHidden: true })`.
- Only additional hidden directories will be displayed when they are opened; Hides the file, even if returned from the service level, continues to be filtered out by the directory selection page.
- After the user closes, the current path is read again to the default rule, and the hidden directory is again invisible.

## Scope

- This function changes only `DirectoryBrowser` UI display and `fileService.readdir` parameter.
- Do not change any semantics of remote connection, remote workspace session, workspace activity, dask realtime stand, desktop continuous or web remote capable.
