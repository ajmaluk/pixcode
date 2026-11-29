# Sidebar Purpose Section Order

## Current interactive revision (2026-09-15)

This section replaces the "special handle" agreement, which is historically designed below. Current ProjectSidebar Shared PurposeSections and WorkspacePurposeSection:

- " Project " Tasks " drag directly from the title text or title blank area and delete the right six-point button. Click to still only fold the current partition; New button on the right is independent and does not activate drag or fold.
- PointerSensor (activated after moving 6px) and KeyboardSensor, following the sequence of the items; Header focus: Space Start, Direction Key Move, Space Submission, Escape Cancel. Touch headings can be dragged and content areas continue to scroll.
- From the same useSortable Active / over / index's single target insertion line: Moves the whole piece together before the target, below the target. Lines using 2px in sorting items icon-blue with 8px hollow circle; No layout, no interceptor, release/cancellation.
- (a) The shift of partitioning to the vertical axis; The sidebar list explicitly prohibits horizontal scrolling and keeps vertical scrolling. Nor can it be pulled out of the right sidebar to support a wide rolling container or create a horizontal scrollbar.
- The only order of submission remains as in renderer-local sectionOrder; Do not write preferences when there is no valid change of position. Collapse values, tasks/item elements do not change with sorting, and no new durability or timers are added.

```text
Title Pointer / Touch / Keyboard → dnd-kit active / over (vertical axis) → Target edge blue line
                                                           ├─ Submit → original sectionOrder preference
                                                           └─ Cancel → Clear transient state
Title click → original folding preference; right operation → original new callback
```

Sharing UIs for desktop/Web; Only limit the sidebar display, no change Host/CLI, workspaceIdentity I don't know. I'm not sure. 390px desktop authentication represents a narrow screen layout and does not represent a real cell phone shared-host Authentication.

Receiving and Inspection: CWP02 Update the title triggers the assertion; Supplements the pending interactive regression cover up and down, roll/take-up, click/new separation, keyboard cancellation/submission, reload duration, dark themes and the Blue Line under the narrow screen, and drag to the right without horizontal spills. No model request.

### Organisation

- Development applications CDP(a) Fixing the front-right drag to the sidebar from 409px to 1060px; The same gesture was lateralized to 0 after repair, with content width equal to visual width (264 px), the Blue Line appeared and Escape cleared.
- Electron pending run `desktop-e2e-20260915121039329-p28373-70b1989f9323c47a`: 4/4 passed, 1,200 px dark and 390 px light screens checked; Covers title pointer/keyboard sorting, cancellation/submission, reloading, folding and operation separation, dark themes and no horizontal spills.
- Original CWP02 formal run `desktop-e2e-20260915121257994-p30885-947e07257bcefaa2` 1/1 Adopted. Two fixture checks are passed, and new examples are kept.
- 18 related monometry, root typecheck, desktop typecheck: e2e, Lint (47 established warnings / 0 errors), format and HEAD The incremental architecture check passed. Default full branch structure check still pre-construction `resolveConversationWorkspaceTarget.ts` unmanaged-new-file.
- Real phone. shared-host, touchscreen hardware, Windows/Linux GUI Not running; This time only changes the shared sidebar interactively and layout, without changing the communication and task data.

## Feature Summary

| Field                 | Value                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Change                | `Project + By project` In the middle of the project/task 2nd partition supports drag-and-twrite and sustains user sequencing; Multi-equipment sequences, but separate folding of equipment |
| User-visible surfaces | Desktop and sharing Web workspace sidebar; Share task-purpose Synchronise tab as "Task / Tasks"                                                                                            |
| Existing docs         | `docs/ui/sidebar-task-view-switcher.md`,`docs/superpowers/specs/2026-07-10-non-project-conversation-workspace-design.md`                                                                   |
| State owner           | Renderer-local `pixcode-sidebar-purpose-section-preferences`                                                                                                                               |
| Out of scope          | Cell phone. `/remote` Drag and drag layouts, real time sync across windows, Host/Agent/protocol Status, other "dialogue" files                                                             |

Internal `workspacePurpose=conversation` The semantics remain unchanged; Put the shared task-purpose The partition/working area label and the blank sidebar of the desktop, creating entry code, is changed from " Dialogues / Conversions " to " Tasks / Tasks ". Cell phone. `/remote` New labels can be reused, but no drag entry is obtained.

## Clarification Log

| Round | Question                                                                                      | User answer               | Boundary fixed                                                                                                                                                                  |
| ----- | --------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Sequencing, drag-in, type of input, multiple-end range, sync range, empty/take-off partitions | By Recommended Program    | renderer-local Persistence; (a) The handle; Mouse/touch/keyboard; Desktop/Sharing Web; (a) In real time cross-window synchronization; The entire section can always be dragged. |
| 2     | Whether or not to adjust the division script at the same time                                 | For dialogue read mandate | Adjust only the text of the section of the sidebar without changing the syntax of the conversion product/ protocol                                                              |

