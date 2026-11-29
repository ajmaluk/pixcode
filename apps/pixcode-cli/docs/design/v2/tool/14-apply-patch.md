# ApplyPatch Tool

## position

`ApplyPatch` is a structured file patching tool for verifiable edits of multiple lines, multiple hunks or multiple files. It is not a free text script, nor is it a shell command.

## Enter contract

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `patch_text` | `string` | Yes | Complete patch text, must contain `*** Begin Patch` and `*** End Patch` |

Supported file operations:

- `*** Add File: <path>`: Add a new file, and subsequent content lines must start with `+`.
- `*** Update File: <path>`: Update an existing file, followed by one or more `@@` hunks describing local modifications.
- `*** Move to: <path>`: Immediately after the Update header, write the updated content to the new path and delete the old path.
- `*** Delete File: <path>`: Delete existing files.

Update hunk semantics:

- `@@` starts a hunk; `@@ some context` can provide additional positioning anchors.
- Lines starting with spaces are context lines and must participate in old content matching.
- Lines starting with `-` are old lines.
- Lines starting with `+` are new lines.
- `*** End of File` can be used as an EOF anchor point, matching from the end of the file first.

## Output contract

| Field | Type | Description |
| --- | --- | --- |
| `files` | array | The path, operation type, diff, and number of added and deleted lines of each affected file |
| `structuredPatch` | array | Display of all files using diff hunk |
| `summary` | string | Short summary, such as `M src/a.ts`, `A src/b.ts` |

Model visible results only return short acknowledgments and file summaries; full diff goes into structured output, permissions UI, events and debug projections. TUI diff preview shares the same set of structured hunk projections and Shiki token highlighting paths as `Edit`, and degrades to a plain text diff on failure.

## Behavioral semantics

Core process:

1. parse patch envelope and all file sections.
2. Normalize the relative path to the absolute path under session cwd.
3. Verify all documents first, and do not write while verifying.
4. Update hunk matches in LF Unicode logical content; the original file encoding and lineEndings are retained when writing back, including legacy Chinese encodings such as GB2312 / GBK / GB18030.
5. The matching strategies are exact, trimEnd, trim, and Unicode punctuation normalization in order. No cross-file searches or open-ended semantic guessing.
6. When any hunk cannot be found, the path is illegal, the file status does not meet the operation type, or the parser fails, the entire patch fails without any file side effects.
7. After all verifications are successful, a diff of each file is generated, and the edit permission is entered for approval.
8. If any file encoding is not supported, is suspected to be binary, or the patched content cannot be encoded back to the original encoding, the entire patch must fail and no file will be written.
8. After approval, press the file to apply writing and deletion.

## Permission model

`ApplyPatch` and `Edit` / `Write` share the `edit` permission:

- `readOnly=false`
- `destructive=false`
- `concurrentSafe=false`
- `sideEffectScope=workspace`
- `riskLevel=medium`
- `needsApproval=true`

The permission pattern sources are all affected paths in patch.

## Checksum error

A stable error code or structured context must be provided:

- patch is missing begin/end markers.
- patch is empty.
- file section header is invalid.
- update target does not exist.
- delete target does not exist.
- update hunk cannot find expected lines.
- Verification of any file in a multi-file patch failed.

No other files that have been verified successfully may be written to on failure.

## PixCode design conclusion

`ApplyPatch` solves the problem that `Edit.old_string` is easily affected by line numbers, tabs, newlines and long string copying. It limits compatibility to local diffs through structured hunks, context lines, and prevalidation. It is not a replacement shell for Python/sed replacement scripts, but a first-class tool that is uniformly managed by permissions, trace, adapter and diff UI.
