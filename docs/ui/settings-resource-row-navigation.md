# Settings Resource List Line Navigator

## Scope

In Settings, Comands, Subagents, MCP The Servers and Hooks resource lists use the entire line as an entry for the editor and no longer display independent editing icon buttons. The project and file lines of Memoory and the Skills entry for details also follow the list under interaction.

## Interactive constraints

- Only PixCode Managed and editable resource rows open the editing page; Inline, plugin hosting and compatible sources are kept read-only.
- Opens the corresponding editing page when the mouse clicks on the non-operational area of the edit line.
- Editable rows focus and support `Enter`,`Space` Opens the editing page.
- Controls such as inside switches, deletions, authorizations, model selections, etc. remain independent and clicks or keyboard operations do not trigger a line navigation.
- Editable Row Visibility `cursor-default` Keep normal arrow cursors and use them uniformly `hover:bg-hover` Feedback; Read-only lines are not disguised as clickable entrances.
- The desktop and mobile web end use the same line to interact with and do not depend on the hover to discover the entry.
- All of the core project lines and file lines use regular arrow cursors consistent with other resources lines.
- Project main area and file line for Memoory `div[role="button"][tabindex="0"]`, and activates the logic with the Enter / Space keyboard of the Resource Line; Line line to the right File Tree remains independent Button.

## Edit Page Delete Entry

- Command, Subagent, MCP The available resource editing pages for Server and Hook are presented at the bottom of the form in a uniform manner, and the deleted entry is not displayed on the created page.
- Delete entry reference Subagent: Use left `Button variant="link" size="lg"`,`px-0 text-destructive hover:text-destructive` and `Trash2 size-3.5`; Save, Cancel group stay right.
- list line does not repeat the deletion button. Delete the confirmation window, which is still available through the various resources, and return the list after success.

## Subagent Line Information

- Subagent Pressed User, Plugin, Built-in group, no more display field labels in rows.
- The demonstration of models (non-inline items), tools, descriptions, paths and corresponding operations continues in the rows.
