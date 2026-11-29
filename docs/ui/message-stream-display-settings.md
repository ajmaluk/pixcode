# Message Stream Display Settings

"Agent Two of the switches in the Capability Behavior and Tools" are displays of independent control of the details of the conversation:

- `messageStreamShowReasoning`: display all reading / thought lines on startup; Closes with each ansistant rotation still displays the first reading, followed by hiding.
- `messageStreamShowTodos`: Show the Todo tool card on start, not on close.

Four switches must be set up: the first is always displayed; "Showing the process of thinking" controls only follow-up of the same round, showing to-do independent control, Todo. Set changes pass through shared settings to V4 `SessionPane` and the lines of which are rendered in the context; First reading round `rowId` By `ConversationTurnGroup` It's based on a full sequence, not duplicated. renderer-local Visibility status.

Shows the reflection process is open by default for new users. Toggle the use of the default version `messageStreamShowReasoningMigrationInitialized` Implementation of one-time migration:

- Old `setting.json` When no migration tag, either `messageStreamShowReasoning` The original value is `true`,`false` Still missing, moving together as `true`, and write the migration marker to the queue atoms drop by setting the service in a string with the result.
- When the migration tag exists, it's on disk. `true` / `false` It's a choice of authoritative users. When the user closes again, subsequent reading and upgrade cannot be reopened.
- New installation directly resolves to `messageStreamShowReasoning=true` And the migration has been completed. The first regular settings write will last both fields.

```text
settings read
  |
  +-- migration marker missing --> force reasoning on --> persist marker
  |
  +-- migration marker present --> preserve stored true/false
```

These switches will only cut UI rendering without modification CLI Could not close temporary folder:%s `ConversationStatusPanel` Keep pressing. `plan` / `todoGroups` Shows a summary of the progress of the session. `messageStreamShowTodos` Impact.

Desktopend `desktop-continuous` With mobile webends `web-remote-replayable` (b) Reuse the same rendering rule; Switches do not participate in transmission, restoration, queue or workspace determination.
