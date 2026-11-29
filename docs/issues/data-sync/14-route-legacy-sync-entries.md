# 14: The old sync entry is unified with the old bullet window

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** All of the original 6 synchronous access points were replaced by new data synchronised bullet windows and were located on the corresponding equipment and classification, leaving only one interface and one behaviour for the same synchronous. When entering from the Connect Wizard, Header or sidebar menu, the bullet window knows the current item. MCP Sends therefore also maps the workspace path by project. When entering from the settings page, MCP Sends only home rewrite. SSH, WSL The portals are shown in three remote projects, Docker. Old skills, MCP, three synchronized bullet windows and their exclusive logical deletion.

**Blocked by:** [06: MCP Server classification](06-mcp-category.md),[07: Inline Plugin Classification](07-inline-plugin-category.md),[08: Marketplace Plugin Category](08-marketplace-plugin-category.md)

| Access.                                       | Opened Devices                                | Initial Classification           | Workspace Map |
| --------------------------------------------- | --------------------------------------------- | -------------------------------- | ------------- |
| Connect Wizard "One Key Sync" lower           | Devices just connected                        | Selected (Skills / MCP / Plugin) | Yes.          |
| Header More Menu                              | Device where the current workspace is located | Selected                         | Yes.          |
| Sidebar Remote Item Menu                      | Equipment for the project                     | Selected                         | Yes.          |
| Skills, MCP, Plugin Settings Page Sync button | Current target equipment                      | Corresponding classification     | None          |

## Acceptance criteria

- [x] 6 New bullet windows are opened at all entrances, equipment is introduced and initial classification is introduced; The entry point with the context of the project is both the current machine and the remote workspace path. MCP Send this to do the workspace rewrite.
- [x] Skills, MCP, the entry to the plugin settings page does not pass a workspace path. MCP Sets the page entry to do only home rewrite, not workspace rewrite.
- [x] Show conditions to connect to wizards, Header, sidebar menu entry SSH, WSL, Docker's three remote tabs (the condition for setting a page button is adjusted at 15); Access is available only when the equipment is online and no connection is established to display the access.
- [x] Access from the workspace analysis of tab sourceServerId(`getWorkspaceSourceServerId` or `parseRemoteWorkspaceIdentity`). Old format remote tab unresolved sourceServerId, does not show the entrance.
- [x] Remove old skills, MCP, the plugin syncs the bullet windows, and the support code and the old interface of the "state of the far" type that serves them only. Write permission pre-checks, refresh logic, marktplace layouts have been moved to a new structure in front of the scrolls, and the promissory notes are not rewrited.
- [x] The single detection of the old bullet window is removed or moved to the seam of the new bullet window. Quote the old entrance. E2E(includes WPL-011 Replace by an affirmation of new bullet windows and a synchronized update of the case directory and the overlay matrix.
- [x] In old skills, MCP, the plugins are three synchronous specs that are marked as being replaced by data synchronisation specifications; Amendments MCP Expired in spec `enable` field description.
- [x] The test is completed and the code is changed.

## Verification

- Seam 2: The bullet windows open at each entrance are located in the right equipment and classification; I don't know what I'm talking about. MCP Compare the rewrite configuration with the workspace; From MCP Sets only home rewrites when pages are entered; Docker remote tab display entrance; The old format is remote tab and does not show the entrance.
- Seam 3: Opening of bullet windows from the 6th entrance, respectively, with the assertion that new bullet windows, equipment and classification are correct; A global search confirmed that old bullet window components were not referenced.