## State And Sync Boundary

```text
pointer / touch / keyboard drag handle
  -> reorder [projects, conversations]
  -> update current renderer immediately
  -> apply the same order inside every visible device group
  -> persist sectionOrder to localStorage
  -> restore on the next renderer mount

  -X-> Host / Agent / task snapshot / protocol
  -X-> mobile web-remote-replayable
  -X-> live broadcast to another open window
```

Expands the mode to follow the " Device x Partition" without changing by clicking on a change of location or other device; Top-level compatibility preferences continue to be used only when the device hierarchy is not shown:

```text
local           -> projects / conversations
server:<id>     -> projects / conversations
pending:<route> -> projects / conversations

Click server:A/projects
  -> Update only server:A/projects
  -X-> local / projects
  -X-> server:B / projects
```

## Domain Scope And Dimensions

| Dimension          | Values                                      | Decision                                                                                                                       |
| ------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Input              | mouse pointer / touch pointer / keyboard    | Acceded, singled out for use                                                                                                   |
| Section content    | non-empty / empty                           | Accepted, can drag.                                                                                                            |
| Section expansion  | expanded / collapsed                        | Accepted, independent and durable by equipment; Move as a whole and keep the device as it is expanded                          |
| Initial preference | missing / legacy / valid / corrupt          | accepted; Use default for missing, lgacy, currupt `projects -> conversations`                                                  |
| Surface            | Desktop / shared Web / mobile `/remote`     | accepted drag; (a) A sequence of shares in multiple devices; Mobile accepted only shared files, dragged, kept separate layouts |
| Window             | current / another open renderer / remount   | (a) is currently updated immediately; Another window was run-on; restore recorded                                              |
| Runtime delivery   | desktop-continuous / web-remote-replayable  | ignored; Sort Not In runtime/realtime Chain                                                                                    |
| Theme / locale     | PixCode Light / PixCode Dark; zh-CN / en-US | accepted; Use existing syntax token and bilingual cases                                                                        |

## Candidate And Pruning Decisions

| Candidate | Setup / action                                    | Expected result                                                                                             | Status                                                    |
| --------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| SPO01     | Default preference to view sidebar                | The project is above the task, with two partitions defaulted for start-up                                   | accepted                                                  |
| SPO02     | Drag from task partition handles to above project | Change the entire task partition, expand and content unchanged, and write local preferences in order        | accepted                                                  |
| SPO03     | Refresh or restart renderer                       | Resume task above project                                                                                   | accepted                                                  |
| SPO04     | Pull when the partition is closed or empty        | It's still possible to change places. Do not clean the cache, workspace/task Order or Expand State          | accepted                                                  |
| SPO05     | Keyboard Focus handles and Sort                   | Sorts with the same result as pointer, handles are readable `aria-label`                                    | accepted                                                  |
| SPO06     | Watch order in another open window                | No real-time changes are required; Next time this window mounts to read lasting values                      | pruned, renderer-local Prefer not to add broadcast        |
| SPO07     | Cell phone. `/remote` View or Drag                | task-purpose Tab Shows Tasks, but does not provide drag-and-drop entry, does not change replayable recovery | copy accepted; Drag pruned, stand-alone moving-end layout |
| SPO08     | Modify other product-wide "dialogue" files        | Keep original text                                                                                          | ignored, only adjust this time                            |
| SPO09     | Drag items/task order within any device           | Use the same order simultaneously in all devices, without adding per-device Sort Preferences                | accepted, keep single renderer-local owner                |
| SPO10     | Collapse items or tasks within any device         | Only the corresponding section of the device is folded, other equipment is inert and independently durable  | Accepted, open as source group key                        |

## Accepted Case And Evidence

| Case             | Setup                                     | Action                                                    | Assertions                                                                                                                                                                           | Evidence                                                 | E2E                                                                                            |
| ---------------- | ----------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| CWP02 / SPO01-05 | ♪ Fresh work, review back working space ♪ | View, fold, drag "task" to above the "project" and reload | Bilingual section is correct; Action outside of Collapse Trigger; (b) Accessible with a dedicated handle; (a) Order and permanence of the independent state; No project workspacerow | DOM order + `aria-expanded` + localStorage + remount DOM | Update existing `conversation-session-conversation-workspace.test.ts`; No request for provider |

## E2E Handoff

- Reuse Formal CWP02, do not create a new duplicate case.
- This is pure renderer action, does not produce the provider request; case-local fixture is empty and declared `noProviderRequests`, no new provider respense replay.
- pointer E2E Proof of a real change and recovery of load; keyboard/touch Sensor Contract by Focused component/source test overwrite.
- Do not enter Docker ' s new access process; Keep going. CWP02 Current suit belongs.
