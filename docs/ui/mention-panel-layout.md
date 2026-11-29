# COMposer Trigger Route and Mention Panel Layout

> Status: Achieved and passed through Focused Tests and Desktop E2E(2026-07-31);2026-08-20 Supplementary Composer Skill Catalog workspace/session Life cycle, see [conversation-skill-catalog-lifecycle.md](./conversation-skill-catalog-lifecycle.md). This round only adjusts the main entry, grouping order and default hint of the input box, without deleting old candidate capabilities, triggers, canonical Markdown, historical resolution or restoration of compatibility.

## Product decisions

Composer by `@`,`/` and `$` As three main discovery portals:

| Main entrance | Main Group Order                         | Semantic                                                                                                                                                     |
| ------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@`           | 1. Plugins;2. Documentation; 3. Dialogue | Quote the context that the current task requires. The file group contains both the file and the folder; Keep dialogue with current workspace sessions-index. |
| `/`           | 1. Orders; 2. Skills;3. Subagent         | Select the command or capability to be executed.                                                                                                             |
| `$`           | Skills                                   | Direct choice of skills.                                                                                                                                     |

The old capacity continues to be:

- `@` The existing Whiteboards group continues to be displayed, after the three main groups above, without deleting provider, chip or historical rendering capabilities.
- `#` It is still possible to open the original dialogue panel directly.
- `$`,`¥`,`￥` You can still open the old Skills candidate panel directly, of which `¥`,`￥` Continue to be one. `$`.
- Old drafts, historical messages and external access generated file, Whiteboard, session, skill, subagent statement continue to be analysed and displayed in the original format.
- Other capabilities that are not placed in the main group can still be used in the normal natural language prompt; This time do not delete runtime capability.

Enter the box `+` Action Menu Visible `@`,`/` and `$`, no more displays alone `#` Query dialogue because the dialogue has entered `@` (a) The main entrance; But user input manually `#` , the original panel is still open. `@` The empty query search prompt for panels lists only plugins, files and conversations, and no more references to drawing boards.

```text
Composer
├─ @ reference context
│  ├─ 1. Plugins
│ ├─ 2. File/Folder
│ ├─ 3. Dialogue
│ └─ 4. Whiteboards (old capabilities retained)
├─/Choice ability
│ ├─ 1. Command
│  ├─ 2. Skills
│  └─ 3. Subagent
├─ $ Select skills
├─ # Dialogue candidate (compatible with entrance reservation)
└─ ¥ / ￥ Skills candidate (compatible with entrance reservation)
```

## Entry and canonical carrier decomposition

The discovery portal determines only "from which panel to find a candidate" and must not change the stable carrier after sending:

| Candidates    | Discover the entrance.                | Could not close temporary folder:%s                     |
| ------------- | ------------------------------------- | ------------------------------------------------------- |
| Plugin        | `@`                                   | `[@Plugin](plugin://stable-id)`                         |
| File / Folder | `@`                                   | Yes, I do. file/directory Markdown link                 |
| Dialogue      | `@` Or compatibility `#`              | # Already #[#Title](#sess_id)`/`#sess_id`               |
| Whiteboard    | `@`                                   | ♪ There's no place for me ♪                             |
| Command       | `/`                                   | `/command`                                              |
| Skill         | `/` Or compatibility `$` / `¥` / `￥` | Yes, I do. `$skill` Or with a path. Skill Markdown link |
| Subagent      | `/`                                   | Yes, I do. `@agent-name`                                |

Therefore, insert "dialogue" `@` Do Not Add session-reference Agreements; Take it. Skill and Subagent `/` And they don't become slash command. Sending, editing, queue, retry, fork, cold resume continues to consume the original text.

## UI Surface Matrix

| User scene                                       | UI entrance                            | Candidate Source                                                                        | Local Status                            | Submission of results                                | Mode Boundary                                                                             | We have to quarantine.                                                                  |
| ------------------------------------------------ | -------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| References Plugin / File / Dialogue / Whiteboard | `MentionPlugin` It's... `@` Panel      | plugin reference catalog, file provider, sessions-index, whiteboard provider            | Lexical active trigger + selected index | Insert the corresponding original canonical Markdown | Desktop/Web/Mobile Sharing; Remote Use Target Workspace services                          | No change. Plugin Catalog freeze, file path symmetry or session history                 |
| Select command / Skill / Subagent                | `SlashCommandPlugin` It's... `/` Panel | CLI command catalog, Skills, Subagents                                                  | Lexical active trigger + selected index | Insert Separate `/command`, Skill mention,`@agent`   | Workspace quarantine remains unchanged.                                                   | No, I don't. Skill/Subagent Can not open message                                        |
| Use compatibility portals                        | `#`,`$`,`¥`,`￥`                       | sessions/skills provider; Only `#` Workspace for the convention of union sessions-index | Original Trigger state                  | Original canonical Markdown                          | `#` Do Not Cross Agent Host; The other triggers are the same as in the current situation. | No, it's not. `#` Capability change. `@` Scope of dialogue or destruction of old drafts |
| From Input Box `+` Menu Discovery Entry          | `ChatPromptActionMenu`                 | Static entrance.                                                                        | No Endurance                            | Insert `@`,`/` or `$` Trigger character              | All the ends are only tailored to layout.                                                 | No more exposures. `#` without prejudice to manual input `#`                            |

