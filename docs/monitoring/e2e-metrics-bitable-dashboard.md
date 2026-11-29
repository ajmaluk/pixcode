# E2E Metrics Bitable Dashboard

## Background

`scripts/ci/push-e2e-metrics-to-bitable.mjs` Will E2E `summary.json` Writing flybook multi-dimensional tables `E2E Test Metrics` It's... `e2e_runs` Table. One line at a time. There are four types of entrances (see [Four-class entrances.](../testing/conversation-session-automatic-e2e-ci.md#four types of entrances)), with `run_type` Distinction.

## Field engagement

Uploading fields written by scripts:

| Fields                                                                                          | Type      | Source / Description                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run_id`                                                                                        | Text      | `summary.runId`                                                                                                                                                                                           |
| `run_type`                                                                                      | Single    | `full-windows` / `full-macos` / `incremental-windows` / `incremental-macos`; See the rules. [Run Type](../testing/e2e-failure-artifact-report-upload.md#run-type). Can't make sure it's empty             |
| `started_at` / `completed_at`                                                                   | Date      | Summary Time                                                                                                                                                                                              |
| `duration_s`                                                                                    | Numbers   | Wall clock time-consuming                                                                                                                                                                                 |
| `platform`                                                                                      | Text      | `summary.environment.platform`                                                                                                                                                                            |
| `windows_version`                                                                               | Text      | See below                                                                                                                                                                                                 |
| `exit_code`                                                                                     | Numbers   | `summary.exitCode`                                                                                                                                                                                        |
| `total` / `passed` / `failed`                                                                   | Numbers   | Resaults recalculated, Skipped case does not count to failure                                                                                                                                             |
| `pass_rate` / `first_time_pass_rate` / `flaky_count`                                            | Numbers   | `summary.stability`                                                                                                                                                                                       |
| `duration_p50_s` / `duration_p95_s` / `queue_time_s`                                            | Numbers   | `summary.timing`                                                                                                                                                                                          |
| `failure_assertion` / `failure_timeout` / `failure_crash` / `failure_infra` / `failure_unknown` | Numbers   | Failed to reclassify before upload                                                                                                                                                                        |
| `pipeline_id` / `job_id` / `branch` / `commit_sha`                                              | Text      | I don't know. `ci`                                                                                                                                                                                        |
| `mr_url`                                                                                        | Hyperlink | `<CI_PROJECT_URL>/-/merge_requests/<iid>`, Show text `!<iid>`; Not MR Pipeline                                                                                                                            |
| `report_url`                                                                                    | Hyperlink | Reporting Platform page, from `report-upload.json`(See [Report Address Back](../testing/e2e-failure-artifact-report-upload.md#report-address-back)), display text `E2E Report`; There's no time to write. |
| `slowest_cases`                                                                                 | Text      | Slowest 5 case                                                                                                                                                                                            |
| `failed_cases`                                                                                  | Text      | Failed all case, one item per line, error intercept to 200 characters                                                                                                                                     |

`failed_cases` No limit on the number of bars, only the total length. The entire record is rejected when the flying book cell exceeds approximately 100,000 characters (in thousands of characters)`1254130 TooLargeCell`;2026-11-17 The measured 99,609 characters can be written, 100,000 characters rejected, Chinese and ASCII The same number by character). Uploading script limits the total length to 90,000 characters, with only cut-off of the entry boundary, with the last line " Also N failed case not listed, see reporting platform ".

Hyperlink Fields `text` Field `url` Styles) write through a bitable v1 interface `{ "link": "<url>", "text": "<Show text>" }`; Do not pass the field when writing empty.

2026-11 Deleted fields: `arch`,`node_version`,`electron_version`,`flaky_rate`,`infra_failure_rate`,`infra_failure_count`(with `failure_infra` It's the same value. `mr_iid`(by) `mr_url` I'm sorry, I'm sorry. `started_day_time`(by) `started_at` (c) Alternative. The 11 empty columns of the author's statistics script that were wrongly built in this table have also been deleted, and the author's statistics are only written `E2E Author statistics` Table.

The panel relies on a Base formula field, the field value is calculated from the historical record instantaneously and does not need to be added to the script:

- `started_day`: `TEXT([started_at], "YYYY-MM-DD")`

Reason: Look at the panel component. `group_by` No day group options. Use `started_at` Grouping is one point at a time. The " Daily average/ Day summary " trend in the overview can only be grouped by this formula field.

Windows Full E2E Ten fractions of the sub-water line are combined into a single line of records, written by the sub-waterline aggregate job (see [Windows Full Access](../testing/conversation-session-automatic-e2e-ci.md#windows-full-quantity-pipeline-and-result-summary));`job_id` Points to a summary job, and the count to ratio is recalculated on a consolidated case.

Windows Run Record Extra Writing `windows_version`. The name of the product is on the running machine. E2E Reporter, use Node `os.version()` Writing `manifest.json` It's... `os.description`(if `Windows 11 Pro`,`Windows Server 2022 Datacenter`), keep real product information such as Server / Home / Pro / Enterprise / Education; Do not change with the system locale `Windows 11 Professional version`). Uploading scripts gives priority to this value, so the product name can also be uploaded in Linux summary job; Read with platform owner only when the old field is not available `Win32_OperatingSystem.Caption`. Client-based inter-generational intra-nucleotide bild amendments (22000 is Windows 11) and not only nucleum bild extrapolation of Edition; When product descriptions are not available, only original Windows build is recorded, without repair `Pro` Edition.

2026-11 from Caption to `os.version()`: The historical lines on the Chinese system are: `Windows 11 Professional version` These localized values, the new line is `Windows 11 Pro`, separate the field by grouping. Windows Full Mergers Lines are sorted and reordered by separate fractions, connected with "spaces / spaces" (e. g. `Windows 10 Pro / Windows 11 Pro` This means that a number of machines were used for this operation.

## Historical data backfill

2026-11 Fill in the existing records when adding new fields:

- `mr_url`\_Other Organiser `mr_iid` Spell it with the project address.
- `run_type`: Press `job_id` Reads the job name extrapolated from GitLab and checks the pageline to which the job belongs and the record `pipeline_id` Unanimously.`test:e2e:conversation-session:auto*`(includes deleted tape) `macos` The job of the tag, the old Windows segment job and aggregate job) is: `full-*`,`test:e2e:mr-changed:*` Yes. `incremental-*`, Platforms taken `platform`. Job that does not belong to these entrances remains empty: temporary job on branch 2026-08-28 MR!2416 `cua_macos_p0_electron` Writes 10 rows, not in the main line.
- 2026-11-18 Deletes the old column and adds 12 records that are not written by the old code in the rebase branch to the same rule. After deleting, the MR branch that has not rebase to the new status still uses the old script and writing the deleted column will be rejected as a whole (without prejudice to the result of the job, the records are lost); Restore after rebase.

## Look at the layers.

Maintain three panels in the current Base to press `run_type` Filter, no more press `platform` Filter:

- `E2E Test quality dashboard`: General viewer, filter `run_type` Yes. `full-windows` or `full-macos`. Trends component by `started_day` Aggregation; Through the rate, time-consuming category of indicators `AVERAGE`, failed several indicators taken `SUM`.
- `E2E Test quality dashboard - macOS`: macOS Special panel, filtering `run_type = full-macos`.
- `E2E Test quality dashboard - Windows`: Windows special viewer, filter `run_type = full-windows`.

The board only counts the full run. The incremental run is only an MR modified spec, which passes at an incomparable rate of time and full volume, does not enter any viewer, and does not build a single board.

General viewer not reserved macOS / Windows separate data or platform comparison; Platform data are placed only on stand-alone platform panels.

Each stand-alone panel contains:

- Overview card: Run times, average pass rate, number of failures, Assertion failure, Timeout failure, Crash failure, Infra failure.
- Trends: pass rate trends, Case time-consuming P50/P95 And, Suite, the total time-consuming, the number of failures.

Press the standalone platform viewer `started_at` Displays the time point for each run.

## Maintenance attention.

- When adding a new platform or type of operation, give priority to copying the component structure of the existing standalone platform viewer and replacing it only `run_type` Filter value.
- If the Base or Table is recreated, the above formula field needs to be restored before the panel component is created.
- The dashboard block interface is frequently controlled, and bulk modification components should be carried out in a series and with a short interval between requests.
- Time-out of 30 seconds for Bitable token and for record-keeping requests; The request failed or the request must return to the non-zero exit code, leaving it to the caller to decide whether to block the current CI.
- The field name written in the upload script must exist in the table, otherwise the entire record is rejected. Create columns and merge codes when new fields are added; When you remove a field, merge the code that you do not write to before deleting it.
