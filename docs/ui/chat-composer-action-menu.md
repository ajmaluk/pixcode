# Chat Composer Action Menu

Product demand:[PRD] Add plugins and context entrances to input box addition buttons: https://internal-docs.example.invalid/redacted

## Product contracts

Enter the left side of the box `+` Opens the Popover as wide as the input box, reuses the MentionPanel and the candidate line components.

| Order | Classification | Content and selection behaviour                                                                                                                                                                                                                                           |
| ----- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Add            | Attachment Call Exists attachmentAction; Targets only appear when new session is empty, insert and `/goal` The same command labels; Work stream close to target, empty any session and CLI slash catalog contains `workflow` , insert with `/workflow` Same command label |
| 2     | Plugin         | and empty `@` Use the same catalog, sorting and enablingd filter; Conflict item is still off-limits                                                                                                                                                                       |
| 3     | Documentation  | Current workspace, file priority, sort relative path, empty query maximum 10                                                                                                                                                                                              |
| 4     | Session        | The current workspace, updatedAt Decline, createdAt Decline, title sort; Do Not Expand `#` Cross-project scope                                                                                                                                                            |

Hides a category when the document, session is unselected and no status loaded/in error. Plugin retains an empty state. The drawing board does not add this menu. Workspace Reads a new draft of the current plugin catalog, session read session-owned Catalog, follow. `@` It's life cycle.

## Interactive & Layout

