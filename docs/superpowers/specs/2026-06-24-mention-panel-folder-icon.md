# Mention Panel Folder Entries

## Background

`@` File candidates are now able to return to the folder, but the candidate preview layer used to render only the file, and the directory continues to be displayed as a normal file icon, which does not correspond to the text token syntax in the input box.

## Objective

- `@` File Candidates in Data Include `kind: "directory"` , the candidate preview and the document token display the folder icon.
- Normal files continue to use the existing document icon for resolution.
- Do not change the file search, filter, insert and sequence format.

## Boundary

- Adjusts the UI display layer only, without modifying the protocol or the file scanning logic.
- The icon syntax of the directory is structured by `kind` Transfer, not by road suffix guess.
- No impact on the interaction of desktop and Web-end documents.

## Receiving and Inspection

- `@` Could not close temporary folder:%s
- Enter the directory directory in the box where the folder icon is still displayed.
- Document candidate icon behaviour remains unchanged.
