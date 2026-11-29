# Desktop Formal Manual E2E CI

## Background

A CI entry test has completed the desktopend for V4 formal appointment E2E, for positioning MR/web The return of the desktop end on the pageline. Press the entrance. [Business scene catalogue](e2e-business-scenarios.md) Recursive collection of official case and visible inclusion of manual cross-domain official sec. Share the exclusion rule is guaranteed to be of any depth. `manual-review/pending` Do not enter the official assembly.

Current status: Full manual selection, incremental running with MR. All the entrances. `allow_failure=true` No blocking. `build-app` / `build` Follow-up process. Job name retention history conversation-session Named, but the coverage already contains the official subset of the desktop that has been accessed.

## Four-class entrances.

desktop formal E2E There are only four types of Gitlab entrances. One result for each type of one operation: multi-dimensional table 1 row, reporting platform 1 report. Results used `run_type` Distinction of type (see [Run Type](e2e-failure-artifact-report-upload.md#run-type)).

| `run_type`            | job                                          | Trigger                                       | Implementation                     | Who's reporting it?  |
| --------------------- | -------------------------------------------- | --------------------------------------------- | ---------------------------------- | -------------------- |
| `full-windows`        | `test:e2e:conversation-session:auto:windows` | Manual (trigger job)                          | Zipeline 10 Specs                  | Sub Pipeline Summary |
| `full-macos`          | `test:e2e:conversation-session:auto:mac`     | Manual                                        | I don't know. `mac-e2e` runner     | Job himself          |
| `incremental-windows` | `test:e2e:mr-changed:windows`                | M. R. automatically when changing form scheme | I don't know. `windows-e2e` runner | Job himself          |
| `incremental-macos`   | `test:e2e:mr-changed:mac`                    | M. R. automatically when changing form scheme | I don't know. `mac-e2e` runner     | Job himself          |

```text
MR pipeline ──rules:changes hits formal spec──┬─▶ mr-changed:windows ─▶ Report 1 copy ─▶ Draft + comment when clear failure
                                              └─▶ mr-changed:mac ─▶ Submit 1 copy ─▶ Draft + comment when clear failure
MR / Web / API pipeline ──Manual──┬─▶ auto:windows ─▶ Sub pipeline 10 fragments ──needs──▶ summary ─▶ Report 1 copy
                                └─▶ auto:mac ─────────────────────────────────────────────▶ Submit 1 copy
```

- Source: Job `PIXCODE_E2E_RUN_SCOPE`(`full` / `incremental`) The scope of the declaration, the platform comes from the operating machine. The sharing template is not declared, and is declared by the successors themselves, avoiding inheriting the wrong value.
- macOS ........................................................ `.test:e2e:mac:runner`(`.gitlab/ci/20-test.yml`). The whole and the incremental, it's only used. `mac-e2e` tag; No more generics. `macos` Tag's E2E Job, avoid and build and publish job grabs.
- Windows-based scripts `scripts/ci/run-e2e-bitable-loop.ps1` Not the GitLab entrance. Run the whole assembly. Press. `full-windows` Report.
- Runner does not change the result when job lines in GitLab. The same MR pushing for new submissions, old pipeline `interruptible` The job will be cancelled.

## Formally, manually.

`PIXCODE_E2E_SPEC` Current use of official directories:

```bash
./test/e2e/conversation-session/**/*.test.ts,
./test/e2e/plugins/**/*.test.ts,
./test/e2e/workspace/files/workspace-file-tree-refresh.test.ts,
./test/e2e/feedback/logs/export-logs-jsonl-redaction.test.ts,
./test/e2e/settings/general/settings-ui-polish.test.ts
```

Sets 9 local examples of the UI official entrance by precise path; UP-00 Only in Windows. Set partition to do not show local examples of "Editing" conversation-session Glob. Two local specs in? SSH I'm not sure if I'm going to be able to do this. Remote model configuration portals and RDUX-05 Real. SSH The operation is entered into the remote queue by a stand-alone file and continues to require the segregation of targets.

macOS The entrance still leaves the Glob. WDIO. Each worker completes the budget of the outer layer with the actual file before the Mocha initialization: local terminal/unread For 15 minutes, the normal usage is still 120 seconds; More visible configuration and additional time for manual review. The budget is limited to a full example and does not expand the internal one-step waiting list.

conversation-session Glob Dynamic Mechanical Collections senario formal spec, no fixed quantities as door-barrel. Each spec must pass first: ban old aggregate helper, case mandatory, case-local I don't know what you're talking about, provider fixure, and what you're asking for. Plugins glob collects examples of transferred plugin fields; `workspace-file-tree-refresh.test.ts` is the official cross-domain use of a file tree field that has been corrected: do not trigger the provider request, use real workspace file fixture to verify the refresh button and watcher to refresh links in real time. `feedback/logs/export-logs-jsonl-redaction.test.ts`(ELR-01) is the official use of export log de-sensitization: does not trigger provider requests, is quarantined HOME After the sample is placed, the help menu is authentically exported and the archive is checked on an article-by-article basis; It's only recorded separately by file path. `feedback/` Other examples in the directory do not follow the entry to the CI.

CI's `PIXCODE_E2E_EXCLUDE_SPEC=./test/e2e/**/manual-review/**/*.test.ts` Only the list of candidates is expressed, and no document-by-document quarantine is maintained. Formal can be collected by the location of the directory and by accompaniment agreement; Case remaining in scene `manual-review/pending`. MR Incremental selection and fractions are also excluded before generating a list of visible files.

## Trigger Rules

- GitLab merge request pageline when created macOS / Windows, full e2e job; Click manually when you need to locate. Windows entry is the trigger job, which runs the entire section in the subpage after a click (see the following section). Two incremental jobs (see "MR Change Spec Auto-entry") are automatically running when MR changes form spec.
- GitLab Web UI created manually with a pipeline that also shows manual e2e job and does not automatically consume runner.
- Follow-up `test` / `build-app` / `build` (b) Discontinuation of the phase of desktop formal e2e; Follow-up processes are not blocked without clicking, skipping or failure.
- `build:desktop:app` Just wait. `approve:merge-request` (b) Manual confirmation; macOS / Windows / Linux Platform Packing Job `build:desktop:app` The artifact.
- The target branch range follows the workflow rule: target branch only `main` or `staging` The MR creates the pipeline.

## Windows Full Access: sub pageline summary with results

Windows full volume group divided into 10 fractions. In the past, each sub-session produced a row of multi-dimensional tables, each uploaded a report on the platform, each issued a flying book card when it failed, and a full run produced 10 results. The results of the consolidation of 10 fractions are now aggregated by job, sent only once per class.

Why is the piece in the pipeline available manually? `allow_failure: true`). GitLab considers the unstartable manual job as successful, so `needs` These fractions of the job run before the fraction is executed. Part in pipeline followed by normal automatic job, summary of job `needs` Will really wait for the 10 fractions all over. Neither does it use "the last completed fraction to aggregate": `after_script` Run as it is, the fractions will not be aggregated at the same time, or will be aggregated once each.

```text
parent pipeline
  test:e2e:conversation-session:auto:windows (approve-mr, manual optional trigger, strategy: depend)
    │ Only forward PIXCODE_E2E_WINDOWS_PIPELINE=1 and Web/API pipeline variables
    ▼
Child pipeline (.gitlab/ci/20-test-windows-e2e-child.yml)
  test:e2e:conversation-session:auto:windows:shard 1/10 … 10/10 (auto, windows-e2e + e2e)
    │ Respectively WDIO → summary.json → ci-report-<jobId>.json (artifact); no push, no card issued
    │ needs all 10 (success, failure, and cancellation are all considered final)
    ▼
  test:e2e:conversation-session:auto:windows:summary (when: always, linux, allow_failure)
    1. GitLab API lists the jobs of the sub-pipeline; the fragment with the same name takes the one with the largest ID (the latest attempt after retrying);
       Any latest attempt that is not in the final state (success/failed/canceled/skipped) will report an error and exit without publishing any results.
    2. Only download small files: ci-report-<jobId>.json → read out runId → <runId>/summary.json, manifest.json
       And the case.json and video.webm of the failed case; do not download the entire artifact (180–385MB per fragment)
    3. Write the merge directory: summary.json, summary.md, manifest.json, shards.json, failures/shard-<i>/…
    4. Write 1 row in the multi-dimensional table → upload 1 copy to the reporting platform (including all failed videos) → issue 1 Feishu card when there is a failed sharding
```

- Share templates: Speculations and `test:e2e:mr-changed:windows` Both inherit. `.gitlab/ci/20-test-windows-e2e.yml` Medium `.test:e2e:windows:runner`. Split Settings `PIXCODE_E2E_RESULTS_PUBLISHED_BY_SUMMARY=1`, skips the multidimensional forms and reporting platform in the job and does not have a job-class flying book card; `mr-changed` Still single job, maintains the original job upload with `after_script` Card.

- Mobile browser ready: macOS Both press the warehouse with Windows `playwright-core` Version installs Chromium with ffmpeg. Windows uses a fixed cache in local application data with a runner account; macOS Default Use Original HOME Down `Library/Caches/pixcode-e2e-playwright`, allows the entry of other absolute cache directories, and rejects the relative path. WDIO Replacement testing HOME Passed after that. `PLAYWRIGHT_BROWSERS_PATH` Use the same cache. Only after starting the actual Chromium, reading the page title and writing the non-empty video will the verified executable path be handed over to WDIO. Preparation failed to maintain installation or pre-check logs, without the use of examples and failure to record reliance as a product assertion.
- macOS Empty cache authentication: 2026-11 executes the same CI installation and pre-check code in a new empty directory, Playwright 1.591 downloads Chromium 147.70.7727.15 and ffmpeg-1011, pre-screen video is 1,631 bytes. Then select the terminal in isolation with the original CI Glob, only exclude HOME Both examples were first passed and 0 were skipped, resulting in two non-empty videos; run `macos-recorder-cold-20261111101034484`. The evidence is on the machine. macOS Playback, does not mean the full Gitlab CI is running.
- Workflow for Subpipeline: reuse `00-workflow.yml`Just... `CI_PIPELINE_SOURCE=parent_pipeline` and `PIXCODE_E2E_WINDOWS_PIPELINE=1` Created from this time, `PIXCODE_ENV=test`. Trigger job closes default variable inheritance (with `build:preview` Same reason: Father Pipeline, top floor `$CI_PROJECT_DIR` Path variable cannot be fixed and forwarded. MR `CI_MERGE_REQUEST_*` The variable is passed from GitLab to the child Pipeline. `CI_PIPELINE_ID` It's a pipeline id.
- Segment status (the only data source is GitLab job status and fraction) ci-report: The fractions can enter the merge, when and only when ci-report It's working. `runId`(in letters only, numbers, `_`,`.`,`-`) and corresponding `summary.json` Readable. Job Status Not `success` No, I didn't. ci-report, ci-report The exit code is not 0, or the merger is not entered, and the fraction is recorded as a failure. No merged fractions (installation, construction failure, cancelled, missing reports) `runId` or lack of summary) does not contribute case and does not count in the card case count; It's in... `shards.json`,`summary.md` Separated from the card for reasons of missing reports and missing reports `runId` Still missing Summary.
- Merge `tests.results` (a) Collapse by serial number and maintain the original entry for each fraction; `tests` Count, `stability`,`timing`(P50/P95, the slowest case) and `failureBreakdown` Recalculates with a consolidated case, without averaging the fraction ratio. `startedAt` Take the earliest, `completedAt` Take it at the latest. `durationMs` is the difference between the two (wall clocks); `queueTimeMs` (a) Taking the maximum value of the fraction; `exitCode` Only by Script Record (job status versus ci-report, co-sourced with card), do not take summary WDIO Exit code: take the exit code for the first failed fraction when there is a failure fraction, and report exit code 0 or 1 if missing (e.g. WDIO is 0 but the covering doorbar failed, job failed after writing summary, or the fractions were not merged); No failed fraction is 0. `shardCoverage`(`total` / `merged` / `missing`) The records combine several fractions. `missing` When greater than 0, the count-to-rate covers only the consolidated fractions, not the full result. `runId` Yes. `ci-conversation-windows-<son pipeline id>`.
- Multi-dimensional Table: Execute the existing consolidated directory `push-e2e-metrics-to-bitable.mjs`, the field agreed. [E2E Metrics Bitable Dashboard](../monitoring/e2e-metrics-bitable-dashboard.md);`job_id` It's not like you're a good guy, you know? `run_type` From the sub-section `runScope`(consolidate first copy of the sub-section). Summarize the job rerun and write another line. `windows_version` The name of the product comes from the different segments of the film. `os.description`(Specifics written on Windows); Combining memento by fraction and reordering, with "spaces" / "spaces" connecting to writing `os.windowsVersion`, upload scripts directly. A summary of the job runs on Linux and cannot read the product name of the running machine, so it cannot be read during upload.
- Reporting platform: implementation of the consolidated catalogue `push-e2e-report-to-feedback.mjs`, executed before the multi-dimensional table `report_url` Read what it says. `report-upload.json`). Downloaded `case.json` Medium `artifacts.video` Rewrite as in the merged directory POSIX Relative path (the fraction is written on Windows with a backslash path). Report key `runId` In summary, the job run will replace the same report.
- Flying Book Cards: Only sent when there are failed fractions, maintaining the original semantic of "failed diagnosis only". Title to follow `test failed · <environment> · win32-x64 · <branch>`;"Procedures" segment spectrometers, case count, failure fractions and causes, first 10 failed entries (from fractions) ci-report, with the hook failed; Write only spec and use an example title without the original text; see below "E2E "Little job failed card" is bound by the certificate; button is a subpageline with a combined job.
- (a) Unfinished fractions: retrying the fractions only and reruning the job before the end of the session, summarizing the jobs by scoring errors and listing the uncompleted fractions, without multi-dimensional tables, reports and aggregated cards; After the fraction is finished, rerun aggregate job. The judgement is based only on GitLab job status, which does not wait, does not renew.
- Download: A single file downloading a network error, time overtime and a maximum of 3 attempts (250 ms off index), 4x without retrying; 404 Considers that the document does not exist.
- A summary of the job itself failed (e.g. GitLab) API I don't know if it's available. `after_script` The generic job card will send a "test failed" card. Failed to upload or send only print warning without changing the summary job result.
- Document: List job and download artifact `GITLAB_ACCESS_TOKEN`(compatibility) `GITLAB_PRIVATE_TOKEN`) is the same as the script of the flyer ' s notice; The multi-dimensional forms, reporting platforms and flight book services remain unchanged.
- Retry: After only one fraction is retried, aggregate job does not automatically rerun. Manual retrace job; It's gonna retake every fraction of the latest attempt.

