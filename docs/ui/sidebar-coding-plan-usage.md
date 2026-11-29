# Sidebar Coding Plan Usage

## Background

Workspace The remaining level of access to the current workspace should be expressed as "the one that the current model connects will consume" Plan , rather than a summary of the account level.

## Rule

- The balance of sidebar shows only one source and does not switch to multiple individual/ team sources in the Footer menu.
- Current workspace connection is personal Plan , query and show the person Plan The remaining amount; Do not show the entrance when there is no interest.
- Current workspace connection is account processer Team Plan , in which case the remaining amount of the team project is asked and displayed; Do not show access when there is no interest or a lack of team project context.
- Current workspace connection is API Key, Start Plan, Normal custom programr or native programr do not show Coding Plan Remaining amount.
- Other sources of interest in the account cannot trigger the sidebar entrance back display; For example, currently connecting individuals Plan But when individuals have no rights and Team has rights, sidebar does not show that it is not misleading the user to think that the Team level is currently being sent.

## Header

- Panel Header Left Show Coding Plan Title.
- Panel header attribute labels closely follow Coding Plan After the title:
  - Coding Plan:`Individual` / `personal`
  - Team Plan:`Team` / `team`
- The labels represent only the attribution of the amount and do not provide a switching capability.
- Team Plan Show Source Name as Uniquely `account provider - <Organization name>`; Missing `organizationName` Time does not generate Team Plan Use source, avoid continuing to display generic `account provider - Coding Plan` Or a blank source.

## Input Box Usage Float

- The floats remain compact in one to three rows.
- The float gives priority to displaying the amount name, the remaining percentage and the progress bar. Reset time to measure the width of the current column by JavaScript: the full "%. Time" is displayed when it is able to accommodate, and only the time is hidden when it is exceeded.
- Passes after changes in font or float size `ResizeObserver` Remeasure and avoid date-scrowding columns with large fonts; The complete time information is always kept on the settings page "Use Statistics".

## Sidebar profile badge

- The little logo next to the head is account number Coding Plan logo, no longer following the current workspace connection.
- There's a guy on the account. Plan , for example, `Pro` / `Max`.
- Account No Person Plan But there is, Team. Plan , Unique display `Team` / `team`.
- There's an account with a person, Coding Plan And Team. Plan , first display the personal level.
- Sidebar in the header menu `usage statistics` The entrance is located above the upgrade entrance, opening the settings page "Use Statistics" and giving priority to the source of the programming package.

## Settings usage Coding Plan

- Sets the page "Use Statistics " to be an account-level statistical view and no longer follows the current workspace connection.
- Top tab expands all available statistical sources under account number: `Application dosage` Personal `Personal package` And every Team. Plan Name of organization.
- There's a guy on the account. Plan Show the person at the time. `Personal package` tab; There's a lot of people in the account, Coding Plan The source can be distinguished by the provider name.
- It's got the account number, Team. Plan When each team project is shown independently as a tab, tab file only `organizationName`, do not do project, id or project bottom.
- Clicking on a person Plan Tab shows only the amount and amount of the individual ' s source.
- Click Team Plan When project tab displays only the amount and amount of the team project, the request must be accompanied `organizationId` / `projectId`.
- The current connection is API Key, Start Plan, normal custom provider or native provider without prejudice to the use of the statistical page to display the existing account number Plan Source.

## Achieving constraints

- The current connection is made by a workspace `selectedSupplierKey` Yes.
- account provider Team Plan Reused `builtin:account-provider-coding-plan` provider; Team-specific projects from `modelProviderFamilySelectedKeys["account-provider"]` Medium `team-plan:*` selected key.
- Team Plan Quota Query must be carried `organizationId` / `projectId`, copy and use team projects API Key.
