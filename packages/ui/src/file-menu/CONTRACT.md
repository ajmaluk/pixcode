# File menu

The File menu displays system-associated applications for the current file and exports the original copy. The table of contents inherits the caller's original editor menu.

- System applications only query and open real local files, and the remote workspace does not hand over the path to local applications.
- The application list belongs to the current target and current query; old results will become invalid after switching paths or uninstalling.
- Saved to be read by `stat/readFileRange` of the owning workspace Host, up to 50 MiB. Check the size and modification time before and after reading, and do not decode the text.
- `saveFile` is the only save port. Complete the read first and then open the save dialog box, allowing the user to select the source path; canceling is the normal result.
- UI only maintains query and button busy status, and does not hold task/session/stream status.
