# Select the boundary of the scheduled task area

## Feature/change summary

A new time-bound task must bind the real project manually. `AutomationEditView` You can repeat the workspace menu for the regular session draft, but you cannot inherit the entry "Close to a non-project workspace". This amendment is limited to the boundaries of the caller ' s capacity and does not change the workspace, session, session, plan, queue or remote control protocol.

## Clarification log

| Problem                                                                            | User confirmation                | Fixed borders                                                   |
| ---------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------- |
| From the screenshot. `X` Should we hide it all, or should we just keep it on time? | Only timed jobs hidden           | Normal Session Restore Original hover/focus Replace Interactive |
| Does the Time job drop-down menu allow "not working in the project"?               | Not permitted                    | Timeline not available for review backing workspace             |
| Are the other entrances being followed?                                            | The rest of the world is normal. | Continue display of normal session `X` and menu items           |

## Domain scope and state owners

| Domain                                | State owner                                                   | This time.                                                 |
| ------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| UI shell / workspace selector         | `ChatEmptyWorkspacePreviewMenu` props + renderer render state | Add Full conversation-workspace selection capability guard |
| Automation form                       | `AutomationEditView`                                          | Unequivocally close the Capability                         |
| Conversation workspace                | `WorkspaceShellLayout` + tab purpose                          | Keep default open without changing the target toggle logic |
| Host / Agent / protocol / persistence | Yes, I do. workspace/session authority                        | No change; Disable access occurs before enterer UI access  |

## State and event sequence

```text
ordinary draft                         manual automation form
      |                                         |
      | capability = enabled                    | capability = disabled
      v                                         v
hover/focus project chip                 hover/focus project chip
      |                                         |
      +-> project icon fades                    +-> project icon remains
      +-> detach X appears                      +-> no detach X
      +-> menu has work-outside-project         +-> menu omits work-outside-project
```

## Candidate combinations and pruning

| Candidate | Surface                            | Capability     | Expected result                                                                                                               | Status                                                    |
| --------- | ---------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| AWS01     | Normal project                     | enabled        | `X` This is not the case, but it is also available for "not working in the project". hover/focus When the item icon fades out | accepted                                                  |
| AWS02     | Create a new timer manually        | disabled       | `X` Neither exists with "not working in a project" and the item icon is permanently maintained                                | accepted                                                  |
| AWS03     | Time job editor already has a task | Workspace Lock | Continue using Disable button, do not enter the reuse menu                                                                    | Now I've got to get to work, and I've got to get to work. |

Theme, locale, no change in access to the operating system, shared class/i18n The contract covers, don't do Cartesian. The time job selector has closed the remote entry and is therefore not connected with SSH/WSL/Docker,`workspaceIdentity` or restore a combination of mobile replayables. The remote identity of the ordinary session continues to be isolated by CWP07/CWP08 Overwrite.

## Accepted cases and evidence

| Case          | Setup                       | Action                           | Assertions                                                | Evidence                                                     | E2E status                                       |
| ------------- | --------------------------- | -------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| CWP11 / AWS01 | Normal project              | hover/focus Chip, open the menu. | icon fades out class exists; Decach exists with menu item | focused render test + DOM contract                           | partial-unit                                     |
| CWP11 / AWS02 | Create a new timer manually | hover/focus Chip, open the menu. | icon does not exist; Detach does not exist with menu item | focused render test + `AutomationEditView` capability wiring | partial-unit; desktop GUI representative missing |

## E2E handoff

Follow-up GUI The case only opens the "Standing Task Manual Created", checks workspace Chip and expands the menu; This path does not send the program, program request policy should be declared as `none`. No need for provider fixture, remote workspace or SSE timing.
