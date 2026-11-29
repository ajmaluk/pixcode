# Populated task list visual restoration record

## Background

- Date: 2026-07-23
- Design status name: `Automations - Task list all`
- Impact range: desktop-end Automations populated `All` Status

Created a section of the Electron mark environment before repair Idle-time ♪ Task and one Scheduled task, and at 1440 x 960 ♪ CSS In the words of the video, we compare the target Figma node with each other. Operational evidence indicates that two separate grids were used for two types of missions. Keep-awake After the task, the page is not marked tab and the creation button style is not the same as the draft.

## Gene.

1. `OffPeakTaskList` The Scheduled list has its own two rows of grid. Even if the parent shows two types of tasks at the same time, they start with the new line and cannot form the same line in the draft.
2. Scheduled task Unconditional rendering `Task created` Title, Mixed `All` The state of the project creates an additional layer of the design that does not exist.
3. Keep-awake is placed after the task list; The list states do not express the order of reading of the " control bar priority, followed by a task ".
4. Popular actionrow reverts to default main buttons and ghost tabs, without selecting Figma's outline action and surface bill.

## Rehabilitation

- `All` It's also there. Idle-time Create two unified grids with the father when you are with Scheduled task:
  - Two columns of the desktop, a single column before moving breakpoints;
  - Fixed 132 px row height;
  - (a) 16 px horizontally and vertically;
  - Idle-time The card was in front, and Scheduled was right behind it.
- Mixed by `display: contents` Removes the two redundant layout boxes of the sub-list, and keeps the card components, the menu, the keyboard interaction and the respective data syntax.
- Mixed Hide `Task created` Title; The single-type list retains the original title and list structure.
- Populated StatusPlay Keep-awake Put it before the task grid and reduce the distance from action row to the banner to 16 px; The empty state is still maintained with the "Blank Card" Keep-awake"The order of what is in place.
- In the form of a popular action:
  - Unselect tab to retain surface bill;
  - `Create via chat` Use outline appearances;
  - `Idle-time task` Continues to use the main button.

## Boundary

- Cell phone. `/remote` No Automations, no remote route and realtime semantics have been changed this time.
- Scheduled-only, Idle-only, empty and remote workspace display conditions remain unchanged.
- Only the high- and medium-level issues in the audit were repaired in this case; Content column horizontal offset, sidebar information structure and Keep-awake Brands, etc. Low-level items are not in the range of this one.

## Authentication

- `packages/ui/test/automationsPopulatedListFidelity.test.ts`
  - populated Keep-awake (a) is located in front of the task grid and is valid at the right distance;
  - Mixed `All` Share grid;
  - (b) Mixed-state hides additional headings;
  - Tab bill with outline action style.
- Electron mock E2E(1440×960 CSS Portrait:
  - Idle-time With Scheduled at the top of the card `273px` It's all wide. `393px`, column spacing is `16px`;
  - Keep-awake in `213–257px`, complete before the task grid;
  - Unified grid calculation as `393px 393px` and unrendered `Task created`.
- Warehouse mechanical doors are closed:
  - `pnpm typecheck`
  - `pnpm lint`