## MR Change spec Autoentry (Windows / macOS)

The full volume of FORmal gathers about 400 specs, which is too long for the MR to click. `test:e2e:mr-changed:windows` and `test:e2e:mr-changed:mac` Only the current MR new or modified form spec, automatically executes and does not block. The trigger for two jobs is the same as the Draft rule, and the following rules apply to both.

- Trigger: Only `merge_request_event`, and MR relative target branch changed spec files (GitLab) in the formal collection `rules:changes`); Do not create job without such changes, do not occupy runner. macOS Job `!reference` Repeats the rules of Windows job, which have only one list of paths.
- Results:`allow_failure: true`♪ Failures don't block ♪ `build-app` / `build`; Not dependent `approve:merge-request`, popeline creates the queue immediately after.
- Runner: Windows job shared with full-scale footage `.test:e2e:windows:runner` tabs for templates, installation, construction, WDIO The report is being uploaded. Job does not exist `parallel`, so Gitlab does not add after the job name `1/1`. Template in `CI_NODE_INDEX` / `CI_NODE_TOTAL` Select all specs for single job run for 1/1 processing when you are free. macOS @elder:%1 pic. co. wikipedia macOS Full sharing `.test:e2e:mac:runner` Templates, only `mac-e2e` tag. Both keep job termination notice, failed tape. E2E Results (see below)E2E @sympic: @sympic: @sympics #sympics #symb
- Selection: Change files with format global (same as full access) `PIXCODE_E2E_SPEC`(ii) Cross-referenced, only new, modified and renamed files; The deleted spec does not run. `manual-review/`,`pending/` and specs other than form Global do not run, even if the changes are not made, are listed in the job log only.
- diff baseline: `CI_MERGE_REQUEST_DIFF_BASE_SHA`(merge case of MR when Pipeline is created) to `CI_COMMIT_SHA`. Job, press first. SHA (b) A shallow baseline submission comparing the two trees; Job failed when no baseline was reached, and did not retreat to full amount.
- When selecting 0 spec (e. g. delete only) the job exits directly, without installation dependency, without starting Electron.
- The selected list is sorted by path and cut by the spell length: not more than 8000 characters after commas, which are listed in the job log and are not running. Reason: List passed `PIXCODE_E2E_SPEC` Pass it. WDIO,`pnpm exec` Pass on Windows `cmd.exe` Start `wdio.cmd`and `cmd.exe` Discards environmental variables that exceed the 8191 characters inherited; After Lost Variable `wdio.conf.ts` It'll come back. `./test/e2e/**/*.test.ts` Full. About 90 specs will reach the maximum, depending on the length of the current path; Based on approximately 70 seconds/spec, a single job is still timed out.

