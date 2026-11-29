# Desktop Remote Workspace Renderer Retire

Current specification. Rehabilitation of renderer reload/ ErrorBundary for the same BrownerWindow, and suspension of project attachment after source line. SSH/WSL/Docker Unifiedly managed by the Local Host, no longer using stand-alone/pooling Remote Host process model. Ownership of project entrances and caches [Virtual project design](../superpowers/specs/2026-09-09-virtual-project-design.md) Yes.

## Authority and order of delivery

| The facts.                                                        | One owner                                                                                |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Source Physical connection and restoration                        | Window Host `SourceServerConnectionManager`                                              |
| logical session, remoteSessionId, generation, workspace readiness | Window Host `WindowRemoteConnectionRegistry`                                             |
| Window router and Renderer port delivery                          | Main `desktopRemoteSessions.ts` It's... `routesBySessionId`                              |
| Renderer services registration and door prohibition               | Renderer service store; of tab sessionId Not the evidence.                               |
| Project identity                                                  | `workspaceIdentity?.trim() \|\| workspacePath`, separate from actual implementation path |

```text
Same window renderer ready → Main enumeration attachmentState=attachable route
  → Request attachment from existing Window Host → Deliver RemoteServicePort
  → Renderer registers scoped services / ready ACK → Allow workspace RPC
Source replacement → Registry replacement session/generation → Main replacement route → Re-establish attachment
```

- The only way to reset the window is to reset the path that is still available; Sending, dispossessing and non-transmitting.
- Remount port to replace port and task without destroying shared Windows Host, physical source or remote tasks.
- Remote port saves before base Service Port, base ready and then flush, not to discard port.
- Same workspace connect returns the same sessionId; Mainjoin route/attachment, does not cover healthy route.
- The first stage of the route (the first non-completion of the project and the first non-delivery of the renderer attachment) can also be done by join: join waiting for the same first result to succeed and fail with the sponsors; "Not yet available attachment" should not be refused immediately.
- Late, ready, port or old timer cannot recover a new generation; Failure precisely releases this attachment.
- Main deleted route (e. g. Source ready return after timeout session) ACK It means that Renderer registered this attachment later than he gave up. Main returned a release notification to the window; Renderer only cancels session, without change, while the current registration is still this attachment. Notification of release by ACK Trigger. ACK After registration, the release must be later than the registration. Route's late when it's still there. ACK Just ignore.
- Desktop continues to communicate; The cell phone continues to be shared with the already existing host. Main/relay Do not hold business snapshot.

## Cold Start Selection and Stock Renderer Hang back

[Virtual project F5](../superpowers/specs/2026-09-09-virtual-project-design.md) It's a new edition of Enduring Authority: Cold Starts only from `lastActiveWorkspace` Resumes the active execution directory, other entry points are read from Host SQLite, and create attachment when the user opens. `lastWorkspaceSession` It's a downgraded compatible projection, not a new version of open set; It's not because of it. A/B We're gonna need a cold start. A/B All tabs. The old settings for which no new fields were created continue to be used for one-time import and active-first Completion. The following "All open items" refers only to disconnected tabs that are actually retained by Renderer, and not to all directories in the old field.

```text
Cold start: Host saved connection → Source online
        lastActiveWorkspace → activity tab → attachment
        Host project entrance → the user opens other projects → the directory attachment
Recovery from disconnection in the same window: currently existing tabs → Source online → hang back one by one without grabbing focus
```

## Two-stage lockdown restored.

1. Host activates all saved connections once each time according to the latest online time and does not press 7-day filters; Use only the default Profile silently obtained evidence and respect the global automatic reconnection to close the switch. Legacy, candidates for interactive/upgrading/relocation confirmation remain manual.
2. Renderer only restores the Open, break-up, stable nature project under the Sunce window after Management has observed Sourceline; Do not use the workspace age or last condition filter.
3. The validity of directories is verified by Host admission; The failure of a project does not prevent other projects. Remote conversion UI has been disabled, and its history includes not entering the restoration candidate.
4. Every cycle is heavy; No immediate recovery after triminal close was observed offline. active-first Then siblings press workspace key to check and cannot be swallowed by a source-level attempted tag.

