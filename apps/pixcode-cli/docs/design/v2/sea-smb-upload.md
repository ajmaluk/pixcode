# SEA SMB Upload

## background

`docs/design/v2/sea-cross-target-packaging.md` has defined the first 6 SEA binaries:

- `pixcode-darwin-arm64`
- `pixcode-darwin-x64`
- `pixcode-linux-arm64`
- `pixcode-linux-x64`
- `pixcode-windows-arm64.exe`
- `pixcode-windows-x64.exe`

These files are generated in `packages/cli/dist` and need to be uploaded to the internal SMB share when publishing.
`pixcode/deps/pixcode-cli-<version>` directory. `<version>` must come from the repository root `package.json`
The `version` is consistent with the CLI version source.

## Target

- Provides a Node.js script that can be run independently to upload 6 SEA binaries.
- Upload to the mounted SMB directory `/Volumes/shared/pixcode/deps/pixcode-cli-<version>` by default.
- Check whether the target version directory already exists before uploading.
- When the target version already exists and `--force` is not passed, the user will be interactively prompted to give up or force the update.
- Display file-level and total-level progress during the upload process.
- Supports overriding the dist directory, target root directory, SMB URL label and version number through parameters to facilitate testing and temporary release.
- Do not add `PIXCODE_*` environment variables and do not write SMB passwords to repositories, logs, command line examples or test fixtures.

## non-target

- Does not implement a full release pipeline, signing, checksum manifests or package manager releases.
- Does not implement SMB protocol client. The script only writes to mounted shares via the Node.js file system API.
- Does not automatically save, read or print SMB passwords. Credentials are handled by the operating system SMB mount, keychain, or administrator process.
- Do not automatically create a local directory with the same name when the default path lacks `/Volumes/shared` to avoid accidentally copying products to the local fake mount point.

## User interface

- `node packages/cli/scripts/upload-sea-smb.mjs`
- `node packages/cli/scripts/upload-sea-smb.mjs --force`
- `node packages/cli/scripts/upload-sea-smb.mjs --dest-root /Volumes/shared/pixcode/deps`
- `node packages/cli/scripts/upload-sea-smb.mjs --dist packages/cli/dist`
- `node packages/cli/scripts/upload-sea-smb.mjs --version 0.12.3`
- `pnpm --filter @pixcode/cli upload:sea`

default value:

- SMB URL tag: `smb://10.0.0.100/shared` (host can be overridden via `INTRANET_MACHINE_HOST`)
- Mount root: `/Volumes/shared`
- Target root directory: `/Volumes/shared/pixcode/deps`
- Version directory: `pixcode-cli-<root package version>`

`--smb-url` is only used for error prompts and target descriptions in logs. It does not participate in authentication and does not include passwords.

## Upload contract

The script must get the complete file list from `supportedTargets` and `outputBinaryName()` to avoid handwriting 6
The product name drifts with the packaging contract.

Upload process:

1. Read the `version` of the root `package.json`, or use `--version`.
2. The verification version string cannot be empty, cannot contain path separators or `.` / `..` directory names.
3. Verify that all six SEA binaries under `packages/cli/dist` exist and are ordinary files.
4. Verify that the default mounting root `/Volumes/shared` already exists; a customized `--dest-root` can be created as needed.
5. Create the target root directory.
6. If `pixcode-cli-<version>` already exists:
   - `--force`: Continue to force the update.
   - Interactive TTY: Prompt user to choose `abandon` or `force`.
   - Non-interactive: abort and prompt for `--force`.
7. First copy to the temporary staging directory under the same target root directory.
8. Replace the target version directory after the staging copy is completed to reduce the exposure time of semi-finished products.
9. After the upload is completed, the target directory, number of files, and total bytes are output.

The replacement strategy for forced updates is to delete the existing version directory and rename the staging directory to the final directory.
The deletion scope must be limited to the `pixcode-cli-<version>` directory, and deletion of the target root directory or any upper directory is not allowed.

## Progress Contract

When copying, the number of bytes must be counted based on the stream chunk, and the output is:

- Current file serial number and file name.
- Number of bytes copied for the current file / file size.
- Total bytes copied / total size.
- Total percentage.

Single line refresh can be reused under TTY; discrete progress lines are output under non-TTY to avoid no output for a long time.

## Error behavior

- Root `package.json` does not exist, cannot be parsed, or `version` is invalid: abort.
- Missing either SEA binary: abort with prompt to run `pnpm --filter @pixcode/cli build:sea` first.
- Default SMB mount root does not exist: abort and prompt to mount `smb://10.0.0.100/shared` first.
- The target version already exists and the user chooses to give up: the target directory is not modified and the exit is successful.
- Target version already exists and non-interactive and `--force` has not been passed: Abort.
- Staging copy failed: clean up the staging directory and keep the existing version directory.
- rename or delete failure: throw up the original error reason, formatted by CLI boundaries.

## Test coverage

- Parameter parsing, including default values, `--force`, `--dest-root`, `--dist`, `--version` and unknown parameters.
- Version directory names come from root `package.json`, and path traversal versions are rejected.
- The SEA binary list comes from the `supportedTargets` mapping, and an error will occur if the file is missing.
- Files will not be copied when `abandon` is selected for an existing version directory.
- Replace the target directory when selecting `force` or passing `--force` for an existing version directory.
- The copy process emits progress events and preserves file contents.
- The `/Volumes/shared` fake directory is not created by default when the mount root is missing.
