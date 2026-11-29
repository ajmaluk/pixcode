# Desktop CI/CD

The `z-code` desktop CI/CD entry is the root `.gitlab-ci.yml`, with specific jobs split by responsibility in `.gitlab/ci/*.yml`. Formal release on ordinary tag pipelines is `approve -> validate -> upload -> preload -> publish -> release-notify`. Release notes are edited by the infra API directly in the runner shared directory's `latest.yml`; PixCode CI uniformly validates six platforms and remote assets after manual confirmation and before upload, uploads only versioned static artifacts, does not read the repository changelog, does not generate independent locale manifests, and does not overwrite the CDN's old generic stable feed.

## Configuration File Structure

- `.gitlab-ci.yml`: retains only local include entries, loading CI shards in order.
- `.gitlab/ci/00-workflow.yml`: `workflow.rules`, `stages`, and release variables; shared workspace variables are in `.gitlab/ci/05-workspace-variables.yml`. Node dependency caching no longer uses GitLab cache templates and uniformly relies on workspace persistence through `GIT_CLEAN_FLAGS` exclusions (see `docs/ci-cache-strategy.md` for strategy and regression guards).
- `.gitlab/ci/10-scripts.yml`: cross-job reusable setup, guard, and store maintenance script fragments. Because GitLab include files cannot share YAML anchors, `!reference` reuses scripts here to avoid changing execution content after splitting.
- `.gitlab/ci/20-test.yml`: conversation-session manual E2E jobs (shared macOS, Windows full trigger, single-instance dedicated macOS Runner), Windows MR incremental E2E, and Windows lint/typecheck/unit test jobs.
- `.gitlab/ci/20-test-windows-e2e.yml`: Windows E2E shared template `.test:e2e:windows:runner`, inherited by full shards and MR incremental jobs.
- `.gitlab/ci/20-test-windows-e2e-child.yml`: Windows full E2E child pipeline; ten shards run automatically, and the summary job merges results then writes the multidimensional table, reporting platform, and Feishu card only once (see `docs/testing/conversation-session-automatic-e2e-ci.md`).
- `.gitlab/ci/30-build.yml`: platform-independent desktop app build job, macOS/Windows/Linux packaging jobs, and remote assets build job. macOS packaging jobs complete DMG notarization directly after artifact collection.
- `.gitlab/ci/40-notarize-notify.yml`: build artifact notifications.
- `.gitlab/ci/50-release.yml`: manual approve, release metadata generation, OSS upload, CDN preloading, formal release, and release-success notification.
- `.gitlab/ci/preview-child.yml`: internal test-package child pipeline triggered by the MR `build:preview` manual command; it reuses only workflow, scripts, build, and notify without loading test/release.

Desktop CI does not carry remote-control static-resource deployment; test and production mobile pages both publish through an independent OSS multi-version pipeline, see [Remote v4 Static Deployment](./web-remote-control/remote-v4-static-deployment.md).

## Pipeline Stages

- `test`: retains E2E and quality task configuration; the App unit-test job is retired, engineering tests use `pnpm test:engineering`, and push automatically executes affected engineering tests (current quality-job enablement follows CI rules)
- `build-app`: `build:desktop:app` builds platform-independent `packages/desktop/out/` and through DAG `needs` waits only for MR manual confirmation; conversation E2E provides three manual optional entries in the `approve-mr` stage—shared macOS, Windows, and dedicated macOS Runner—with failures not blocking subsequent build job scheduling.
- `build`: macOS / Windows / Linux runners handle their platform runtime assets, signing, and installer generation; formal packaging executes only asset preparation, static validation, and artifact builds, without running behavioral E2E such as `test:native-search:e2e` and `test:sea-runtime-tools:e2e`, which remain independent verification entries; `build:cua-helper:arm64` and `build:cua-helper:x64` run automatically in all workflow-accepted pipelines, with same-architecture macOS jobs waiting for and consuming this pipeline's Helper artifacts; macOS jobs execute DMG notarization directly after collecting artifacts; Windows and Linux both build as parallel x64 / arm64 jobs, with Linux producing AppImage, deb, and rpm installers; a separate `build:remote:assets` handles only the Source Server descriptor and four platform archives.
- `notify`: on build success, sends Feishu artifact notifications per platform; macOS notifications depend on corresponding `build:macos:*`, appearing only after that architecture's packaging and notarization both succeed. Each platform also has a failure-notification Job sending the same summary plus GitLab Job URL on build failure, without download URLs.
- `approve`: manual gate appearing after all builds complete and infra finishes editing six-platform release notes; after manual confirmation it automatically enters integrity checking
- `validate`: after approve release, automatically validates six platforms' `latest.yml` version, release notes, referenced files, and size/sha512, plus the version-root `source-server-release.json` version, four targets, filenames, size/sha256, relative URLs, and real `pixcode-server-*.tar.gz`; baseline-era residual `manifest-*.json` / `components/` or archives not referenced by the descriptor fail directly; upload may execute only after this stage succeeds
- `upload`: uploads current formal-release macOS / Windows / Linux versioned build artifacts plus Source Server descriptor/archive to OSS; Electron artifacts write to `<version>/<platform>-<arch>/`, for example `v3.3.3/macos-arm64/`; this stage parses update metadata to generate `release-meta-*.json` without overwriting the stable feed.
- `preload`: `release:preload:cdn` automatically preloads versioned platform/architecture artifacts and Source Server descriptor/archive after upload succeeds; this stage must succeed before publish is allowed, avoiding clients pulling unpreloaded installers or blockmaps after the server manifest publishes.
- `publish`: `release:publish:gray` executes automatically after preloading succeeds. The job first directly calls the backend gray-control API `https://pixcode-api.z.ai/api-admin/v1/releases/gray` (overridable by `ROLLOUT_API_URL` or `PIXCODE_RELEASE_GRAY_API_URL`) with `Authorization: Bearer $ROLLOUT_ADMIN_TOKEN`, resetting the gray switch to off and ratio to zero; only after reset succeeds does it call the backend release API to write `status=3`, avoiding the new version inheriting the previous gray strategy. `release:publish:stable` is in the same stage, waits for gray through `needs`, and after manual triggering reuses the same `release-meta-*.json` batch to write `status=1`; `ci*` branches by default allow automatic validation only through gray, with scripts preventing them from writing formal stable status by default.
- `release-notify`: manually reads infra-edited `releaseNotes` in shared-directory `macos-arm64/latest.yml` and sends the Feishu release-success notification

