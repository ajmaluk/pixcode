# Todo 127 Implementation, Verification and Review

## The boundary

2026-09-11 Goal authorization is achieved. It does not migrate new data, does not restore deletedfields, and does not modify other client/configs.

```text
App / Server Environment       Standalone Prompt / TUI
Both ApiClient                 Both fetch
             \                /
       provider-node Shared URL download
       Controlled → HTTPS CDN → validation → Active
                         │
                   Config Changes
                         │
             AccountProviderService
       Built-in / The credential shared serial expired result discarded
                         │
                The same version Registry release

Environment Check every minute
  ├─ Download: Both lease + TTL + Failure to withdraw
  └─ Rebuilding only when it is not aligned AccountDownload results are not blocked
Managed WorkerThe only thing that I can do is to consume files and Host AccountNo download cycle
```

- Two-phase total budget 20 seconds is correct; real byte limit 10,000,000; HTTPS CDN, URL user info is prohibited, no redirection, no account head/cookie. The failure is only reporting the phase, schema path/errorcategory, no output URL query, or key.
- success intervals of one hour; failure 1 / 2 / 4 minutes up to one hour; 30 second lease; obvious refresh bypassing TTL without bypassing lease. Check regularly for debug, update info; cancel does not count network failures.
- CLI Entry only materializes with packeted resources and passes paths; new bundled environmentpaths are only used for long lifecycle Standalone. Managed and created downloader even if inherited environmentfield.
- Account source is built from current Config, credential and Built-in with a refreshqueue; old asyncresult is unreleased. The first time a currency read merges, the second reader is not mistakenly triggered by the new fact, causing the failure to close.
- Account Rebuild Failure keeps the old Registry intact; one minute check only when versions are not aligned, rebuild, do not log in, request Key or force a CDN overload.
- Keep the Registry version protected, execute the original Personal/Selection. The Active write is delayed when the recovery is done, and the file lock closure is still async.

## Verify the correspondence

| The following entry | Evidence                                                                                                                                                                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR117-01/02/03      | `pixcode-builtin-download.test.ts`: new URL, missing field, HTTP/JSON/schema/rule/CEL, 10 MB on both sides, two-phase combination 20 seconds, canceled; Services test using real NodeApiClient assembly, with no authentication spread                                      |
| BR117-03            | `pixcode-builtin-http.test.ts`: Real HTTP goes backwards but doesn't end, about 20 seconds canceled socket, next requestsuccess; CDN test transmission is mapped to the native, not representing real CDN TLS detection                                                     |
| BR117-04/05         | Release 16 items + lifecycle 2 items: lease/force/version/endpoint/withdrawal, minute scheduling, 1 hourly TTL, 1 / 2 / 4 / 8 / 16 / 32 / 60 minutes withdrawal; keep the old owner mechanism not covering the control file                                                 |
| BR117-06            | Bootstrap 12 Item: new long lifecycletwo-phasedownload→Active→Registry; credential unchanged/no account still in progress, Managed undownloaded; both true credential changes, failures, first readfailurecontinue                                                          |
| BR117-06/07         | AccountService 9, expired Built-in query unreleased; `providerBuiltinRecovery.test.ts` uses true Config/Account/Registry, failure to keep the old version, and only restore Account within the next minute in TTL                                                           |
| BR117-08            | `pixcode-builtin-consumption.test.ts`: new Registry model update, previously unchanged configuration, Personal by-byte, personal coverage and selection preservation; the entire batch of executableveries that actually created the Core Model still need to be finalized. |
| BR117-09            | `pixcode-builtin-process.test.ts` Two real subprocesses observe atomic file replacements, all output Built-in and Account-compatible; Linux and Pro macOS are both passed, and Windows is not measured.                                                                     |
| BR117-10            | Pro Full Electron BR 117 - N 02 By:settingsrefresh→ official HTTPS download→Registry→new Model wire; mobile shared-host/SSH joint acceptance remains untested, with no modification to the continuous/replayable protocol                                                   |
| BR117-11            | The final revision of the second round of Todo 113 was approved by the 22 file, SHA 256 saw the final review of the entire batch; copies of the previous revision 21 are historical proofs and are not representative of the online release. 14                             |

