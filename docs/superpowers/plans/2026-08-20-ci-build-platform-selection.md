# CI Build Platform Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow GitLab pipeline to select automatic packaging platforms through the optional `PIXCODE_BUILD_PLATFORMS` complete token list. When not uploaded, the six platforms will remain fully automatic, and the unselected platforms will remain as non-blocking manual jobs.

**Architecture:** Define six hidden rules templates split by platform in `.gitlab/ci/30-build.yml`, and each job can be reused through GitLab `!reference`. The same platform rules are applied to the installation package build, macOS CUA Helper, and Feishu notifications to prevent unpackaged platforms from automatically building helpers or sending notifications; only MR, web, and API pipelines support clipping, and tag and `ci/*` release links remain automatic across all platforms.

**Tech Stack:** GitLab CI YAML, Vitest, TypeScript text contract testing.

---

## File structure

- Modify `packages/desktop/test/gitlabCiBuildGraph.test.ts`: Verify the complete tokens of six platforms, default automatic, missed manual contracts, and macOS helper/each platform notification reuse corresponding rules.
- Modify `.gitlab/ci/30-build.yml`: define the platform rules template, and let six build jobs and two CUA Helper jobs be referenced.
- Modify `.gitlab/ci/40-notarize-notify.yml`: allow six notification jobs to reuse the corresponding platform rules, retain the existing priority of sandbox/test-tag prohibited notifications; notifications for unselected platforms retain non-blocking manual entry, and wait for the corresponding manual build through `needs`.

### Task 1: Add failed CI graph contract test

- [x] Add auxiliary assertions in `packages/desktop/test/gitlabCiBuildGraph.test.ts` to read the `rules` references of jobs on each platform.
- [x] Add six platform rule template tests: assert `on_success` when `PIXCODE_BUILD_PLATFORMS` is null/empty string, use `(^|,)platform(,|$)` to complete `on_success` when the token regular hits, and finally fall back to `manual` and `allow_failure: true`.
- [x] Added job mapping tests: six builds, two CUA Helpers, and six notification jobs must reference the corresponding platform rules.
- [x] Running `pnpm exec vitest run packages/desktop/test/gitlabCiBuildGraph.test.ts` expected to fail because the rules template does not exist yet.

### Task 2: Implement platform parameterized scheduling

- [x] Add `.rules:build-platform:<platform>` in `.gitlab/ci/30-build.yml` to hide the template; each template contains three rules: default automatic, complete token automatic, and other non-blocking manual rules, and use Chinese comments to record the cause of the problem and the reason for scheduling before selecting the runner.
- [x] Add `rules: !reference [.rules:build-platform:<platform>, rules]` to six installation package build jobs.
- [x] Add corresponding macOS `rules` references to the two CUA Helper jobs, and remove the old unconditional automatic rules in the helper public template.
- [x] Declare rules for six notification jobs in `.gitlab/ci/40-notarize-notify.yml`: first retain the `when: never` of sandbox/test-tag, and then reuse the corresponding platform selection rules; when not selected, it is a non-blocking manual job, and the existing `needs` wait for the corresponding build.
- [x] Run focused Vitest, expected to pass.

### Task 3: Verification and submission

- [x] Run `node scripts/ci/ci-lint-pipeline.mjs` to verify the warehouse CI static access control.
- [x] Run `pnpm typecheck` and log the complete results.
- [x] Run `pnpm lint` and log the complete results.
- [x] Run `git diff --check` and review changes only covering spec, plan, test and CI schedule.
- [ ] Commit using Conventional Commits: `chore(ci): support selectable build platforms`.