Linux desktop builds and `notify:feishu:linux:*` are enabled; formal tags' macOS, Windows, and Linux x64/arm64 all enter the main upload, preload, and publish path. Sandbox/test-tag validation paths retain the existing macOS arm64 upload scope. Remote runtime is uniformly produced as descriptor/archive by `build:remote:assets`.

## Release Job Naming

| job                                  | Trigger                               | Responsibility                                                                                                                                                                                                                     |
| ------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `release:approve`                    | Manual after all builds complete      | Confirm infra has completed six-platform release-note editing and release integrity checking                                                                                                                                       |
| `release:validate`                   | Automatic after approve               | Validate six-platform installers, update manifests, release notes, and Source Server descriptor/archive in the shared directory; on failure, do not open upload                                                                    |
| `release:upload:<platform>:<arch>`   | Automatic                             | Upload versioned installers and Source Server descriptor/archive, generating `release-meta-*.json` and versioned CDN preload manifests                                                                                             |
| `release:upload:sandbox:macos:arm64` | Automatic in sandbox manual pipelines | Validate the sandbox upload path without touching formal release paths                                                                                                                                                             |
| `release:preload:cdn`                | Automatic after approve               | Preload versioned platform/architecture installers, update manifests, blockmaps, and Source Server CDN URLs                                                                                                                        |
| `release:preload:cdn:sandbox`        | Manual                                | Preload sandbox versioned artifact CDN URLs                                                                                                                                                                                        |
| `release:publish:gray`               | Automatic after approve               | After `release:preload:cdn` succeeds, first turn off the gray switch and reset ratio to `0`, then call the backend release API to publish gray status `status=3`                                                                   |
| `release:publish:stable`             | Manual after gray confirmation        | Reuse upload metadata to call the backend release API and publish full status `status=1`, without uploading a stable feed; `ci*` branches are intercepted by scripts by default to avoid validation packages writing formal stable |
| `release:notify:feishu`              | Manual                                | Send the formal release Feishu notification                                                                                                                                                                                        |

## MR Manual Job Naming

| job                                          | Trigger          | Responsibility                                                                                                                                                                                                                        |
| -------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `approve:merge-request`                      | Manual, blocking | Release the current MR's production acceptance-package DAG                                                                                                                                                                            |
| `build:preview`                              | Manual, optional | Start the same MR commit's Preview child pipeline; it does not inherit parent default variables, explicitly passes only Preview control variables, fixes `PIXCODE_ENV=test`, and does not block the production acceptance-package DAG |
| `test:e2e:conversation-session:auto`         | Manual, optional | Execute the formal conversation/plugin/workspace-file-tree replay set as a single job on the shared `macos + e2e` Runner                                                                                                              |
| `test:e2e:conversation-session:auto:windows` | Manual, optional | Trigger child pipeline: ten shards weighted by historical duration (about 40 specs each) schedule to the `windows-e2e + e2e` Runner pool, with a Linux summary job merging and sending results afterward                              |
| `test:e2e:conversation-session:auto:mac`     | Manual, optional | Generate only one job, scheduled to a dedicated-label darwin/arm64 Runner                                                                                                                                                             |

## Release Path Before/After Comparison

| Stage                                        | Before change                                                                                                                       | After change                                                                                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| update metadata                              | Build and release-note injection occurred in the same stage, and modifying release notes could require repackaging                  | Build produces only base `latest.yml`; infra edits release notes in the shared directory, validate checks after approve, and no independent locale files are generated            |
| `upload`                                     | Uploading versioned artifacts also overwrote the stable feed, so clients could see new `latest*.yml` before the backend release API | Upload only versioned artifacts and Source Server descriptor/archive, producing only `release-meta-*.json` and versioned preload URLs without overwriting the stable feed         |
| `release:preload:cdn`                        | Versioned artifacts preloaded after upload, with subsequent release jobs needing to wait for completion                             | Independent `preload` stage; after approve release and upload success, versioned platform/architecture artifacts preload automatically and must succeed before publish is allowed |
| `release:publish:*`                          | Non-manual or possibly auto-entering with preceding stages; stable-feed overwrite responsibility unclear                            | Both gray and full stages call only the backend release API, with stable / preview visibility controlled by the server manifest and no stable-feed uploads anymore                |
| `release-notify`                             | Notification could auto-send after publish success                                                                                  | After full publish success, a manual notification job is provided                                                                                                                 |
| macOS notarization and artifact notification | Independent `notarize:macos:*` stage/job handled notarization and sent macOS artifact notifications in after_script                 | `build:macos:*` completes signing, collection, and notarization in the build stage; `notify:feishu:macos:*` separately sends macOS artifact notifications in the notify stage     |

## Trigger Rules

