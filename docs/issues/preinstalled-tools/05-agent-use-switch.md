# 05 – for each tool."Agent Use pre-assembly version switch

Status: done

## Parent

[Preloading tool](../../preinstalled-tools/README.md)

## What to build

The user can close each card."Agent Use pre-packaged versions". After closing, Agent The next order was to replace the program already on the computer; Restore after opening. Switches do not affect downloads and deletions.

- ** Settings**:
  - Add `preinstalledToolsAgentDisabled`The content is closed. `toolId` Lists; None of this settings means all are open.
  - Run-time verification before writing. Only by preloading, go with the existing settings queue.
- ** Commands and Status**
  - Add Command `set-agent-enabled {toolId, enabled}`,`sync-entries {toolId}`; Increase in each tool `agentEnabled` and independence `entryOutOfSync`, prep error is not used `error`.
  - Updates the only switch value once the settings have been saved successfully, then changes the access and push-over status; The portal IO failed to roll back and does not keep another old switch. Keeps the original value when saving failed, retrys in the card hint, and does not play Toast.
- **Enterprise**
  - When alignment is successful, the entry point only exists "where the installation record is valid and the switch is open"; Could not close temporary folder:%s `entryOutOfSync` Mark.
  - Closes the switch: deletes all entrances to the tool. Open the switch: Write back to the portal if you have a valid record.
  - When initializing the reconstruction entrance, it is also decided to switch.
- ** Card**:
  - Add a switch indicating that the text reads " After closing, Agent Use the {name} already available on this computer."Provided in Chinese and English.
  - Deletes the tool without changing the switch.
  - Keep a hint when the entry is not synchronized. "Switches are saved, but not yet effective. Please try again. " and independent " Try again " buttons without replacing the original operation buttons; The term "entry" is not used in English and Chinese.
- ** Harmonized alignment and restoration**: issues, switches, initialization and retrying to use the same function of the fact-based alignment tool, and to set/clean up tags. `sync-entries` Only the portals are rebuilt, not downloaded, not set up, and not retried at any time. The same hint is displayed by deleting the log/director that the exit entrance failed to be deleted. Log recording tool, direction of failure and IO cause; A comment in Chinese at the fixation point explains why the old cache has been restored and the entrance closed.
- Maintaining its completed successful path and sequence at 03, 04; This time, the above-mentioned failure semantics have been explicitly authorized. If other existing behaviour needs to be changed, the user will be asked to confirm by recording the present vote.

## Acceptance criteria

- [x] After closing a tool, the next command of the same session is executed `command -v <Entry name>`, the result is that the system program is not available and is consistent with the actual call; Other tools are not affected; Resume after restarting (PT-14).
- [x] Yes. Agent Started MCP In stdio service and book, the entrance appears and disappears with the switch (PT-23).
- [x] After closing LibreOffice, use the system version and output "not ready or closed"LO-06).
- [x] (a) Maintaining the current status of the switch after restarting; Sets the switch to keep the original value when saving failed and to hint to try again.
- [x] Closing the switch does not cancel downloads or delete resources; Deletes the tool without changing the switch.
- [x] Bin closes the switch on read-only: settings are saved, snapshots are saved, cards appear without a valid hint; Restoring access and pointing independent re-testing, following which the entrance is consistent with the switch and hints to clear. The test is finished and the permissions are restored.
- [x] When the IO is closed, the release or upgrade cannot write the entrance back; Reconstruction can only use stored preferences.
- [x] `sync-entries` No requests for downloads, no changes to settings; Keeps records and directories when you have failed to remove the exit.
- [x] Checkers or a new candidate to overwrite the above interactive, replay the pass and remain open for approval.

## Blocked by

- [03 — Multitool compacts, serial preparation and tool-based deletion](03-multi-tool-contract-and-queue.md)

## Authentication

- Root Directory `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed` and affected engineering tests; Sets the schema changes to check according to the existing settings.
- CLI: MCP Tests visible at entrances in the stdio environment.
- Desktop E2E Candidatures on this plane macOS Arm64 play back, don't turn right.

