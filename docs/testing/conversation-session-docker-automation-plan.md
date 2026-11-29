# Conversation Session Docker Automation Plan

This article defines how V4 conversation formal E2E enters Docker automation. The historical running records of the legacy suite are only used as background and no longer represent the access status of the current V4 preset.

## Target

- Enable cases with a current V4 formal contract and evidence of Docker `replay-isolated` to be run with a single command inside the `Dockerfile.desktop-e2e` container.
- The default container smoke is temporarily kept lightweight to avoid one-time expansion of the default access control duration and instability.
- In the future, only specs that meet both the local default path and Docker `replay-isolated` can be added to the Docker conversation suite.

## Docker Presets

The ordinary suite name is `conversation-session-verified`, which only covers the V4 direct-root formal spec that has obtained Docker `replay-isolated` green evidence on the current code and fixture.

As of 2026-08-10, `conversation-session-verified` is currently empty, and when called the script will explicitly fail and prompt for single-spec admission first, rather than silently running an empty collection or the wrong old path. Assistant Preview Cards has completed manual review, formal promotion and local replay, but its single spec Docker attempt failed due to Docker Hub token request `EOF` when parsing the `docker/dockerfile:1.7` image configuration, and has not yet entered WDIO `replay-isolated` execution, so it cannot be registered as verified.

CDD01 has moved into the formal path, but single spec Docker `replay-isolated` runs
`packages/desktop/.e2e-artifacts/desktop-e2e-20260810-122428-44907/summary.md` is `0/1 failed`:
When copying `.zcode/v2`, a race condition occurs with the atomic writing of `setting.json`, and the `setting.json.lock` disappears instantaneously, resulting in
`ENOENT`. This failure has entered WDIO, is not an infrastructure block, and is not green admission evidence, so it cannot be registered as verified.

2026-08-11 Fix the copy filtering and re-execute the same spec.
`packages/desktop/.e2e-artifacts/desktop-e2e-20260811-080633-76555/summary.md` is `1/1 passed`,
Confirmed that atomically written lock/temp files in `setting.json` will no longer block migrations. This artifact currently only proves
`replay-isolated` passes; it will not be written until manual review and formal admission apply are completed.
`conversation-session-verified` preset.

History `conversation-session-admission`, `conversation-session-needs-docker-fix` and `conversation-session-tool-cross-product` presets have been removed. When you need to locate a certain case, use `E2E_SPEC` to specify the direct-root spec; only after obtaining green evidence can you use `e2e:docker:admit` to register into the verified collection.

| Spec                                                                                                                      | Migration Status |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-amend.test.ts`            | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-artifacts.test.ts`        | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-compile.test.ts`          | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-confirm.test.ts`          | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-cross-session.test.ts`    | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-english-dark.test.ts`     | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-lookup.test.ts`           | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-notify.test.ts`           | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-overflow.test.ts`         | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-questions.test.ts`        | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-restart.test.ts`          | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-resume.test.ts`           | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-run-pane-details.test.ts` | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-run-permissions.test.ts`  | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-run.test.ts`              | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-save-from-chat.test.ts`   | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-save-window.test.ts`      | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-snippet.test.ts`          | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-stop.test.ts`             | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-transcript.test.ts`       | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on-user-choice.test.ts`      | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-always-on.test.ts`                  | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-disabled.test.ts`                   | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-gray-on-demand.test.ts`                  | verified         |
| `./test/e2e/conversation-session/workflows/conversation-session-dynamic-workflow-holes.test.ts`                           | verified         |

<!-- conversation-session-verified-table-end -->

Run entry:

```bash
pnpm run test:e2e:container:conversation
```

respectively equivalent to:

```bash
E2E_SPEC_PRESET=conversation-session-verified pnpm run test:e2e:container
```

## Suite batch run strategy

`conversation-session-verified` can be used as a batch regression entry only after at least one V4 formal case has completed Docker admission. The script passes the spec in the suite as comma-separated `PIXCODE_E2E_SPEC` to the same WDIO run, reusing the same image, the same container startup, and the same desktop app / agent server build.

A single spec Docker run is only used for admission proof and failure location:

- Before a new case enters the suite, run `replay-isolated` alone to confirm its own fixtures, file system and
  The Docker environment is closed loop.
- After entering the suite, run `pnpm run test:e2e:container:conversation` for regular CI and batch verification.
- Only true capture, fault injection, performance/timing sensitive, polluting global configuration or requiring special network/file system
  case, it can be split into independent preset or independent Docker to run.

## Single Case Admission

Adding a new official spec does not directly change the preset. First use a single spec to prove under Docker disconnection replay:

```bash
E2E_SPEC=./test/e2e/conversation-session/<case>.test.ts \
  pnpm run test:e2e:container
```

Do not set `SKIP_IMAGE_BUILD=1` when entering the new spec for the first time: the Docker image will copy the current working tree. In the old image
When there is no new spec or new fixture, WDIO will report `pattern ... did not match any file`. same one
After the image already contains this spec, subsequent reruns are suitable for acceleration using `SKIP_IMAGE_BUILD=1`.

