# 07 — Concluding: delete V1 contract and old Docker build chain, document aligned with acceptance

**What to build:** After V2 only, do phase: delete the V1 play contract and 2D code from shared `hash`/`t` Support, delete `/remote`,`/remote/v3`,`/remote/v4` Three old Docker construction chains and references to removed infrastructure, to take structure documents, static deployment documents into final behaviour, to mark the replaced old design, and to complete the complete machine acceptance matrix in the test environment. There is no V1 code path in the warehouse after completion, nor is there any script that could mismail the V2 page to the old single deployment.

**Blocked by:** 03,04,05,06

**Status:** in-progress

**Parent:** [Web Remote Access Relay V2: Connect desktop after cell phone login](./01-relay-v2-login-pairing.md)

## Acceptance and inspection standards

- [x] Shared delete V1 play message type, V1 resolution branch, proof test vector, 2D code `hash`/`t` build and resolve support, V1 heart rate constant; Both ends with no reference to the test.
- [ ] Delete `/remote`,`/remote/v3`,`/remote/v4` Dockerfile, nginx configuration, build/send/validate scripts with package.json Orders; Only the supporting scripts used in these Docker chains were deleted, and OSS Waterlines or `/remote/__test__` Reused reservation. `/remote/__test__` Chains and OSS The current line continues to be available.
- [x] Deletes references in scripts and documents to the old infrastructure repository, its path environment variable and the old Deproyment file.
- [x] Document entry: Structure document delete V1 and Docker deployment paragraph, and "static deployment" section replace with only description OSS Multi-version links and the old Docker deployment frozen at the last V1 mirror; `remote-v4-static-deployment.md` Sync Delete Docker/Jenkins Paragraph; `docs/superpowers/specs/2026-04-28-web-remote-login-design.md` The top label has been replaced by this spec; `relay-v2-pairing.md` Completing known limits (old link new desktop parked on the waiting page, no offline devices `meta`,`KICKED` (a) Interpretation) and external dependency table.
- [ ] Test the environmental integrity machine acceptance matrix to be executed and recorded `relay-v2-pairing.md`: Scanning first login, login straight, uncoded device, account mismatch and switchover, another mobile phone takeover (this machine stops reconnecting and prompting), unconnected and login recovery after desktop login, relay rolling `KICKED` Autorestore.
- [ ] All document links, commands and references are checked for consistency; `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, impact measurement, `pnpm verify:pre-push` Pass.

## Implementation record (2026-09-19)

- V1 relay type, proof vector, QR overload and heartbeat constant deleted. QR default resolve V2 and reject old certificate parameters; Shares the default time-tamping entry of the Payload Serializer for Unix seconds.
- Three old single directories Docker build/ push/ validate access and npm commands have been removed. OSS Tool retention; Independent testing of release scripts builds mirrors only, and old infrastructure warehouse updates/MR logical deletions.
- Test Dockerfile actual construction to identify gaps; Completed patches, provider, public and Git installation tools, back through. Build again in private CUA Git has failed to rely on authentication and has not completed Docker smoke, and cannot check full availability.
- Structures, static deployments, login documents aligned to final behavior; Historical deployment steps are archived and linked to the current entry. I'll see you at the real-time matrix. [Relay V2](../../web-remote-control/relay-v2-pairing.md# test environment real machine acceptance matrix 07) All the real airport scenes are still pending.
- Full validation results are available in the same document 's 07 validation records. Validation required not all completed, maintain `in-progress`; Workspace changes are maintained in accordance with the warehouse rules and are not automatically submitted.
