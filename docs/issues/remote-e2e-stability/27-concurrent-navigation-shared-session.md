# Share-sharing sessions are destroyed early when co-navigation reaches the same remote item

Status: ready-for-human

Diagnostic baseline `5127628d4b`(Data synchronized integration branch). Environment: macOS Apple Silicon, local Docker remote runner `harness/remote/run-local-docker.mjs`), linux/arm64 Container, test remote package. Methodology: Run the unchanged baseline before adding an interim diagnostic log to the renderer and selecting to magnify the competitive window; All have been restored after diagnosis. The original run-off is not retained, and the log below is an extract.

Conclusion: This is the product bug, made up of two defects. Click "New Job" to trigger immediately after saving a remote item. E2E I'm sure it's a good idea. Deficiencies 1. Design defects requiring programme confirmation prior to repair (suggested option a). Data Sync MR does not contain this fix()[Data Synchronization Specifications](../../remote/data-sync.md)).

## 1. The phenomenon

After saving the remote project, `remote-projects.connectHost` Called twice within 300-500 ms. The first connection of a renderer attachment is taken in a few milliseconds. `remote-session-disposed, connections=0`). There's no remote tab at last. `waitForRemoteTab` Overtime. Wrongs reported as follows:

```
E2E_DSYNC_04_SKILL_PUSH: remote tab identity/session is not converged, latest={"activeWorkspaceIdentity":null,...,"remoteSessionId":null,...}
```

## Recurrence rate

| Run                                                | Conditions                   | Result                                                                                                                                        |
| -------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| SSH P0 Connection (baseline)                       | Wait, runner.                | 7/7 PASS                                                                                                                                      |
| DSYNC-04(baseline)                                 | Along with another runner    | 4/4 PASS                                                                                                                                      |
| DSYNC-07+08 Same (baseline)                        | Runner, 2 spec.              | 4/4 PASS(8 spec running)                                                                                                                      |
| DSYNC-07+08 +04 Same batch (plug, no delay)        | Runner, 3 spec.              | 2/2 PASS                                                                                                                                      |
| SSH P0 (plugged without delay)                     | Along with another runner    | 2/2 PASS(of which one was competitive but happened to heal)                                                                                   |
| DSYNC-04(plugging)                                 | Along with another runner    | **FAIL**. The failure occurred before the bind, the delay switch didn't work, it was a natural recurrence                                     |
| 3 runners with pressure (P0x2, DSYNC-04×2,07+08×1) | Machine Load                 | **1/5 FAIL**(DSYNC-07, the mechanism is the same as the previous line)                                                                        |
| SSH P0 (plug, 1000 ms delay after bind)            | artificially magnify windows | This is a stable re-establishment of the "reuse and destruction" variant. I'm gonna use the example again. PASS(Accusations of gaps, see 5.3) |

- All running (30 times)** twice at a time** connectHost. Only when two navigations overlap over time will they fail.
- The probability of overlapping increases with the load of the machine. When load is high, provider proviising first synchronizes from approximately 140 ms to 500-960 ms (see evidence 3.2), and competitive windows follow a wider width. Each worktree's anent simultaneously running runner, which is the very high load.
- Natural failure rate is below 1/20 when single runner, non-cooperative. The machine load is about 1/5-1/3 when it is loaded.

## Evidence

### 3.1 Second connectHost Who started it?

Both times. `startNewTaskFromActiveWorkspace`(in logs, source both) `"sidebar new task"`),`navigationSequence` 1 and 2:

```
03:19:54.670 [renderer] [DIAG] {"at":"ProjectCreation.saved->onCreateTask","projectId":"3bc2334f-..."}
03:19:54.670 [renderer] [DIAG] {"at":"startNewTask","source":"sidebar new task","sequence":1,...} ← A: Automatically select the project after saving
03:19:55.054 [renderer] [DIAG] {"at":"startNewTask","source":"sidebar new task","sequence":2,...} ← B: Use case click virtual-project-create-task
```