After passing, register into `conversation-session-verified`:

```bash
pnpm --filter @pixcode/desktop e2e:docker:admit -- \
  --spec ./test/e2e/conversation-session/<case>.test.ts \
  --verified \
  --artifact packages/desktop/.e2e-artifacts/<run-id> \
  --apply
```

`e2e:docker:admit` will synchronize `scripts/test-desktop-e2e-container.sh` and the suite table of this article.
It only accepts spec under the official path; `manual-review/pending` still prohibits direct entry into the Docker preset.
Table access is verified by column structure and closing tags, and does not rely on the number of horizontal lines in the separator or the empty line before the tag.
The new verified row must be continuous with the table header and existing rows, and cannot be separated into extra-table text by blank lines generated by formatting;
Write the LF/CRLF line breaks of the reserved document, and register the same spec repeatedly without adding new lines.

## Historical running records (invalid legacy paths)

The following records occurred before the V4 formal directory reorganization, proving the Docker behavior of files and fixtures at that time. The relevant spec has since been moved to `manual-review/pending`, so these results cannot be registered as verified evidence of the current V4 direct-root formal, nor can they be reverted to the preset path.

2026-06-24 Execute `pnpm run test:e2e:container:conversation` on `staging`, product directory:
`packages/desktop/.e2e-artifacts/desktop-e2e-20260624-103921-58999`.

This verification ran the 13 conversation-session specs under Docker `replay-isolated`:
8 passed and 5 failed. The failing items were moved into the now-removed `needs-docker-fix` preset, and the 8 passing items were moved into the old green preset; neither is the current V4 verified set.

2026-06-24 Executed on `staging`
`SKIP_IMAGE_BUILD=1 SKIP_DRIVER_PREFETCH=1 pnpm run test:e2e:container:conversation`,
Product directory: `packages/desktop/.e2e-artifacts/desktop-e2e-20260624-105312-79607`.

This verification ran 8 green specs under Docker `replay-isolated`: 8 passed and 0 failed.
Total time taken 3 minutes and 35 seconds.

2026-06-24 Executed on `staging`
`E2E_SPEC=./test/e2e/conversation-session/execution/conversation-session-running-actions.test.ts pnpm run test:e2e:container`,
Product directory: `packages/desktop/.e2e-artifacts/desktop-e2e-20260624-110228-90545`.

After rebuilding the Docker image using the current working tree this time, `conversation-session-running-actions` single spec
Passed under Docker `replay-isolated`: 1 passed, 0 failed, WDIO took 19 seconds.

2026-06-24 Executed on `staging`
`SKIP_IMAGE_BUILD=1 SKIP_DRIVER_PREFETCH=1 pnpm run test:e2e:container:conversation`,
Product directory: `packages/desktop/.e2e-artifacts/desktop-e2e-20260624-110705-92301`.

This verification has run 9 green specs under Docker `replay-isolated`, including the newly added
`conversation-session-running-actions`: 9 passed, 0 failed, total WDIO time was 3 minutes and 54 seconds.

2026-07-09 Executed on `feat/markdown-table-inline-scroll`
`E2E_SPEC=./test/e2e/conversation-session/presentation/conversation-session-markdown-table-enhanced-scroll.test.ts pnpm run test:e2e:container`.

This time Docker admission did not go into WDIO replay: Image build phase `apt-get install` from `deb.debian.org`
`400 Bad Request [IP: 198.18.0.158 80]` continues to be returned when pulling multiple Debian packages, and the build is in
The system dependency installation layer of `Dockerfile.desktop-e2e` fails with exit code 100. This result cannot be used as
Docker replay conclusion of `conversation-session-markdown-table-enhanced-scroll`; case is currently completed
Formal path, local default replay, case-local fixture replay and `e2e:fixture:check`.

2026-07-09 This case did not obtain Docker admission. `verified-local-docker-skipped` only means that the official path and local replay have been corrected at that time, but does not mean that Docker `replay-isolated` has been verified; to enter the current verified set, you must rerun a single spec admission based on the current direct-root spec, manifest and fixture.

## Network and remote control boundary

- By default, `E2E_NETWORK_MODE=replay-isolated` is used, and the real DeepSeek upstream is not accessed in the container.
- This suite only covers the desktop `desktop-continuous` conversation behavior.
- The recovery semantics of `web-remote-replayable` of mobile phone `/remote` are not verified by this suite, and it is still a remote control special regression.

## Subsequent access rules

Before adding a new spec to `conversation-session-verified`, you need to meet the following requirements:

1. The spec has been migrated from `manual-review/pending` to `packages/desktop/test/e2e/conversation-session/`.
2. The target spec passes under the local default path.
3. The target spec under Docker `replay-isolated` passes, and the artifact path is retained in the run record or PR description.
4. `docs/testing/conversation-session-e2e-coverage-matrix.md` already points to the default path.
5. Use `e2e:docker:admit` to register into the `conversation-session-verified` preset.

The spec under `manual-review/pending` prohibits directly adding Docker preset.
