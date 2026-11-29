# Write Tool

## position

`Write` creates a file or completely overwrites a local file.

## Enter contract

`Write` inputs are strictly objects:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `file_path` | `string` | Yes | The path to be written; the relative path is parsed according to session cwd, and the absolute path will be normalized and handed directly to the file system adapter |
| `content` | `string` | Yes | Complete file content |

Design requirements:

- `Write` is to write the complete content, not patch.
- `file_path` will be standardized into an absolute path at runtime; the relative path is based on the session cwd, and the host process cwd of the adapter cannot be used implicitly.
- Before modifying existing files, you must first `Read`.
- It is recommended to use `Edit` when modifying existing files, because `Edit` only conveys diff semantics.
- When overwriting an existing text file, `Write` must reuse the original `encoding` and `lineEndings` metadata returned by `FileSystemPort.readTextFile`, giving priority to retaining legacy encodings such as GB2312 / GBK / GB18030; the default for new files is UTF-8.
- If the complete write content contains characters that cannot be represented by the original encoding, the filesystem adapter must fail and retain the original file, and is not allowed to silently replace with `?` or write bad bytes.
- Models should not be allowed to default to new documentation or READMEs unless explicitly requested by the user.

## Output contract

Output:

| Field | Type | Description |
| --- | --- | --- |
| `type` | `create | update` | Whether to create a new file or overwrite an existing file |
| `filePath` | `string` | Write path |
| `content` | `string` | Content written |
| `structuredPatch` | `Hunk[]` | Display diff hunk |
| `originalFile` | `string | null` | Original content, new file is `null` |
| `gitDiff` | optional object | The remote scenario can come with git diff |

The visible results of the model are short texts:

- New: The file has been created.
- Update: The file has been updated.

Full content and diffs are left to the UI, auditing and artifacts, not directly plugged into model responses.

Current minimum implementation requirements:

- `structuredPatch` must be generated after successful writing for TUI and debug event display.
- TUI only displays a limited number of lines of red/green diff preview: renders line number gutter, `+`/`-` tags and the entire line of red and green background by hunk lines; does not treat this UI projection as a model visible contract.
- The first version of TUI preview does not provide syntax highlighting, word diff, editing in permission pop-up windows or complete review UI; these capabilities require independent spec and testing.
- The visible results of the model are still serialized by result budget; UI diff display is an additional projection and should not be reversely parsed by business logic.

## Behavioral semantics

Core process:

1. Press session cwd to expand relative paths and normalize to absolute paths.
2. The current version does not hard reject paths outside the workspace, but only retains absolute path normalization; the filesystem permission adapter will subsequently take over the ask/deny policy for writes outside the workspace.
3. Locate the parent directory.
4. Do a secret check on the content, especially the team memory file.
5. Check the edit deny rule.
6. If the file already exists, it is required that the file has been read completely before.
7. Prevent stale writes through mtime and read cache.
8. Create the parent directory.
9. Optional recording of file history for undoing or auditing.
10. Read the current file synchronously again and confirm that it has not been modified concurrently.
11. Write the complete content in the original encoding; PixCode will currently pass the `lineEndings` metadata of the existing file back to the adapter to preserve the existing line wrapping style. Fails when it cannot be encoded to the original encoding and does not downgrade to lossy replacement.
12. Notify LSP and IDE files that have been updated.
13. Update `readFileState` with new content and new mtime.
14. Return create/update results and display diff.

## Permission model

`Write` is a writing tool. It is not read-only by default and is not concurrency safe.

Permission judgment comes from unified filesystem write permission:

- edit deny rules take precedence.
- Internal editable paths such as plan and scratchpad can be directly allowed.
- Sensitive directories such as `.claude/**` only allow session scoped special rules to bypass security checks.
- Enter ask for dangerous files, dangerous directories, Claude settings, and suspicious Windows paths.
- In `acceptEdits` mode, writing in the workspace can be allowed.
- explicit edit allow can allow.
- Defaults to ask, and provides `acceptEdits` or new working directory suggestions.

PixCode should classify create/update as a `workspace` side effect, and explicitly declare that existing files may be overwritten.

## Checksum error

Failure paths include:

- Team memory secret check failed.
- The path is hit by edit deny rule.
- The existing file has not been read.
- Existing files are read only in partial view.
- The file has been modified by the user, formatter, or linter since it was last read.
- UNC path does not perform advance I/O and leaves it to permission processing.
- File system errors during writing bubble up.

