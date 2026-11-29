# TMPDIR Write Consolidation Spec

## Background

The system temporary directory may have its permissions restricted by the host environment, a sandbox, or enterprise security policy. If PixCode's main product paths depend on writing to `TMPDIR` / `os.tmpdir()`, log export, feedback upload, clipboard image reading, checkpoint building, or command output persistence will fail in some environments.

## Goals

- Except for the Bash output exception below, controllable PixCode temporary/persistent files land under the data root directory, by default `~/.pixcode`.
- Bash output prefers the system temporary directory, and when the directory is unavailable reuses the original output implementation under the data root.
- Historical files are not migrated and the old `TMPDIR` layout is not additionally scanned; existing output references still read by their actual paths.
- This change does not modify the remote asset fallback, nor the official iOS / Android simulator plugin paths.

## Path Spec

| Scenario                              | New path                                                                                                           | Lifecycle                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| pixcode-cli Bash persistent output    | `<os.tmpdir()>/pixcode-bash-<random identifier>/<session>/<tool>-stdout.log`; degrades to `<storageRoot>/cli/exec` | Named temporary file, follows the foreground/background retention rules, accepts system cleanup |
| pixcode-cli clipboard image           | `~/.pixcode/clipboard`                                                                                             | Deleted after a single read                                                                     |
| Log export staging                    | `~/.pixcode/export-log-stage`                                                                                      | Deleted after packaging completes; residue is allowed on abnormal exit                          |
| Log export result                     | `~/.pixcode/export-log`                                                                                            | User-visible export result, retained by default                                                 |
| feedback attachments and log packages | `~/.pixcode/feedback`                                                                                              | Deleted after upload completes                                                                  |
| Git checkpoint temporary index        | `~/.pixcode/git-checkpoint-index`                                                                                  | Deleted after checkpoint building completes                                                     |
| Desktop editor icon conversion        | `~/.pixcode/editor-icon`                                                                                           | Deleted after a single conversion                                                               |

## Constraints

- The business subdirectory must be prepared before writing; do not rely on `mkdtemp` to automatically create the parent directory. When Bash's system tmp parent directory does not exist, degrade on `ENOENT` without creating the system tmp root itself.
- Short-lifecycle directories must use a single-use unique subdirectory and be cleaned in `finally` at the end; Bash retained output is not deleted when the adapter closes.
- Cleanup failures must not affect the main flow result. Bash tmp output is not yet included in App storage usage statistics or cleanup; the other directories follow the existing management scope.
- Bash's custom `PIXCODE_STORAGE_DIR` / `storageRoot` is also only a degradation location; other files still prefer the resolved `storageRoot`.
- The service / desktop side uses the existing data base dir semantics, landing by default at `~/.pixcode`, and at `{dataBaseDir}/.pixcode` when `PIXCODE_DATA_BASE_DIR` is configured.

## Bash Output Exception

Recursive searches of the data directory would read output files being written; the search results would then be written back to the same file, forming a self-reference. The main app and workflow sub-runtimes inject `bashOutputTempDir = os.tmpdir()` into the execution adapter. Each adapter asynchronously creates a private directory with `mkdtemp` on demand and reuses only successful creation results; direct calls without that option keep the original behavior. Shell initialization snapshots, startup scripts, and non-Bash output continue to use the original `outputRootDir`.

The output file must actually be created and opened; `access` pre-checks must not be used. Only `EACCES`, `EPERM`, `EROFS`, `ENOENT`, `ENOTDIR`, `ENOSPC`, and `EDQUOT` during the tmp preparation stage may degrade. Degradation calls the original `<storageRoot>/cli/exec` file preparation logic; other errors and degradation failures end along the existing failure path. After a command starts, paths are not switched and it is not rerun. When degraded or when directly searching tmp, self-reference may still occur; that risk is not part of this fix's commitment.

The actual path may be published only after file preparation completes. Foreground/background, monitoring, results, and the file entry share that path and the already-opened fd, stdout/stderr continue to write directly to the same file, and the output encoding is parsed only once. Cancellation or closing during preparation must release the handle and prohibit spawn. Foreground small output and over-limit files follow best-effort cleanup, while large output and background files follow the retention rules; they are not unlinked, not archived on exit, and are not guaranteed to be readable after system cleanup or restart, without changing the 5 GiB / 5-second soft thresholds.

## Non-Goals

- Do not clean up existing `$TMPDIR/pixcode-*` residue.
- Do not modify the remote asset cache fallback.
- Do not modify the data directories of `apps/pixcode-cli/packages/ios-simulator-plugin` and `apps/pixcode-cli/packages/android-emulator-plugin`.
