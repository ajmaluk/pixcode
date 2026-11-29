# Chat Input Context Coding Plan Usage

## Background

Context usage float in chat input box can display the current task context at the same time, the status of the task, the status Plan Balance of the day and Coding Plan Remaining amount. Sidebar footer does not display Usage Remaining, avoids a duplicate entry with the Usage page, enter box and entertext.

Enter a different frame float: it closely follows the current message sending model, displays Coding Plan The remaining amount must follow the currently selected model, provider, not because there's another Coding in the account Plan The rights and interests are shown.

## Rule

- Current Selected Model `builtin:pixcode-coding-plan` , and then you can show the current surface. PixCode Coding Plan Remaining amount.
- Current Selected Model `builtin:account-provider-coding-plan` , consult usage floats to display account projecter coding Plan Remaining amount.
- Select the current access method `team-plan:builtin:account-provider-coding-plan:*` , the context usage float must display the Team Plan The remaining amount of the team project; Coding Plan No rights can lead to Team. Plan The pontoon entrance is gone.
- Current Selected ModelProvider is Start PlanNormal API Key, custom program or other non-coding Plan do not display paid coding when provider Plan Remaining amount.
- Start Plan Continue to use independent Start Plan Balance Panel, no more paid coding Plan Quota display.
- The sidebar footer only keeps the upgrade/renewal entrance and the menu next to the account number; Details of the remaining amount are viewed on the Usage page or in the input box context.

## Achieving constraints

- It's about the company. Plan Provider parsing from current model values or current supplier key.
- Parsing results accepted only paid coding Plan provider id; No, no, no, no. Plan Map back to the same brand, paid coding Plan.
- account provider Team Plan Not new provider id; It's reused. `builtin:account-provider-coding-plan` model directories, but with `modelProviderFamilySelectedKeys["account-provider"]` in which team source key expresses a specific team item.
- Team Plan Quota queries must be matched `organizationId` / `projectId`, copy and use team projects API Key; We can't just use it. `builtin:account-provider-coding-plan` / Default context.
- Provider and entitlement to const par must filter to the current model's handcoding Plan program or Team Plan Oh, my God, that's so sweet. `resolveCodingPlanUsageRemainingState` Automatically return to another provider with an interest.

## Scale Float Layout

- constant use of the context usage float `w-80`(320px), not official Server MCP Amounts appear and spread.
- 5 hours, Weekly, Tool calls and official Server MCP A maximum of three rows of grids is shared: if the main amount is less than three, it will be the following: MCP (a) Adding a row and using one to three rows of the total number of cards; I have to go to school to get to work. MCP In the next row, three rows are crossed.
- MCP Use the same vertical card structure as the main scale: title and info icon, remaining percentage and date of replacement, progress bar; Press while crossing the line `PixCode MCP → remaining percentage · reset date → progress bar` .
- MCP The percentages of rows and progress bars continue to use the "residual" calibre; Reuse the warm yellow of the chart colourboard for the progress bar `--color-usage-chart-5` No more separate maintenance MCP colour variable. The date space is cut off if it is insufficient, and the progress bar retains the readable width first.
- When the main amount has been three, MCP The width of the progress bar through the line shall be equal to the width of the progress bar above the single card, press `(100% - 16px) / 3` and `gap-2` The grid is of the same calibre.
- MCP (b) Cross-line without using a separate background container; Through the top `border-border` The dividing line is distinguished from the three lines above. The same card sets do not add a dividing line and maintain the same grid rhythm as the adjacent level.
- `PixCode MCP` The name is consistent with the heading "5 hours / weekly" above, used `text-foreground-subtle` I'm not going to be too thick. No gold gradients or fluids, and yellow is kept only on the progress bar.
- `PixCode MCP` Follow the information icon behind the name; When the mouse is hovering or the keyboard is focused, by uniform `ControlHintTooltip` Show 'PixCode Preset Plugins MCP The total amount per day". The description must support the internationalization of Chinese and English, and the icon should not squeeze the left and the progress bar on the right.
- The desktop and mobile web end share the same compact layout without adding a single-end width branch.
