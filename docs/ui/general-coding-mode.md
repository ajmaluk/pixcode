# General Mode and Programming Mode (M1)

## Objectives and scope

(a) A generic model to reduce technical information in non-programmed tasks; Programmation mode maintains the full development portal. This stage will change only displays and portals without changing models, system hints, tool privileges, Agent Implementation capacity or historical data. The M2 product presentation and response style, the M3 file manager, is not in this range.

Filename Unique Opens File Contents is not in this range: the current file name opens a single file while carrying a Patch, Diff, otherwise the file is opened; It is not a "review" label for the work area. Do not miswrite the hidden review of the new entry to disable all Diffs.

## Product behaviour

Sets the switch options for the page and the header menu to be aligned with the " Programming Mode General Mode "; Default programming mode when preference is not saved. Users have chosen to keep it.

| scene                                | Universal Mode                                                                                                                              | Programming Mode                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Command execution, execution cluster | Retain summary, run/fail; Hide command, output, extension and original suspension hints                                                     | Show and expand the details according to the old rules |
| Edit, modify and group files         | (b) Retain the documents summaries and the document entry; Hide Expand, Inline Diff, Add & Delete Lines                                     | Keep Details of Changes                                |
| Dialogue status, rotational changes  | Hide Git Environment Area and Wheel Change Summary                                                                                          | Keep Git and change information                        |
| Think.                               | (b) To retain the original reflections, including the code blocks; Follow the old fold and spread behavior.                                 | Keep original display text                             |
| Official reply code                  | Fixed line break, hide line break switches, keep copying                                                                                    | Respect and preserve user preferences                  |
| Automatic Context Compression        | Use of the phrase "optimizing dialogue"                                                                                                     | Retain context compression language                    |
| Top External Opener                  | File Manager Only                                                                                                                           | Installed Editors, Terminals and File Manager          |
| Review, terminal new                 | Hide startup cards, new menus, command panels and related access points that are recently closed; Hide Bottom Terminal New Button           | Keep the original entrance                             |
| Opened Panel                         | Reviews, terminal labels and bottom terminals continue to be displayed, switched, used and closed, and current active tags remain unchanged | Same Left                                              |

External open mode filter only overtop " Open " button and follow existing SSH/WSL/Docker Availability limits. Mode changes do not cover saved external application preferences. The right-key menu of the files in the answer and the right-key menu of the left-column file tree keep the full available external application, which is not filtered by General/Programming Mode.

Read/Search/Browser/MCP Other tools are not harmonized and simplified. Manually compressed language remains as it is. Toggle mode does not delete or rewrite original tool results, think about text and code break settings.

## Attribution and migration

```text
Settings page/Avatar menu
    -> PixCodeStore.setInterfaceMode
        -> localStorage: pixcode-interface-mode
        -> state:interfaceMode broadcast -> other window setters (suppress echo)
        -> Share UI display/create new entrance

useAppPanels / taskSidePaneMemory -> open labels, selected items, folded status (mode is not overwritten)
Terminal / TerminalSession -> Terminal session, PTY (mode is not closed)
CLI/runtime -> Original events and task status (mode does not participate)
```

- Value as `general` / `coding`. No default set or unknown `coding`Old `concise` Move As `general`Old `professional` Incorporated `coding`.
- Desktop and Web share UI; Disktop's preferences are synchronized through existing broadcasts, and Web can use existing ones no-op Radio. No new service preferences or task profiles will be introduced.
- Workspace identity is still in use `workspaceIdentity?.trim() || workspacePath`. Mode switch does not change the remote connection, owner or task field.
- Desktop continuous maintains its original boundary with the Web transferable link without adding a new restorer or runtime status.
- Independent Dev instance setting service follows visible `PIXCODE_DESKTOP_HOME_DIR`; Keep when not set HOME / USERPROFILE / Homedir retreats to avoid appearance operations writing other examples.

## Overwrite Before Submit

We'll see what we've got. [Generic/programming mode validation](../testing/general-coding-mode-verification.md). Only actual validations are currently declared; pending E2E Not equal to having entered the CI or Docker suit.
