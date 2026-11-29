# Bot Expired Session Callback Prompt

## Background

Bot users may click old message buttons or continue sending messages on an already invalid active task. At that point, the PixCode Agent protocol layer returns `Session not found: <id>` / `Session is not active: <id>` when restoring the task. The old logic wrapped the underlying error as "Failed to process bot callback", and users could not know what to do next.

## Approach

- When the provider callback handling flow encounters a session missing or inactive error, it does not directly return the underlying session id to the user.
- The user-facing prompt should explain that "the current task session has expired" and guide the user to send `/new task` to create a new task.
- Logs still retain the original error, making it convenient to troubleshoot task index, workspace identity, remote connection, or session store inconsistencies.
- When ordinary messages send prompts in the background and encounter the same type of error, the same friendly prompt is used, avoiding errors leaking from the background path.

## Acceptance

- `Session not found: <id>` in Bot callbacks no longer appears as user-visible text.
- The user-visible reply contains `/new task` guidance.
- Task/session protocol, workspace identity, and remote continuous/replayable semantics are not changed.