```text
MR pipeline
  └─ rules:changes hits formal spec?
       ├─ No → Do not create job
       └─ Yes → test:e2e:mr-changed:windows / test:e2e:mr-changed:mac (automatic for each, allow_failure)
                ├─ git fetch --depth=1 <diff base sha>
                ├─ git diff --diff-filter=AMR base..head ∩ formal glob → explicit PIXCODE_E2E_SPEC
                ├─ empty → exit 0
                └─ Non-empty → Windows: reuse Windows formal process (no parallel, weighted shard press 1/1 = all selected spec)
                          macOS: Reuse macOS formal process (select spec directly)
                          → WDIO → summary verification → reporting platform → multidimensional tables
```

### Mark Draft and comment after the failure is clear

Job itself is still `allow_failure`. Gitlab considers the failure of all_failure passed, so... `when: on_failure` The follow-up job won't trigger. So the processing logic is placed in each incremental job `after_script` , run on the same runner, do not download artifact. The two platforms determine and comment on each; The review title indicates the platform.

There are two types of explicit failures: failure to pass access audit or failure to implement case. Both indicate MR. E2E The content is problematic and needs to be addressed by the author. Job is in WDIO Quit before, don't generate E2E As a result of the report, the audit findings require a separate data source.

- Data source:
  - Audit: `pnpm audit:conversation-session-coverage --json-out <path>` Write Audit JSON(Content and `--json` Same) path by the job variable `PIXCODE_E2E_CI_AUDIT_JSON` Specifies. Write through or without, the failed entry is in `errors` Medium.
  - case: result report script `report-e2e-ci-result.mjs` Use it. `--json-out` Write a report. JSON path by the job variable `PIXCODE_E2E_CI_REPORT_JSON` Specifies. Every failed entry belt `kind`:`case` Case from actual execution in Summary; `log` From WDIO Log (book failed, spec has no case result).
  - Both file names. `CI_JOB_ID`, does not read old job files.