- Tag (without `test`): formal release, artifact directory `release/$CI_COMMIT_TAG/`
- Tag (with `test`, case-insensitive): automatically switches `SANDBOX_RELEASE=1`, upload path becomes `OSS_PATH_PREFIX_SANDBOX/$CI_COMMIT_REF_SLUG`, used to validate the CI/CD pipeline without polluting the formal update feed
- `ci*` branch push: non-tag real release-path validation entry, artifact directory `@electron/ci/$CI_COMMIT_REF_SLUG/`, upload path `OSS_PATH_PREFIX_SANDBOX/$CI_COMMIT_REF_SLUG`; after `release:approve` release, validate, upload, preload, and gray publish execute automatically, while stable promote / release-notify are manual. By default `ci*` cannot publish validation packages as formal `status=1`; only when the release owner explicitly approves a drill may `ALLOW_CI_RELEASE_STABLE_PUBLISH=1` be temporarily set.
- Merge Request to `main` / `staging`: default production packaging validation, artifact directory `@electron/dev/$CI_MERGE_REQUEST_SOURCE_BRANCH_NAME/`
- Merge Request to `main` / `staging`: the `approve-mr` stage additionally shows `build:preview`; not clicking does not block the existing MR pipeline, and clicking starts a child pipeline with the same MR ref/SHA, with Preview artifact directory `@electron-preview/$CI_MERGE_REQUEST_SOURCE_BRANCH_NAME/`
- When MR, GitLab Run pipeline, Pipeline Trigger API, or ordinary API pipelines explicitly pass `PIXCODE_ENV=test`, they likewise switch to `@electron-preview/<branch>/` when the workflow creates the job graph; without it or with `production`, they continue writing `@electron/dev/<branch>/`. Tag and `ci/*` release-validation paths are unchanged.
- MRs whose source branch is `staging` or `chore/ci`: allowed to run CI
- GitLab Web UI / Pipeline Trigger API / ordinary API manual triggers: production artifact directory `@electron/dev/$CI_COMMIT_REF_NAME/`, using the Preview path when `PIXCODE_ENV=test` is explicitly passed. Trigger API may pass `PIXCODE_BUILD_PLATFORMS=macos-arm64,windows-x64` to automatically build only specified platforms; unselected platforms retain non-blocking manual jobs.
- CUA Helper dual-architecture jobs follow corresponding macOS platform selection rules; without `PIXCODE_BUILD_PLATFORMS`, both architectures run automatically, and with a list passed, unselected architectures retain non-blocking manual entries.
- MR and GitLab Web UI manually triggered pipelines show three manual optional E2E entries: `test:e2e:conversation-session:auto`, `test:e2e:conversation-session:auto:windows`, and `test:e2e:conversation-session:auto:mac`; not clicking or execution failure does not block `build:*`. Tag and `ci*` release-validation paths do not create these jobs.

Dedicated macOS Runner sharding and scheduling relationship:

```text
manual test:e2e:conversation-session:auto:mac
  `-- one GitLab job --> tags: <dedicated macOS runner tag> --> one dedicated shell runner instance
```

Preview manual path:

```text
MR parent pipeline
  `-- build:preview [manual, optional]
        +-- inherit parent default variables: false
        +-- forward: PIXCODE_PREVIEW_PIPELINE / PIXCODE_ENV / TARGET_OUTPUT_DIR
        `-- child pipeline [same MR ref/SHA, PIXCODE_ENV=test]
              +-- resolve temp/cache paths from child runner CI_PROJECT_DIR
              +-- desktop app + macOS/Windows/Linux + Computer Use Helper + remote assets
              +-- artifact notifications
              `-- no tests / Web remote deployment / upload / publish / release
```

## Computer Use Helper Test Package Fixed Flow

Helper release script `scripts/package-cua-helper-release.mjs` must pass `--no-s3-acceleration` when submitting Apple notarization, consistent with the main installer, using the ordinary S3 upload endpoint. The accelerated endpoint may hit TCP/TLS handshake timeouts after the Apple notarization API has created a submission record; API query success therefore cannot substitute for upload acceptance. Acceptance must complete actual ZIP upload, obtain `Accepted`, and pass staple and Gatekeeper validation.

CUA / broker / permission test packages must use `ci*` branches or tags containing `test`, with artifacts under `/pixcode/@electron/ci/<test-build-name>/` or sandbox paths, not `/pixcode/@electron/release/`. `release/` is only for formal version directories.

Prefer `ci*` branches to validate the producer path because they need no tag creation and can run real signing, notarization, staple, and shared-directory sync:

```bash
VERSION="$(node -p "require('./package.json').version")"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
CI_BRANCH="ci/cua-helper-${VERSION}-${STAMP}"

git push origin HEAD:refs/heads/${CI_BRANCH}
glab ci list --ref "${CI_BRANCH}" --sha "$(git rev-parse HEAD)"
```

Wait for these jobs in the same pipeline to succeed:

- `build:desktop:app`
- `build:macos:arm64`
- `build:macos:x64`
- `build:cua-helper:arm64`
- `build:cua-helper:x64`

Both `build:cua-helper:*` jobs schedule automatically with the build DAG and do not need individual clicks in the GitLab UI. Helper build failure fails the pipeline under ordinary build-job semantics, avoiding macOS acceptance packages continuing as deliverable results without producing same-pipeline Helpers.

`build:macos:<arch>` depends through `needs` (`optional`) on the same-architecture `build:cua-helper:<arch>` artifact. Strict release artifact acceptance (`scripts/notarize-macos.sh` → `doctor-macos-release-app.sh`, `PIXCODE_CUA_REQUIRE_HELPER=1`) locates the final `PixCode.app/Contents/Resources/cua-helper/PixCode Computer Use.app` and sets `PIXCODE_CUA_HELPER_APP_PATH`, so it validates the embedded copy actually delivered with the DMG, not intermediate artifacts or residual `${PIXCODE_HOME:-$HOME/.pixcode}` state on the runner. A missing in-package Helper fails closed.

After success, the fixed download entry is below, where `<slug>` is GitLab's `$CI_COMMIT_REF_SLUG`:

