# Scheduled Task Creation Limit

## Product Semantics

- A single local task index retains at most `20` scheduled task definitions.
- The counting scope is the same as the management page `listAllAutomations()` and covers all projects; it is not 20 per workspace.
- All lifecycle states, including `active`, `paused`, `completed`, and `failed`, occupy a slot.
- Idle tasks belong to an independent domain and are not counted toward the 20 scheduled task limit.
- Updating, running, pausing, and resuming existing tasks are not restricted; only deleting a scheduled task definition releases a slot.
- All creation entry points, including the manual form, templates, and the session `CronCreate`, follow the same limit.

## Boundaries and Timing

The UI blocks creation in advance based on the loaded full list and shows a localized prompt; this check is only for interaction feedback and is not the final consistency boundary.
Service-layer creation is ultimately checked serially by a SQLite write transaction counting the total, avoiding multiple desktop windows or session tools concurrently creating tasks and simultaneously passing an old count.

```text
UI / CronCreate
      |
      v
AutomationService.create
      |
      v
BEGIN IMMEDIATE
      |
      +-- COUNT(all lifecycle states) >= 20 --> rollback + limit error
      |
      +-- COUNT < 20 --> INSERT --> commit
```

When the limit is reached, completed or failed tasks must not be cleaned up automatically, and the count must not be filtered by workspace, status, or whether a task is enabled.

## Session Tool Failure Boundary

When `CronCreate` hits the global limit, it is a product limit that the Agent cannot recover from by itself, not an ordinary retryable tool error:

- This creation does not modify any task.
- Tool calls in the current model turn that have not yet executed must be cancelled.
- The current user turn is allowed only one more tool-free model response, directly informing the user in the current language that the limit has been reached and prompting the user to go to "Automations" to manually delete a task and then retry.
- That response phase must not expose `CronList`, `CronDelete`, `CronCreate`, Bash, or other bypass entry points again.
- The Agent must not select, delete, or overwrite existing tasks by itself; even if the current workspace's `CronList` has fewer than 20 entries, it cannot infer the global slots of other workspaces or perform cleanup based on that.

```text
CronCreate limit error
       |
       +-- cancel remaining tool groups in this model step
       |
       +-- lock all tools for the rest of this user turn
       |
       +-- one text-only response: explain limit and manual next step
```