- Determination: Audit `errors` Non-empty time is treated as audit failure; Otherwise, there's just... `kind=case` It's not like we're dealing with failure. When an audit fails WDIO Not running, not two types of failures at once. Hook failed, spec did not have case results, overwrite verification failed, installation or construction failed, audit script abnormally exited (no audit) JSON None reported JSON, without tagging Draft, without comment.
- Prevent competition: Read the head sha (sole data source) of MR, MR first and submit the source of this pipeline `CI_MERGE_REQUEST_SOURCE_BRANCH_SHA`, no time for it. `CI_COMMIT_SHA`) Not at the same time, indicates that MRs have been newly submitted and are not processed.
- Draft: MR when not Draft `Draft: `; It's been Draft's as it is. Draft is not automatically cancelled after the problem has been repaired. When both platforms fail at the same time, both jobs come from GET To calculate a new title for the same original title, write the same result, and no two appear `Draft: ` Prefix.
- Comment: A new comment is issued each time a clear failure is found, with a pipeline, a job link and a short sha.
  - Audit failure: statement of losstop E2E Not running, list audit errors by article (up to 30, with the rest counted) and give local recurrence commands.
  - Case Failed: Lists the specs, case headings and the wrong first row, with a maximum of 30 rows, and only the rest counted. Link rows to the reporting platform page of this run. Address from report uploader `<artifact>/<runId>/report-upload.json`,`runId` From the report JSON Report JSON Same as artifact directory `.e2e-artifacts/` Down. The report has failed to upload or is not linked to the document. When an audit fails WDIO No running, no reporting and no links.
- Certificate: Use CI Variables `GITLAB_ACCESS_TOKEN`(compatibility) `GITLAB_PRIVATE_TOKEN`), need Devloper and above roles and `api` scope, and readable in MR Pipeline. Lack of evidence or API Prints only when you fail, and does not change the job result.

```text
test:e2e:mr-changed:windows / test:e2e:mr-changed:mac
  script ── admission audit --json-out $PIXCODE_E2E_CI_AUDIT_JSON ──Failed──▶ exit (without running WDIO)
         └─ Via → WDIO → report-e2e-ci-result.mjs --json-out $PIXCODE_E2E_CI_REPORT_JSON
  after_script
    ├─ Feishu job failure card (with E2E results, see "E2E single job failure card")
    └─ mark-mr-draft-on-e2e-failure.mjs --report $PIXCODE_E2E_CI_REPORT_JSON --audit $PIXCODE_E2E_CI_AUDIT_JSON
         ├─ Audit errors non-null → Audit failed
         ├─ Otherwise, there is a failure with kind=case in the report → case failure
         ├─ None → No processing
         ├─ GET MR：sha ≠ This source submission → Not processed (there is a new submission)
         ├─ MR is not Draft → PUT title = "Draft: " + title
         └─ POST note: Audit error list or failed case table + pipeline/job link (if case failure, additional report link is attached)
```

## E2E Single job failed card

Scope:`test:e2e:mr-changed:windows`,`test:e2e:mr-changed:mac`,`test:e2e:conversation-session:auto:mac`. The three of you, Job, run by yourself. WDIO And report it. When it failed, `after_script` Send a flying book card. Windows does not send a full-scale job card, and a summary card is sent by a summary job (see above).