```text
http://intranet.example.invalid:12345/pixcode/@electron/ci/<slug>/macos-arm64/PixCode-<version>-mac-arm64.dmg
http://intranet.example.invalid:12345/pixcode/@electron/ci/<slug>/macos-arm64/PixCode-<version>-mac-arm64.zip
http://intranet.example.invalid:12345/pixcode/@electron/ci/<slug>/macos-x64/PixCode-<version>-mac-x64.dmg
http://intranet.example.invalid:12345/pixcode/@electron/ci/<slug>/macos-x64/PixCode-<version>-mac-x64.zip

http://intranet.example.invalid:12345/pixcode/@electron/ci/<slug>/pipeline-<pipeline-id>/cua-helper-macos-arm64/PixCode-CUA-Helper-<version>-mac-arm64.zip
http://intranet.example.invalid:12345/pixcode/@electron/ci/<slug>/pipeline-<pipeline-id>/cua-helper-macos-x64/PixCode-CUA-Helper-<version>-mac-x64.zip

(`pipeline-<pipeline-id>` is the candidate Helper's isolation directory; the Helper plist's
`PIXCODECUAHelperBuildId` looks like `pipeline-<pipeline-id>-<short-sha>`, locating the download directory by the pipeline id
in the build id.)
```

The Helper jobs also sync the resolver-friendly default dependency URL:

```text
http://intranet.example.invalid:12345/pixcode/deps/pixcode-cua-helper-<version>/PixCode-CUA-Helper-<version>-mac-arm64.zip
http://intranet.example.invalid:12345/pixcode/deps/pixcode-cua-helper-<version>/PixCode-CUA-Helper-<version>-mac-x64.zip
```

Record SHA-256 for every package that will be handed to testers:

```bash
shasum -a 256 PixCode-<version>-mac-arm64.zip \
  PixCode-CUA-Helper-<version>-mac-arm64.zip
```

Minimum producer evidence before sending the package:

```bash
glab api 'projects/:fullpath/pipelines/<pipeline-id>/jobs?per_page=100' \
  | jq -r '.[] | select(.name=="build:macos:arm64" or .name=="build:macos:x64" or .name=="build:cua-helper:arm64" or .name=="build:cua-helper:x64") | [.id,.name,.status,.web_url] | @tsv'

glab api 'projects/:fullpath/jobs/<helper-job-id>/trace' \
  | rg 'provenance ok|notary result: status=Accepted|staple and validate action worked|Job succeeded'
```

For release-quality CUA validation, do not stop at package production. Install the standalone Helper under `${PIXCODE_HOME:-$HOME/.pixcode}/computer-use/PixCode Computer Use.app`, launch the matching PixCode.app, and run the pixcode-cua consumer gates. Product broker sockets are minted as random `broker-<hex>.sock` files; do not hard-code `broker.sock` in new validation scripts.

## Runner Constraints

- `build:desktop:app` needs a shell runner with the `macos` tag, producing `packages/desktop/out/` artifacts for platform packaging jobs to reuse
- `test:e2e:conversation-session:auto` needs a shell runner with the `macos` tag, uses ordinary fixture replay without accessing real model upstreams or starting Docker, and has job timeout cap `timeout: 4h` (`:mac` inherits); by default it runs only the stabilized conversation replay subset, while long-timing stop/compact held queue cases need separate replay stabilization before entering automatic gates.
- `test:e2e:conversation-session:auto:windows` is a trigger job; `test:e2e:conversation-session:auto:windows:shard` in the child pipeline needs a PowerShell runner pool carrying both `windows-e2e` and `e2e` tags, using `parallel: 10` to split the same formal replay set by historical spec duration (`scripts/ci/select-e2e-weighted-shard.mjs`) into ten LPT subsets of about 40 specs each; each shard job's timeout cap is `timeout: 4h`. Before bucketing, filter by the same environment admission as default full runs (`packages/desktop/scripts/e2e-formal-spec-selection.mjs`): remote-queue specs need remote harnesses such as `PIXCODE_E2E_SSH_CONTAINER`, and unenqueued ssh-remote specs need SSH credentials; missing ones enter no bucket. Bucket results go to WDIO as explicit files, which WDIO treats as targeted runs without redoing that gate, so admission must complete in the bucketing script.
- `test:e2e:conversation-session:auto:mac` matches only the dedicated macOS runner tag (see `.gitlab/ci/20-test.yml` for the tag name), reuses the macOS Bash replay contract, and generates one job; it does not land on shared `macos` runners or participate in build/release jobs.
- `build:macos:*` needs an Apple Silicon shell runner with the `macos` tag, preinstalled with Node.js, corepack, pnpm, Xcode Command Line Tools, system `make` / `curl` / `tar`, and Rosetta 2; arm64/x64 jobs normally download corresponding native-search precompiled sidecars, and trusted pipelines reuse same-runner on-site builds to publish `bfs` / `ugrep` only when shared deps lack self-produced archives. Self-produced sidecars fix `MACOSX_DEPLOYMENT_TARGET=12.0`; Microsoft rg may use a lower deployment target, but no sidecar may exceed 12.0; after Mach-O dependency validation they are separately signed, packaged, and DMG-notarized
- `build:remote:assets` likewise runs on a `macos` runner; its artifacts write to the shared directory for `release:upload:macos:arm64` to reuse
- `build:linux:x64` / `build:linux:arm64` respectively require native runners carrying both `linux` + `linux-x64` and `linux` + `linux-arm64` tags (commonly Docker); images must run Electron packaging dependencies and the native-search verifier. When shared deps already have archives, only precompiled artifacts download without requiring Cargo; when self-produced archives are missing and backfill is allowed, Node 24, glibc 2.28, GCC 12, and G++ 12 must actually run, with binutils, `make`, `curl`, and `tar` provided. Both Linux architectures' `rg` are Microsoft musl static artifacts, other sidecars are built by corresponding-architecture producers without additionally fixing image names, but final ELF highest GLIBC symbol version must not exceed 2.28. `x64` here means `x86_64` / `amd64`. The rpm target is produced by fpm calling system `rpmbuild` (the fpm precompiled binary does not bundle it), and rpm default xz compression also depends on system `xz`; job fallback installation covers both (`rpm` + `xz-utils`), and images should preinstall them to avoid on-site installation during every packaging run.
- `build:windows:x64` / `build:windows:arm64` need runners with the `windows` tag, preinstalled with Node.js, Python 3.10+, and Visual Studio Build Tools 2022 (including `VC.Tools.x86.x64`); currently an x64 Windows runner cross-generates arm64 Electron/NSIS installers. The arm64 job recompiles the CUA native addon by target architecture and therefore **always** requires VS 2022's `VC.Tools.ARM64` component (no longer only under the `ugrep` backfill branch). When shared deps lack the corresponding `ugrep` archive and backfill is allowed, the runner must also provide CMake, `curl`, and `tar`; ordinary packaging paths with existing archives do not additionally require those native-search producer commands because of that cold-start branch.
- Before Windows packaging, `scripts/ci-ensure-node-gyp-python.ps1` and `scripts/ci-import-vcvars64.ps1` execute to ensure complete `node-gyp` / `electron-rebuild` compilation environments
  None of the three platforms' formal packaging jobs may call runtime behavioral E2E. Native-search Bash toolcall E2E and SEA single-file runtime-tools E2E remain independent test commands; SEA validates only CLI single-file delivery and is not a desktop Electron packaging prerequisite.

