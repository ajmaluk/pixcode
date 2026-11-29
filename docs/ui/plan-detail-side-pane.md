# Planned card and sidebar details

## Objective

`ExitPlanMode` The plan could be either a one-time event or a surge through the tool input. A summary of the presentation of the compact plan card on the main time line; Click on the card or the top right extension button to open the full plan in Side Pane. The main time line is no longer in place, nor is the bottom "Running" button maintained.

The details of the plan are only read-only views of a projection of a parent session, without creating a session, or a copy of the plan. Agent I'm sorry, I'm sorry, I'm sorry. Desktop Electron and Desktop Web Read Existing `desktop-continuous` Projection; Web still reads only what's available. `web-remote-replayable` snapshot/gap Resumes the result, no remote control links are added.

## Qualified product syntax

- The upper left corner is fixed to show the " plan " and does not show the original name of the tool or the " package ".
- (a) The top right corner is shown only for reproduction; Do not show spread, compliment, step.
- Text Preview Bottom `bottom-6` Suspend shows the default main button style, `h-10 pl-6 !pr-4.5` , replaces the original header extension button.
- Click on the non-interactive area of the card or on the bottom " View the whole plan " button to act in a consistent manner: Open details in Side Pane.
- Every one `(workspaceKey, parentSessionId, toolCallId)` Corresponds to a stable tab; The same plan is reused and different schemes can coexist.
- Tab title is harmonized to localized "Plan".
- SidePane displays the full schedule, with the main time line showing only the tailor preview; There is no state of play.
- The planned card is strictly stuck in `ExitPlanMode` Corresponds to the Toolrow position, do not ascend to the ansistant tail. It is located before the final text, along with the "worked" historical fold of the same paragraph; After expansion, you must keep CLI `rowId` Full order.
- Fluid `ExitPlanMode` Parsable from the first `plan` Fields begin to appear; The card does not show line or stream count animations, details are updated with the same program.
- Keeps the last non-empty text after the final arrival, and uses the full existing field addition when the snapshot field is missing.
- Copying in the tail action bar by current round aggregate: copying all of the assistant text segments first and adding all other items of the same cycle `ExitPlanMode` the complete Markdown; Do not read card tailoring DOM and does not include the results of other tools. The card's own copy button still only replicates the plan.
- A summary of the top right corner to add a new separate "plan" partition, listing only those currently valid subdivisions that have entered `success`,`error` or `cancelled` Final and textual. `ExitPlanMode`; Fluid, running and awaiting approval do not enter the directory.
- Schedule Directory Press `rowId` Sort from new to old. Click on the directory entry to match the click on the timeline card, reuse the same `(workspaceKey, parentSessionId, toolCallId)` Side Pane tab.
- The mobile phone is used in the Side Pane drawer. The core entrance does not disappear with a narrow screen.
- Cell phones are for remote control. `V4ChatPane` Must With Desktop `V4WorkspaceChatArea` Same reception. `onOpenPlanDetail`; Only update the Ender Side Pane status after clicking on a card or View the Full Schedule, without sending task code or changing `web-remote-replayable` Restore the link.

## Status and time series

```text
provider tool_input_start / delta / end
                  |
                  v
 shared partial JSON preview (identifies plan field)
                  |
                  v
 parent conversation projection
          |                    |
          |                    +--> Side Pane plan-detail tab
          |                         key = workspaceKey
          |                               + parentSessionId
          |                               + toolCallId
          v
 main timeline plan card
   - Original tool row position
   - plan
   - Copy/Expand
   - Crop preview

ExitPlanMode terminal / row.removed / snapshot
                  |
                  v
 renderer plan-directory revision
                  |
                  v
 v4/conversation/plans (CLI full effective projection)
                  |
                  v
 status panel "Plan" directory (latest first)

Card click/expand click
   ---> Activate or create stable tab
   ---> Expand Side Pane
   ---> tab Continue subscribing to parent projection

tail assistant copy
   ---> assistant text segments (original order)
   ---> ExitPlanMode markdown (same wheel original order)
   ---> Concatenate with blank lines and write to the clipboard

Switch parent task
   --->Hide/restore the corresponding plan tab by parentSessionId
   ---> Do not create a new runtime, do not change owner / queue / deliveryKind
```

## Status Ownership