The following is a list of the most common types of root type checks: The first batch of 479 passed through/2 failure: one is Todo 128, the new local parameter mistakenly used the deleted name `providerRevision`, which has been changed to true semantics `registryRevision` (non-changing behavior); the other is the delete temporary directory when the test is not finished when the lease is unfinished and is changed to wait for refresh to be completed. The two corresponding file sequences 55 items are approved. No loosening of border tests or adding a sleeping bag. 0 42 0 0

The following is the list of the most popular websites in the world. The real HTTP+ process test was 2; the CLI Entry 4 was passed. The full copy of `/tmp/provider127-release-FPDKMA/pixcode-builtin-21.json` is SHA 256 for `e9403074ad99eca33538d8c76cc6cce9bffeca8daa84f767c44a2c51151cad08`. `/tmp/provider127-{all-unit,review-fixes,standalone3,entry,integration,recovery,consumption,api-client,artifact,types2,cli-types,lint,arch}.log`

## The following is the list of the most popular websites in the world. 2026-09-12

- `pixcode-builtin-http/process/consumption.test.ts` is a three-file process that is passed in Pro Node 24.14. Real slowly canceled budget in 20 seconds, then retry; two real processes release the same version as Built-in/Account; Personal bytes and coverage; and have configuration objects maintained. The first is the log `/tmp/provider-20260912-pro-builtin-runtime.log`. The configuration object keeps the frozen proof of the Core Model that has been created, which is still covered by the entire set of SDK/Core cases. 0 64
- The actual Electron application is to obtain a versioned CDN URL from the isolated test HTTPS controls; only the new URLs that are returned to the controls are changed, clicksettings page refresh, capacity 500 K→ 700 K. The `top_p` of the actual connectionontestrequest before and after refresh is 0.17 / 0.37, respectively, the same model identity; Personal is unchanged by the byte, and the default recent selection cache is unchanged. It doesn't mock downloaders, registries, platforms or models, doesn't write Active, doesn't read daily accounts, doesn't release real CDNs. 117 02
- The case: `packages/desktop/test/e2e/settings/providers/provider-builtin-refresh.test.ts`. The native model responds to synthetic/fast-text, manifests two explicit requests, no declaration, no model request; the controls and CDN are responded to by MITM test agents, using configuration CA, without loosening product HTTPS validation.
- Settings page refresh does not become a business send-up wait, and this case is still aligned with the established Host update notification/Account path. It does not cover running models, and does not replace paid account rights or mobile phone/SSH acceptance.
- The first round was passed with the second round of supplemental persistent selectionassert; the second round of evidence was miswritten in the testworkspace of afterSession meeting cleanup, replacing the existing report directory with a network and wire retained, unchanged product. The final result is a complete review.

## Online pre-order and unfinished parts

The controls are in fact HTTP 200 with the CDN, but the new version of the shared downloader rejects revision 19: both templates access still contains `teamApiKeyManagementUrl`. This is the old release product of the deletefield that has been specified in this round, and is not restorecompatible. Keep local/LKG; the new version URL release is executed by a person with permission, without automatically uploading or changing the pointers online.

`PIXCODE_BUILTIN_RELEASE_TEST_FILE=/The absolute path/The final file.json pnpm exec vitest run packages/provider-node/test/pixcode-builtin-integrity.test.ts`, recordfile hash; uploaded after download hash. The final file acceptance cannot be made using current copies to replace subsequent changes to Todo 113, nor can the integrity assert be made using decoder instead.

This code, the entire chain of desktop refresh and the final filecheck have been completed; the phone/SSH, Windows and actual over-the-air verification restrictions remain with Goal, and 102 coverage is not transferred, nor is all over-the-air acceptance declared complete.
