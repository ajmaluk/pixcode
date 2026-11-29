# 05 — Download failure and network strategy

Status: done

## Parent

[01 - Desktop document tool preloading: LibreOffice](01-libreoffice-preinstall.md)

## What to build

Make the preparation process reliable in real network environments and in the event of various failures: report the real reasons when it fails, and in no case publish half-finished products.

- Add E2E I used it. HTTP (c) Fault services: Connections can be disconnected from downloads, speed limits, and error status codes can be returned. Existing E2E Only malfunctions replaced by documents and agents who do not inject faults.
- The preloading tool process is re-engineered by the Host's existing proxy and custom certificate network adaptor, built on the machine settings.
- Downloading address to follow Source Server resource, domestic/Overseas CDN Candidatures and sorting rules, try the next candidate in turn if you fail.
- Check the disk availability space before you start downloading.
- The verification failed to release and did not execute the wrong resources: the summary was inconsistent, the package was cut, the platform was not matched and the required documentation was missing.
- The cause of the failure is mapped to seven categories of the spec text sheet (unconnected network, interrupted downloads, insufficient disk space, failed document verification, failed depression, failed running checks, did not support the current system).
- App starts by cleaning up a temporary installation directory that was left behind by the previous abnormal exit. Unfinished documents left behind by abnormal exits are not considered to be installed and are not renewed accordingly.

## Acceptance criteria

- [x] LOP-08: delete App from download and start again, unfinished resources are not considered ready; (b) The temporary catalogue left over is cleared; Redownloads when switches are on and do not automatically download when off.
- [x] LOP-11: Cards display corresponding text and "retry" when response is interrupted, network is inaccessible, disks are insufficient or depressurization fails; There is no semi-finishable path; The complete installation is not damaged.
- [x] LOP-12: A summary error, a cut-off of the package, a platform mismatch or a missing required file fails to verify, displays no readiness and does not execute the wrong resource.
- [x] LOP-13\_: Successful downloads in controlled environments with agents and custom certificates; Lord CDN Alternative if not available CDN; Errors can be located, and the configuration is not hidden.

## Blocked by

- [03 — Preloading tool process closed and backstage set-up closed](03-preinstall-process-tracer.md)

## Authentication

All on board. macOS Arm64 is done.

- `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`. If the failure service is added as an engineering tool, it will be supplemented by a regression test.
- Desktop E2E: Overrided with malfunctioning services, controlled agents and visa documents LOP-08,11,12,13; Disk does not exist with an isolated directory quota or controlled space check. New use by [E2E Example life cycle](../../../.agents/skills/e2e-case-lifecycle/SKILL.md)Turn it around.
- Run-time evidence: Each malfunction is accompanied by a log clip showing stages, resource identities, errors and operational connections.

## Comments

### 2026-10-28 – completed

- \_Other Organiser`ed15b5f53bb`; Based on 04 completed `52bc33a51a5`, synchronized with the integrated branch.
- Downloads are carried out on a case-by-case basis in the order in which the list is presented, and this document has failed to be cleaned up; Recalculations per candidate, SHA-256 And progress. Overlong/normal cut-off check failed. Break-down download interrupted. ENOSPC (b) Prioritization of disks is insufficient; All candidates fail to retain the most profound reasons for their failure.
- Every time we're ready to recreate the existing host network adapter, we're going to run for a shared network strategy; Released after response. The real private CA fails with example, then saves the CA with an interface, retrys successfully in the same preloading process and does not pass through global trust or straight-linking.
- Update spec 01: Clarify candidate error priorities, space inspections and the life cycle of the network strategy. It's an orderly and absolute check. URL; The geographical candidate assembly is reused in Chinese by the source Server and UTC+8/Emphasis of Precedence, not codified CDN Address.
- Checked through: Root `pnpm typecheck`,`pnpm lint`(172 items already warning, 0 error) `pnpm architecture:check --changed`(0 violation); E2E typecheck, fixture check; Engineering failure service 3/3, code change format, diff and competitive word check. Nothing. CLI Realization of changes, no additional implementation CLI Check.
- This is it. macOS Arm64, App 3.16.3, final serial playback run `desktop-e2e-20261027193509097-p38831-d00ba9b76fd315d9`: 05 fail matrix, 04 control regression, 03 activated recovery return, 3/3 PASS. Covers seven categories of failure, damage to resource not executed, old complete directory retention, re-downloading after exit, non-renewal, undownloading after closing automatic preloading, block-by-block progress, proxy CA and candidate retreat.
- Red light run `desktop-e2e-20261027191646229-p25985-c689fc4ec4b9e2aa`: Old realization in the face of 1 Tib space demand still shows readiness. New realization with real statusfs judged inadequate, without exhausting disks. A common catalogue of the pieces that were exposed to the run. EEXIST, the project is re-established and replaced by a separate catalogue for each start-up; Final run through.
- New candidate: `conversation-session/manual-review/pending/conversation-session-preinstalled-tools-faults.test.ts`. Maintained pending manual review, not modified or included in official coverage. Corresponding reports, screenshots, HTTP/TLS Records, various types of malfunction logs have been kept in the local catalog of evidence; Cleaning up worktree won't be lost.
- Unverified: True CDN Geographic route selection and download, real LibreOffice, other desktop systems/structures; Stay at 09/11/12. The test package here only proves readiness to work with the fault boundary and does not represent the completion of the actual document conversion and resource package acceptance.
