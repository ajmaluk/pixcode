# v3.17.2 ~ 85f44599309 Remote Changes E2E Validation records (2026-11-04)

## Scope and conclusions

- Scope:`v3.17.2..85f44599309` It's a long- and medium-range, mobile, remote control, data synchronization, server-cli with 36 submissions on set pages.
- Conclusions
  - This change is all valid on the real chain road: all examples of new or modified changes are adopted.
  - No return has been found to be introduced by this change. SSH All remote examples of p0, connection, reconnection, upgrade, installation and cell phones are already in place.
  - No business code is confirmed.
  - Failures detected during the run-off were test environments or case studies, and 5 items were repaired, see "test environment and case restoration".
  - MP-UI-06 Yes. v3.17.2 The same occasional failure on the baseline is not the current introduction, as the root causes are not confirmed, as shown in the "unresolved items".

## Environment

- Developer: macOS arm64, Docker 29.4(OrbStack).
- Path A: `node harness/remote/run-local-docker.mjs <spec...>`. Porter mirror `pixcode-remote-ssh:test`,`uname -m` Yes. `aarch64`. old-glibc Use as an example `pixcode-remote-ssh:glibc227`(ubuntu 18.04, glibc 2.27).
- Local UI with AUTH Use as an example `node scripts/run-windows-e2e-shards.mjs --spec <spec>`i.e. `pnpm test:e2e` The entrance.
- Work: `packages/desktop/.e2e-artifacts/<runId>/summary.json`.
- In evidence that the change is effective, the "failure before the change" part follows the reproduction of the submitted records runId, the current round only runs from the modified version. The exception is clean-up, which compares old and new packages.

## Entry into force of new changes

| Submit                                                                | scene                                                                   | Outcome (%)runId)                                                          |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `d05431d3fa7` `202c85eb886`                                           | R3-UPDATE-INFLIGHT-01/02/03/04                                          | 4/4 Passed (`local-docker-20261104155833-28af99`)                          |
| `93b8662c5a6` `9a623c32416` `3a05c2e31e4`                             | R3-UPDATE-CANCEL-01/02/03/04                                            | 4/4 Passed (`local-docker-20261104154835-5f2a60`)                          |
| `196b85d0fca` `34434f5e7df` `9f22d500daa` `fec20b2df2a` `f7e76d6f0f2` | RPN-18a/b, DRS-RR-11, RPN-19～24b                                       | 11/11 Adopted `local-docker-20261104154837-fcccf7`)                        |
| `e9ff0eda947`                                                         | Docker transfer                                                         | Pass`local-docker-20261104155948-129fb7`)                                  |
| `5ba3a06761c`                                                         | crash-loop Details, reasons why the Supervisor lock failed              | 2/2 Adopted (ibid.)                                                        |
| `1b79b2d9c6d`                                                         | SSH-P0-LIFE-04 Symlink Reconnect                                        | Adopted (ibid.)                                                            |
| `6661d0c6d8b` `c62185bb1c4`                                           | R3A-BLD-09 old-glibc-runtime(glibc 2.27 live machines)                  | Pass`local-docker-20261104161606-913bc0`)                                  |
| `0bab7b0298f`                                                         | Release cleanup, manual container probe (path B), see below             | Retain 2 after restoration and increase to 4 before rehabilitation         |
| `a47355f234b` `3ac993b1a6b`                                           | RDUX-13 / RDUX-13-02(includes) `::1` profile)                           | Pass`local-docker-20261104155834-d9d5a1`)                                  |
| `2f406c1978e`                                                         | MEM-DEVICE-01/02/03                                                     | 3/3 Adopted (ibid.)                                                        |
| `2f406c1978e`                                                         | Cellular Browser MEM-DEVICE-MOBILE local/remote 390/768px, Deep Subject | Pass`memory-settings-mobile.mjs`)                                          |
| `09a44a38e14` `76b5538e4d5` `aa8136c1cfa`                             | DSYNC-09-01～05                                                         | 5/5 Adopted`local-docker-20261104160910-361164`)                           |
| `7cd54617545`                                                         | AUTH-09                                                                 | Pass`desktop-e2e-20261104162730712-p89168-8767adab241ff745`)               |
| `d8ffd0558c8` `7e61900cab3`                                           | AUTH-09-R Offline. SSH Target, cell phone, step window 6)               | Pass`local-docker-20261104160911-648172`)                                  |
| `142faf84612` `754f846c4e9` `06850cdb772` `bdf273ccd19`               | MRO04 Remote Terminal (Deep Terminal)`PIXCODE_E2E_MRO04_REMOTE=1`)      | 2/2 Passed (`local-docker-20261104172748-c238d7`)                          |
| `b9ab416d23d`                                                         | status panel, v4 scroll, held queue                                     | Pass`desktop-e2e-20261104-160020-550`)                                     |
| `8237935aa07` `ab66f1db2a3` `351e5a523a2`                             | Sets page narrow screens, usage charts, vendor titles                   | US-AU-01～05, UP-00～02, MP-UI-01 Adopted (ibid.); 390px intercept normal. |
| `613750fb786`                                                         | `e2eConversationPreparation.test.ts`                                    | 8/8 Adoption                                                               |