All three platforms' packaging jobs execute `ci:ensure-native-search-deps` before `prepare:desktop-runtime` and explicitly set `PIXCODE_NATIVE_SEARCH_ALLOW_PUBLISH=1` as authorized shared-deps write entries. That step directly checks the shared root's `deps/native-search-tools`: missing Microsoft `rg` fails immediately; missing self-produced `bfs` / `ugrep` builds and publishes on the current platform runner. Jobs with the same `platform-arch` serialize across pipelines through `resource_group`. All producer archives must configure SHA-256 and pass validation before publishing, HTTP prepare, and unpacking; missing or mismatched digests fail immediately. After publishing, the formal HTTP prepare path still redownloads, unpacks, and validates rather than directly consuming job temporary directories. The script itself keeps default write rejection, so local or other CI entries do not automatically publish because archives are missing.

### Shared Artifact Root Paths (macOS / Linux / upload)

- **macOS shell / `build:remote:assets` / upload disk reads**: default **`PIXCODE_CI_SHARED_ROOT=/Users/dev/shared/pixcode`**, with full path **`${PIXCODE_CI_SHARED_ROOT}/${TARGET_OUTPUT_DIR}`**, for example `/Users/dev/shared/pixcode/@electron/dev/my-branch/`. macOS installers write only to **`macos-arm64/`** and **`macos-x64/`**; the root retains only Source Server descriptor/archive, attached for upload by the macOS arm64 upload job through an extra source directory.
- **Linux Docker** aligns with the common runner configuration **`volumes = ["/Users/dev/shared/pixcode:/output", ...]`**: in-container writes go to **`${PIXCODE_CI_LINUX_CONTAINER_OUT}/${TARGET_OUTPUT_DIR}`** (default **`PIXCODE_CI_LINUX_CONTAINER_OUT=/output`**), which is **`/Users/dev/shared/pixcode/${TARGET_OUTPUT_DIR}`** on the host. If the mount point is not `/output`, override **`PIXCODE_CI_LINUX_CONTAINER_OUT`** in GitLab CI/CD variables or override only the collection root with **`LINUX_SHARED_OUTPUT_ROOT`**. Parallel x64/arm64 builds first write to the current job workspace's `.tmp/linux-<arch>-collect` temporary directory, then sync to architecture-isolated **`linux-x64/`** and **`linux-arm64/`** subdirectories; formal upload reads only the corresponding subdirectory, avoiding the two architectures' uniformly named `latest.yml` overwriting each other and crossing release metadata or update feeds by architecture.
- **Windows** defaults to **`PIXCODE_CI_WINDOWS_SHARED_ROOT=//172.16.0.10/shared/pixcode`**, with the same concatenation rules as mac. Parallel x64/arm64 builds first write to the current job workspace's `.tmp/windows-<arch>-collect` temporary directory, then sync to architecture-isolated **`windows-x64/`** and **`windows-arm64/`** subdirectories; formal upload reads only the corresponding subdirectory, avoiding the two architectures' `latest.yml` overwriting each other and crossing release metadata or update feeds by architecture.
- All above variables can be overridden by environment in GitLab **CI/CD variables**.

## Linux Installer Formats and glibc Baseline

Linux packaging produces `AppImage`, `deb`, and `rpm` installers for x64 / arm64 dual architectures. Both `deb` and `rpm` packageNames split by flavor (`pixcode` / `pixcode-preview`), avoiding system package managers treating the other flavor's installation as an upgrade replacement. `latest.yml` and electron-updater on Linux fixedly use AppImage as the update artifact; `deb` / `rpm` serve only first-install distribution and do not participate in self-update; `upload-oss.sh` likewise force-validates that the update artifact must be AppImage when parsing update metadata.

Rpm targets the RHEL 8+ (glibc 2.28) baseline. Whole-package glibc floor is measured by ELF `GLIBC_*` symbol versions: bundled node-pty prebuilds and `bfs` / `ugrep` are 2.28, Electron 41's main binary is 2.25, and `rg` is musl static with no glibc dependency, giving overall floor = 2.28; Ubuntu 20.04+, Debian 10+, and RHEL 8+/9 all satisfy it, while CentOS 7, Ubuntu 18.04, and Amazon Linux 2 are unsupported. Rpm artifact filenames reuse the unified `artifactName` template, electron-builder writes rpm/deb with package-manager architecture names (`x86_64` / `amd64` / `aarch64`), Preview flavor carries the `_TEST` suffix; `ci-collect-artifacts` collection uniformly normalizes to `-linux-x64` / `-linux-arm64` naming (extension-independent, `.rpm` likewise), and `upload-oss.sh` collects by normalized names with extension patterns all including `.rpm`.

