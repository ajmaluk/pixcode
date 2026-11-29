# Cold Start Unfilled Another Open Remote Workspace

Status: done

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test patch 07. Batch `r3-server-20261011125749338-152f05` It's... `mixed` Failed in 407.4 seconds.

## Practical evidence

`mixed-entries.json` Record the same source before restart A/B Both workspaces are online, different, active as A; Endurance includes explicitly A/B. Not only are there only two projects in the world, but they never open B. A navigation item with only A in the early cold start; Follow-up, 240 seconds, never observed simultaneously. A/B Restore.

Main confirm the old process separately before restart A/B workspace-context-bound With ready. After the exit, the new Main recorded at 21:00:23 only one condition ready, sessionId Same as the A on-line waiting; New Unseen B ready/bound Records. This cannot be classified as a mere omission of the navigation cache, claiming that both attachment is restored.

Same amount `boundary` With B as final activation item, the cold starter only observes the connection of the item and waits for A 180 seconds to fail; The case also recorded the fact that the Profile certificate was changed from existence to missing.[Question 11](11-ssh-credential-missing-after-restart.md). Whether there is a common cause between the two is not yet confirmed.

Same amount `rdux14` Failed in 251.2 seconds: only B lastOpenedAt Set to eight days ago, cold starter failed while waiting for an expired A, active still points to B. New Main only once. There's one more time in the log. credential.delete. The result cannot be classified as "eight days of filtering still exist", and B's claim of independence has not yet arrived. `coldreconnect` The same batch, which also stopped after cold start-up A resumed waiting (291.1 seconds), retained the original automatic resumption of the claim.

```text
Before restart: A online + B online, persistent open set = {A, B}, active = A
Cold restart: old Main/Host exit → new Main/Host → A ready
Follow-up: B is not completed (240 seconds of observation); the original active is still A
```

## Contracts and scope

[Renderer currently resumes contract](../../remote/desktop-remote-session-renderer-reattach.md) Requires that all open, disconnected, stable information items of the window be restored when the source is online without missing a link due to the working-space age or last connection, while maintaining the original focus. The current run result does not meet all recovery requirements.

Checks to start the interface between open set, source and workspace recovery. This record does not infer that historical data have been deleted, nor does it consider that Sourse has been connected to each workspace restored. (a) Retention of business realization for the current round; Tests only complete the actual time line diagnosis when the test fails, without manual clicks in lieu of automatic recovery.

List of evidence:`packages/desktop/.e2e-artifacts/r3-server-20261011125749338-152f05-mixed/`; The same run log keeps the old/new process ready and base logs.

## 2026-10-12 Revalidation based on restoration

Batch `r3-server-20261012003650390-d1994e` Use `bc61ed5cc9` Question 11 clean-up and restoration of business products; The logic of this item remains unchanged. `mixed` Still failing in 404.6 seconds: cold-started observations only A online, B not completed; `boundary` Still failing in 326.6 seconds: action B, waiting for A identity/session Retaliation timed out. Read-only running probe confirmed both cases passwordRefs=1, presentRefs= 1, closing evidence also 1/1. Therefore, these restoration failures cannot be explained separately by the erroneous deletions; Do not expand the restoration of problem 11 to this item. `coldreconnect` Same number remaining FAIL(242.3 seconds), see also question 11 for the full batch results.

`project-order` Yes. FAIL(234.4 seconds), `rdux14` Yes. FAIL(220.0 seconds), all stop while waiting for A to recover and remain B; The password reference and actual existence are maintained at 1/1. The latter did not enter an independent assertion eight days ago that the age filter was not based on it. `recov` It has been demonstrated that all recovery paths cannot be judged as failing.

## 2026-10-12 Root review: withdrawal of the "cold start-up loss" business characterization

The applicable version remains as `bc61ed5cc9` Question 11 Rehabilitation. Five failed runtimes settings logs exist simultaneously: old `lastWorkspaceSession` It's... A/B Projection, and new editions `lastActiveWorkspace` . The single active directory. `mixed` The activity catalogue is A and the rest B; The actual cold-start recovery is consistent with the activity selection. `readPersistedWorkspaceSessionEntries` Returns only active directories when new fields exist, which is a specific requirement for virtual project specification F5, and cannot be read back to meet old usages. Before remote document takes old open-set The contract was considered a new version of the contract, which led to the categorization of the problem and the error in testing expectations; This section withdraws the qualification above as "all siblings must be filled by cold start".

The real module probe selects and restores the function of the same activity/old A+B projection input by calling for reading and restoring: A/B Both activity options generate only one of the corresponding tabs, no. deferredRestore; Passes 30 entries with the adjacent old version of the import. The original real failure is end-to-end evidence, and the probe validates the definitive boundary of the candidate for the first reduction, without posing as an additional complete recap.

`project-order` Need to be corrected separately: the old failure is actually in line 102 (manual) connectHost After the late inactivation A tab), line 88, cold start recovery B is complete. Run log confirmation at the same time connectHost Success; Press G3/F5 Connecting devices only refreshs saved entry and does not create Renderer tab for inactive directories. The ranking example should assert that the item online is retained in sequence.

```text
New version activity selection A + old projection A/B → reader return A → A attachment ready (F5 compliant)
The old test continues to wait for B to appear automatically → times out → is incorrectly classified as a business failure
Fixed acceptance: A auto-restore + A/B project entry retained → user opens B → B attachment/task available
```

Only five adjustments for recommended repairs E2E; Corresponding to receiving and inspection documents, supplementing the new version of the remote catalogue of activities; No business logic is restored. RDUX-14 Directly to the "B" movement. lastOpenedAt Sets 20 days ago, instead of simply changing to old fields that will not be restored to the new version. Status of implementation: Tests and documents have been amended and business logic restored has not been modified. Verification status: Required certification in the plan.

### Final Orientation Revalidation

Batch `r3-server-20261012012923737-60d156`, the proven fixes of business build-up problems, complete source list SHA-256 Yes. `b7ef08e140b79ff69cda860e617b4f910fc6971e4b56f1780cf6d31bc82811c7`. This batch only syncs E2E/WDIO (a) Run input; The addition of a single detector and document on this machine does not affect the construction of this business.

| Example       | Result             | Valid acceptance and acceptance of reservations                                                                                                        |
| ------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| boundary      | PASS 141.6 seconds | Activity B automatically restores, restarted directory successfully read, password reference/existence is 1/1, indicating non-repetition               |
| mixed         | PASS 156.3 seconds | Autorestore A, project entrance undiscarded B, as required, independent session, original mission continuation                                         |
| coldreconnect | PASS 186.8 seconds | B automatically resumes the original session, A opens it as required, continues the conversation, automatically closes it back and resumes it manually |
| project-order | PASS 142.8 seconds | Drag, cold restart, line sequence/connection and online status                                                                                         |
| rdux14        | PASS 132.4 seconds | Authority Activity B set to resume automatically 20 days ago, A on demand, share a Host                                                                |

A total of 408 documents / 4531 were adopted and Node script 34 were adopted; Type, Lint (207 already-established warnings), Structure, 5 fixture, format and link check passed. This item is not a relaxation of product behaviour, nor is it a greening of the failed branch. Question 25. FAIL The original worker evidence of the anticipated failure has been obtained, excluding the five recovery inspections described above.