### clean the probe (release)`0bab7b0298f`)

In the manual container by `dev` Run `pixcode update --from-archive`: ABC offline update, start daemon on C, update online to D, eventually reload D.

- After repair (3.17.1 packages): after each update `releases/` There's only a current and a previous. Reload the same releasing without cleaning. Online handoff after daemon is still `ready`.
- Before repair (3.16.3 packages): The same process, `releases/` Increase to four.

## Returns (existing functionality)

| spec                                                                                                    | Outcome (%)runId)                                                                                               |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| ssh-remote-p0, ssh-remote-connection-p0                                                                 | 2/2(`local-docker-20261104154633-0b391c`)                                                                       |
| ssh-remote-connection-management, banner-reconnect, ssh-disconnect-experience                           | 4/4(`local-docker-20261104162750-787898`)                                                                       |
| ssh-remote-cold-reconnect(SSH-P0-LIFE-01)                                                               | Pass`local-docker-20261104164223-0ab0ff`)                                                                       |
| ssh-remote-three-screen(RDUX-10)                                                                        | Pass`local-docker-20261104165019-00c9b6`)                                                                       |
| background-connection(RDUX15-19/20)                                                                     | Pass`local-docker-20261104170731-ca7dfe`)                                                                       |
| r3-server-update cancel(R3A-UPG-03/04)                                                                  | Pass`local-docker-20261104165016-742545`)                                                                       |
| r3-restart-remote-service(R3A-BLD-11)                                                                   | Pass`local-docker-20261104165017-8e20b9`)                                                                       |
| r3-reinstall-damaged-release(R3A-BLD-12), connection-log-contract                                       | Pass`local-docker-20261104162752-e107a4`)                                                                       |
| remote-install-progress(RDUX-16)                                                                        | Pass`local-docker-20261104165021-e094c5`)                                                                       |
| r3-settings-scopes(R3A-DEV-06)                                                                          | Pass`local-docker-20261104155834-d9d5a1`)                                                                       |
| data-sync scope-by-device, device-connect                                                               | 6/6(`local-docker-20261104161916-ec041b`,`local-docker-20261104160910-361164`)                                  |
| r3-mobile + r3-mobile-permission(Same running)                                                          | 3/3(`local-docker-20261104171310-6ad6ec`)                                                                       |
| AUTH-08 session events                                                                                  | 2/2, also repeated under high load 2 times passed (`desktop-e2e-20261104171031422-p5045-c7a00e65e70ae741` Wait. |
| Engineering tests r3LocalDockerRunner, remoteAssetHttpProxy, authGateFixture, sourceServerUpdateFixture | It's all through.                                                                                               |

## Test environment and case rehabilitation

Each case is first identified by failure and then modified. The amendment does not relax the assertion.

1. ** Test CDN Environment string to other spec** (`harness/remote/remote-wdio-env.mjs`)
   - Symptom: update-cancel and update-inflight This is the same run. INFLIGHT-01 "Resource download failed" in the initials, 02-04 chain failed.
   - Reason: Test CDN Environment variable works on the whole wdio.
   - Modification: Test CDN Runner directly makes a mistake when using example to blend in with other specs. Re-entry tests are completed and confirmed before they are modified. Run alone INFLIGHT 4/4 adopted.
2. ** Combine runner common model back-to-back folder**`harness/remote/local-docker.mjs`)
   - Symptom: R3A-UPG-03/04 and R3A-BLD-11 The newspaper "The launch did not reach the projecter". There are other running fixtures in the capture package records. `ssh-cold-reconnect-*`,`r3-restart-remote-service-*`).
   - Reason: wdio defaults `upstream-runtime.json`,`upstream-provider.json` Writes fixed `.e2e-network-capture`, running sideways will cover each other.
   - Modify: Press runId Settings `PIXCODE_E2E_NETWORK_CAPTURE_DIR`. The re-entry test (red and later green) is supplemented with two examples of re-run, both of which are passed.
