# Settings resource header actions

The following is shown in the top right corner of the lists of Memoory, Subagants, Plugins, MCPs, Skills, Comands and Hooks:

```text
[ … ]     [↻]      [New]
 outline   outline   default
  ├─ Import
  └─ Export
```

- Refresh fixed to a listtip and accessible name `size="icon-md"` icon button.
- Import, Export in `size="icon-md"` . More operations menu.
- (a) Operations that are not performed (no callbacks) are not rendered; Import and Export do not render more operations buttons when none of them is achieved.
- Operation achieved but restricted by the current Spope or environment passed `*Disabled` Properties show Disabled.
- New Fixed Use `size="default"`,`rounded-lg`, the order cannot be adjusted.
- Already able to continue to mobilize resources of their own service/store, does not share data submission logic.
- Unrealized capacity must be hidden; Ban emptiness. `onClick`.
- Follow-up implementation can be enabled by simply transmitting the corresponding callback to the shared button group.
- The large-size steering button in an empty state is not part of this instruction and can continue to be shown in resource semantics.
- Desktop, Web uses the same button order as the width of the mobile phone; The container allows a line break.
- Read-only refreshing of the Subagents list (manual Refresh, saved list projector update, backstage refreshing after initialization of plugin resources) allows only Refresh buttons to display refreshing and not disable row controls; The control is disabled only in the course of the line ' s own saving, suspension or deletion. This does not close the model or slot menu that the user is opening.

## Current capacity matrix

| Resources | Refresh              | Import    | Export    | New       |
| --------- | -------------------- | --------- | --------- | --------- |
| Memory    | Achieved             | Position. | Position. | Position. |
| Subagents | Synchronising folder | Position. | Position. | Achieved  |
| Plugins   | Reloaded             | Position. | Position. | Achieved  |
| MCPs      | Achieved             | Achieved  | Position. | Achieved  |
| Skills    | Synchronising folder | Achieved  | Position. | Achieved  |
| Commands  | Synchronising folder | Achieved  | Position. | Achieved  |
| Hooks     | Reloaded             | Position. | Position. | Achieved  |