## Sharing and difference behaviour

- `@` and `/` Reuse `MentionPanel` . The virtual list, keyboard navigation, disablement and scrolling mask.
- Two main panels sharing layouts, not candidates sharing: Plugin, documents, dialogues, orders, Skill Subagent is still by each other provider/hook Responsible.
- Document candidate by Workspace Host `listWorkspaceFiles` Harmonized indexing and following [Workspace File Search Default Filter](../superpowers/specs/2026-08-07-workspace-file-search-default-filter-design.md); UI does not maintain the second blacklist. The common hidden directory only hides the directory candidate and continues to scan future generations, is not accessed by replacing service filters with definition rules and does not provide a configuration source during this period. Left Workspace File Tree search pattern indexing and matching sorting of the same file, but does not inherit `@` Panel grouping, empty preview list, keyboard candidate submission or insertion; The file tree search results continue to open previews or directories by the symmetry of the file.
- `@` Cross-group searches are displayed in a fixed group order without re-alignment of global relevance; The existing filtering and sorting is followed within the grouping.
- `/` Maintaining the order of the command Skills Subagent; The keyboard default still allows the best matching across groups without changing the visual grouping order.
- `/` and `$`/`¥`/`￥` It's... Skill Can not create folder lock on%s:%s `prewarmSessionId` Freezing directories for runtime; Existing Session Read Formal `sessionId` Freezing directories for runtime; cold resume/runtime Restart re-examines with new runtime. Settings' real-time management directory remains independent and cannot be filled back or thermal update already exists Session. I'll see you in full time series. [Composer Skill Catalog Life Cycle](./conversation-skill-catalog-lifecycle.md).
- Show group previews when empty query; With query only hides the default support statement, and does not hide empty results, loading or error status.
- Dialogue program chooses from the trigger `@` Keep current workspace, only `#` Together. Agent service/session All the workspaces under the name of Storreaunce; `#` is the current workspace candidate priority, the rest is sorted according to the latest update and continues to display the workspace name in the candidate description. `#` Show every workspace at empty query for up to 20 of the most recent; When searching, match the entire history of the workspace and keep up to 20 entries on the matching results. That restriction should not be used `@`.

## Layout and Interaction

- Candidate lists are displayed above the panel as a matter of priority; The empty query support is at the bottom of the list.
- List to keep a compact menu density, group headings used `text-ui-base`,`text-foreground-subtle` and `h-8`(32px) Centre vertically, with a virtual line height of 34px consistent with the command; And follow `DESIGN.md` The specified menu and keyboard focus style.
- (b) Use a step-down mask for a scrolling container when a virtual list is scrolled; Only when the corresponding direction can still be rolled.
- Enter and Tab select the current candidate; (a) A continuous navigation of top-down and lower-key cross-grouping; Esc only closes the current panel and does not rewrite the input.
- Disable Plugin Maintaining visibility and showing the causes of conflict; Disables the selection from Enter or Tab.
- Maintains the same grouping syntax for Desktop, common Web and Mobile; The narrow screen only adjusts the size and the number of visuals and does not change the grouping or canonical carrier.

## Borders and Cutters

- The entry group for 2026-07-31 belongs to `presentation + option-source`, no changes to the message protocol. 2026-08-20 Skill Add read-only new life cycle `skills/referenceCatalog` Query and Session Runtime catalog projector, but without modification session/task stream, continuous/replayable Or remote control of the restoration chain.
- `@` and `#` Reuse the same provider and current Agent Host authority, but the trigger range is clearly isolated: `@` Only take the current workspace. `#` To enable cross-workspace aggregation.
- `#` \_Other Organiser window-scoped Tab Store has opened or restored a workspace with which to share the same message stored as the boundary. local-local The same remote authority that can be aggregated; local-remote SQLite session store, cut this round, avoid selection Agent Use it. `ReadSession` Can not read session.
- Skill Yes. `/` and `$`/`¥`/`￥` We'll share the same. provider-filtered Catalog, no two sets. enable/filter Semantics.
- Whiteboard, theme, language, task case, model/provider does not do Cartesian in group order; Overwrites with shared components that are not variable and representative of the Desktop case.
- Remote Workspace Verifying Same `remoteSessionId`/service access more workspace aggregates, and different remote integration and unconnected remote are not candidates; No remote scope can return to local base service.