3. ** Two phone fixes match one another**`conversation-session-r3-mobile.json`)
   - Reason: r3-mobile A wide match `E2E_R3_MOBILE_` It'll hit you too. `E2E_R3_MOBILE_PERMISSION_*` Request, same running time R3A-MOB-01 and R3A-MOB-04 Both failed.
   - Modification: In title/main Excludes the profile tags from the two wide matches. The change is followed by two specs that run 3/3 at the same time.
4. **RDUX-16 Name of container not recognized for in-house runner**`conversation-session-remote-install-progress.test.ts`)
   - Reason: The name of the container is missing. `pixcode-local-remote-` In the first line, for example, the assertion fails.
   - Modify: Add this prefix. Adopted mutatis mutandis.
5. **RDUX15 Three instabilities**`conversation-session-background-connection.test.ts`,`wdio.conf.ts`)
   - Reason one: After the "New Task" of the point line, the mouse click triggers the project to suspend the card, and the card covers the project selector, resulting in the click being stopped.
   - Reason II: The machine. `docker ps` More than the default 5 seconds before returning, the container entry could not be found.
   - Reason three: Mocha outer layer is fixed at 120 seconds, covering the 20-minute budget declared in the case, and is cut off at Docker section when load is high.
   - Changes: Move the mouse after clicking and wait for the card to close; Waiting for container entries to appear; The outer layer is set to 20 minutes. Adopted mutatis mutandis.

Documents: `harness/remote/README.md` Identify the test. CDN The case must run alone.

The other two types of failures are caused by the current round, without changing the code:

- Direct Call `wdio` There's no quarantine. HOME, AUTH-08 Failure. Run on the official entrance.
- Two phone specs competed with 5173 port when running.

## Outstanding items

### MP-UI-06(settings-ui-polish) Occasional failure: original baseline problem, root cause not confirmed

- Symptoms: The same example fails on four different claims. The common denominator is to read the model edit window as soon as it is clicked or opened, and to read the old state:
  - Following the recommended switch click, Mapping is not empty (line 1110).
  - Close follow and save and reopen. Switch still. `true` 1104 lines.
  - The visual button click is not presmed.
  - Opens a post-debate slot editor that is not visible (line 784).
- Frequency: HEAD Low load 1/3; v3.17.2 Baseline 1/5 (%)runId `desktop-e2e-20261104173103390-p7730-f384bd2659eed5dc`).
- Relationship to the present scope: this scope is correct `model-provider-section/` It's just changed. `ProviderFamilyHeader` It's... `h-8 → min-h-8` And the baseline would fail, so it was not introduced.
- Excluded: Host Side `savePersonalModelDraft` / `resolveModelConfig` The sequence and time-consuming is consistent with the two running failures. External View Refresh does not reset the edit draft (`editingModel` When you open it, you hold it.
- The remaining explanation is that the two cannot be distinguished:
  - Use example to read state before rendering is finished (use question).
  - `useProviderModelDraft.change` Based on the previous frame. `draft` and `currentModel` Calculator, walk. `config.resolution` Re- projecting after arrival, covering changes just made by the user (product problem).
- Next check: in `useProviderModelDraft` It's... `change` Rendering layer logs with the Resolution Application, or E2E Blocked. `resolveModelConfig` , the time series for definitive construction of a " click earlier than resolution ".
- Current processing: The example has not been modified. This round, which was held in line 1110, was withdrawn because it could not be proved to be a case in point.

### AUTH-08 One failure at the top of the deal.

- Symptoms: Failed once when 5 Electrons were co-dispatched and loaded about 17. It's not in the log. `manual-stop`, indicates that the request for cessation did not reach Main.
- Then run one separately, one under load 22 and one under load 13, all 2/2 passed.
- This range is right. AUTH-08 The package is re-compatible: takes the original value when no new parameters are passed.
- An occasional failure was found to be a load, with no evidence pointing to the business code.

## Uncovered

- Real cross-line network, Windows / Linux developers, WSL transport, VPN, on line play with the account number.
- x64 Far End. This machine only has arm64 containers.
- `--systemd` The slot. E-SVC Examples, and R3_SERVER_UPDATE_CASE=force, uninstall.
- Cancel downloads during initials (%2)`5e55be9ab95`) Only evidence of a quarantine probe at the time of submission, not this round. E2E.