- Trigger: Same as the generic job card, only `CI_JOB_STATUS=failed` is sent. `allow_failure` Does not affect the dispatch.
- Data source: Report of a read-only job JSON(`$PIXCODE_E2E_CI_REPORT_JSON`i.e. `report-e2e-ci-result.mjs --json-out` ..................................................... `report-upload.json`. No rereading summary, and no more judging success or failure.
- Title, persons concerned, authors, submission of information identical to the generic job card.
- "Procedure" paragraph:
  - Job's name.
  - We have a report. JSON When: Spec Count with Case Count (total/ failed/ skip); Write a line when the report takes an integer exit code `Exit code:<n>`; Maximum 10 failed entries formatted as `· <spec>|<case or hook title>`, the rest is counted only. The format is the same as the Windows summary card.
  - Do not send the original error: the error first line in the report (in the first line of the report)`failures[].message`) and `reasons` Not even in the cards. Reason: The assertion of a comparative value may be based on evidence (e.g. `not.toContain(config.password)` When a failure occurs, the password appears in the wrong message) and the card sends it to a call service and group chat. The card will only send a spec path, an example of the name, count and exit code written in the source code; Error details are viewed on the access-controlled reporting platform and in the job log.
  - Report Structure Validation: Overrides each display field read in format, and not only the type of container. The top layer must be the object; `counts` default or object, of which `specs` / `cases` It's a default or an object. `total` / `passed` / `failed` / `skipped` (a) is default or is not negative; `failedSpecs` For object arrays, each `spec` As a string, `failures` Default or array, and each fiilure is stringed `title` - The object. JSON In case of grammatical damage or discrepancy between any field, press " No report " JSON, still send a base card (job + Job / MR button) and cannot throw the whole card away because it is formatted wrong.
  - No report. JSON When (installation, construction, access audit failed, and the government failed)WDIO Not running), write only the name of the job.
- button (not shown when address is missing):
  - View Job: `CI_JOB_URL`.
  - View MR: `CI_MERGE_REQUEST_PROJECT_URL/-/merge_requests/CI_MERGE_REQUEST_IID` Only MR Pipeline has.
  - View the report: reporting platform page, from `<artifact>/<runId>/report-upload.json`, with the same link to the MR comment report. Report upload failed or not run WDIO There is no such document.

```text
after_script (new shell)
  └─ notify-feishu-ci.mjs --job-result --e2e-report $PIXCODE_E2E_CI_REPORT_JSON
       ├─ CI_JOB_STATUS ≠ failed → Not sent
       ├─ Read report JSON (missing, corrupted syntax or inconsistent structure → write only job name)
       ├─ Read <artifact>/<runId>/report-upload.json → report link (missing → no button)
       └─ notifyCiResult: process = job name + count + exit code + failed entry title; button = Job / MR / report
```

## Run Commands

Use CI job macOS Shell Runner executes desktops on the host WDIO Electron E2E:

```bash
E2E_PROVIDER_HTTP_MODE=replay \
PIXCODE_E2E_SPEC='./test/e2e/conversation-session/**/*.test.ts,./test/e2e/workspace/files/workspace-file-tree-refresh.test.ts' \
pnpm --filter @pixcode/e2e-report build:node

E2E_PROVIDER_HTTP_MODE=replay \
PIXCODE_E2E_SPEC='./test/e2e/conversation-session/**/*.test.ts,./test/e2e/workspace/files/workspace-file-tree-refresh.test.ts' \
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts
```

`PIXCODE_E2E_SPEC` Only as an environmental variable `wdio.conf.ts` Parsing. CI does not add the same Glob to WDIO CLI `--spec`, avoid the appearance of two spec filters, and let the job only run to `onPrepare` / The construction phase did not stabilize the movement.

Normal replay starts local programr fixure replay servicer without access to the actual model upstream or relying on the CI API key. The entrance does not start Docker.

## Windows Parallel Tool Chain Segregation

Windows part job using GitLab `parallel` Generates ten independent job. Ten job no longer used WDIO Native continuous slices; Start WDIO Start with the same formal glob, read `packages/desktop/test/e2e/conversation-ci-spec-duration-weights.json`, historical worker time-consuming use certainty LPT Allocating to ten barrels and then... `CI_NODE_INDEX` Select the current barrel and write backshow `PIXCODE_E2E_SPEC`. This balances the length of the spec, single spec more case and the new spec fallback, without allowing the first long load of the file name order background/goal Waiting for heavy assembly. Each job identifies only the selected visible subsets; The dispenser test is to prove that the drums are combined and equal to the full volume formal assembly, are not repeated and are controlled by the time-consuming estimates. The current profile is from a fully run worker life cycle of 78-spec, 200-case, with 20 seconds fallback. It's an absolute time-consuming platform that can be scaled up as a whole. LPT Only consumption relative weights between specs; Once we get the new Windows full product, we can use the same. `worker` Long caliber refreshs the profile.

The same run-time sample press the old native serial slice and new LPT The recalculated distribution is as follows. Time-consuming columns are profile estimates, not impersonating Windows CI ' s new running wall clock; It's used to prove that the distribution algorithm no longer presses heavy spec on the first barrel.

| Distribution      | number of shell case | Shad estimate time-consuming | Maximum/minimum time-consuming ratio |
| ----------------- | -------------------- | ---------------------------- | -----------------------------------: |
| WDIO native slice | `88 / 45 / 39 / 28`  | `633s / 316s / 270s / 293s`  |                                 2.35 |
| historical LPT    | `52 / 55 / 41 / 52`  | `375s / 381s / 375s / 380s`  |                                 1.02 |

```text
formal glob -> expand -> historical duration profile -> LPT bucket 1..10
                                                     -> CI_NODE_INDEX
                                                     -> explicit PIXCODE_E2E_SPEC
                                                     -> WDIO -> subset summary gate
```

Multiple jobs may still be in the same shell runner host. NVM Install directory is a machine-level shared state, and job setup prohibits the creation or overwrite of a Corepack `pnpm.ps1`. Every job must have `CI_JOB_ID` Creates a separate Corepack Sim directory under the temporary directory of items and places it in the current process `PATH` The first, and before running the pnpm, mechanically verifys that the actual command is from the directory.

