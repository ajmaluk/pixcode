# E2E Failed to upload using the local product and reporting platform

## Objective

Desktop E2E After running, the whole thing will be run `summary.json` and `summary.md` Upload to PixCode E2E Reporting platform; The failed case video of the window is sent back to each case after the report has been created successfully. GitLab CI continues to save binary artifact, reporting platform maintains structured aggregations and downloadable videos as needed.

This function is enabled `PIXCODE_E2E_FAILURE_ARTIFACTS=1` A case log and video collection with a visual opening failure; Default `pnpm test:e2e` Do not generate case-by-case videos or logs, avoiding daily return to increase disks and CPU Cost. GitLab in the warehouse for uploading reports. macOS, Windows job must be in job `variables` MediumSpecific Sets the value as `"1"`, cannot rely on external variables at the project level.

## Production contract

Each failed attempt to write:

```text
packages/desktop/.e2e-artifacts/<run-id>/
  summary.json
  summary.md
  runtime-logs/<worker-id>/{desktop,agent}/...
  failures/<worker-id>/<case-id>/attempt-<retry-index>/
    case.json
    logs/index.json
    logs/<runtime-log-relative-path>
    video.webm
```

- `worker-id` Yes, Webdrivelio. `cid`;`case-id` Yes. `fullTitle` Stable Hash; `retry-index` Retain every retest to avoid local product cover.
- `case.json` Records the full title of the failed case and the video relative path. Uploader read-only `version: 1` and `result.passed: false` I'm sorry, I'm sorry.
- Log in `beforeTest` Byte of every runtime log file, failed `afterTest` Only copy new bytes. Every worker's desktop/agent Log directory is isolated, so no other logs from workker are mixed into the current case.
- Video with Electron `webContents.capturePage()`, only call ffmpeg encoding if it fails. The default of the failed product collection is to collect 2 seconds before the case test body begins and 2 seconds after failure; Fill the entire timeline with real wall clock time. Default 4 FPS, it's possible `PIXCODE_E2E_FAILURE_VIDEO_FRAME_INTERVAL_MS`,`PIXCODE_E2E_FAILURE_VIDEO_PRE_ROLL_MS` and `PIXCODE_E2E_FAILURE_VIDEO_TAIL_MS` Adjustments.
- Diagnosis links must have a boundary: a single frame capture default can wait up to 5 seconds, a ffmpeg default must wait up to 30 seconds, a video `stop()` Default total budget 45 seconds, whole `afterTest` The default total budget of the failed product collection is 60 seconds. Could be passed separately. `PIXCODE_E2E_FAILURE_VIDEO_CAPTURE_TIMEOUT_MS`,`PIXCODE_E2E_FAILURE_VIDEO_ENCODE_TIMEOUT_MS`,`PIXCODE_E2E_FAILURE_VIDEO_STOP_TIMEOUT_MS` and `PIXCODE_E2E_FAILURE_ARTIFACT_COLLECTION_TIMEOUT_MS` Adjustments. Timeout only writes test results or `case.json` It's... `collectionErrors`, not covering original test results or blocking follow-up `after`,`afterSession` Generates with summary.

Because app crashes or WDIO Hook may not be executed when a worker is killed. Video and case log is best-effort;`summary.json` and `summary.md` Still the main report for the whole operation.

## Report Platform Upload

`scripts/ci/push-e2e-report-to-feedback.mjs` Strictly follow the report API Two steps to upload:

1. `POST /v1/agent/e2e-reports`Here. `multipart/form-data` Upload `summary.json` and `summary.md`, and read the returned `report_id`.
2. Read Individually `failures/**/case.json`. If the list points to readable `video.webm`, Call `POST /v1/agent/e2e-reports/{report_id}/video` Form `title` Using the full title of the failed case, `video` Use the corresponding file. Adding different headings; Re-transmitting the same title is replaced by service-end atoms.

Table fields for step 1: `client`,`platform`,`uploaded_by`,`summary_json`,`summary_markdown` It will be filled;`version`,`branch`,`commit_sha`,`run_type` Optional, not passed on when there is no value. `run_type` , see the following section.

Report uploading key type by `summary.json` Medium `runId`,`client=desktop` and `platform` Composition. Network error or service provider encountered `5xx` Safe re-testing; Client error, error in assurance and error in file size will not be blindly retried.

CI needs to set up Masked varable:

```text
PIXCODE_FEEDBACK_NOTIFICATION_TOKEN
```

Optional variables:

```text
PIXCODE_FEEDBACK_BASE_URL=http://intranet.example.invalid:8080
```

## Run Type

`run_type` Distinguishing the type of entry that is to be used for a single run, with the multidimensional tables using the same value as the reporting platform.

