# Todo 81: model selection migration prompt to close by scene

> State: Finished
>
> The date of the event is 2026-09-04

## The background

When a model or Reasoning selection fails, the follow-up behavior of different functions is different. Current Common Composer does not need to expose the historyselection migration failure to the user; the finished time-to-time task will not be performed again, and the continuous display mouse will only create an exceptional sense. The time-lapse tasks and scheduled tasks that are still possible to perform must be kept alert and protected, and error selection must be avoided afterwards.

## Target

```text
It's normal. Composer
  Selection is not working       -> Leave the room, don't shoot the migration tip

The time has come to finish the task
  Selection is not working       -> Not displayed repair-requiredKeeping the normal endpoint

Not yet implemented/Suspended/The time to cook is still possible
  Selection is not working       -> Keep the prompt and stop the error adjustment

scheduled task
  Selection is not working       -> Save the prompt and request re-selection
```

## Scope of implementation

- Complete the actual composer's closure in Todo 81: model fails to be empty, reasoning fails to be model and clear Reasoning, no displaymigration failure Toast, dialog or banner.
- Adjusted default state of the time-to-drive task: only the `modelSelectionIssue` prompt is retained for the task that is still possible to execute; the historyytask of completion, failure, cancellation will no longer display the prompt.
- Keeping the scheduling protection of the default task that has not been executed, the default model cannot be executed silently due to a hidden prompt.
- Save protection and execute protection for scheduled task-existing failures.
- Cleanup only serves redundant branches and tests of Composer or completed task prompting; do not delete Wiki, Bot, Subagent, Title, Goal, Git error feedback.
- The Provider/Model migration rule is not modified, another selection state is not new, and the explicit selection of Wiki is not used to convert the prompt into Composer semantics.

## Acceptance

- The compiler's model or Reasoning selection does not bounce back after the failure of the migration repair prompt, and the re-selection can be sent normally after the effective configuration.
- The history of the completed failures canceled, the time-to-show task is displayed as default, and the display model selection no longer corrects the error.
- A default prompt for a task that has not been executed, suspended or may continue will still be displayed and will not be scheduled.
- The scheduled task still displays a failed prompt, and the reselection can continue saving or executing after the valid model.
- The actual error response for existing Wiki, Bot, Subagent, headings, Goal, Git is unchanged.
- Complement or update the Composer, run the task and schedule the task's targeting test, and confirm that the failure selection is not disguised by a looser assert.

## The relationship with the existing Todo

- This Todo has merged the scope of the previous Composer draft and no longer retains the separate Composer execution clause.
- Todo 70 is responsible for the old data read, restore after the selection fails and cannot block historyopen; Todo is responsible for the results in Composer.
- Todo 72 is responsible for the security boundaries of the old Provider/Model identity migration and taskselection; this Todo is responsible for the timing of task terminals and the executable state of the prompt, without changing the migration rule.

## The first is the implementation of the 2026-09-04 record.

- The new `shouldShowOffPeakModelSelectionIssue`, only queued, paused, running, and the three categories of task display model configuration that can still be performed will need to be updated.
- Finite taskcontinue, such as completed, failed, and canceled, retains the original record and the finite text, but no longer misleads users by displaying repair-required promptings.
- The list card and edit page share the same judgment, without changing the scheduling layer's logic to block ineffective Selection.
- The 3 file, 39 tests passed; then the `pnpm typecheck` and `pnpm lint` were passed (0 error).
