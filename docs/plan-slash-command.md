# Composer Plan Mode Shortcut Entry

## Goal and Interaction

`/plan` is the search term for the "Plan mode" action in the input-box list. Selecting it is equivalent to turning on the toolbar's standard Plan switch.
The list displays the localized name "Plan mode" and description "Enable Plan mode" and does not display command parameter syntax.

| Action                                                     | Result                                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Enter `/plan`                                              | Displays the Plan mode action without changing the current mode.                                               |
| Tab, Enter, or click to select                             | Turns on standard Plan; deletes only the current slash search token, closes the list, and retains input focus. |
| Select again when Plan is already on                       | Keeps it on and does not toggle it off.                                                                        |
| Other body text, attachments, or structured context exist  | Retains them as-is and does not send automatically.                                                            |
| Escape closes the list or nothing is selected              | Does not change mode.                                                                                          |
| After closing the list, send raw `/plan` or `/plan <text>` | Sends as ordinary text, retaining the original text and current mode without hidden parsing.                   |
| Exit Plan                                                  | Use the existing toolbar switch or the Plan marker's close button.                                             |

## Sole State and Execution Chain

```mermaid
flowchart TD
  A[Select Plan mode in list] --> B[handleDraftSwitchMode: plan]
  T[Turn on Plan in toolbar] --> B
  B --> C[Current Composer Draft: planEnabled=true]
  C --> D[User separately sends body text and attachments]
  D --> E[Standard Submission freezes configuration]
  E --> F[Standard sendText and Plan runtime]
```

List selection edits only the current Composer Draft and retains permission mode; it does not send a prompt, create a user row, or change a running Agent in advance.
Repeated selection is idempotent. New drafts, existing sessions, desktop, and mobile use the same action; read-only interfaces do not provide an executable entry.
Sending, queueing, failure recovery, Plan tool restrictions, and ExitPlanMode continue to follow the standard Plan contract.

## Catalog and Cross-Platform Boundaries

Plan mode is provided by the App's local list action and is no longer broadcast by the CLI as `/plan [task]`.
`plan` remains a reserved name to avoid custom commands taking over this entry; same-name commands broadcast by old Agents should not shadow the local action.
Skills and subagents still use their own list entry types; when precisely searching plan, the Plan mode action is preferentially selected.
No wire command, protocol field, configuration copy, or Plan-specific sending branch is added.
Desktop continuous and mobile remote replayable reuse this Composer behavior, with transport and recovery boundaries unchanged.

## Acceptance

- All three selection methods only turn on Plan and do not send; body text, attachments, context, and focus are retained.
- New drafts, existing sessions, repeated selection, Escape, and raw-text sending have regression evidence.
- Standard sending carries planEnabled; the provider receives body text and attachments and enters the standard Plan runtime.
- The CLI catalog no longer provides a Plan command, and custom same-name commands cannot take over the entry.