- A:`packages/ui/src/project-sidebar/ProjectCreation.tsx:172`.`saved()` Call after saving item `onCreateTask({projectId, hostId})`"Create the draft to a new item when it is created."
- B:`packages/desktop/test/e2e/helpers/ssh-remote-p0.ts:729`.`selectSSHRemoteDirectory` After the new project, I ordered it again. `virtual-project-create-task`.
- B will be executed on startup `++navigationSequence`(`packages/ui/src/root/useRootWorkspaceActions.ts:215`,`:224` After A. `isCurrent()` Always returns false.

### 3.2 Time series of natural failures (two independent recurrences in the same form)

```
03:19:54.733 [pixcode-host] remote-projects.connectHost OK                      ← A
03:19:54.734 [pixcode-host] connecting window-scoped remote source, requestId=6cb12fa7…
03:19:54.825 [pixcode-host] window Host topology, reason=remote-connected, logicalSessions=1
03:19:55.119 [pixcode-host] remote-projects.connectHost OK ← B (386ms away from A)
03:19:55.121 [renderer] [DIAG] {"at":"attach.findSession",...,"existing":null}
03:19:55.123 [pixcode-host] connecting window-scoped remote source, requestId=806bbcce…
03:19:55.158 [error] [main] [connect-remote] caught error: {"message":"There is no renderer attachment available for the remote workspace route yet, sessionId=[redacted]",...}
03:19:55.162 [renderer] [DIAG] {"at":"startNewTask.catch","sequence":2,"current":true,"error":"Error: There is no renderer attachment available for the remote workspace route yet..."}
03:19:55.326 [main] [provider-provisioning] Environment sync completed {...,"durationMs":501.09}
03:19:55.334 [main] [window-host-remote] renderer attachment ready, sessionId=cb16a52d…, reason=connect
03:19:55.338 [renderer] [DIAG] {"at":"attach.connected","sessionId":"cb16a52d…","reused":false,"current":false}
03:19:55.339 [renderer] [DIAG] {"at":"attach.catch",...,"willCancel":true,"current":false,"error":"Error: project.navigation-cancelled"}
03:19:55.339 [renderer] [DIAG] {"at":"cancelRemoteProject","sessionId":"cb16a52d…"}
03:19:55.340 [pixcode-host] window Host topology, reason=remote-session-disposed, connections=0, logicalSessions=0
```

Second recurrence of pressurized operation: two connectHost 510 ms, proviviging 784 ms, B also reported "no available renderer attachment", and A ready immediately cancel and dissose.

### 3.3 Another variant after magnifying the window (B reuses A session, then A destroys it)

```
03:14:16.120 [renderer] [DIAG] {"at":"select.bound","sessionId":"f30e0f64…"} ← A has been bound and is waiting.
03:14:16.245 [renderer] [DIAG] {"at":"startNewTask","sequence":2}                              ← B
03:14:16.263 [renderer] [DIAG] {"at":"attach.findSession",...,"existing":"f30e0f64…"} ← B reuses A's session
03:14:17.124 [renderer] [DIAG] {"at":"attach.catch","sessionId":"f30e0f64…","existing":null,"willCancel":true,"error":"…navigation-cancelled"}
03:14:17.126 [pixcode-host] window Host topology, reason=remote-session-disposed, connections=0 ← A destroyed the session being used by B
03:14:17.275 [renderer] [DIAG] {"at":"select.addTab","sessionId":"f30e0f64…"} ← B Attach tab to a dead session
03:14:17.331 [renderer] [DIAG] {"at":"attach.catch",...,"error":"Error: project.workspace-identity-mismatch"}
```

It is also natural that there was a "B arrived during A bind" in the baseline. That's a B. `findSession` Just after A unregister, B was re-established and succeeded. Success is simply because the time series coincides, and the code does not guarantee this result.

## 4. Event time chart (natural failure pattern)

```
Renderer A (seq=1, ProjectCreation.saved) Renderer B (seq=2, click create-task) Main desktopRemoteSessions Host
──────────────────────────────────────────    ────────────────────────────────────    ──────────────────────────        ─────
prepareSession → connectHost
findSession(identity) = ∅
connect(target) ─────────────────────────────────────────────────────────────────────▶ pending(reqA) ─────────────▶ connectSource
                                                                                                                       logical session S
                                                                                       descriptor(S) ◀──────────── remote-connected
                                                                                       route(S) established
                                                                                       etc provisioning.initialSync
                                                                                       (140ms～960ms, the higher the load, the longer)
                                              ++navigationSequence ← A henceforth isCurrent()=false
                                              prepareSession → connectHost
                                              findSession(identity) = ∅ (S is not yet bound)
                                              connect(target) ──────────────────────▶ pending(reqB) ──────────────▶ join Same as target
                                                                                       descriptor(S) ◀──────────── Reuse S
                                                                                       existingRoute(S) hit
                                                                                       waitForJoinedRouteReady:
                                                                                         None pendingRendererAttachment
                                                                                         None rendererAttachmentId
                                              ✖ Immediately reject "Not available yet ◀────── ✖ Defect 2
                                                renderer attachment
                                                                                       initialSync completed
                                                                                       attachRendererPort → ready
connect returns S ◀───────────────────────────────────────────────────────────────── resolve(reqA)
assertCurrent() ✖ navigation-cancelled
!existing → cancel(S) ── disposeRemoteSession ─────────────────────────────────────────────────────────────────▶ dispose S (connections=0)
                                                                                                                  ✖ Bug 1
Result: A is canceled, B fails, S is destroyed → no remote tab → waitForRemoteTab times out
```

## 5. Roots

** One sentence**: Auto-navigation after saving items and subsequent "New Tasks" navigation to be sent into the same remote project. Host has allowed the contactjoin twice to go to the same logical session, but both Main and Renderer treat this shared session as "single-single."As a result, later join was directly rejected (defect 2) when the first attachment was not up, and the replaced navigation dropped shared session dissose (defect 1).

### 5.1 Deficiencies 1 (design defects, program need to be identified): replaced navigation destroys shared session

- `packages/ui/src/project-sidebar/remote-navigation.ts:62-77`:`existing = findSession(identity)`. If you can't find it, `connect`,`catch` Under implementation `if (!existing) await input.cancel(sessionId)`. The comment is "recovering only the creation of an attachment".
- But this creation does not mean "undominity":
  - Host against a contact with target will join to the same logical session. B. `connect` The one that gets an A is 3.2.
  - A bind, after S takes in an entry `useRemoteWorkspaceSessionStore` B's. `findSession` Get it (3.3).
- A by `navigationSequence` Replace and then go. `handleCancelRemoteProject`(`packages/ui/src/root/useRemoteWorkspaceHistory.ts:1309`). It'll be called directly. `platform.disposeRemoteSession` Host side `DisposeRemoteWorkspaceSession`(`packages/desktop/src/host/index.ts:3605`) also removes the attachment and the logical session.
- "Who is using S" has no single source of data: navigation requests, Hostjoin, session story story, and no count.

### 5.2 Deficiencies 2(bug): join refused immediately to route "first attachment unmounted"

- `packages/desktop/src/main/desktopRemoteSessions.ts:572-581`: New route created before waiting `registration.initialSync`(provider proviising) `attachRendererPort(…, "connect")`. Until then, Route, neither. `pendingRendererAttachment`No, I don't. `rendererAttachmentId`.
- Same document `:554` , and then click the join branch. `waitForJoinedRouteReady` → `waitForRendererAttachmentReady`(`:399-410`). Both fields are space-time direct subject: "Renderer attachment is not available for remote workspace route".
- That is to say, the "first attach is in progress" state is not recorded on the route, and the join side does not see it. `mobileOnly` Branch(s)`:531-547`) and `:958` Path `providerProvisioningReady` Records this state, normal conect path (`:562-581`) No record.