Beyond electron-builder's default rpm Requires set (gtk3, nss, libnotify, libXScrnSaver, libXtst, xdg-utils, at-spi2-core, libuuid), `rpm.fpm` appends `mesa-libgbm` and `alsa-lib`: those libraries are actual DT_NEEDED dependencies of the Electron ELF but absent from the default set, so minimized RHEL installs cannot start due to missing `libgbm.so.1` (measured in a rockylinux:8 container); they must append through fpm `-d`, not `depends`, which would replace the whole default Requires set. The rockylinux:8 smoke path is complete: rpm metadata (flavor package name / `x86_64` arch mapping), dnf dependency-resolution installation, headless `ELECTRON_RUN_AS_NODE` execution, bundled `bfs` / `ugrep` / `rg` execution, and full install-tree ELF glibc scan (max = 2.28) all pass.

## Key CI Variables

- `TARGET_OUTPUT_DIR`: the current pipeline's relative path for writing the shared directory, uniformly computed by `workflow.rules`
  - MR/Preview child `PIXCODE_ENV=test`: `@electron-preview/$CI_MERGE_REQUEST_SOURCE_BRANCH_NAME/`
  - Web/API/trigger `PIXCODE_ENV=test`: `@electron-preview/$CI_COMMIT_REF_NAME/`
  - MR/web/API/trigger production: `@electron/dev/<branch>/`