```text
Windows runner
  ├─ job A -> .tmp/corepack-<job-A>/bin/pnpm.ps1 -> weighted bucket 1
  └─ job B -> .tmp/corepack-<job-B>/bin/pnpm.ps1 -> weighted bucket 2

Forbidden: job A/B -> NVM_HOME/<node-version>/pnpm.ps1 (shared overwrite)
```

If current process Node version is satisfied `NODE_VERSION`, setup will switch the symlink without calling `nvm use`; Only if the version doesn't match. use/install/use Restore the chain. Corepack shim only changes the CI tool start path without changing pnpm store, workspace, E2E HOME, artifact or native shell range.

## SSH Remote Access by Example

Default formal assembly by press `packages/desktop/scripts/e2e-formal-spec-selection.mjs` The only rules of access are:

| Example                                                              | Access conditions                          |
| -------------------------------------------------------------------- | ------------------------------------------ |
| `harness/remote/run-all-remote.sh` Example of remote target in queue | SSH Evidence + `PIXCODE_E2E_SSH_CONTAINER` |
| Not yet in line. `conversation-session-ssh-remote*.test.ts`          | SSH Evidence                               |
| The rest of the examples                                             | No request                                 |

In the Queue, for example, by remote naturals to prepare clean targets by case, `PIXCODE_E2E_SSH_CONTAINER` is the Harness mark. 2026-10-28 Windows conversion job configure shared only SSH According to the evidence, these examples are being updated, `source-server-upgrade-required`, authentication failure and lack of containers (multi-part sharing of a host is speculative and not confirmed by logs). This type of runner does not satisfy the precedent, so it is excluded when there is no Harness. All current official `ssh-remote*` The examples are already in the queue, Windows shared certificates runner is no longer running SSH Example. The visible designation of a single file is still unaffected by a door-bar, and the missing configuration has failed as usual.

## Official plugin cache preheat

Every spec `beforeSession` It's all reset. HOME. CLI All official plugin caches will be synchronized when the first pixmap plugins are broken by Windows CLI 8–15 seconds, the first-ever "Input Box Empty" waits for the timeout. [Official plugin for the first time seed simultaneous blocking](../issues/official-plugin-seed/01-sync-seed-blocks-cli-event-loop.md)).

- `onPrepare` After construction is completed, use E2E Actual Started `apps/pixcode-cli/packages/cli/dist/pixcode.cjs` Yes. `.e2e-cache/<runId>/official-plugin-cache-home` One execution. `plugin list`, generate the template cache.
- `resetE2EHome` Before writing to each spec fixure, put the template `.pixcode/cli/plugins/cache/pixcode-plugins-official` \_Other Organiser HOME. CLI @undoctc: @screen_scene_scene @scene_scene @scene_scene @scene_scene @scene_scene_scene @scene_scene @screen_scene @scene_scene
- Regular package (%2)`E2E_PACKAGED_APP_BINARY_PATH`) Use bag CLI, no preheating; When template is missing HOME As usual, seed.

## Shared Snapshots on Reuse Build

Reuse Build `PIXCODE_E2E_SKIP_BUILD=1` and `PIXCODE_E2E_SKIP_AGENT_BUILD=1`, i.e. when testing the pool and CI subboard) CLI It doesn't change in the whole wheel, but it doesn't change in each. WDIO Process was always pressed runId Prepare again: Copy the whole copy. `out`, reseed official plugin cache template. macOS ; and reproduces almost without time; Windows does not copy when writing, copy `out`(approximately 6700 files, 157 MB, of which renderer accounts for 6650) offers are about 11 seconds, and the feed template is 8-16 seconds, and each batch is to be paid again.

- Put the official plugin cache template on `.e2e-cache/shared/official-plugin-cache/<CLI Entrance signature>`(Sign = file size + change time), same CLI Only once; Launcher and worker calculate the same path using the same set of environment variables. Each. HOME Copy from the template as usual.
- Windows, go on, renderer. `.e2e-cache/shared/renderer/<directory signature>`(signature = relative path + size + change time), for each running directory `renderer` (a) is directed to it; `main` When the little directories are copied, as usual, as usual. `main` Write a start-up file (e.g.) `subagent-e2e.mjs` I'm not sure if I'm going to be able to do this. Recursively delete the running directory only by deleting the junaction and not by sharing snapshots. macOS Maintains to copy while writing.
- Scratch prefixed in a temporary catalogue, with atoms renamed after marking; Only one copy is left when multiple processes are being constructed and the residue that does not complete the mark will not be used. Only the most recent three copies of each category are being retained and are being used and deleted.
- On-site construction, source evidence `PIXCODE_E2E_SOURCE_EVIDENCE=1`, it verifies the running directory by file, the official package, or the settings `PIXCODE_E2E_SHARED_STAGE=0` , maintain press runId One copy each.
- Achieved:`packages/desktop/test/e2e/helpers/e2e-shared-stage-cache.ts`; Test:`packages/desktop/test/e2eSharedStageCache.test.ts`.

## Windows runtime host autopreparation

Windows, go. Agent CLI It's only natural. `pixcode-runtime-host.exe` Start (Job Subject grouping, see) [Agent Close](../desktop/agent-shutdown-latency.md)) There is no regression path. The exe don't go in the git; E2E Build Walk `build:no-runtime-assets` It's not going to produce it. Every case fails when missing: report directly `Windows runtime host is missing`, or in the preparatory phase `workspace presentation Not ready (slash Directory is empty)`.

Current act(s): WDIO `onPrepare` It's... `prepareDesktopAppBuild` Execute within the bild lock `node scripts/build-windows-runtime-host.mjs --if-windows --ensure`:

