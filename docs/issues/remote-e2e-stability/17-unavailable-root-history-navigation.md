# Could not close temporary folder:%s

Status: ready-for-human

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test patch 07. Batch `r3-server-20261011125749338-152f05` It's... `directory-missing`,`directory-file`, `directory-denied` Failed in 188.4, 191.2 and 190.0 seconds, respectively, at the original task of opening failed directory A.

Patch 08, Batch `r3-server-20261011143037600-31012b` The three variants are double-checked with the real pointer of the visible task line within the project. Three. `historyNavigation` All records expectedTaskId= A, but only one visible pane, still bound B; A's path/identity and remoteSessionId It's empty. Excluded Global DOM Click chooses the wrong explanation for hiding the line.

## Run Fact

The three scenarios remove the main directory, change the main directory to a normal file, and remove the sole parent directory from the list. Permission scene confirmed non-privileged Core and access probes actually denied. Source, reconnect. B/C New Attachment, B successfully continued. A maintains the entry and task line, a new task and file button is disabled, and the directory is not valid.

Click on the original A task to show the first round of B and the follow-up message for 30 consecutive seconds. The video ending frame for missing also shows B; Aces in the Quickshot. identity/path Reservations, but no remoteSessionId. The Desktop log does not provide enough navigational events to determine the sole cause of the event, nor does it claim that A data has been lost.

```text
A/B/C online → disconnect Source → A home directory invalid → reconnect
  → B/C resumes, B can continue chatting
  → A prohibits creating new files, and the task line is retained
  → Click on the original task A → The page is still B
```

[Home directory availability contracts](../../project-primary-root-availability.md) Asks history to read without the existence of a directory and not to rebuild the directory for reading. The current result is not sufficient; Follow-up cataloguing is still pending with the original mission. Business code not modified. and [Renderer Reload Navigation Problem](14-renderer-reload-task-navigation.md) The relationship has not yet been confirmed.

The evidence is in three of the above-mentioned batches. `directory-*` Use case directories, including `directory-resilience.json`#Frust video and logs. #

## 2026-10-20 Current status check

Operational baseline `52cd1bc1d3478d51137a534e0214a685ca3eb93c`. `r3-server-pending-52cd-a-pending-directory-{missing,file,denied}` All three playbacks failed, still stopping at the failed directory without the original job being opened. This test has not been changed, nor has the business code been changed.

- Three faults. B/C Repeat, B continues, A items and taskline retention, new/file buttons are disabled and directory reason tips are passed.
- `directory-resilience.json` Record expectations after real task line clicks taskId is an A, see pane still B; A. Workspace identity/path Reservations, remoteSessionId It's empty. The video ending frame is consistent with the snapshot.
- Denied probe confirmed that Core and access users were unprivileged accounts and actually received `INACCESSIBLE`,`READ_DENIED`; It cannot be attributed to the fact that the root bypass or the clip was not valid.
- Missing Disktop Log `17:05:25.848` Records `failed to prepare bound remote workspace` Then attachment was removed, and the environmental session was released. Error Stack Entry `prepareRemoteWorkspaceIdentity`, return `Remote workspace directory is missing, is not a directory, or cannot be accessed`. This is the failure of binding after actual historical clicks, not just the expected directory error when Souse reconnects.

Current `packages/desktop/src/host/remoteWorkspacePreparation.ts` Call before identity is tied `readdir(path + "/.")` Yes, I did. `ENOENT/ENOTDIR/EACCES/EPERM/ELOOP` That's the rejection of binding. Operating evidence that the historical opening is still restricted by the directory door; It cannot be solved by testing to rebuild the catalogue, skip historical assertions or increase waiting. No follow-up steps have been made to validate the recovery of the catalogue, nor have historical data been asserted to have been lost.