These errors should retain the original cause. The expected failures of the handler are distinguished by numbers `errorCode` (see the next section); if permission is denied, use the permission link.
File system I/O errors are thrown as is and are not listed below.

### Text seen by the model (2026-11-14)

The following failures are returned by the handler `{ result: false, errorCode, message }`, and the executor is packaged into `<tool_use_error>…</tool_use_error>`;
The app displays the original text without tags. The checks are all in the handler, after permissions, and the timing remains unchanged. `<file_path>` is the original value passed in by the model.

| condition | errorCode | text |
| --- | --- | --- |
| There is an existing file that has not been read; or the latest view is a partial view (Read only returns one page, only a reference is given when compressing and filling, MEMORY.md that is truncated and injected into the context) | 2 | `File has not been read yet. Read it first before writing to it.` |
| Modified since read | 3 | `File has been modified since read, either by the user or by a linter. Read it again before attempting to write it.` |
| The target is a directory | 17 | `<file_path> is a directory, not a file. To create a file inside it, include the file name in file_path.` |
| The target exists but is not a regular file | 18 | `<file_path> exists but is not a regular file (a device, FIFO or socket). Write only creates or overwrites regular files.` |

Truncate the injected MEMORY.md instead of writing "Only read the beginning, use Edit instead": PixCode's Edit also requires you to read it in full (03-edit.md) first, follow that sentence
will fail again; "Read first" holds true for both Write and Edit.
Directories and non-ordinary files originally returned the file system layer's `Cannot read directory as text file: <path>` / `Cannot read non-file path as text: <path>`,
The model cannot tell that `file_path` is written incorrectly. If the encoding of an existing file cannot be read, a file system error will still be thrown and the text will remain unchanged.

Reason for repair: These failures were originally thrown exceptions without `<tool_use_error>`; similar failures in Edit always had labels, and the two tools were inconsistent.

## PixCode design conclusion

## Implementation status (2026-05-08)

| Capabilities | Status | Description |
| --- | --- | --- |
| Basic creation/overwriting | implemented | Currently `Write` has read the original content through `FileSystemPort`, written the complete content and generated `structuredPatch`. |
| Relative paths are resolved according to session cwd | implemented | Current path resolution does not depend on the host process cwd. |
| Workspace external path hard interception | disabled | The current version only normalizes the path and does not reject writes outside the workspace in the core path-policy; the reason is that the subagent needs to operate external warehouses or files according to user instructions, and fine-grained ask/deny subsequently converges to the filesystem permission adapter. |
| Model Visible Usage Guidance | in progress | Additional guidance for this round: `Read` before modifying existing files, give priority to `Edit` to modify existing files, and do not actively create documents. |
| Model-visible short results | in progress | This round serializes `Write` success results into short confirmation text, leaving full content and diff only for structured output / UI projection. |
| existing file read-before-write | missing | The current runtime has not yet required the existing file to be completely `Read` first. |
| stale write protection | partial | Currently relies on single read and write protection of `FileSystemPort.writeTextFile(expectedRevision)`, but lacks unread, partial read and mtime/content comparison based on read cache. |
| file history / LSP / IDE notifications | missing | The file history and editor notification links have not been connected yet. |
| secret/settings/dangerous path verification | missing | Currently, it mainly relies on general path policies and permission statements, and has not yet covered special file security verification. |

This round only implements model guidance and short result serialization; read cache, stale guard and security verification will be completed in subsequent stages.

`Write` cannot be a direct shell of `fs.writeFile`. It needs to be a controlled file mutation pipeline:

- The business layer only submits `WriteFileIntent`.
- `FileMutationService` is responsible for read cache verification, mtime/content comparison, diff generation, history and LSP notification.
- `FileSystemPort` is responsible for mkdir, stat, read, and atomic write.
- `FileSystemPort` is the writing capability boundary; both Node local writing and PixCode app-server `fs/write_text_file` must implement the same contract.
- `PermissionPort` is responsible for workspace, dangerous path, mode and rule judgment.
- The read cache must be updated after successful writing, otherwise `Edit` will misjudge stale next time.
- Tests must cover unread writes, partial read, mtime false positives, file non-existence creation, path permissions and newline preservation.