- NonWindows: Straight Skip.
- Windows:`bundled-tools/win32-<arch>/runtime-host/` Next exe with `build.json` The source code summary is used consistently, otherwise re-constructed with CMake + VS 2022; Build Failed onPrepare fail-closed.
- `PIXCODE_E2E_SKIP_BUILD=1`(Specific runner) The same inspection was performed and only summary checks were performed when hit.
- Regular package (%2)`E2E_PACKAGED_APP_BINARY_PATH`) Use package exe, not executed.

Windows E2E Runner therefore has to install CMake with Vital Studio 2022 C++ Build Tools.

## SSH Autopreparation for remote assets

SSH Desktop-end reading when using example to install a remote source Server runId It's in the quarantine directory. `mock-cdn/releases/<repo version>`. WDIO `onPrepare` Responsible for preparing and stage this directory.

### Preparation: Based on current round spec

- The only testimonial is the spec file (this rotation)`configuredE2ESpecs` Press `PIXCODE_E2E_EXCLUDE_SPEC` An iport relationship after the file has been expanded. spec direct or indirect import This round requires remote release:
  - `test/e2e/helpers/ssh-remote-p0.ts`: SSH Only entry for target configuration (`readSSHRuntimeConfig` / `readSingleSSHWorkspaceRuntimeConfig` / `readDualSSHRuntimeConfig`).
  - `remote-restart-stale-daemon.ts`,`source-server-update-fixture.ts`,`ssh-version-policy-fixture.ts`: Read directly the current wheel status.
- Scans only follow `test/e2e/` relative path within `#e2e/*` It's an alias. `import type` Also included (more preparation without error, less preparation).
- No spec skip preparation when needed, even if runner is configured SSH Environment variable. Reason: CI Runner SSH Based on the project-level variable, an M. R. that changes only to a normal spec used to trigger full platform construction.
- Yes, but no, Runner. SSH (b) Environmental variables are not prepared at all and are the same as the original behaviour; Using examples to read SSH Configures by default variable.
- Bottom: Three above. SSH Configure access to read configurations to check the existence of a descriptor for the current load of staged release; Direct failure when non-existent, error indicates that "that spec needs remote release, but onPrepare No preparation". This means that an Import determines that an example is missing and is immediately exposed and that it does not run with the old product. Use packaged application `PIXCODE_E2E_PACKAGED_APP_PATH` I'm not checking, I'm packing. I'm not reading. mock-cdn.

### Readiness and reuse

- Scope by `PIXCODE_E2E_REMOTE_RELEASE_SCOPE` Decides: `linux` Check, build, Linux only x64/arm64(`PIXCODE_ENV=test pnpm prepare:remote-assets:linux`); Leave space for full platform. CI's SSH The target is Linux, Windows and macOS Two. E2E Runner templates set to `linux`, no more packing darwin two platforms.
- Re-use: Both ranges are verified with the same set of tests, each target within the range is registered in the description and the archive exists; It's not enough to see the document. Reason: Linux range reconstruction only replaces two Linux targets, and the descriptor registers them only, and the old darwin arcchive remains in the directory and cannot be considered complete when cut back to the full platform (the remote darwin installation of the decript searcher). On this basis, the CI below constructs a reply `.e2e-build-revision` equals `CI_COMMIT_SHA` Re-use; Otherwise, it will be cancelled and regenerated and all will be ready for inclusion in the present submission. Prepare is incomplete after completion fail-closed. Docker Runner is not faxed, it's source-coded for cache management.
- Agent Bundle constructs only once: `onPrepare` Build this round ant() first `preparePixCodeAgentServer`) And then... `--skip-agent-build` Call prepare, all targets return to the same bookle. Reason: Both sites use the same script and the same environment (in the same environment)WDIO Fixed `PIXCODE_ENV=test`) In the past, there were rounds.
- It's only the current round. `onPrepare` True constructs angent before passing `--skip-agent-build`.`PIXCODE_E2E_SKIP_AGENT_BUILD=1` In the past few years, there have been many cases of corruption in the country, including the use of the Internet, and the use of the Internet for the use of Internet tools, such as Internet, Internet and Internet tools. `onPrepare` Check only the entrance, but the button may come from the old build; The parameter is not passed at this time, and the packer is reconstructed at the first target. Reason: Archive will write the current submission reply, and this wrong version of the package will be used if you type in the old bookle and then run with the same submission. Cost: This type of operation still builds two rounds of ant (same as before this optimization) when it needs to be rebuilt. If you want a piece of child to be re-used as a parent process product, you need a parent process to pass a buildable, verifiable bookle, rather than simply skipping the logo.

### Time in preparation phase

`onPrepare` , and then the substeps are recorded as the lifecycle phase, written `lifecycle-events.ndjson` and `summary.md` Here's a table of the lifecycle:

| Phase                    | Contents                                                                |
| ------------------------ | ----------------------------------------------------------------------- |
| `prepare`                | The whole... onPrepare                                                  |
| `prepare:desktop-build`  | Desktop Build & App Product Status (without remote release)             |
| `prepare:agent-build`    | Current round of anent bookle construction                              |
| `prepare:remote-release` | Remote review, prepare and status; Not a record when you don't need it. |
| `prepare:plugin-cache`   | Official plugin cache template preheating                               |

```text
wdio onPrepare
  ├─ prepare:desktop-build desktop build + stage app
  ├─ prepare:agent-build Build this round of agent (only check the entry when SKIP_AGENT_BUILD)
  ├─ Did spec import remote helper this round?
  │ ├─ No → Skip
  │ └─ Yes → SSH environment ready?
  │ ├─ No → Skip (use case fails due to missing SSH variable)
  │ └─ yes → prepare:remote-release
  │ ├─ The range of products is complete and receipt = CI_COMMIT_SHA → Reuse
  │ └─ No → Invalid receipt → pnpm prepare:remote-assets[:linux] (add --skip-agent-build when the agent has been built in this round)
  │ ├─ Complete → Write receipt → stage to runId directory
  │ └─ Still missing → fail-closed
  └─ prepare:plugin-cache
worker: read*SSHRuntimeConfig → staged descriptor does not exist → failed (determine the missing details)
```

