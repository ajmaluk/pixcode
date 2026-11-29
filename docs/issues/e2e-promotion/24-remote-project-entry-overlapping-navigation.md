# Create a new task immediately after a remote project is created, the connection is completed and the local draft is returned

Status: needs-triage

## Revert the evidence.

Baseline `52cd1bc1d3`, for example `conversation-session-r3-project-entry.test.ts`: Segregation Relay `r3-server-pending-52cd-a-isolated-projectentry` Adopted; Default Playback `r3-server-pending-52cd-a-default-projectentry` Timeout while waiting for target remote tab, uncorrected.

Default Playback `runtime-logs/0-0/desktop/2026-10-20.log` Show:

- 15:39:37.457 The project was successfully preserved; 37.504 First `project.prepareSession` Done.
- 37.735 renderer attachment ready;37.768 Binding `/home/dev/r3-workspace-a`.
- 37.805 Second `project.prepareSession` Done.
- 37.818 detach attachment;37.819 `remote-session-disposed`.
- WebDriver then read it to local active path, remote end tab/session It's empty.

Video terminal frame `failures/0-0/5fd30b6a94606146/attempt-0/frames/captured-000477.png` Shows that remote items are already sidebared and connected, while the body is still in local drafts. Issue 04, which does not appear in this round, is "not available" and cannot be attributed to the same reason.

## Boundary to be confirmed

Current `ProjectCreation.saved` Call for empty drafts still valid `onCreateTask`. E2E It's... `selectSSHRemoteDirectory` Click on the new task button for a new line after it is discovered; Two prepare in the running log match these two entry points.

```mermaid
sequenceDiagram
    participant T as E2E
    participant P as project creation
    participant H as remote session
    T->>P: Save the project and confirm trust
    P->>H: Automatically select new project draft
    T->>P: After the project line appears, click New Task
    P->>H: Prepare project tasks again
    H-->>P: attachment ready, directory is bound
    H-->>P: Session is released
```

The second click on the test is redundant for the normal path after saving; However, it is also an effective operation that can be performed by the user, and it cannot be deleted to declare that the release of the session has been repaired. The release caller has not yet been captured to be associated with the navigational generational operation, and it cannot be asserted that the specific cancellation of the branch is the root cause. The relevant evidence should be supplemented and the automatic choice and overlapping of the new intent should be verified separately. Maintaining the current failure and the original assertion, without delay or retrying, and achieving business continuity in the current cycle.

## Co-validation of existing functions

Use original [attachRemoteProjectWorkspace](../../../packages/ui/src/project-sidebar/remote-navigation.ts) Post join/cancel Port, construct two windows using the Promise barrier to share a session that has not yet been registered as workspace information:

1. Twice. `findSession(identity)` Both empty, both connect back `shared-session`.
2. The second navigation is still valid, and the first navigation has failed.
3. Release the first bind, which failed because of the failure of the old navigation.
4. The real function catch is based on the start of the call `!existing` Execute cancel, release shared session.
5. The second bind failed because of the release.

It's on the list of evidence in this round. `projectentry-ownership-probe.json`, the corresponding probe source is `projectentry-ownership-probe.mjs`. This probe does not wait for time, retest or replace the business source code. It confirms that the business function suffers from a loss of ownership judgement: **connect returns session and does not represent the creation of it by this call for exclusive possession.** The existing single detector only covers shared sessions that were registered before the call, and does not cover connect in transit.

This is the function of the controlled port, which does not pretend to be the real Electron of the second round. Original E2E The release moorings remain uncollected, and the specific link between the original failure and the defect remains to be confirmed. The repair should clearly share the acquisition/release responsibility for the connection and the old navigation should not cancel the session of the new navigation being used; Business modifications that require separate user authorization cannot be solved by testing serialization or repeat clicks.

## Similar phenomena in resource setback

`r3-server-pending-52cd-a-isolated-resource-mcp` Failed to open project first remote device, not yet entered MCP Settings. `waitForRemoteTab` Read local drafts consecutively, empty remote identity/session. With file skill variant previously passed, which cannot be considered as MCP There is a problem with the logic of preservation or isolation.

Disktop Log Display `17:12:26.508` and `.792` Twice. `remote-projects.connectHost` Successful, corresponding to two requests for connections; `.835` I don't know. `.842` I am not sure what I am saying. connections/logicalSessions It's all turned to zero. This phenomenon is similar to the overlapping navigation of the promissory notes and does not appear in Issue 04's "renderer available". Release caller stacks have still not been obtained, the same type of navigational problems are being treated, similar time lines are not used as the sole cause of proof, and the documents are not being corrected through a re-test.
