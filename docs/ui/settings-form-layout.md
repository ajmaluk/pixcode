# Settings Form Layout

## Background

Sets the new and edit sheets on the page to follow the light-weight card boundary without adding the background colour of the card. Circles, frames and inner margins continue to provide form groups, and transparent background avoids overweighting the embedded layers from the list into the form, and the information density of the desktop and Web end is consistent.

## Normative

- Table root packagings are natural `space-y-*` Vertical layout, and retain `rounded-xl border border-border p-4` Card boundaries, but not used `bg-card` Background; Subagent, MCP Server, Comand, Hook forms comply with this rule.
- Use the description text below the heading of the form `text-ui-base text-foreground-subtle`.
- Automation of time and free-time task new/editing pages displaying the title and subheading of the content area following bread crumbs: use of the title `text-ui-xl font-semibold text-foreground`, subheadings using the above-mentioned augmentative information style; Titles are changed according to the new/editing status, without the task name instead of the page action title.
- Field label used `text-ui-base font-medium text-foreground-subtle`.
- Use existing normal fields `Input` / `Textarea` / `Select` Component and `size="lg"`.
- Subagent Form Model Picker though reuse Toolbar `ModelConfigSelect`, its trigger must be used `bg-clip-border` Overwrite Button Foundation `bg-clip-padding`, keep the same input background border as normal Select.
- Multi-line fields use setup page sharing Textarea, directly applied at the textarea root node `rounded-lg border border-input-border bg-input px-2 py-2`, does not add containers for visual styles only.
- `SelectTrigger` Do Not Use `bg-clip-padding`, avoids creating additional background tailoring layers by the selector in the transparent card.
- Hook Runner uses the same as Spope, Event `size="lg"` Select;`process` and `command` Still repulsing the execution mode and continuing to connect below Args or Shell/Async field.
- New/edited resource sheet reuses the Unified Operating Bar: deletions only occur in the editing state and are placed on the left side; Save with Cancel on the right, in the order fixed to Save Cancel. A narrow screen allows the operating column to be vertically organized, but Save and Cancel remain right-to-right. field is not used for the horizontal starting point of the button.
- The first row of the Hook form is displayed on the desktop side side side side side side by side with Spope, Event, Runner, with a narrow screen back to a single column; Matcher and Command make up an executive configuration double row. Timeout, Status message, Custom JSON Income by default folding the Advanced area, lower the first screen height.
- User/ / in Hook List Workspace Tabs displays a hint with the new session effective, and the hints are on the right side of the tabs, without the right side of the container; A narrow screen allows line breaks. A hint uses general aids without adding the card background, border, round corner or the inner edge of the block.
- Hook resources are used uniformly in setting the details of sidebars, list entries and plugins `Anchor` icons; The real Webhook channel is still in use `Webhook` icon.
- Names and fields of action need to be displayed as the main identity information for the same row: the name field maintains the normal tabular width and does not cover the entire line; Use a model to set the connection mode in the paragraph `SelectTrigger size="lg"` Styles to the right, with the drop-down trigger displayed by the natural width of the text content; Lines under narrow screens.
- Short identity fields in the resource sheet are kept wide, for example MCP The server 'name 'and 'type 'and the command 'name' are used `w-48`.
- Base main operating area right alignment, cancel buttons `ghost`, save buttons `default`; The main operating file for the new and edit scenes is unified to " save " and does not mix " add " or " create ".
- Save buttons to be enabled when the form is valid: mandatory fields, name formats, model selection and JSON The configuration is involved in the determination of immediate validity; Save requests continue to be disabled and duplicated. The specific error information is still shown by submitting a check or field interactively.
- Skills, MCP The operating area in the header of the list of resources, such as servers, commands, and so forth gives priority to the " New " button, which is then placed in the ancillary operations of importing, opening directories, refreshing, etc.
- Return list button with left arrow icon `variant="link" size="sm"`Default `text-foreground-subtle`♪ And the cover is ♪ `text-foreground` And don't show underlined, use `-ml-2` Offsets visual indentation to ensure that text and form contents are aligned to the left edge.
- Form/JSON so that the mode switches to the right of the heading line, and then the statistical range switch style is used: `h-8 rounded-lg border border-border bg-background p-1` outer layer, selected entries used `data-active:bg-secondary data-active:text-foreground`.
- New MCP The server type drop down is not displayed for the time being `Streamable HTTP`, because the type of transmission still needs Agent Open after side support.

## Current Overwrite

- Model Settings: New Model Providers.
- MCP Server: New/Edit MCP Servers.
- Command: New/editing command.
- Subagent: New / Edit User Subagent.
- Hook: New user/editor or workspace Hook.
- Automation: New/edited time and free-time tasks.
