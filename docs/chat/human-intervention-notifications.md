# Human Intervention Notifications

## Background

When a PixCode task runs in the background and enters a blocked state needing user intervention, the user may not proactively return to the window to check. Desktop notifications need to cover these blocked states so tasks do not sit waiting for confirmation for a long time.

## Scope

Human-intervention events that need to trigger a notification:

- `permission_request`: ordinary tool permission confirmation.
- `elicitation_request`: user input/selection confirmations, including `AskUserQuestion`, `ExitPlanMode` plan confirmation, and the generic Q&A mapped from the protocol layer's `interaction/requestUserInput`.

Events not triggering a notification in this round:

- `task_complete` / `task_error`: independent completion/failure notifications already exist.
- `turn_steer_queued`, `runtime.pendingCommands`, queued prompt: these indicate future input or a host queue, not the current task waiting for user confirmation.
- `apiRetry` / provider retry: automatic retry states needing no user action.
- `backgroundBashJobs`: background command running state; it does not mean the task is blocked on user input.
- `providerRuntimeHeaders.request`: the current product semantics automatically refresh the runtime header before a model request; whether interaction in the official-version security validation needs a system notification is decided separately.

## Notification boundaries

- When the live stream receives a `permission_request` or `elicitation_request`, the renderer sends a localized notification through `IPlatformService.showTaskNotification`.
- A notification click only activates the workspace/task the task belongs to; it does not directly open or submit a dialog.
- Notification dedupe uses `taskId + status + requestId`, so the same request does not pop twice; permission and elicitation use different `status` values, easing troubleshooting and future statistics.
- `pendingElicitations` restored from a `web-remote-replayable` snapshot restore UI state only and do not proactively re-send system notifications, avoiding duplicate notification of old blocked requests on disconnect recovery.
- The desktop `desktop-continuous` main path continues to consume only live events and introduces no replayable recovery semantics.

## UI list semantics

The task list's "awaiting confirmation" badge indicates that the task has a human-intervention blocked request, including permission and elicitation. This badge does not light the unread blue dot; unread still means only an unviewed background terminal state or content update.

## Verification points

- Foreground/background `permission_request` continues to send a `permission_request` notification.
- Foreground/background `elicitation_request` sends an `elicitation_request` notification.
- AskUserQuestion and ExitPlanMode share the same notification path through `elicitation_request`.
- The task list's ordinary view and grouped view show "awaiting confirmation" when an elicitation exists.
- Replayable snapshot recovery of `pendingElicitations` triggers no extra system notification.