## Artifact

Fixed writing per manual run `packages/desktop/.e2e-artifacts/<run-id>/` and retained as GitLab job article. Core document includes:

- `summary.md`
- `summary.json`
- `test-results.ndjson`
- `ci-pnpm-install.log`
- `ci-electron-install.log`
- `ci-desktop-e2e.log`
- `perf/container-samples.ndjson`
- `network-capture/`

## CI stdout

The job default settings `PIXCODE_E2E_CI_STDOUT_MODE=summary`. The job log is divided into two paragraphs: the process log is preceded by the results report.

```text
GitLab job log
  ├─ Process log
  │ ├─ pnpm install (Windows output is folded into the GitLab section; macOS only writes artifacts)
  │ ├─ Each step starts with a line (including the complete log path) + ends with a line
  │ ├─ desktop e2e replay: The complete WDIO output only writes ci-desktop-e2e.log, and does not print the tail when it fails.
  │ └─ Bitable push and report platform upload
  └─ Result report (scripts/ci/report-e2e-ci-result.mjs, last step of job)
       ├─ Conclusion and failure reasons (WDIO exit code, summary missing, spec coverage inconsistent)
       ├─ Running information and statistics: spec pass/fail/no case result, case pass/fail/skip
       ├─ List of failed specs (number of failed cases and number of failed hooks for each spec)
       ├─ Summary of the same errors (when the same first line error occurs ≥2 times, the combined count is used to identify common root causes)
       ├─ Failure details: case title and error first line grouped by spec
       └─ Troubleshooting materials: summary.md, complete WDIO log, artifact directory
```

- Script for the report is also summary doorbar: Read `summary.json`Press `PIXCODE_E2E_SPEC` / `PIXCODE_E2E_EXCLUDE_SPEC` Expand aspiration spec, reuse `validate-e2e-summary-spec-coverage.mjs` Verify overwrite. Quit Code: WDIO Non-0 WDIO (a) Exit code; WDIO is 0, but 1 is when the verification failed when the summary is missing or overwrited.
  - ♪ Expecting to gather ♪ WDIO Actual movements are consistent: `PIXCODE_E2E_SPEC` When containing glob, apply the above-mentioned environmental access to the job environment. `isFormalSpecAdmittedByEnvironment`, with `wdio.conf.ts` from the same source; Document-by-document designation is not available. 2026-11-16 mac job SSH I'm not sure what I'm saying. WDIO 141 excluded. SSH / Remote queue / Specialized spec, the report failed to count as missing.
  - All case is pending's spec()`describe.skip`, selected by environment `describe.skip`) Do not trigger `afterTest` There's no record of that in Summary. Report from WDIO Spec reporter output confirms that the spec is only available after passing and does not count as missing; Spec does not count it as "jumping" in isolation from "passing" in order not to hide the scope of the actual operation.
- Hook failed without record in summary: `wdio.conf.ts` Only `afterTest` Writes case results. The report always comes from `ci-desktop-e2e.log` It's... WDIO Spec reporter output press workingr to extract failed titles and error first rows, then press spec to merge:
  - No case result sec()`before all` Hook failed, workker not finished: fetch all failed entries for this spec; There are also no logs in the log, prompting to see the full log.
  - Spec with case result: add only title matching Mocha hook()`"before|after all|each" hook`) entries and count this spec as a failure (e. g. case all passed, then `after all` Hook failed. Case failure is already in summary and is not repeated from the log.
  - Attribution premise: one workingr (cid) runs only one spec. The currently configured spec is a string. WDIO Runner (cid form) for each spec `0-<Increment sequence number>`). Spec reporter Unified output at the end of worker `N failing` list, failed entry without file; Same cid appears multiple times `» spec`(WDIO Grouping is not attributable to the report and is processed as "not located in the log".
- The following report is printed: WDIO End of Log (`PIXCODE_E2E_CI_LOG_TAIL_LINES`, Default 160 Lines:
  - Cannot Generate `summary.json`.
  - WDIO Exit code is not 0, but there are no failed entries in summary (e. g. `after all` hook,`onComplete` (a) Failure; Otherwise, the report will have only one line of exit codes.
- The failure details are displayed for a maximum of 60 failed entries, the rest of which are counted only and are listed in full. `summary.md`.
- GitLab CI Report Belt ANSI Colours; Settings `NO_COLOR` closes.

It's a way to avoid it. WDIO / Electron / app-server The HF log blasts GitLab job stdout and, when it fails, sees directly at the end of the log what spec, how much case failed and why, while still retaining the complete inventory material.

If you need to see the real time output temporarily, you can put it in Web pageline `PIXCODE_E2E_CI_STDOUT_MODE` Overwrite As `verbose`.

## Boundary

- Current manual entry dynamic overwhelms desktopend `desktop-continuous` The file has been replaced by a file-street-based, modified desktop UI case.
- `manual-review/pending` (b) Not to enter the entrance; The failure of an emergency appointment will prevent the error from being reversed in a mechanical door lock.
- History `conversation-session-admission`,`conversation-session-needs-docker-fix` and `conversation-session-tool-cross-product` Docker preset exits the current configuration and cannot be a V4 access fact.
- Docker `replay-isolated` Retain it for official Docker access and packaging environmental positioning; This entrance only runs normal replay.
- Cell phone. `/remote` It's... `web-remote-replayable` The restoration of semantics continues to go far beyond the control of the dedicated return, which is not proven by this job.
