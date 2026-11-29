# Modify SSH After the address, the sidebar is reconnected with the old line.

Status: done

## Projected

Desktop SSH The test guide "Equipment and Connection Management" requires that the address and the certificate modification become effective at the next connection, leaving the original document empty. The current connection can continue to be used, and the next reconnect from the original project should use a saved condition.

## Recurrence and evidence

- Operational baseline `a13999a28927f629d0c64080a5096cf8b4f23bae`, the server is authentically built.
- case `conversation-session-ssh-remote-connection-management.test.ts` And edit the scene.
- Batch `r3-server-20261009183107835-42af65` and `r3-server-20261009221305938-a3e800` It's... `connection-management` Both claim failure in the actual number of connections on the new line.
- Open Same Device A/B; Change the name of the line, the name of the device and the name of the device in the settings SSH Port to forward agent for this case, password left empty. Original item session maintains original value, with a new proxy connection of 0, consistent with " Next effective ".
- When the equipment is voluntarily disconnected, it is reconnected from the original project. The project was re-enacted with a session, but the number of new proxy connections was still zero.
- The settings in the original Desktop log have been updated to certify that the Profile port has been updated; Reconnect logs still connect to the original port. The old port was then registered as the second file. The claim of failure has not been relaxed.

## Static positioning of the original return wheel

`reconnectRemoteWorkspaceHistoryEntry` From `sessionEntry.target` Creates a reconnection target. `loadSourceServerProfileCredentials` Read historical bindings only on the basis of the evidence, and do not have the most recent version of Profile host/port/The authentication mode is the target of the connection. So the history of Tab snapshots and Profile can create two different circuit facts.

Batch `r3-server-20261009223735233-3b63ee` The number of new proxy connections is still zero, pending the release of the old attachment; Excludes the step-by-step effect of the button. Business performance is not modified in this mandate. The default line and the removal device are separate scenes, which do not allow for the failure of the remaining management acceptances.

## Root rehabilitation (2026-10-10)

Restoring Start `1ed4575f887edcc73ee3924ffd6df85d2e60aafe`, the relevant reconnected business code is the same as the original test baseline. The current real module probe has been reproduced: the original project reconnection continues to emit the old port and produce a second version of the Profile; Sets the page to access byProfile use a new port and changes the passwords individually can also be read again on the original item.

Fix the reconnected target resolution in Renderer to read complete by the original project history SSH Profile, maintain directory, source identity, original route selection and host life cycle. The old session only provides compatible input for non-Profile history; No new documents are quoted and the old documents are retained when the authentication configuration is the same, and the private key password that has been replaced is not used. Maintains the same sequence of device recovery after the sibling reuser has failed with the directory assignment.

```text
Save: Profile (connection configuration authority) updated, current online session does not restart
Reconnect: project identity + path -> original binding Profile -> latest SSH target + credentials -> original Host connection entrance
Success: backfill the new session/target, the original workspace identity remains unchanged, and the old line is not added.
```

Validation results:

- Add 8 reconnective behaviour tests, 6 failed before repair and 2 passed normally; All of it after repair. Overwrite manual/auto-restoration, new address/user, private key switching, old certificates compatible, new certificates rejected, original routing selected and sibling reused. The original test of the two evidence-based helper was replaced by the open reconnectivity test.
- `pnpm test:unit:affected --base 1ed4575f887edcc73ee3924ffd6df85d2e60aafe`: 371 VITEST / 4378 examples and 28 Node audits passed; No full root measurements.
- Root type checks, E2E Type check, Lint, structure and fixure check passed; lint keeps 81 already-made warnings. Change the code format and diff check passed. The design specifications are tabular and historical branch terminologically consistent with the baseline, and no new format or terminological problems have been added to the article.
- macOS Electron Independent Linux SSH packagings,`R3_CONNECTION_MANAGEMENT_CASE=edit`: `desktop-e2e-20261010-route-fix` **1/1 PASS**. The new port received one connection and the password was left blank and the authentication was successful. A/B Project Identity Retention, B Access to a new session; Still originalProfile, device active data is 1. The original "actual number of new agent connections > 0" asserted that it was retained and added the claim that sibling restored and could not add new lines.
- It's time to run `connection-management.json`,`test-results.ndjson`, run logs and `build-source-evidence.json` Keep on `.e2e-artifacts` Down. Build Status As `fresh-stable`, Reconnected module source code checked SHA-256 Consistency with final workspace. `route-fix-verification.json`.

This is complete. E2E Rerun editing variants only; The default line/ removed Lifecycle variant is kept in the log. Private key switch overwrited by a real reconnecting function, without running another real private key SSH E2E; Do not rerun original Windows, Linux desktop host or mobile phone replay whole links. No change. WSL/Docker/Server Reconnect the path, RPC"Hest owns" or continuous/replayable (b) Borders; No manual correction or CI access done.