## Comments

- Access 03/04: Initialization to tool-by-tool exit, clean-up of old versions, reconstruction on preservation facts, avoiding sharing `bin/` , and then delete the whole tool IO to turn the single tool IO failure into the whole tool ready to fail. The tool version was not maintained; No main entry cleanup failed to retrieve the directory from the catalog. The successful outcome does not change the rules of occupation inspection. This was implemented under the confirmed failure contract for the entry point.

- Achieved for submission: `880fd41c4253a9d94dcdc038d6a54012e825dccc`(`feat(preinstall): add per-tool agent switches`). Saved Disabled list is the only switch fact; Snapshots and all the entrances are aligned and read directly. Could not close temporary folder:%s
- The root checks pass: `pnpm typecheck`,`pnpm lint`(172 existing, warning, 0 error)`pnpm architecture:check --changed`(0 violation). Engineering `pnpm test:engineering scripts/preinstalled-tools/catalog.test.ts packages/desktop/test/preinstalledToolsFaultServer.test.ts packages/desktop/test/tsupChunkIsolation.test.ts` 35/35; Add a new command/state contract to pass before failure. Modify file format check, fixture check and E2E Type checked through.
- CLI Checked through: `pnpm --dir apps/pixcode-cli typecheck`(33 tasks),`pnpm --dir apps/pixcode-cli lint`(0 Error, 71 Warning, 9 original number of marches diagnosed); It's the "Adapters." `preinstalled-tools`,`libreoffice-entry`,`document-python-entry`,`mcp-network` 19/19, Bootstream `preinstalled-tool-environment` 1/1. The latter uses real long life. MCP stdio services and Hook Runner, overwrite import additions and deletions and displays PATH Overwrite.
- macOS arm64 candidate for desktop pass and keep sending: agent-switch run `desktop-e2e-20261029155305152-p10314-bab690ee4c564f64`(1/1); upgrade/startup In a batch. `desktop-e2e-20261029155427965-p14336-a7c62b11fcf0d620` Adopted (2 items); Delete Orientation `desktop-e2e-20261029155824788-p30195-a467f57c681204b6`(1/1). The Chinese-English, Deep-Sink theme, 760x640 are interactive with keyboards, and four unvalid reminder screenshots have been viewed on an individual basis.
- Failed evidence retention: old code is read-only bin diagnostic `desktop-e2e-20261029091906812-p69079-6b1ba6d3c387317a` Proves that saving the old owner value after false will revive the portal. First round of new candidates `desktop-e2e-20261029155004204-p96287-746b42e38f9cb5ff` Interrupting the comparison of settings due to visual switching to write language/window settings; The separation of visual steps is followed by a rigorous re-testing of the entire document. The joint delete failed from the obsolete usage tag assumption, amending the candidate to the 03 specification without changing the product. The last two directs back to reuse the same time App/CLI Build, fix before and after the product logic remains unchanged.
- Uncertified: Windows/Linux (a) Differences in original access and authority/occupancy, implementation of other structures and full chain of real five-tool resources; These are dealt with by the corresponding scope of 12/13. This note has not been published, nor has it been corrected, nor has it been issued, nor has it been issued, nor has it been issued, nor has it been issued, nor has it been issued. E2E.

- 2026-10-30 review amendment`2f93d5836ff`): Project Catalog tests remove App commands, state projection, setting durability and host resource selection assert that only the production/publication of actually used resources is kept under the schema doorbar (7 passed). The number of historical tests above the promissory notes and the operating records are maintained as they are; These deleted assertions are no longer counted as being covered by the current project. Switches, preservation failures and retrying of entrances are still available `conversation-session-preinstalled-tools-agent-switch` Candidatures for evidence; The empty catalog and the platform's missing resources are still validated by the existing pending candidate. This desktop does not run again E2E, no positive candidate.
