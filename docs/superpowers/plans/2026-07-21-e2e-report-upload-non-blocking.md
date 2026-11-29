# E2E Report Upload Non-Blocking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the `PIXCODE_E2E_REPORT_UPLOAD_REQUIRED` mandatory access control, so that the reporting platform will only alert when uploading fails, while retaining the E2E and summary verification failure semantics.

**Architecture:** macOS Bash and Windows PowerShell jobs continue to save the test state in the main `script` and try to upload it to ensure that there is still diagnostic material for the failure scenario. The final exit code only reads the E2E/summary verification results and no longer reads the report platform upload status; use CI configuration static testing to lock the consistent behavior of the two platforms.

**Tech Stack:** GitLab CI YAML, Bash, PowerShell, Vitest, TypeScript

## Global Constraints

- Only the CI orchestration, CI static testing and existing report upload specs are modified, and the product runtime code is not changed.
- Reporting missing platform tokens, network failures, `4xx/5xx` or timeouts must not cause CI jobs to fail.
- MUST still fail if E2E or summary check fails, and the upload attempt must occur before an E2E exit code is returned.
- macOS and Windows jobs maintain the same semantics.

---

### Task 1: Lock the non-blocking upload contract

**Files:**

- Modify: `packages/desktop/test/gitlabCiBuildGraph.test.ts:149`
- Test: `packages/desktop/test/gitlabCiBuildGraph.test.ts`

**Interfaces:**

- Consumes: Text of two conversation-session E2E jobs in `.gitlab/ci/20-test.yml`.
- Produces: Static contract that preserves upload location and failed video configuration, disables `PIXCODE_E2E_REPORT_UPLOAD_REQUIRED`.

- [x] **Step 1: Write the failing test**

Change the case name to `collects failure videos without making report upload a CI gate` and add to the two jobs:

```ts
expect(macE2EJob).not.toContain("PIXCODE_E2E_REPORT_UPLOAD_REQUIRED");
expect(windowsE2EJob).not.toContain("PIXCODE_E2E_REPORT_UPLOAD_REQUIRED");
```

Preserve assertions that uploader is before E2E exit, there is no `after_script`, and the failed video switch exists.

- [x] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run packages/desktop/test/gitlabCiBuildGraph.test.ts -t "collects failure videos"`

Expected: FAIL, indicating that both jobs still contain `PIXCODE_E2E_REPORT_UPLOAD_REQUIRED`.

### Task 2: Remove the mandatory upload access control for both platforms

**Files:**

- Modify: `.gitlab/ci/20-test.yml:189`
- Test: `packages/desktop/test/gitlabCiBuildGraph.test.ts`

**Interfaces:**

- Consumes: Static contract of Task 1.
- Produces: Report upload status is only used for warning, the final status of the job is only determined by `$e2e_status` / `$e2eStatus`.

- [x] **Step 1: Write minimal implementation**

Delete two job variables:

```yaml
PIXCODE_E2E_REPORT_UPLOAD_REQUIRED: "1"
```

And remove macOS:

```bash
if [[ "${PIXCODE_E2E_REPORT_UPLOAD_REQUIRED:-}" == "1" && "$report_upload_status" -ne 0 ]]; then
  exit "$report_upload_status"
fi
```

Remove Windows:

```powershell
if ($env:PIXCODE_E2E_REPORT_UPLOAD_REQUIRED -eq "1" -and $reportUploadStatus -ne 0) {
  exit $reportUploadStatus
}
```

Note on the reason for retaining Chinese in the two jobs: The external reporting platform belongs to the diagnostic link, and its status must not cover the test and summary verification results.

- [x] **Step 2: Run focused tests to verify they pass**

Run: `pnpm exec vitest run packages/desktop/test/gitlabCiBuildGraph.test.ts -t "collects failure videos"`

Run: `pnpm exec vitest run packages/desktop/test/ciPushE2eReportToFeedback.test.ts`

Expected: PASS.

- [ ] **Step 3: Verify repository gates**

Run: `pnpm --filter @pixcode/desktop typecheck:e2e`

Run: `pnpm typecheck`

Run: `pnpm lint`

Expected: All commands exit with code 0.

- [ ] **Step 4: Commit**

```bash
git add .gitlab/ci/20-test.yml packages/desktop/test/gitlabCiBuildGraph.test.ts docs/superpowers/plans/2026-07-21-e2e-report-upload-non-blocking.md
git commit -m "fix(ci): make e2e report upload non-blocking"
```