### 5.3 Example: Triggered competition and asserted that there were gaps

- Use the example to click after saving. create-task(`ssh-remote-p0.ts:729`) equals the user's duplicate operation. This is in itself legal, but allows every remote example to step on this competitive window.
- `waitForRemoteTab` Check only the tab store `remoteSessionId` And identity, do not check this session is still alive. Tab on destroyed session in a variant of 3.3. P0 still uses PASS It happens to be out of reach.

## 6. Related phenomena: DSYNC-07+08 Same `virtual-project-add` Failed

- ** Unrecovered**: 7 in the same batch (4x07+08, 2x07+08+04, 1x high load 07+08), not once in `virtual-project-add` Failure. The original failed work for 08 is no longer available.
- **runner fact**`harness/remote/remote-wdio-env.mjs:111` Force `PIXCODE_E2E_MAX_INSTANCES=1`, so the "two worker" is actually a line of 0-0 and 0-1 in the same series\*\*. Both share the same container and the same run class `PIXCODE_HOME`(`workers.ndjson` It's... capturedAt Stagger, can prove to be a serial). There are no cases of two Electrons taking possession in parallel.
- ** Relation to article 2**: `virtual-project-add` Yes. `openRemoteProjectSelection` First steps (in the form of a new law)`ssh-remote-p0.ts:289-304`), in any case connectHost Before. The competition in article 2 occurs after the project is saved. At the stage,\*\* they are not the same cause. It did appear in the run of the same load. DSYNC-07 Failed, but wrongly spelled "remote tab... not constricted" in article 2, no. `virtual-project-add`.
- ** Hypothetical (unverified)**: Runner at the time of multiple worktrees running simultaneously, load high, sidebar `virtual-project-add` Not in 10s `waitForClickable` Inside point. Retention in case of further recommendation `failures/<cid>/…/video.webm` And desktop logs to judge again. After repairing article 2, the part of the same failure that belongs to article 2 would disappear.

