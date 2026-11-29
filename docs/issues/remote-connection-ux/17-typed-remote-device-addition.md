# 17: Add by Type SSH／WSL／Docker

Status: done

**Parent:** [#15 — Project creation separated from remote connection management](15-project-device-selection-and-connection-management.md)

**What to build:** New connections in settings opened directly to press SSH, WSL, the Add window for Docker categories. The user chooses to find a candidate or fill it manually, click " Add and Connect ", and after the original authentication and installation process, the device is found in the settings.

**Blocked by:** [#16 — Independent connection completed in settings](16-settings-connection-completion.md). This note relies on its connection to complete the intent and set-up of a stand-alone closing, so that new forms are not brought to the selected directory after submission.

**Spec coverage:** Q2, Q4, Q5, Q8; RDUX15-04 # Set the entrances, RDUX15-05, and check RDUX15-10／18／21. RDUX15-23 24/25 Cover the classification forms, platform restrictions and setting entrance barriers.

## Acceptance criteria

- [x] Set New Connections to open the category addition window directly, default SSH; Do not first display a uniform list of cross-types containing saved devices and do not require the existing device to be selected again.
- [x] SSH Supports filling and manual filling from the configuration file Host; Existing authentication methods, documented input, advanced options, port verification and necessary error tips are maintained.
- [x] It's not like I'm going to be able to do anything about it. WSL Provision of distributions and existing manual portals; Docker provides container discovery and manual configuration. Comply with their respective capacity limits and do not confuse Docker's non-usable, non-operational packagings with failure to detect.
- [x] Select to find candidates only for configuration and not start connections; The main operation is specified as " Add and Connect ". Loading or failure was found to not block other sources and manual access that already had the capacity to allow.
- [x] When switching the type of connection or target, the old found response should not overwhelm the new selection; The evidence is only for the corresponding object and the password or private key password for the previous device cannot be brought to another target.
- [x] Reuse the same authentication, installation, upgrade and connection process after submission. (a) Maintaining the device and locating it successfully, without creating items or chatting; Failed to retain a modified form and error, without describing the authentication failure as the current certificate has been saved.
- [x] The configuration of the device that has not yet been identified is kept in the "uncompleted connection" set up; (a) The successful identification with the Source identity display device, which does not create duplicates of the same Source product; Do not add "saved only" mode.
- [x] Cancel, close and follow Esc #16 requests as protection, with access records and shared connections not being incorrectly deleted or disconnected; Returns the modified form to retry and no longer receives the navigation or form overwhelming of the old request.
- [x] Type switching, field labels, identification of candidates, errors and master action support keyboards, Chinese English, current underlying themes and narrow windows; Non-supported platforms do not show uncompleted entry points.
- [x] Complementing interactive tests before they are realized; Synchronize the set-up tests and helper relying on the old selection screen, changing only the entry of the promissory note that has been completed, recording the evidence and the unverified platform.

## Verification

- From the real set entrance. SSH, WSL, Docker ' s discovery and manual configuration to the connection complete, asserting that the state of the equipment, its positioning and the number of items remain the same; WSL Validation in supported Windows environments.
- UI Integrated Test Controls detected response sequences, found failures and authentication failures, validation of selections without dialling, visible submission for connection, old target results and new forms based on proof of non-pollution.
- Re-use real remote testing chain to verify authentication/installation waiting and failure to retest; Recording of the environment in which each type of environment is actually used, which is not available SSH By replacing WSL/Docker through.
- The promissory notes are subject to type checks, lint, structural door closures, impact symmetry and correspondence E2E and applicable platform, theme and narrow screen checks; New E2E Registered on the basis of an established candidate review process and do not claim access on their own.

## Scope and handoff

- Jump from the item and chat to the window and return the original draft by [#20](20-project-draft-settings-round-trip.md) and [#21](21-chat-settings-round-trip.md) Access; The promissory note completes the additional path that is set.
- A candidate for added equipment is distinguished by the meaning of the product to which the candidate is found. , and then click the menu under the [#18](18-direct-project-creation-and-device-selection.md) Responsible, the promissory note does not change the identity of the equipment or the project, nor does it add additional authentication capacity.

## Deferred verification

2026-10-12: Users explicitly request that the following environments not be validated first for this round, retain TODO; Don't remember as adopted.

- [ ] Windows Real WSL Discovery, manual addition and connection complete.
- [ ] The web/phone remote control portal returns to the real-to-end end of the Host capability gate.

## Completion evidence (2026-10-12)

- Setup New Direct Access Default SSH Classification forms; SSH config, WSL Releases and Docker find that only configurations are filled, and the visible "add and connect" dials. Maintain existing authentications, installations, process merges and removes attribution.
- Type Switch, SSH Target modification and clearance of old documents; The first discovery and the user's initiative to refresh the late Docker response were all ineffective after the end of the life cycle of the type.
- Authentication:`pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm lint`(0 errors, 208 with warnings, structure barriers, fixture check all pass. (a) Single measurement of the affected root 668 document / 6391 test passed; Final remote UI returns 28 file / 295 test passed.
- Real. macOS Desktop + Monochrome Linux SSH / Docker Environment Run `conversation-session-settings-connection-completion.test.ts` 2, adopted: SSH Config with hand-filling, authentication failed correction, different from SourceProfile, re-used online, Docker found and hand-filling, Esc canceled, set position and restore the original project. All add the number of items/ chats of the path to keep the original value.
- Final evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20261012103617954-p8589-11f164b179b46093` Includes 16 group table rectangles and screenshots, 8 group settings, `settings-completion-facts.json` and test reports; Covers the English, Chinese, Deep and Deep, 1440 / 480 px.
- The narrow screen early assertion reads 100 ms. `transition: all` The middle frame. The running record shows that the width of the 480 px view is moved from 672 px to 448 px (x=16), but the right = 447 / bottom = 789.375 and the stable layout is fully visible. The test will be changed to a limited animation. `finished` Once again, the layout of the product has not been modified or the product added is timed out.
- Old three-screen / Wallkthrough's set-up entrance asserted that it had moved to the semantic of the promissory note; Not re-run all its historical trails / backstage scenes, not history PASS. The new example is still pending and does not represent sustainable/ CI access.
