# Installed releasing inability to heal after damage

Status: done

belong to:[01 Dispensary records](01-source-server-startup-failure-triage.md) Category D.

## phenomena

ZCT-2112751986554916864, ZCT-2112751995913146368, ZCT-2112751992984584192, ZCT-2112751990526722048(Same user, same device, 1 second to repeat): Windows desktop end 3.16.2 passed SSH Connect, `Starting Source Server` Poster. `node:internal/modules/run_main:92` (`ERR_INVALID_PACKAGE_CONFIG`, Node v22.16.0 Retrying has been unsuccessful when running with packages.

## Roots (2026-10-24 confirmed)

"Inability to heal" is the result of two decisions, both of which meet the specifications of the time and are design gaps:

```text
(Unknown source) releases/<id>/runtime/package.json becomes illegal JSON
  → probe: bin/pixcode exists + current.json version is compatible → judged to be installed (do not read release content)
  → serve --daemon: Node reads illegal package.json when judging the entry format, and Server CLI exits 1 without executing it.
  → General "Connection failed" → Retry back to the same path ① There is no "Installed but not executable" exit
  → Even if the same version is reinstalled: promote finds that the target already exists and the entire tree hash deviates from the record
  → Existing immutable release conflict ② Local damage is treated as an identity conflict
```

- 1 Disktop Connect Process(s)`sourceServerConnectionManager.ts` Probe ensureDaemon) is only installed when " not installed/ version incompatible "; There is no same version of the reloading portal on the interface, and the "update" of the device card appears only when it is available or must be updated.
- ② `immutableRelease.ts` It's... `assertExistingReleaseMatches` There are only two conclusions, re-use and conflict; The old R2 specification requires "inconsistent content has to fail" `releaseInstaller.test.ts`,`componentCache.test.ts` This is also the assertion.
- Only "Desktop version = corrupt releasing version" is stuck: upgrade to a different version releaseId Different, non-conflict (actually 3.16.2 damaged rearmament 3.16.3 restored).

Evidence (containers) debian:13-slim Amd64, Official 3.16.2 linux-x64 Package Sha256 `947eb91d…` Remote commands taken word for word from v3.16.2): `package.json` Empty / Cut / All NUL Time `serve --daemon` The output is the same as the worksheet; Reload with or without archive `--force`) Return `Existing immutable release conflict … identity mismatch`; Delete only `releases/<id>` Reload can be restored. Node only reads the nearest entry file when it exists `package.json` So the bad thing is, please bring it with you. `runtime/package.json`.

## Sources of damage (unknown)

The product itself is excluded: v3.16.2 Only build period `stage.ts` Preparation of the document; Installing process in 0.5-8 seconds at eight moments, kill-9 and releasing either non-existent or complete; ♪ Combination Installed ♪ `update.lock` Rejected; Run normal 15 seconds release no file changes. Remaining candidate: Host crash/ power outage (server-cli There was no fsync at all and no inferences were confirmed, external writing, storage failure. Need for on-site material: `stat`/`xxd`, release and document-by-file comparison (bad or batch), type of file system, restart recording and installation time.

## Decisions and repairs (2026-10-24)

- Service end: The same identity damage copy is replaced as a whole at the time of installation of the archive, and records are missing or are in conflict with identity. See the specifications. [R2 immutable promote](../../architecture/r2-server-cli-and-daemon.md).
- Desktop end: Provides "re-installation of remote services" by Prototype C - the device card "more" is permanently posted, and the device card error bar and the connecting wizard page are provided in situ when the connection fails. Repeats the update chain, without adding the Host interface. See the specifications. [RDRI-01](../../architecture/remote-device-connection-ux-spec.md#reinstall-remote-service-rdri-01-2026-10-24).
- Do not autofix, do not verify completeness in probe; Not supplementing unproven sources of damage.

## Validation (2026-10-24)

- Service: `releaseInstaller.test.ts`,`componentCache.test.ts` Overwrite empty/ cut/ NUL / The repair of the four types of damage, and the absence of records and the existence of conflicting identities; Five cases before the restoration failed, after the restoration passed.
- UI:`packages/ui/test/sourceServerReinstallEntry.test.ts` Overwrites the available rules, confirmations, menu locations, error bars and wizard buttons.
- E2E(pending, pending manual review): `conversation-session-r3-reinstall-damaged-release.test.ts`(R3A-BLD-12 Docker runner, macOS → Linux arm64, run `local-docker-20261024053234-87ead8` PASS. After damage `serve --daemon` Revert `ERR_INVALID_PACKAGE_CONFIG`; The error note for the meeting banner "Reconnection" has been re-mounted once each of the failed pages of the wizards. releaseId No change, `package.json` Recovery,`releases/` There are no hidden remnants and the equipment is back connected. Deep theme screenshots are in the same work catalogue.
- \_Other Organiser WSL / Docker target actual reloading; x64 far end; The phone doesn't cover.