- `/goal` Currently, the resolution is ordered only at the beginning of the message; There are sessions or non-empty drafts to hide the target and to avoid inserting invalid commands in the middle.
- `/workflow` Yes. pixcode-guide Custom command for the embedded plugin, also extended only at the beginning of the message (`custom-command-prompt.ts` It's... `^\/` (a) Modes; Non-empty draft hides the workflow. It does not bind the session level, so the new draft and the existing sessions are available; Catalog is missing `workflow`(Plugin disabled) Hide, avoid putting CLI Do not expand nud text to send to models.
- Click the candidate to close the menu and insert a label at the cursor before it is opened; Keeps the cursor draft on both sides and replaces the electoral constituency when the text is selected. Then go back to the editor.
- The annex uses the existing platform selection link; Cell phones are far from available. attachmentAction , and then hide the attachment entry.
- Up- and down-key loop and skip the ban option, Enter/Tab/Space Choose, Escape/Click outside to close.
- Bottom Line `@ add context`,`/ ability to choose`,`$ Select skills`,`Type to search plugins, files and conversations`; Line break, internationalize in Chinese and English.
- The hint belongs to the descriptive text, not the menu candidate. `+` Searches are still used by the editor trigger without adding a search box.
- The maximum 24rem in the rolling area and the high contraction by Popover; Original `@`,`/`,`$` Panel height remains original.
- Use theme token; The input box resident operation is still as `+`, permission/model selection, remaining slots.

## Data and boundaries

```text
+ Open -> Save Lexical selection -> Existing provider read candidate
          Select candidate -> Restore selection -> Insert canonical mention -> Editor focus
          Select attachments -> Original platform attachment selection process
```

Share editor covers desktops, Web, mobile phones. workspaceIdentity File execution path is still open. workspacePath. This time, we'll only have candidates and draft editors, and no new protocols. Host/runtime, perpetuating or sending logic; desktop-continuous and web-remote-replayable The boundary remains as it is.

## Receiving and Inspection Coverage

- PLUS01: Adds/plugins/files/session groups, lists, disables menus and Platform attachment boundaries.
- PLUS02: the target is only visible with empty new session input; Plugin/file/session selects to keep both sides of the cursor text, and canonical markdown is the same as the original entrance.
- PLUS03 Keyboard Skip Disable Options, Escape Off, Attachment Replaying Only Once.
- PLUS04 Desktops line up footer, increase the height of the list, and narrow screens do not spill horizontally.
- PLUS05: Work flows are behind target; The empty draft is visible and non-empty; Insert after Selection `/workflow` And keep it at the beginning of the message.

Component testing:`packages/ui/test/chatPromptActionMenuInteraction.test.ts`. Electron candidate for example: `packages/desktop/test/e2e/conversation-session/composer/conversation-session-plus-menu.test.ts`. New examples not manually accepted and formally programmed, not declared entered Docker/CI suite.

## Pre-submission authentication (2026-09-08)

- Baseline synchronized `origin/staging`:`054cf7c06c` Freshly checked through.
- (c) Focused UI: 10, 109 adopted; Workspace change correlation test: 312 documents, 3,000 passed.
- Electron pending E2E: 3 adopted; Targets are only empty for new sessions. Visible, plugin reference/Escape, narrow layouts are passed, and each end-of-cycle assertion is empty.
- E2E artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260908135636857-p81797-6b6d86ab55faaebc/summary.md`(local neglect of products, not in the library)
- `pnpm typecheck`,`typecheck:e2e`,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,, TS/JSON Format checks pass; It's already 43 warnings / 0 officers.
- `verify:pre-push` Adopted, but only compared to the extent of submission and skipped when not submitted; Same number as above 3000 lint-staged Relaid Runner Visible Workspace Change Execution.
- The whole barn. `pnpm fmt:check` Not passed: the warehouse has a large number of variations in format and `docs/electron/docs/fiddles/` Example: HTML There is a parse error; No batch changes to the unrelated document.
- Unverified real phone remote, Windows/Linux; No manual promotion or Docker suit performed. This example is maintained for subsequent manual acceptance.

## Session List Reading Range

Do not break the front end extra sessions-index Candidates, but not all historical texts. CLI The cold starts with a maximum of 200 unarchived light summaries read at the current workspace, and the runtime sessions are merged; This is not a permanent aggregate ceiling. Sidebar and memention Press endpoint/workspace Subscriptions; Virtual list limit for menus DOM. The front-end display of the front-end 5 can only reduce the number of candidates for processing/browsing and cannot replace the back-end page or search.

The Goal entrance limit returns: confirm that the new test failed in the old period and verify that the 10 menu components were tested; 31 adopted, latest electron E2E 3 Adopted. Type checked with lint again through.

Final anchor return (2026-09-08): Fixing the problem of the custom anchor being covered by the default button anchor, with the old button unmounting the menu zero width. Electron adds four consecutive openings and asserts a width equal to the input box, which will lead to the adoption of four items; Menu component 10 passes. latest artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260908141040179-p91755-f8ea6aba86ad30d3/summary.md`. The current dev hot update is followed by a manual check of successive switches and new task entrances.

Assessment of boundary supplement: target compliance excludedSlashCommandNames(Goal disabled with self-defence side chat), provided only by strictly empty draft strings, not by pure blanks; Adds an item to hide partitions when they are empty. The draft was replaced during the float opening and the invalid constituency nodes were not restored and inserted at the end of the current draft. Formal v4-mention E2E Synchronizes the bottom hint and the manual trigger path. Only check directory/matrix contracts, not performed E2E.

2026-09-09 Review restoration validation: 3 new menu boundary examples failed and passed; The focused 3 file 18 was adopted (recovered by a constituency with real Lexical expired). Formal `conversation-session-v4-mention.test.ts` 1 adopted, evidence `desktop-e2e-20260908162645238-p47690-05cbd56f84b41d2e` medium worker; An example of the same batch of pending draft replacements found that the menus were closed with backfilling, amended with actual behaviour, all reruns of pending 5 passed, evidence `desktop-e2e-20260908162845106-p50242-675fde70d62d44fa`. Type check, Lint (41 warnings already), coverage audit, official fixure check passed. SG-03 I'm sorry. dep: refs Confirms that the old export is removed only after being quoted in your own test, and that the attachment file is provided by the caller and consumed in the menu.

## Inflow of work (2026-09-11)

Interview decision record:

| Question                    | Decision                                                                                                                                             | Boundary fixed                                                                                                                                                                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source of Workflow          | ** With CLI SlashCatalog is the reference**: workspace `slashCommands` Ham `workflow` I'm just here.                                                 | Use Command Directory to CLI The decision of Catalog to be the authority of the government is not the only one. UI does not codify the second command source. Target is still coded as it is (it has a session-grade semantic doorbar, not related to catalog)                      |
| When to provide             | ** Empty draft, any session** (new draft and existing session available)                                                                             | `/workflow` (a) Only at the beginning of the message, so that a strict draft of the blank string is required (the same test as the target); It's not as restrictive as the target, because it's legitimate to start a business stream in the middle of an established conversation. |
| `/` Panel Order             | **CLI Catalog assembly side**: `workflow` It's a built-in order. `APP_PROTOCOL_VISIBLE_BUILTIN_SLASH_COMMAND_NAMES` Put it in the line. `goal` After | Single data source: desktop, Web, remote viewing; UI does not add a white list (bugfix was previously deleted from the UI side command white list). Reorder only, do not change source, weight and reserved rules                                                                   |
| Editor `/workflow` Tab Icon | **lucide `Workflow`**(`WORKFLOW_COMMAND_MENTION_ICON_NODE`)                                                                                          | and `+` menu item, dwf and the rest of UIs are the same icon; `/goal`,`/compact` , and then click the                                                                                                                                                                               |

Data stream:

```text
CLI listProtocolSlashCommands
  builtins[goal, workflow, compact, init, plan] + custom[...]
  → Fixed order [goal, workflow, compact, init, plan, ...custom] (the only sorting point; there is no workflow in builtins when grayscale is turned off)
  → available_commands_update → store.slashCommands
        ├─ `/` panel: displayed in catalog order (unchanged)
        └─ `+` Menu "Add": Attachment → Target (empty draft for new session) → Workflow (empty draft ∧ catalog including workflow)
Select workflow → Insert `/workflow` command tag (same as `/` panel canonical) → Editor focus
```

`+` The menu is empty when you open the instant snapshot draft (same as the target), and the target/workstream is determined by the snapshot, avoiding the selection of the keyboard during which the menu is open.

Test:`chatPromptActionMenuInteraction.test.ts`(Order, arbitrary session visible, catalog missing/non-empty draft/exclusion hiding, insertion) `/workflow`);`promptMentionNode.test.ts`(indicator nodes); `apps/pixcode-cli/packages/bootstrap/tests/protocol-slash-commands.test.ts`(catalog order); Electron pending PLUS05.