## Navigation Restoration & Hang Back Door Ban RDUX-09)

The main window restores the last active remote item session selection. See [Navigation specification § 2.3](./project-first-remote-navigation-spec.md#23-reconnect and restart after returning to the original position rdux-09). Here, the "Source no automatic activation" limit is maintained: the starting position is determined by a permanent page sign and the backstage does not reset the focus. Host still only preheated local path, and Renderer can activate remote location; For the first time, ready does not read/render remote content, fails or does not connect to keep the original page and banner. Loaded content to read-only according to current owner; Cell phones are replayable and do not consume desktop navigation back.

## Manual Disconnect Boundary

The active disconnection of the user is the end intention within the current window and is not a start-up recovery or an abnormal breakout recovery. Only access for status events `online` to trigger the start-up recovery of the historical workspace; Only updates the break-up status, without triggering recovery, when the tab changes from a live session to a break-up position. active-first Start patching up new links tab can still trigger a run-off.

Directory delta itself is not a reconnected signal. But for the first time, `legacyWorkspaceIdentity -> remote:server:*` During the mapping, Renderer must synchronize the restored memory session and disconnect tab first. Follow-up or recovery is still the only source `online`, open membership, stable education and once-in-time decision to stop the door; The silent certificate and the global automatic reconnecting switch are active at the Host in the reconnecting area. No ordinary renaming, de-routing, record opening or isolated `failed` History expands to automatic recovery; Afterource flight was approved, failed open enterprise only as the restored member of the flight.

The self-recovered owner is online source, not some workspace initiator. Source `online` Only allow start-up of the current round; Flight must run through all open and disconected in the current window after startup, without filtering by working-area age or last connected. A member who has lived or is restoring another flight only settles that member, and cannot mark the whole group as sskiped. Manually connect to a source that has not yet started online to reconnect the host device connection initiator/credential Gate, do not extend this rule.

## Return and evidence boundary

| Stable ID       | Status of contract and original record                                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DRS-RR-01       | Ready replace attachment, follow the session; Former unit covered.                                                                                                                                                 |
| DRS-RR-02/05    | Sending no delivery; Please, just leave the rest of the room. Formerly Accepted Casas as planned, cannot be presumed to be approved by the candidate list.                                                         |
| DRS-RR-03/08    | Two levels of recovery and re-simulation of legacy stable; original unit/ real SSH Covered, only for recording baselines.                                                                                          |
| DRS-RR-04/06/07 | (b) Mobile phone boundaries remain unchanged; Unqualified start-up candidates remain unconnected; Active disconnection does not trigger self-recovery.                                                             |
| DRS-RR-09       | Granted source flight skipping live members and continuing siblings; The current UI only restores the project.                                                                                                     |
| DRS-RR-10       | Repeat connect route/attachment join; Original context is unit + real SSH pending. The old UI scene does not serve as current navigation through evidence.                                                         |
| DRS-RR-11       | The first of these, the job of the first company, is waiting for the same results and sharing the successes and failures of the first company. unit + Current Docker Real SSH E2E covered(RPN-18 Use the example). |

The start-up budget of 10 seconds belongs only to Host PHYsical flight; Timeout settles stabilization errors, abort and cancels accurately. Renderer can't call first. connectProfile Expand the same restoration flash, late handshake not to register online.

The test documents and the evidence of execution are available.[Overwrite Matrix](../testing/conversation-session-e2e-coverage-matrix.md); The old candidate, Acceded Cases and historical limitations are saved in their entirety `git show a17a875588b8d66c2bee49236292e174df651363:docs/remote/desktop-remote-session-renderer-reattach.md`. This time only amends the document and does not fill in the running results or changes formal/pending Status.