| Status                           | Sources of authority                                                        | Life cycle                                                                |
| -------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Plan Body & Fluid Status         | I'm not sure if I'm going to be able to get a chance. `ToolCallRow`         | Following Father Session                                                  |
| Schedule Directory               | CLI The final state of the current valid program `ExitPlanMode` query       | Following the parent branch; edit/retry Cut the branches and refresh them |
| Plan decail tab and active entry | renderer workspace Side Pane memory                                         | Current window; Do not drop the disc                                      |
| tab stable identity              | `workspaceIdentity?.trim() \|\| workspacePath` + parent session + tool call | Current Window                                                            |
| Last non-empty plan body         | Local display of plan detail components fallback                            | tab mount period                                                          |

## Interaction and accessibility

- Token: `bg-card`,`border-card-border`,`text-foreground*`, and use `rounded-xl` A strong modular round corner that is compatible with all the themes.
- The cardhead does not show a dividing line between the card and the body, and maintains the hierarchy by a close space.
- Card header used `NotepadText` icons, icons are used in a uniform way with the plan title `text-foreground-subtle`♪ And both by ♪ `flex items-center gap-2` Packaging combination.
- Card header height `h-10`, content by `items-start pt-4 px-4` Top alignment.
- Keyboard focus for the whole card; Enter / Space Opens details.
- The card keyboard processing ignores Enter / Space from the internal interactive elements and avoids opening the bottom button again with the whole card in the same tab.
- Copy, view the complete plan, link and text button to prevent bubbles and do not repeat tab; Bottom text buttons are directly used as a visible file as an accessible name and are not reused with the whole card `aria-label`.
- Use the icon button to tighten `icon-xs` / `icon-sm` Size and localization `aria-label`.
- Copy successful only changes the button to access the name and icon, not to include permanent toast.
- The body node of the main time line preview is also carried `max-h-64`, spill cut and bottom mask; Front `30%` Fully visible, after `70%` Gradually, make sure that the gradient is calculated at visible height. The empty schedule does not show the planned card, Side Pane still displays the whole text.

## Case and Crop

| Case | scene                                                                                          | Projected                                                                                                                                                                          | Decision-making |
| ---- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| S06  | Full `ExitPlanMode` Planned                                                                    | The card displays " plan " and copying, and does not show the number of lines; The card/floor " View the whole plan" capsule button opens the same details tab; No feedback button | accepted        |
| S07  | `plan` Parameter flow growth                                                                   | The first deciphered clip shows the card and does not show the current count animation; Details have been opened to grow simultaneously and in the same way as in the end          | accepted        |
| S08  | The same father has many historical plans.                                                     | Every one `toolCallId` Independent tab; Repeat click on the same schedule to reuse; Cut Task Hide/ Resume without Thread Workspace                                                 | accepted        |
| S09  | Electron, desktop, Web, cell, Web, dark theme and Chinese English                              | Share cards and Side Pane syntax; Replayable projectile and drawer, no more runtime                                                                                                | accepted        |
| S10  | Auxiliary response and `ExitPlanMode` Restart after Enduring                                   | canonical `assistant_response` Press still UI/transcript Visible semantic restoration; Schedule tool row keep complete `plan` and display it with read-only history                | accepted        |
| S11  | Same round of existence of ansistant text and `ExitPlanMode`                                   | Copying at the end of the wheel to add a complete plan after all the text of the ansistant Markdown; Not affected by card tailoring, not mixed with other tool results             | accepted        |
| S12  | There are still ansistant, tool or researching outputs after the schedule                      | Keep the planned card in place. `ExitPlanMode` row;"Worked" in order equals CLI Row Full Order, not fixed to the bottom of the current wheel                                       | accepted        |
| S13  | There are currently multiple completed plans in the active branch                              | The top right corner "plan" lists all plans according to their latest priorities; Header to Markdown H1/First non-empty line; Click to open the corresponding Side Pane            | accepted        |
| S14  | The plan is in fluency/approval and is subsequently finalized; or edit/retry Cut the branches. | (a) Not final summary; (a) After the final act; `row.removed` removed from the directory; Late, query. Don't resume the old plan.                                                  | accepted        |
| S15  | Cold recovery, desktop continuous, cell phone remote replayable                                | Reuse Same CLI Full projection Query and shared-host attachment; Return to the same valid collection without adding runtime, owner, queue or replay branches                       | accepted        |

Cut: No. `model × permission mode × goal × fork × queue` Do Cartesian with plan details because details and directories are read only as projection and do not send session code. `success/error/cancelled` (a) Sharing the same final filter implementation, with a component test count sufficient; Remote snapshot/gap Recoverability continues to be the responsibility of the existing practice case. S15 Just prove that query route is not linked to workspace education.