## Receiving and Inspection

- Input `@` , the main grouping is fixed to the Plugins document dialogue display, and the Whiteboards are next to the reserved group.
- Input `/` , the grouping is fixed to the command Skills Subagent display.
- Input `#`,`$`,`¥`,`￥` , the original panel can still be opened and selected.
- Input `#` , you can select another open or resumed workspace dialogue under the same session to store a valid session; Current workspace priority, candidate row display source workspace name. Input `@` Still displays only the current workspace dialogue.
- `#` No more than one candidate has been nominated by `workspaceIdentity?.trim() || workspacePath` (a) A breakout of 20 per workspace, which cannot be squeezed out of another workspace by a workspace of 20 across the board; Search still covers historical sessions outside the last 20 articles.
- `+` Action menu directly displays additions, plugins, files, sessions; Bottom press `@`,`/`,`$` Order description shortcuts, do not show independence `#` Shortcut.
- `@` Selected dialogue still written `#sess_...` canonical session mention;`/` Selected Skill/Subagent It's still written. Skill / `@agent` mention.
- An empty query support description is below the list; Enter the query to hide after.
- `@` / Whiteboards do not appear in English.
- Up and down, Enter, Tab, Esc, Roll Mask, Plugin Disables the option to remain available.
- The old draft and the history of Whiteboard, Session, Skill And, the Subagentment continues to be correctly reminiscent.

## Achieved and validated

- `MentionPlugin` Fixed by pure router `@` Plugins files sessions whiteboards order, while retaining `#` Sessions program with `$` Skills program.
- `ChatPromptActionMenu` Show candidates for additions, plugins, documents and sessions; `@`,`/`,`$` Only as a bottom hint.
- Candidate Sequencing function unchanged: `@` Select Dialog to still write `#session` Canonical, compatible Skills entrance is still written to the original Skill Markdown.
- Sessions program `#` Under the trigger, construct a collection of processes from the current window workspace tabs with authority scope; `@` Continue to construct a single current workspace scope. Both are reused. sessions-index registry; Detailed order, cross host, cut and overwhelm [Cross Workspace Dialogue](../superpowers/specs/2026-08-04-cross-workspace-session-mention-design.md).
- Focused testes cover the main entrance order, compatible entrance route, `+` Menu action collection, Yen integration with existing canonical configurations.
- Official Desktop E2E `conversation-session-v4-mention.test.ts` Overwrite `@` / `#` Shared sessions-index,`$` / `¥` / `￥` Skills selection, `+` Menu Presentation `@` / `/` / `$` Bottom tip, manual input after closing `$` Opens the skills candidate and is S08 Checking old Session Freeze Skill Directory, new job to rediscover real `SKILL.md`.
- Full plugin/file/session/whiteboard and command/skill/subagent Keyboard interactive combinations remain in manual-review Pending language; The overlay matrix does not use the above-mentioned representative door to pretend that the whole combination has been corrected.

`+` Current classification and bottom tip [chat-composer-action-menu.md](chat-composer-action-menu.md): directly select attachments, targets, plugins, documents and sessions; `@`,`/`,`$` As a note at the bottom, it is no longer a stand-alone menu item.

## Shared Loaded Places

First page drafts, session input boxes shared `@`, compatible reference portals, `/` and `+` menu displays the four-line skeleton, with each row retaining the icon, name and description in place. A narrow screen hides the location of the description and reduces the dynamic effect preference to disable respiratory animation; Loads the hint to be retained by the barrier-free name of the status.

Load lines with a total height of four candidate rows. When switching to result, empty state, or error, the virtual list recalculates the height by line syntax to avoid using the old layout for the same number of lines; Keep group headings visible when the first item is automatically selected. Candidate sources, rankings, selections and submission synonyms remain unchanged.

## Session search for regression constraints

Session candidates are searched by task metadata, and the message body is not searched. The creation title of the Desktop contribution must be kept to search for marker, so that the original input of marker disappears after the title is created and the candidate is wrongly selected. `@` and `#` Both hit the same edd session and write the same canonical quote.
