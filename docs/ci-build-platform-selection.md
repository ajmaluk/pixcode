# CI Build Platform Selection

## Goal

Allow the platforms to package automatically to be specified through the optional variable `PIXCODE_BUILD_PLATFORMS` when creating a GitLab pipeline. MR pipelines by default automatically package only macOS ARM64 and Windows x64; manually created pipelines without the variable still keep automatic packaging for all platforms.

## Platform Identifiers

The variable uses comma-separated complete platform identifiers and supports the following values:

- `macos-arm64`
- `macos-x64`
- `windows-x64`
- `windows-arm64`
- `linux-x64`
- `linux-arm64`

Example:

```text
PIXCODE_BUILD_PLATFORMS=macos-arm64,windows-x64
```

When manually creating a pipeline on the GitLab **Run pipeline** page, this variable can be filled in under Variables; it can likewise be passed when creating a pipeline through the Pipeline API or Trigger API. These manual trigger methods all use the same platform selection rules.

## Behavior Contract

- An MR pipeline has `PIXCODE_BUILD_PLATFORMS=macos-arm64,windows-x64` injected by workflow default, so only macOS ARM64 and Windows x64 run automatically; the remaining platforms are retained as non-blocking manual jobs.
- For pipelines manually created through GitLab **Run pipeline**, Pipeline API, or Trigger API, when `PIXCODE_BUILD_PLATFORMS` is not passed or is passed empty, all six platform jobs run automatically in the existing way.
- When a non-empty list is passed, platform jobs in the list run automatically.
- When a non-empty list is passed, platform jobs outside the list remain in the pipeline with optional manual execution status and do not block the pipeline when not executed.
- Platform determination uses complete token matching with comma boundaries; fuzzy matching by platform name or architecture substring is prohibited.
- The variable participates in job graph evaluation when GitLab creates the pipeline; GitLab UI **Run pipeline** is a supported manual pipeline creation entry.
- After pipeline creation, clicking a manual job or temporarily filling a variable for that job does not change the already-determined scheduling state of other jobs.
- This selection rule applies to pipelines created by MR, GitLab **Run pipeline** (`web`), Pipeline API (`api`), and Trigger API (`trigger`).
- Tag and `ci/*` release verification pipelines always keep all six platforms automatically packaged, avoiding missing platform artifacts in the formal upload/release DAG.

## Scheduling Timing

```text
Create pipeline
  |
  +-- MR pipeline
  |     `-- workflow injects macos-arm64,windows-x64
  |           +-- macOS ARM64 / Windows x64 -> on_success
  |           `-- other platforms                  -> manual + allow_failure
  |
  `-- Web / Pipeline API / Trigger API
        |
        +-- PIXCODE_BUILD_PLATFORMS not passed or empty -> all platform jobs on_success
        `-- PIXCODE_BUILD_PLATFORMS is a non-empty list
              +-- current platform fully matches -> on_success
              `-- current platform does not match   -> manual + allow_failure
```

## Implementation Boundaries

- Selection logic only controls the six desktop installer build jobs and does not exit early through scripts, avoiding unselected platforms occupying runners.
- Platform build templates, packaging commands, artifact directories, upload, and release logic remain unchanged.
- CUA Helper jobs bound to macOS installers follow the corresponding macOS platform selection, avoiding automatically building the other architecture's helper when only one macOS architecture is selected; unselected helpers likewise retain a manual entry.
- Feishu build notifications follow whether the corresponding platform is automatically packaged; unselected platforms do not notify automatically, and when that platform build is later manually executed, its notification job can still be manually executed as needed.
- Platform-independent `build:desktop:app` and remote assets jobs are not part of the platform list and keep existing scheduling behavior.

## Verification

Automated tests cover:

- All six platform build jobs declare the same optional-parameter scheduling contract.
- The two CUA Helper jobs use a scheduling contract consistent with the corresponding macOS platform.
- MR workflow injects `macos-arm64,windows-x64` by default.
- When the variable is missing or empty, rules fall back to automatic execution.
- When the variable is non-empty and does not match, the job is non-blocking manual execution.
- Platform matching includes explicit comma token boundaries.