- `PIXCODE_CI_TMPDIR` / `NPM_CONFIG_CACHE` / `ELECTRON_CACHE` / `ELECTRON_BUILDER_CACHE`: job-local paths referencing the runner checkout. Preview triggers do not forward these parent default variables, avoiding trigger-stage absence of job-only `CI_PROJECT_DIR` fixing paths to roots such as `/.tmp` and `/.npm-cache`; child jobs re-resolve using their own pipeline's default definitions.
- `PIXCODE_CI_SHARED_ROOT`: host shared root used by macOS / upload (default `/Users/dev/shared/pixcode`)
- `PIXCODE_CI_TEST_REMOTE_ASSET_ROOT`: fixed shared root for Source Server resources when `PIXCODE_ENV=test` (default `/Users/dev/shared/ssh-remote-assets`); CI syncs the descriptor and four archives to `${PIXCODE_CI_TEST_REMOTE_ASSET_ROOT}/${VERSION}`, with corresponding access URL `http://intranet.example.invalid:12345/ssh-remote-assets/${VERSION}`
- `PIXCODE_CI_LINUX_CONTAINER_OUT`: Linux Docker in-container shared mount point (default `/output`)
- `PIXCODE_CI_WINDOWS_SHARED_ROOT`: Windows SMB root path (default `//172.16.0.10/shared/pixcode`)
- `PIXCODE_NATIVE_SEARCH_DEPS_ROOT`: shared deps root used by `ci:ensure-native-search-deps`. Platform jobs derive it automatically from the macOS, Linux container, and Windows roots above and usually need no separate configuration
- `PIXCODE_NATIVE_SEARCH_ALLOW_PUBLISH`: explicit backfill switch. All three platform packaging templates set it to `1`; other callers should set it only after confirming shared-deps write responsibility. Protected refs may backfill missing self-produced archives even when unset
- `LINUX_SHARED_OUTPUT_ROOT` (optional, Linux Docker only): overrides the in-container artifact collection root
- `OSS_BUCKET` / `OSS_PATH_PREFIX` / `CDN_DOMAIN`: variables needed for OSS upload and main CDN URL generation (repository `.gitlab-ci.yml` defaults: `cgx-public`, `zcode/electron/releases`, `pixcode.uthakkan.in`; overridable in GitLab CI/CD settings). CI URL validation, upload, and preload scripts' domain fallback is likewise uniformly `pixcode.uthakkan.in`. `CDN_DOMAIN` and `OSS_BUCKET` support comma lists corresponding in order; `OSS_PATH_PREFIX` supports single-value reuse or a same-count comma list. Upload/publish stages expand all targets; desktop packages no longer write these variables into configurable old generic feeds.
- `OSS_CONFIG_FILE`: optional, controls the configuration file each OSS target group uses when calling `ossutil`. It supports single-value reuse or a comma list equal in length to `CDN_DOMAIN`; when empty, the runner's default ossutil configuration is used. When old/new OSS AK/SK or regions differ, write AK/SK and region into corresponding configuration files and configure file paths in `CDN_DOMAIN` order.
- `CDN_PRELOAD_PROFILE` / `ALIYUN_CDN_PROFILE`: optional, controls the aliyun CLI profile `cdn-preload.sh` uses when calling Alibaba Cloud CDN OpenAPI. `CDN_PRELOAD_PROFILE` has higher priority; it supports single-value reuse or a comma list equal in length to `CDN_DOMAIN`. The preload script does not explicitly pass `--region`; region is decided by the corresponding profile or aliyun CLI default configuration, avoiding overwriting each profile's own endpoint configuration during multi-account migration.
- `CDN_PRELOAD_DOMAINS`: historical compatibility variable; current upload/preload paths no longer read it, and new OSS/CDN migration expands preload domains through the `CDN_DOMAIN` list.
- `PIXCODE_UPDATE_FEED_URL`: optional diagnostic variable limited to unpackaged development state, overriding the default update-check API with a complete server manifest API URL; packaged apps ignore this variable and the `--pixcode-update-feed-url` startup parameter, continuing to use the existing server manifest entry. Development-state overrides still write current `platform` / `device_mid` / `channel` query parameters and corresponding headers without switching to the old generic feed.
- Windows signing and certificate rotation: update authorization depends on the official HTTPS manifest, and downloaded files must pass manifest hash and valid Authenticode signature validation; new signers are not restricted by historical publisher DN, and users need no preinstalled certificate-rotation transition version. In-package `publisherName` serves only to activate custom validation and retain signature diagnostic information; see [Windows Update Trust Boundaries and Certificate Rotation](desktop/auto-update-service-manifest.md#windows-update-trust-boundary-and-certificate-rotation).
- `PIXCODE_ENV`: optional; `production` builds formal packages and `test` builds test packages. Test-package filenames append `_TEST`, and build-artifact Feishu notifications put the environment identifier in the card title; test-environment title background is red and formal-environment default blue. `publish-release.sh` rejects `PIXCODE_ENV=test` calls to the formal release API.
- `APPLE_ID` / `APPLE_PASSWORD` / `APPLE_TEAM_ID`: macOS notarytool notarization credentials
- `APPLE_SIGNING_IDENTITY` or `CSC_NAME`: macOS signing identity
- `APPLE_DEVELOPER_ID_APPLICATION_P12_BASE64` / `APPLE_DEVELOPER_ID_APPLICATION_P12_PASSWORD`: macOS Developer ID Application p12. When configured, macOS build jobs create a one-time keychain for the current job and import the p12; runtime presigning and electron-builder final signing both explicitly use that keychain, avoiding `errSecInternalComponent` when multiple jobs share the runner login keychain
- `CSC_LINK` / `CSC_KEY_PASSWORD`: Windows certificate environment variables, directly consumed by `electron-builder`
- `PIXCODE_FEISHU_NOTIFY_TOKEN`: required service token for build-artifact Card 2.0 notifications sent through the pixcode-internal generic Feishu notification service, matching the server configuration value; optional `PIXCODE_FEISHU_NOTIFY_BASE_URL` overrides the service address (default `http://intranet.example.invalid:3011`)
- `FEISHU_RECEIVE_ID` / `FEISHU_RECEIVE_ID_TYPE`: build-artifact notification recipient, passed to the notification service as explicit recipient; when unconfigured, falls back to the server-configured scenario default recipient
- `ZARA_RELEASE_NOTIFY_*`: Zara/Feishu sending configuration for release-success notifications, used only in `release:notify:feishu` for formal tag releases after `release:approve` release; CI defaults configure the receiving group and remote sending directory
- `FEISHU_RELEASE_APP_ID` / `FEISHU_RELEASE_APP_SECRET`: credentials for the release-notification-specific Feishu app "PixCode Release Notification", recommended as GitLab masked CI variables; when unconfigured, reads `.env` in the runner's local release-service directory (same two keys, path overridable by `FEISHU_RELEASE_ENV_FILE`); only when neither exists does it fall back to the old Zara sending path with a warning
- `RELEASE_NOTIFY_*`: new names for generic configuration in `ZARA_RELEASE_NOTIFY_*` (`VERSION`, `LATEST_YML`, `RECEIVE_ID`, `CHAT_ID`, `RECEIVE_ID_TYPE`, `RETRY_RECEIVE_ID`, `DRY_RUN`); new names take priority and old names remain usable
- `RELEASE_API_KEY` / `RELEASE_API_URL` / `RELEASE_API_KEY_TEST` / `RELEASE_API_URL_TEST` / `RELEASE_API_IDEMPOTENCY_KEY` / `RELEASE_API_CONNECT_TIMEOUT` / `RELEASE_API_MAX_TIME` / `RELEASE_API_TEST_RETRY_ATTEMPTS` / `RELEASE_API_RETRY_DELAY_SECONDS` / `RELEASE_STATUS`: variables `publish-release.sh` needs to call the backend release API (`RELEASE_API_URL` defaults to `https://pixcode.uthakkan.in/api/v1/releases`, `RELEASE_STATUS` defaults to `3`). Before calling the release API, `release:publish:gray` also executes `reset-release-rollout.sh`, which needs protected, masked `ROLLOUT_ADMIN_TOKEN`, defaults to calling `https://pixcode-api.z.ai/api-admin/v1/releases/gray`, and can be overridden through `ROLLOUT_API_URL` or `PIXCODE_RELEASE_GRAY_API_URL`; that request must use an HTTPS protected backend entry and send `Authorization: Bearer $ROLLOUT_ADMIN_TOKEN`. The script first reads current gray configuration, then submits complete `{ disabled: true, percentage: 0, device_mid_allowlist? }`, avoiding backend gray API rejection of partial payloads. When `RELEASE_API_URL_TEST` is configured, protected, masked `RELEASE_API_KEY_TEST` must also be configured; the script does not send production `RELEASE_API_KEY` to test domains. The same release request body continues best-effort POST to the test release API after the main `RELEASE_API_URL` succeeds; both endpoints use the same `Idempotency-Key` header, defaulting from release body and status or overridable through `RELEASE_API_IDEMPOTENCY_KEY`. The test API retries `3` times by default, with retry intervals exponentially backing off by `RELEASE_API_RETRY_DELAY_SECONDS` (default `5` seconds). The script validates pure configuration errors before the first network request: `RELEASE_API_TEST_RETRY_ATTEMPTS` allows `1..5`, `RELEASE_API_RETRY_DELAY_SECONDS` allows `0..300`, `RELEASE_API_CONNECT_TIMEOUT` allows `1..60`, and `RELEASE_API_MAX_TIME` allows `1..600`. Any endpoint ultimately returning non-2xx or curl transport failure fails the publish job and blocks subsequent CI, but the script does not automatically roll back an already successful main release API; the release owner must manually compensate with the same release metadata and idempotency key. Each POST defaults to a `10`-second connection timeout and `60`-second total cap; response bodies write to a `mktemp -d` temporary directory exclusive to each script execution and clean up on exit, avoiding concurrent publish jobs on shared runners deleting or cross-reading response files. `RELEASE_STATUS` allows only a single numeric status, with the gray job fixedly passing `3` and the full job fixedly passing `1`; publishing multiple states in one publish job through a list is forbidden. `CI_RELEASE_BRANCH=1` with `RELEASE_STATUS=1` fails by default; set `ALLOW_CI_RELEASE_STABLE_PUBLISH=1` only in explicitly approved release rehearsals.

## Key Scripts

- `scripts/assert-node-version.mjs`: ensures CI Node version meets repository requirements
- `scripts/ci-collect-artifacts.mjs`: collects current-platform build artifacts, update metadata, and blockmaps from `packages/desktop/dist`
- `scripts/notarize-macos.sh`: executed by `build:macos:*` after artifact collection for DMG Developer ID signing, notarization, stapler, and Gatekeeper acceptance; formal tag releases fail when Apple credentials or signing identity are missing, while non-formal paths may skip and retain unnotarized artifact naming for test troubleshooting.
  - When removing the `.unnotarized` suffix after notarization, synchronously update DMG size and sha512 referenced by `latest.yml` / `latest.yaml`; executing the script through a symlink path must also update, without silently skipping because the entry-path form differs.
- `scripts/upload-oss.sh`: uploads Electron versioned installers and parses the unique `latest.yml` to generate release metadata; it does not read or upload locale/legacy update manifests or overwrite the stable feed. Electron versioned paths are `oss://<bucket>/<path-prefix>/$VERSION/<platform>-<arch>/`, for example `.../3.3.3/macos-arm64/`; Source Server descriptor/archive enter the same version directory. When `CDN_DOMAIN` / `OSS_BUCKET` configure multiple values, each target group uploads the complete version directory and Source Server assets; release metadata uses the first CDN target group.
  - Formal macOS tag releases may upload only signed, notarized, and stapled `*.dmg`; if `*.unnotarized.dmg` remains in the shared directory, upload fails directly, avoiding Gatekeeper-incomplete installers entering the CDN.
  - The upload job also outputs `release-meta-*.json` (specified by `RELEASE_META_OUT`) for publish-stage aggregation; the formal release main path defaults to `darwin-aarch64`, `darwin-x86_64`, `windows-x86_64`, `windows-aarch64`, `linux-x86_64`, and `linux-aarch64`.
  - Manual Linux upload execution must have a valid `latest.yml` and generates release metadata from its AppImage `path` / `sha512`.
  - Through `EXTRA_UPLOAD_SOURCE_DIR` and `EXTRA_UPLOAD_FILES`, attach uploads of `source-server-release.json` and `pixcode-server-*.tar.gz`, writing them to `CDN_URLS_OUT` for preloading
- `scripts/cdn-preload.sh`: preloads uploaded CDN URLs. `upload-oss.sh` retains the first CDN URL group for release metadata while writing all domains to `cdn-urls-*.txt` by the `CDN_DOMAIN` target list; `release:preload:cdn` consumes versioned platform/architecture artifacts and Source Server URLs and preloads them. The script by default processes all URLs in the manifest with valid size and no longer skips small files by volume; `PRELOAD_MIN_BYTES` is only a manual debugging switch and filters by recorded file size only when explicitly set above 0. Alibaba Cloud OpenAPI region and CDN preload scope are managed by aliyun profiles and domain configuration; the script does not explicitly pass `--region` or `--Area`.
- `scripts/publish-release.sh`: reads `release-meta-*.json` to assemble a `{ releases: [...] }` request body and calls the backend release API. The gray job sends `status=3` and the full job sends `status=1`; when `RELEASE_API_URL_TEST` is configured, it dual-writes the test release API. The script executes no OSS feed upload.
- `scripts/notify-release-feishu.js`: reads `releaseNotes` in shared-directory `macos-arm64/latest.yml`, validates manifest version matches notification version, then uses the dedicated Feishu app to directly call Feishu OpenAPI (tenant_access_token + im/v1/messages) and send a Card 2.0 interactive card (falling back to Zara without credentials); Tag pipelines use `CI_COMMIT_TAG`, and non-Tag release drills must explicitly set `ZARA_RELEASE_NOTIFY_VERSION`. It supports comma-separated multi-group recipient configuration, recipient-level stable `uuid`, continuing to send after failed groups, and precise resend through `RELEASE_NOTIFY_RETRY_RECEIVE_ID` (old name `ZARA_RELEASE_NOTIFY_RETRY_RECEIVE_ID`). `RELEASE_NOTIFY_DRY_RUN=1` (old name `ZARA_RELEASE_NOTIFY_DRY_RUN`) outputs only card JSON and payload size without calling the Feishu API
- `scripts/notify-feishu.mjs`: build-stage artifact notifications sending self-assembled Feishu Card 2.0; the title shows build status, environment, architecture, and branch, the body shows submitter and commit information, and bottom buttons open artifact or failed Job URLs; card failures are swallowed by the CI wrapper script without blocking the main pipeline

## CDN and Auto-Update Manifest Caching

- The sole `latest.yml` update manifest enters versioned platform/architecture directories and includes `releaseNotesByLocale`; the same version directory should be treated as immutable assets. Current CI generates no locale or old generic stable feed copies.
- If the CDN has not finished preloading the new version directory after the server manifest publishes, clients may briefly fail downloads, so `publish` must wait for `release:preload:cdn` success.

## Troubleshooting Focus

- If `prepare:desktop-runtime` fails, first inspect URLs printed in download logs; usually external-network access or upstream release-asset changes
- If `build:remote:assets` fails, prioritize checking whether `node/<platform-arch>` exists under `packages/desktop/mock-cdn/releases/<version>/` and runner network access to upstream binary download sources
- If macOS notarization fails, first confirm the three `APPLE_*` variables are complete and the runner can execute `xcrun notarytool`
- If the upload stage errors on missing update metadata, prioritize checking whether `latest.yml` exists under the corresponding platform directory in the shared directory
- If a platform has no artifacts, prioritize checking whether filenames under `packages/desktop/dist` still follow the `PixCode-{version}-{os}-{arch}` convention
- If files are missing from the shared directory, first confirm the build job's `CI_ARTIFACT_OUTPUT_DIR` points to the runner's actually mounted shared path
