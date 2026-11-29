# CI Build Artifact Feishu Card 2.0 Notifications

## Scope

This specification covers pre-notify tests, CUA Helper, shared desktop builds, remote resources and remote-control frontends, CLI packaging processes, and `notify:feishu:<platform>:<arch>` platform result notifications. Formal release notifications `release:notify:feishu` keep original flows. Sandbox/test tags still skip notifications; notification failures do not change original task results.

## Process Notifications and Platform Convergence

- `notifyCiResult` is the shared card and sending entry, accepting process names, success/failure results, summaries, and action links; uniformly handling people, text escaping, card sizes, recipients, timeouts, and bounded retries. Desktop, processes, and CLI share this entry.
- Tests, Helper, shared desktop builds, remote resources, and remote-control frontends call from original jobs' `after_script`, sending failure notifications only when Runner-provided `CI_JOB_STATUS=failed`, without success notifications, avoiding spam before main package output. Main package platform packaging still sends success/failure results; CLI success notifications still send from standalone post-upload entries. Cancellation, timeouts not entering after_script, Runner crashes, and source-acquisition failures do not guarantee notifications; do not treat unrun as success. Add no process-notification jobs. Exception: ten Windows full E2E shards send no job cards, with child-pipeline aggregation jobs merging into at most one failure card (`notify-feishu-ci.mjs --e2e-shards`), while aggregation jobs' own failures still follow `after_script` general cards. Exception: single-job desktop E2E (MR incremental Windows/macOS, macOS full) failure cards additionally carry E2E results; see [E2E Single-Job Failure Cards](testing/conversation-session-automatic-e2e-ci.md#e2e-single-job-failed-card).
- after_script uses standalone shells, with macOS reloading Node; Windows uses PowerShell Node initialization entries, Linux uses runner Node. Do not depend on temporary variables exported by main scripts.
- The notify stage has only six actual jobs (macOS/Windows/Linux × ARM64/x64), each platform handling success and failure together; delete standalone `notify:feishu:failure:*`. When shared platform rules do not explicitly specify when, builds use default on_success, notify uses always, and unselected platforms remain non-blocking manual.
- Each notify job still depends only on corresponding platform builds, without waiting for other platforms. Use same-pipeline GitLab Jobs API to query those builds' final states and URLs; handle pagination, taking only latest attempts. Send only for success/failed; skip manual/skipped/canceled/running and other states without inferring success. API queries have timeouts.
- When querying build Jobs, map platform variables to Job names: `darwin → macos`, `win → windows`, `linux → linux`, with architectures using original `ARCH`. Mapping serves only Job matching, retaining original platform variables and artifact addresses. Unknown platforms record warnings and skip, without inferring Job names from original values; new platforms must simultaneously add mappings and CI pairing validation.
- Upstream failures are covered by upstream process notifications themselves, without duplicate platform failure messages when platforms skip.
- CLI retains download and Job buttons on success; failures call the unified entry from original CLI jobs' after_script, without duplicate notifications on success.
- Automatic retries resend only for the same immutable results; explicitly rerunning jobs counts as new attempts, without maintaining second state files. When network responses are lost, servers may already have delivered; existing services have no idempotency contracts and cannot promise exactly-once notifications.

```text
Preceding job script → Runner result → after_script → failed only → notifyCiResult → Feishu notification service
Platform build     → corresponding notify (always) → Jobs API final results ──────┘
CLI build/upload → notifyCiResult on success; after_script on failure ──┘
```

Implementation order: first cover general cards, result selection, pagination/retry, and CI orchestration regressions, then implement shared entries and job wiring, finally run type, lint, architecture, affected unit tests, and local HTTP fake-service verification; real runners and Feishu delivery list separate verification boundaries.

## Message Contract

Notifications assemble Feishu Card 2.0 in CI scripts and hand them to pixcode-internal general Feishu notification services for sending:

```
POST <PIXCODE_FEISHU_NOTIFY_BASE_URL>/api/v1/feishu/messages
Authorization: Bearer $PIXCODE_FEISHU_NOTIFY_TOKEN
```

Services deliver with PixCode Infra apps, with CI sides no longer holding Feishu app credentials. `scene` is `ci.build.completed` / `ci.build.failed`; recipients preferentially use CI's own `FEISHU_RECEIVE_ID` (explicitly passed to services), falling back when unconfigured to server-side scene default recipients. Fields used by original Templates remain unchanged:

- Title: `Build completed · Test/Production · <platform architecture> · <branch name>`
- Branch: `CI_COMMIT_REF_NAME` (shown only in titles)
- Committer: `CI_COMMIT_AUTHOR`
- Commit message: `CI_COMMIT_MESSAGE`

Related people preferentially @ build triggers. Consoles obtain Feishu `open_id` from server login sessions (task queues from saved task-owning users) and pass through pipeline variable `PIXCODE_BUILD_TRIGGER_OPEN_ID`, which browser request bodies cannot specify. When that variable trimmed matches `^ou_[A-Za-z0-9_-]+$`, directly generate `<at id=ou_xxx></at>` without automatically @ commit authors; when variables are missing, empty, or malformed, follow `{{mention:<CI_COMMIT_AUTHOR>}}` placeholders resolved by notification services through unified "People Configuration" directories. Committers and commit messages still display `CI_COMMIT_AUTHOR` and `CI_COMMIT_MESSAGE` respectively, without replacing with triggers.

`FEISHU_MENTION_OPEN_IDS` (comma-separated Feishu `open_id`) still serves additional @ people, inlining directly after deduplication with triggers. Author placeholders missing still degrade to plain text without forging @. Rules apply simultaneously to success and failure notifications. Old callers without trigger variables keep original logic; packaged branches need new notification scripts to support this priority.

```text
Server sessions / saved task users → PIXCODE_BUILD_TRIGGER_OPEN_ID → preferentially @ triggers
                                                          └─ No valid value: @ commit authors
CI_COMMIT_AUTHOR / CI_COMMIT_MESSAGE → committer / commit message (retain original values)
```

Success cards do not directly display artifact URLs in bodies, instead providing "Download artifact" buttons at body bottoms; failure cards display no artifact URLs, providing "View failed Job" buttons at body bottoms jumping to corresponding failed build Jobs' `web_url` in the same pipelines; those addresses come from `notify-feishu-ci.mjs` querying GitLab Pipeline Jobs with CI variable `GITLAB_ACCESS_TOKEN` (or compatible `GITLAB_PRIVATE_TOKEN`). When corresponding URLs are missing, render no buttons; query failures print reasons and skip notifications without changing pipeline states. Successful platform notifications likewise need those query credentials. Both buttons use `default` outline styles and `default` adaptive widths.

Environments, architectures, triggers, and branches process only in titles or internal variables, no longer displaying as standalone body fields. Cards use Card 2.0 `schema: "2.0"`, blue headers, and light information blocks; buttons serve only opening artifact or Job addresses, without new external callbacks or other business interactions. Long text must safely escape in card JSON with size validation matching Feishu request limits; committers and commit messages as untrusted input uniformly escape Markdown/HTML special characters with length limits.

On build failures, add failure notifications for corresponding platforms: titles replace "Build completed" with "Build failed", bodies display committers and commit messages with GitLab Job address buttons; failure cards display no artifact download addresses. Triggers and branches do not display as standalone body fields. Success cards use blue Headers with `success_colorful` icons, failure cards red Headers with `fail_colorful` icons, ensuring both states distinguish quickly in notification lists.

After configuring `FEISHU_HEADER_ICON_IMAGE_KEY`, Headers switch to Feishu `custom_icon` displaying PixCode Logos; that key must be obtained by the same Feishu app uploading `public/icon_512@2x.png` with `im:resource:upload` or `im:resource` permissions. When unconfigured, fall back to the success/failure standard icons above.

## Configuration and Testing

Add GitLab CI/CD variable `PIXCODE_FEISHU_NOTIFY_TOKEN` (same value as server side), optionally `PIXCODE_FEISHU_NOTIFY_BASE_URL` (default `http://intranet.example.invalid:3011`). Production recipients still come from GitLab `FEISHU_RECEIVE_ID`. Build-notification unit tests and subsequent manual verification uniformly use temporary test group `oc_5725795450da6920872fdb25412848bf`, without writing that test group into production CI default configuration.

Build notifications have only this sending path: CI sides hold no Feishu app credentials, with `FEISHU_APP_ID` / `FEISHU_APP_SECRET` unrelated to this script. When `PIXCODE_FEISHU_NOTIFY_TOKEN` is missing, record configuration errors and skip delivery, without silently degrading to other sending identities — otherwise groups would mix in non-PixCode Infra robots.

## Failure Boundaries

Retry notification service calls once on failure; when both fail, return failed results and print reasons. Shared sending entries catch final errors and record warnings; wrappers exit zero. Query credentials, API, card, and sending errors must not change build, release, or subsequent pipeline states.

## Regression Requirements

- Success/failure cards, summaries, multiple links, text escaping, and existing Preview/CLI identity compatibility.
- Each platform has one result job; follow platform selection and corresponding build dependencies, with Preview still ARM64 only.
- Real job state selection, pagination, latest results after retries; non-final states do not send.
- Cover Job name mappings for three platforms and two architectures; Windows success/failure results verify delivery through real Node entries and local Jobs/notification services, avoiding verifying only CI needs pairing while missing runtime name matching.
- After expanding main pipeline and Preview YAML, call production Job selection functions with actual `TARGET_OS/ARCH`, verifying matched build Jobs agree with `needs` declarations; unknown platforms must not deliver and must record warnings. `build:desktop:app` executes notification regressions in shared gates after dependency preparation, with pairing drift blocking subsequent packaging.
- after_script covers preceding processes and retains main-script exit codes; notification errors do not fail original tasks.
- Preceding-process success/canceled/running do not send, failed sends; main-package success/failure and CLI success notifications retain.
- Sending uses local HTTP fake services to verify requests, retries, and failure boundaries, without delivering test messages to actual Feishu groups.