## 7. Suggested changes (single data source, not overtime or retry)

1. **Main: Make the "first attachment is mounted" the only fact on route** (fixing defect 2, for bug repair)
   - route When Created `registration.initialSync.then(() => attachRendererPort(win, route, "connect"))` As `route.initialAttachment`(or reused) `providerProvisioningReady` field).
   - `waitForRendererAttachmentReady` And the order of judgment should read: `initialAttachment`. Only when none of the three are there.
   - The join side is waiting for its own promise, and the join side is also failing when it fails. No new timer.
   - Documents:`packages/desktop/src/main/desktopRemoteSessions.ts`(`handleDescriptor` About 514-610, `waitForRendererAttachmentReady`:399,`waitForJoinedRouteReady`:420).

2. **Participation of shared session: an owner maintains occupancy count, and the navigation cancellation releases only one of its own** (defection 1 is a design defect that requires first confirmation)
   - Status: Hostjoin and renderer `findSession` It's a multi-navigation S, but the dispose is based on a single request. `existing`.
   - The only data source suggested is one: - a. Main route maintenance claim count: Post is sent every time connect (new or join)+1, renderer releases are cancelled due to navigation -1, zero and not bind tab `DisposeRemoteWorkspaceSession`. - b. It's Renderer's. `useRemoteWorkspaceSessionStore` maintain: `findSession` and `connect` Acquire, `attachRemoteProjectWorkspace` for the catch read release; `handleCancelRemoteProject` Only when case is 0 and no tab references.
   - I'm inclined a: join happens Main/Host The only sources that can be seen by Main are "new" and "join".
   - Documents:`packages/desktop/src/main/desktopRemoteSessions.ts`,`packages/ui/src/project-sidebar/remote-navigation.ts`,`packages/ui/src/root/useRemoteWorkspaceHistory.ts`(`handleCancelRemoteProject` There might be more. `packages/ui/src/Root.tsx:771`(`openPreparedRemoteProjectWorkspace`).
   - Optional reduction: same `{hostId, projectId}` If one of the new task requests is already under way, the new task request is to be reused. single-flight), no more incremental `navigationSequence`(`useRootWorkspaceActions.ts:212`). This only eliminates the trigger "saved and then click again" and cannot replace point 2: the different items of the equipment will still be shared.

3. ** Tests** (writing tests before repair)
   - Single measure:`desktopRemoteSessions` The middle "first company providing "join should wait for the first company to be ready, not the immediate project; Navigation cancels release of claim, but is still with join's session without dissose.
   - E2E: add a new example to save remote items at first starter point create-task, requires remote tab to condense and session to survive. ♪ And put `waitForRemoteTab` Strengthen for simultaneous inspection `useRemoteWorkspaceSessionStore` There is this session (or Host topology) logicalSessions 1, avoid hanging on dead session tab is found passed.
   - I'm not sure what I'm doing. `selectSSHRemoteDirectory` , the second click can be kept, and it just covers the user's duplicate operation.