| Value                 | Access.                                                                |
| --------------------- | ---------------------------------------------------------------------- |
| `full-windows`        | Windows full volume (subpageline aggregate job); Windows-based scripts |
| `full-macos`          | macOS Full                                                             |
| `incremental-windows` | Windows MR increment                                                   |
| `incremental-macos`   | macOS MR increment                                                     |

```text
job variable PIXCODE_E2E_RUN_SCOPE=full|incremental
  └─▶ WDIO reporter prepare() write manifest.json { runScope } ← unique data source
        └─(Windows full version) merge-e2e-shard-results uses the manifest of the first shard
              └─▶ When uploading: runScope + summary.environment.platform (win32→windows, darwin→macos)
                    ├─▶ Reporting platform form run_type
                    └─▶ Multidimensional table run_type
```

- Accept only `full` and `incremental`. Do not write when variable is missing or values are invalid `runScope`; The platform is not a combination of win32 / darwin. Neither of these reports is reported. `run_type`(The multi-dimensional table is empty and the reporting platform is not transmitted), for example, by local manual operation.
- Unread environment variables for upload: Windows aggregate job runs on another Linux runner, without a fraction of the job variable, read only from the article.
- `run_type` is the type of entry, not the actual number of specs. Manual Full Volume Job Overrides in Web page `PIXCODE_E2E_SPEC` The time is still. `full-*`; The actual specs see the actual best `configuredSpecs`.

## Report Address Back

Report successfully created (before video upload), uploader writes the report in an artifact directory `report-upload.json`:

```json
{ "reportId": "<report_id>", "reportUrl": "<report platform page address>" }
```

- Page address from the reporting platform ' s report page base and query parameters `e2e_report=<report_id>` Composition. Base address default in upload script, available `PIXCODE_FEEDBACK_REPORT_PAGE_URL` Overwrite.
- Write before uploading the video: The report exists and the link remains valid when the video upload failed or the upload process was terminated over time.
- Reader: The multi-dimensional table `report_url`(See [E2E Metrics Bitable Dashboard](../monitoring/e2e-metrics-bitable-dashboard.md)); MR incremental case failed comment (see [Mark Draft and comment after the failure is clear](conversation-session-automatic-e2e-ci.md#clear failure after mark-draft-and comment)).
- No such file (upload failed, skipped or lost) dry-run) When the reader does not write a link, it does not miss.

## Upload Order

Uploading reports at each entrance and writing multi-dimensional tables because the multi-dimensional forms are readable `report-upload.json`. Both steps are diagnostic links, and none of the failures prevents another.

Windows Full Score job is not uploaded inside the job: a summary of sub-water lines Job only uploads a report after combining 10 fractions of summary with a failed video (see [Windows Full Access](conversation-session-automatic-e2e-ci.md#windows-full-quantity-entry-pipeline-with-result-summary)). The rest Gitlab job in the main `script` \_Other Organizer E2E Quit the code and upload the reporting platform and Bitable in turn; `after_script` Only clean-up without affecting the job state is allowed. No token, network error, platform set `4xx/5xx` or uploading timeout is only recorded as warning, and the uploading of the report cannot change the CI job status. In the upload phase, it was discovered that the summary was missing and that no new upload failure code had been introduced. The validity of the summary is still determined by the pre-summary verification link. If E2E It failed itself, still tried to upload the report, and eventually only returned. E2E The exit code with the summary check-up link. The report token will never be written in a warehouse, antefact or a log.

Local execution of the same script can verify the upload of the report; No local GitLab environment does not affect reports or video uploads, but GitLab artifact URL Not applicable.

Windows Permanent Entrance `scripts/ci/run-e2e-bitable-loop.ps1` It will be enabled for each test round `PIXCODE_E2E_FAILURE_ARTIFACTS=1` & Setup `PIXCODE_E2E_RUN_SCOPE=full`, first call the report uploader and then upload the Bitable summary indicator. Before startup, the Bitable certificate must be configured and `PIXCODE_FEEDBACK_NOTIFICATION_TOKEN`; Neither Bitable nor any upload failure on the reporting platform will prevent another uploader from performing. Available `-UploadTimeoutSeconds` Control Bitable upload process ceiling, use `-FeedbackUploadTimeoutSeconds` Controls the upper limit of the upload process of the report, including video.

## Parallel borders

Collect directory by `worker-id + case-id + retry-index` Segregation. Uploading only WDIO End of all worker, `summary.json` Run after writing; So all the failure videos of the worker will be attached to the same `report_id`, the same report will not be amended.

Mocha case running in the same worker, byte offset is definitive. If a future worker introduces a simultaneous case, it must include a cross-main, host, angent `caseId` Structured log context does not allow the use of infset attributions to be continued.

## De-sensitization and retention

Reporting platform receiving original `summary.json` and `summary.md`, the error is consistent with the existing reservation policy. New Runtime log source must filter Authorization, Cookie, API Key and access token. Video does not enter the report ZIP, only by short downloading of the address.
