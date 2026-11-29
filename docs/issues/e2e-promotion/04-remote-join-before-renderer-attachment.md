# Remote duplicate connection failed before creation of renderer attachment

Status: needs-triage

2026-10-17 Turn back to record. Only business issues are recorded as required by the user and no changes are made to business realization during this cycle.

## The phenomenon and evidence

Host is connected when new remote items are opened and Main reports `remote workspace route None available yet renderer attachment`; The page is stuck on a local project, and a remote example is not available for attachment or failure injection steps.

- `packages/desktop/.e2e-artifacts/r3-server-promotion-20261016-budget-attachments/`:0119:27.196 Host reported, 01:19:27.524 Mainjoin reported errors.
- `packages/desktop/.e2e-artifacts/r3-server-promotion-20261016-budget-connectivity/` The same error occurred at 01:08:07.023 Host connected, 01:08:07.267.
- Both stacks. `handleConnected → waitForJoinedRouteReady → waitForRendererAttachmentReady`. Evidence of failure includes window videos and desktop logs; Time is local log time.

## Positioned Contest

[desktopRemoteSessions](../../../packages/desktop/src/main/desktopRemoteSessions.ts) First, put the new route in `routesBySessionId` Wait. `registration.initialSync`, and then create a newer attachment. This window is a valid duplicate connection that will find route, but is immediately rejected because it does not yet exist. There are already notes that explicitly allow the source automatically to restore the connection to the visible join with the same logical session.

```mermaid
sequenceDiagram
    participant H as Host
    participant M as Main route
    participant R as Renderer
    H->>M: connected, create and register route
    M->>M: Waiting for Provider initial synchronization
    H->>M: The same logical session is connected again
    M-->>R: Reject: attachment does not exist yet
    M->>R: Attach starts after initial synchronization is completed
```

Return shall be Provider Starts a duplicate job when the initial sync is not complete, validates two calls waiting for the same ready barrier; Health route may not be rebuilt or errors may not be concealed by delay or retry. Other remote examples of time overruns cannot be subsumed into the issue solely by similar phenomena and the logs must be checked article by article.

## Comments

2026-10-17 Supplemental Runback: Failed to scanned article by page 's latest desktop log, 16 spec hit the same error with the attachment. Additional evidence includes: `r3-mobile`,`r3-mobile-permission`,`r3-shared-waiters`,`r3-server-update`,`ssh-remote-cold-reconnect`,`web-remote-project-directory`,`web-remote-unread`. Full run/file/line Index in `packages/desktop/.e2e-artifacts/pending-promotion-20261016-02001f1247/remote-attachment-race-evidence.json`.`remote-accessibility` Connections have been successfully established, and the failure of its subsequent project to close the window keyboard does not fall within this issue.

2026-10-18 Three additional failures of reconciliation: `docker-current-r3-docker-transport`,`authority-current-ssh-remote-share-authority`,`remaining-current-r3-soak-dual` The same desktop runtime log. `waitForRendererAttachmentReady → waitForJoinedRouteReady → handleConnected` Stacks, in log lines 848, 1309, 1140. Docker has been changed to an example. Provider Playback, sharing permissions have been created prior to the creation of the project and are still failing before the creation of the remote attachment without reaching their respective main assertions. They cannot be attributed to the lack of data in the model, nor can they be retried for green through connections.

## 2026-10-20 starting 52cd1bc1d3

`r3-server-pending-52cd-a-pending-sharedwait` This round successfully connects A/B, did not present an error in the attachment and then failed in `settings-back-button` It doesn't exist. (a) Video display of creation of project forms; The test is intended to set the wizard, but no intestine was specified when calling Helper, and the default entry to the project was removed. This independent test error has been changed to a visible setting-up entrance to run. `r3-server-pending-52cd-b-pending-sharedwait` 1/1 Passed, not skipped, retried or missing fixture. The claims of shared connectivity, removal of segregation and membership are retained.

The current Main repeatjoin path is still checked directly when there is no matching bind flash, while the new route waits for the initial sync to start attach; The natural playout did not hit the old race and could not be repaired by a single award of business. This document continues to be sent and will be accessed after the return certificate for the initial synchronized window has been completed.

Follow-up with baseline `r3-server-pending-52cd-a-isolated-cancelretry` Once again hit the question: the removal of the first blockage socket, the conversion to the correct certificate and the installation were completed, 16:45:21.457 and 723 `remote-projects.connectHost` Success;16:45: 21.741 Main `remote workspace route None available yet renderer attachment`, stack still `waitForRendererAttachmentReady → waitForJoinedRouteReady → handleConnected`. 1645:21.767 session was released. Failed video shows remote project lines connected, while the actual Composer remains locally; The example ends with a timeout on a remote tab identity barrier. The original birthday date 1188 was the direct error evidence. This playback confirms that the competition still exists at the moment and that other remote files cannot be closed because of their natural passage. `conversation-session-ssh-remote-cancel-retry.test.ts` Pending resumed, without delay or retrying.

## Resource Settings Hook Variables Re-emerge

`r3-server-pending-52cd-a-isolated-resource-hook` Failed to connect to second device, not yet accessing Hook. Desktop Log 2799 Line Record `17:16:23.175` It's... `waitForRendererAttachmentReady` Errors; Same session in `.233` Just report the change, 58ms; `.238` That is, being released. This directly reproduces the order in which the judgement was not made and the receipt was ready and the restoration cannot be proved by delay or retesting. Same document skill/command (a) The isolation variant passes; MCP For the variant see also [Overlap navigation issues](24-remote-project-entry-overlapping-navigation.md) We can't mix up the different scenes. MCP/Hook Business saving failed. The current round does not modify business realization, and the entire resource set-up document continues to be available as sending.

Share account authority examples `r3-server-pending-52cd-a-pending-share-authority` Also at the opening stage of the remote project, the request for publication was not executed. Log `17:23:06.026` Error reported due to absence of attachment, same session ready to `.624` I'm not sure if I'm going anywhere. `.631` Released. Test final Timeout, 4 frame video collection failed during the cold reboot; Can't classify these records as share account selection errors. Business connections were not maintained separately from video capture restrictions.
