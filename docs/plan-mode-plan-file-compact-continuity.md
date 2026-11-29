# Plan Mode Plan File Compact Continuity

## Background

Current PixCode `ExitPlanMode` still carries the complete plan through the tool input `plan` field. If compact is triggered soon after `ExitPlanMode` approval, the summary may not retain the complete plan, and after compact/resume the model cannot stably retrieve the approved plan.

## Goal

After approval, `ExitPlanMode.plan` must be synchronously written to a deterministic plan file under the workspace root. After compact succeeds, runtime must persist that plan file's path and complete content as a `plan_file_reference` model-only reminder into post-compact history.

## Path Contract

The plan file path is:

```text
${workspaceRoot}/.pixcode/plans/plan-${sanitizedSessionId}.md
```

`workspaceRoot` represents the workspace root path; it cannot use `workingDirectory`, which may be changed by Bash `cd`. `sanitizedSessionId` retains only `A-Z`, `a-z`, `0-9`, `.`, `_`, and `-`; other characters are replaced with `-`, and leading/trailing `-` are removed.

## Write Contract

`ExitPlanMode` writes the plan file after user approval and after applying the final input returned by the permission broker. Written content must be the final `plan` original string and cannot be trimmed, have newlines added, or be otherwise normalized; an empty plan is used only for input validation. Writing uses `FileSystemPort.writeTextFile()`, and parameters must include `createParents: true`, `atomic: true`, and `encoding: "utf8"`. Write failure affects only later compact continuity and does not block the user's approved exit from plan mode.

## Compact Contract

After compact succeeds, if the deterministic plan file exists and its content is non-empty, runtime appends a model-only reminder with source `plan_file_reference` in `postCompactReminderEntries`, with content format:

```text
A plan file exists from plan mode at: ${planFilePath}

Plan contents:

${planContent}

If this plan is relevant to the current work and not already complete, continue working on it.
```

This reminder is placed before generic read-state reminders and is persisted together with the compact summary through existing `persistCompactSummary()`; if any persistence step fails, existing compact persistence rollback applies.

## Non-Goals

- Do not change the provider-visible `ExitPlanMode` input schema.
- Do not implement runtime-injected `plan` / `planFilePath`.
- Do not change the `ExitPlanMode` output shape.
- Do not add UI display.
- Do not add the plan file to generic read-state reminders.
- Do not handle recovery after the user manually deletes `.pixcode/plans`.
- Do not implement default plan file retention cleanup within this compact continuity change; if implemented later, it should be driven by retention-period configuration and clean expired `.md` files under the default plans directory, not immediate deletion at `ExitPlanMode`, compact, or session end.
