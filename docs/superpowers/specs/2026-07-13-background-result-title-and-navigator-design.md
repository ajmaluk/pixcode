# Backstage result title and real user directory design

## Objective

Independent Background Agent/Bash Command turn instead of using an inaccurate "working N-second" as the summary title, displays the type that was already identified at the start of the task. The result is already model summary and does not provide roll-out/take-back capability. Conversation Turn Navigator, only index users. `realUser` Enter, cannot runtime to `role=user` Lasting system notifications are used as user query.

```text
background task terminal
  │ { backgroundSource, workId, title }
  ▼
synthetic provider context ──► idle runtime command ──► TurnStarted
                                                        │
                                                        ▼
                                           TurnHeaderRow.originMeta
                                                        │
                              ┌─────────────────────────┴──────────────────────┐
                              ▼                                                ▼
                    static title + full history                  navigator ignores turn

real user send ──► UserInputRow(origin=realUser) ──► navigator item
```

## Structured data boundaries

- Add a unified back-office result metadata: `backgroundSource: "bash" | "subagent"`,`workId`,`title`.
- Subagent type startup Agent time; Bash Title Follow existing `description → command → toolName → workId` Parsing results.
- Metadata is persistent with underlying non-mission `TurnStarted`, cold hydration, protocol program arrived `TurnHeaderRow.originMeta`; It is prohibited to decipher from the text of the notification or to recheck the task by the time of completion.
- active-loop Notifications of direct internal convergence do not create independence `backgroundResult` turn, therefore no title is inserted. Only the independence of the idle wake model-only Turn on that display.
- replayable snapshot/coalesce Reuse row metadata, do not add relay/main The operational status does not change the restored boundary between the desktop continuous and mobile replayable.

## UI Semantics

- Just... `turnHeader.origin === "backgroundResult"` And when, workId, non-empty Title complete to enable the new branch.
- The new branch displays a complete text title with a weak layer, allowing a natural line break; Historyrows permanent complete rendering, not created `Collapsible`, chevron, trigger button or local open state, and do not show time-consuming jobs.
- The usual Assistant turn and old lack of structured metadata background turn remains the same; Old history does not do text speculation or migration.
- Navigator itsem condition is that there is visible in-turn `UserInputRow(origin="realUser")`.assistant-only, Background result, Goal conversion, mailbox and other synthetic roll=user input is completely excluded; guided/queue-drained Just project. `realUser` Still.
- This rule is shared renderer serving both desktops and Web; Cell phone narrow screen does not show rail, but the restored row must keep the same metadata.

## Receiving and Inspection and Cutting

- Accepted: Agent idle wake, Bash idle wake, live/cold Symptoms, refreshed title retention, navigator numbers and previews only come from real user rotations.
- terminal success/failed/stopped We have to share the same rules of presentation. E2E Takes the path, the status group is covered by the focused testes.
- Crop: active-loop type insert, old session migration without metadata, notification text resolution, cell phone interaction E2E, terminal state is in full order.
- Automation will cover at least protocol/run-time metadata constants, cold hydration, projection, two title static renderings, normal turnback, legacy fallback and navigator strict filters.
