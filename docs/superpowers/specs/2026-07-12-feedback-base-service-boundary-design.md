# SSH Break-up scene feedback service boundary design

## Background

The feedback centre is a desktop application level capability. The creation of worksheets, reading device information, uploading intercepts and packing diagnostic logs were provided by the desktop hometop host host `feedbackService` Completed, without relying on the current workspace file system, Agent Runtime or SSH Connect.

Current `FeedbackHost` From workspace-scoped `services` Read `feedbackService`. SSH When working space is properly connected, renderer merges base servicees with remote servicees, `feedbackService` It still comes from the machine base service; But when the session is not tied or broken, workspace service result returns to the broken agent. First feedback submitted `getDeviceSnapshot()` Call and therefore throw directly within the renderer `PIXCODE_REMOTE_WORKSPACE_DISCONNECTED` Request has not yet received feedback API.

## Objective

- The feedback centre always uses the base registered when the desktop is started in a visible way `feedbackService`.
- SSH Feedback can be provided for normal connections, connections and disconnections.
- Keep local workspace and SSH Existing feedback behaviour during normal connections remains unchanged.
- Do not change remote files, terminals, Git, Agent, tap and session service workspace route.
- Do not change desktop `desktop-continuous`Cell phones. `web-remote-replayable`, snapshot, quiue or owner/lease Semantics.
- Web continued using existing feedback fallback; This time no new feedback capability for Web.

## Non-target

- Do Not Modify `PIXCODE_REMOTE_WORKSPACE_DISCONNECTED` Rules of protection for detached agents.
- No, I won't. workspace-scoped The service generally retreats to its own service after it is cut off.
- Do not adjust the feedback form, screenshot, log archive, attachment upload or feedback API Agreement.
- Do not process SSH Automatically reconnect or remote session life cycle issues.

## Programme

`Root` Holds the basis for the injection of desktop renderer on startup `IServiceAccessor`. It's one of them. `feedbackService` It's an independent dependency to workspace UI, finally to `FeedbackHost`.

`App` Continue receiving. workspace-scoped `services`, for the workspace capability of documents, missions, terminals, etc.; The feedback centre no longer reads from this object `feedbackService`. This has led to the emergence of a dependency on borders:

- Workspace Capacity Dependence `workspaceScopedServices`;
- Application-level feedback capacity dependency `baseFeedbackService`.

The mounted position of the feedback centre, the store, the life cycle of the bullet window and the current mission/model context are maintained to avoid any expansion of UI behaviour changes.

## Data stream

1. Desktop runner receives local host service port, creates base services.
2. `Root` Receive base services, and will `baseServices.feedbackService` Passes down as an independent prop.
3. SSH Tab continues to parse according to connection status workspace-scoped Services: Mergers when connected, and break-up agents when not connected.
4. `FeedbackHost` Call the base feedback service that is entered in step 2 regardless of the current workspace status.
5. Device snapshots, worksheet creation, screenshot uploads and log archive continue to be completed in this machine host.

## Error Handling

- SSH Disconnection no longer becomes the wrong source for feedback submission.
- Feedback API, attachment uploading or log archiveing continue to be displayed in the current process without new ingestion or retrying.
- Other service calls for remote workspace continue to be returned by the break-up agent `PIXCODE_REMOTE_WORKSPACE_DISCONNECTED`, prevent the remote path from being diverted to its own location.

## Compatibility

- Desktop Local Workspace: The same example of entry as the existing case feedback service.
- Desktop SSH Connected: The current example of feedback in the merge service is from base service, with the change calling the same object.
- Desktop SSH Connecting/disconnected: Switching from a breakup agent to base feedback service, which is the only expected behaviour change for this time.
- Mobile Web Remote Control: Continue to use unsuppleded feedback service, without adding a remote operating status or bypassing replayable to restore borders.
- macOS, Windows, Linux: adjust only to depend on options and not introduce Platform branches.

## Test Design

New regression test validation feedback service selection does not depend on workspace-scoped services:

| scene                 | workspace services     | feedback service | Projected                                     |
| --------------------- | ---------------------- | ---------------- | --------------------------------------------- |
| Local Workspace       | base services          | base feedback    | Behaviour remains the same.                   |
| SSH Connected         | merged remote services | base feedback    | Behaviour remains the same.                   |
| SSH Session not bound | disconnected proxy     | base feedback    | Could submit without breaking the chain error |
| SSH Disconnect        | disconnected proxy     | base feedback    | Could submit without breaking the chain error |

The test should be a direct assertion. `FeedbackHost` Receives a visible base feedback service and avoids simply relying on object to expand to keep the field. Existing feedback status test continues to overwrite `getDeviceSnapshot`, worksheet creation, attachments and log processes.

## Authentication

- Runs the new/relevant UI module testing.
- Run `pnpm typecheck`.
- Run `pnpm lint`.
- Check Desktop Locally with SSH No additional diff at service boundary.
