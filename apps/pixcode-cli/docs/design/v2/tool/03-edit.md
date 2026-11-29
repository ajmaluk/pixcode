# Edit Tool

## position

`Edit` does exact string replacement on a file.

## Enter contract

`Edit` inputs are strict objects:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `file_path` | `string` | Yes | The absolute path to be modified |
| `old_string` | `string` | is | the original text to be replaced |
| `new_string` | `string` | Yes | The replaced text must be different from `old_string` |
| `replace_all` | `boolean` | No | Whether to replace all matches, default `false` |

Design requirements:

- The model must use `Read` at least once before calling `Edit` in this session. The current read cache guard of the runtime has not yet been implemented, but the provider-visible prompt must first express this constraint to avoid blind writing of the model.
- `old_string` must come from the actual file content in the `Read` output and cannot be prefixed with a line number.
- The current format visible to the `Read` model is `<lineNumber>: <fileContentLine>`; the model must discard the line number, colon and first space when copying from the Read result, leaving only the actual content after it. The actual content itself, if it begins with a tab or a space, must be left intact.
- `Edit` must be compatible with the old `Read` output format `<lineNumber>\t<fileContentLine>`, which is used for historical dialogue, log playback and model copying of old results.
- When a model edits text copied from a Read output, it must preserve exact indentation, tabs, spaces, and context as follows the line number prefix.
- `Read` presentation to the model, `Edit` matching and diff generation uniformly use LF logical content; Windows CRLF files are recorded by the filesystem adapter with `lineEndings=CRLF` when reading, and CRLF is restored when writing back. Models do not need, and should not, hand-write `\r\n` in `old_string`.
- Both `old_string` and `new_string` are Unicode logical literals copied or derived from the `Read` result. The filesystem adapter is responsible for decoding and writing back the original encoding of legacy encodings such as GB2312 / GBK / GB18030; the model should not be transcoded and then edited through Bash, Node, Python, iconv or sed.
- `Edit` gives exact match as first priority. Enabling conservative compatible matchers is only allowed if exact matching fails; all matchers must return the true old string in the file, and the final candidate must be unique.
- Allowed compatible matchers include: quote normalization, line number prefix stripping, line-by-line trim, common indent differences, literal escape `\n` / `\t` / `\r` normalization, first and last anchor block matching. No open semantic guessing, AST guessing, or cross-file search and replace.
- When `replace_all=true`, only strategies that do not expand the matching range, such as exact, quote normalization, line number prefix stripping, and literal escaping, can be used; line-by-line trim, indent elasticity, or block anchor batch replacement cannot be used.
- When compatible with matcher hits, the structured output must record `matchStrategy` to facilitate logging, trace and subsequent problem diagnosis.
- The default requires `old_string` to be unique in the file; if not unique, `Edit` must fail and the model should either expand the context to make `old_string` unique, or set `replace_all` explicitly.
- `replace_all` is used to replace and rename the same string across files, such as variable renaming.
- Multiple replacements must explicitly set `replace_all`.
- Always prefer editing existing files in the code base; do not create new files unless explicitly requested by the user. Currently PixCode `Edit` rejects empty `old_string`, creating new files should use `Write`.
- Add emoji to files only if explicitly requested by the user.

## Output contract

Output:

| Field | Type | Description |
| --- | --- | --- |
| `filePath` | `string` | The path to be edited |
| `oldString` | `string` | The actual matched old string |
| `newString` | `string` | new string |
| `originalFile` | `string` | Complete content before editing |
| `structuredPatch` | `Hunk[]` | Display diff hunk |
| `userModified` | `boolean` | Whether the user modified the proposed change in the permissions UI |
| `replaceAll` | `boolean` | Whether to replace all matches |
| `gitDiff` | optional object | The remote scenario can come with git diff |

The visible result of the model only confirms that the file has been updated; if `replaceAll` is true, it means that all matches have been replaced.

Current minimum implementation requirements:

- `structuredPatch` must be generated based on the content before and after editing for TUI and debugging event display.
- TUI only displays a limited number of lines of red/green diff preview: it renders the line number gutter, `+`/`-` mark and the entire line of red and green background according to hunk lines; this UI projection is not used as a basis for model process judgment.
- TUI default title is `Edit <path>`. `<path>` displays the relative path within the current workspace and retains the absolute path outside the workspace; the result area does not display `file_path`, `replace_all`, `diff: ... (+n -n)` or `@@ ... @@` repeatedly.
- TUI diff preview is rendered by TUI internal consumption structured hunk: narrow screen displays unified single column line number, wide screen displays split multiple columns. Use Shiki for syntax highlighting: infer the Shiki language based on the file path, tokenize the changed/context line, and convert the token foreground color to OpenTUI `StyledText` chunks; the entire line of red and green background, line number gutter and `+`/`-` tags continue to use TUI theme token. Languages ​​not supported by Shiki, loading failures, or highlighting timeouts must be downgraded to a plain text diff. The row number display only serves manual auditing, and the results are not visible in the model.
- The first version of TUI preview does not do word diff, edit in permission pop-up window or complete review UI; these capabilities require independent spec and testing.
- diff display is the UI projection of `tool_call_result`. It does not replace the `EditOutput` contract, nor is it used as a basis for model process judgment.

## Behavioral semantics

Core process:

1. Expand the path and normalize it to an absolute path; the current version does not hard reject paths outside the workspace, and the filesystem permission adapter will subsequently take over the ask/deny policy for editing outside the workspace.
2. Refuse to write secrets to team memory.
3. Reject `old_string === new_string`.
4. Check the edit deny rule.
5. Skip early I/O for UNC path and leave it to permission processing.
6. stat prevents oversized files from causing OOM, with an upper limit of 1 GiB.
7. Read the file bytes through `FileSystemPort.readTextFile`, and the adapter will infer the text encoding based on BOM, UTF-8 checksum and legacy Chinese encoding detection, and return the LF normalized Unicode logical content, original `encoding` and `lineEndings` metadata.
8. Currently PixCode rejects empty `old_string` to avoid implicit insertion of existing files; use `Write` to create new files or complete rewrites.
9. The behavior of creating a file when the file does not exist and `old_string` is empty is not exposed by PixCode for the time being; if support is needed in the future, the `Write/Edit` boundaries and tests must be updated first.
10. The `.ipynb` file is rejected, prompting you to use shell commands or scripts to change the notebook JSON (PixCode does not have a notebook editing tool).
11. Existing files must be completely `Read` before.
12. When mtime changes, if the complete read cache content is still the same, you can continue; otherwise, reject stale edit.
13. Use exact first, then quote normalization and restricted compatibility matcher to find the actual string.
14. Reject if there is no match or non-unique match; if there is more than one fallback candidate, it must be rejected, and the tool is not allowed to guess the position for the model.
15. Perform additional verification on the settings file.
16. Generate a patch, bring back `encoding` and `lineEndings` when calling `FileSystemPort.writeTextFile`, keep the original encoding and original newline style and write it back; if `new_string` cannot be encoded to the original encoding, the tool must fail and not write.
17. Notify LSP and IDE.
18. Update `readFileState`.

## Permission model

`Edit` and `Write` share the filesystem write permission. It is a writing tool, not concurrency safe.

Additional requirements:

- `preparePermissionMatcher` matches wildcard by file path.
- `toAutoClassifierInput` uses `file_path` and `new_string` for automatic permission classification.
- Session scoped exceptions to `.claude`, settings, and dangerous paths need to be handled in the permission layer instead of scattered in the tool.

## Checksum error

The error code semantics can be summarized as:

| Scenario | Semantics |
| --- | --- |
| secret check failed | Denied writing sensitive content |
| The old and new strings are the same | No changes |
| deny rule | permission denial |
| The target does not exist and the old string is not empty | The file does not exist |
| Target exists and old string is empty | Cannot create, file already exists |
| notebook | Requires dedicated notebook edit |
| Unread or partial read | Must be read completely first |
| mtime/content changes | stale edit |
| old string not found | match failed |
| Multiple matches but not replace_all | Ambiguous replacement |
| File too large | Editing size limit exceeded |
| Empty `file_path` | Path cannot be empty |
| Encoding is not supported or the new content cannot be encoded | Reject and keep the original file unchanged |

PixCode should give these errors stable codes to avoid relying on English text to judge the process. Edit handler was found at the original inspection location
It is expected to return `{ result:false, errorCode, message }` when rejecting, and do not pass `throw` to the executor
Passed; success path, number of reads, and execution order remain unchanged. executor generic assembly structured error, and only in
provider-visible `modelContent` outsources `<tool_use_error>`; UI, logging and structured errors remain bare
message.

The numerical error code is fixed as: no change `1`, the file already exists and
`old_string` is empty `3`, the file does not exist `4`, Notebook `5`, not fully read `6`, stale `7`,
Not found `8`, non-unique `9`, file too large `10`. I/O failure, cancellation, or expected revision conflict still belongs to
Execution exception, continue to take the general exception path. PixCode path policy additionally rejects empty `file_path`, by Edit
The handler returns the local stable error code `13` and the existing error code before entering the shared path resolution.
`Tool path must not be empty` copywriting to avoid shared exceptions bypassing Edit's provider error envelope.
These digital codes are uniformly exported by the Edit tool contract, and the handler no longer maintains a second private mapping to avoid
provider error and public tool contract drift in subsequent modifications.

### Text seen by the model (2026-11-14)

| condition | errorCode | text |
| --- | --- | --- |
| `.ipynb` | 5 | `File is a Jupyter Notebook. Edit does not change .ipynb files; change the notebook JSON with a shell command or script instead.` |
| File too large | 10 | `File is too large to edit (<actual size>). Maximum editable file size is 1GB.` |
| File cannot be read in UTF-8 or GB encoding (adapter's `unsupported`) | 15 | See below |
| old_string not found, and there are `\uXXXX` escapes in old_string | 8 | Add a line after the original sentence `(note: Edit also tried swapping \uXXXX escapes and their characters; neither form matched, so the mismatch is likely elsewhere in old_string. Re-read the file and copy the exact surrounding text.)` |

Incorrectly encoded text:

```text
File is not valid UTF-8 or a supported legacy encoding (GB2312, GBK, GB18030), or it is binary. Edit and Write never convert a file's encoding on their own, so nothing was written. If the file is text, make the change with a shell command that reads and writes it in its own encoding (iconv, or PowerShell Get-Content/Set-Content -Encoding), or ask the user whether to convert it to UTF-8 first. To replace the whole file with new UTF-8 text anyway, delete it first, then Write it.
```

- The size is formatted to one decimal place with trailing `.0` removed (`1536 bytes -> 1.5KB`), the same as the Read PDF summary; the upper limit is still 1GB. Files are only larger than the upper limit
  If it is larger and is the same as `1GB` after formatting, rewrite the number of bytes in the brackets (`(1073741825 bytes)`), and "(1GB)... Upper limit 1GB" will not appear.
- The escape description is only appended when old_string contains `\uXXXX`: the matcher only replaces `\uXXXX` in old_string with characters before searching
  (`unicode_escape_normalized`), does not convert characters into escaped characters, so this sentence is not added when there are only non-ASCII characters and no escape.
- The original text mentions the non-existent `NotebookEdit` tool, the capitalization to `(1GB)`, and the encoding error without labels.
  `Unsupported or binary text encoding: <path>`.

## PixCode design conclusion

## Implementation status (2026-05-08)

| Capabilities | Status | Description |
| --- | --- | --- |
| Basic exact replacement | implemented | Currently `Edit` has performed `old_string` -> `new_string` replacement and generated `structuredPatch` through `FileSystemPort`. |
| Relative paths are resolved according to session cwd | implemented | Current path resolution does not depend on the host process cwd. |
| Workspace external path hard interception | disabled | The current version only normalizes the path and does not deny editing outside the workspace in the core path-policy; the reason is that the subagent needs to operate external warehouses or files according to user instructions, and fine-grained ask/deny subsequently converges to the filesystem permission adapter. |
| Model Visible Usage Guide | Implemented | Supplemented guidance: `Read` first, no line number prefix, keep indentation, default unique match, multiple replacements with explicit `replace_all`, priority editing of existing files, emoji only added when explicitly requested by the user. |
| Short results visible to the model | in progress | In this round, the `Edit` success result will be serialized into a short confirmation text, and the complete original text and diff will not be directly fed back into the model. |
| read-before-edit | missing | The current runtime has not yet asked for a previous complete `Read`, so it cannot distinguish between unread, partial read and stale edit. |
| Uniqueness checks | implemented | Currently multiple matches are rejected when `replace_all=false`, requiring the model to provide a more specific `old_string` or to explicitly set `replace_all`. |
| quote normalization | implemented | `Edit` will try curly quote normalization when matching fails, and retain the original curly quote style of the file in `new_string`. |
| line-number prefix compatibility | implemented | `Edit` The peelable model was brought in by mistake `<lineNumber>: ` or history `<lineNumber>\t` View prefix. |
| indentation fallback | implemented | exact miss tolerates common indentation, leading and trailing whitespace, or literal `\n` / `\t` transcription differences as long as it is the only candidate. |
| CRLF / UTF-16LE / legacy Chinese encoding / original newline preservation | in progress | `FileSystemPort` returns LF logical content, original encoding and line ending metadata; `Edit` matches in LF space and writes back in the original format. |
| empty `old_string` creation semantics | partial | Currently, empty `old_string` is explicitly rejected to avoid implicit insertion caused by JS includes/replace; creating new files through `Edit` is not currently supported, and `Write` should be used for creation. |
| notebook/settings/secret verification | missing | `.ipynb` has not yet been rejected or settings/team memory security verified. |
| Stable business errors | implemented | handler returns a fixed number `errorCode + message` at the existing check position; executor general assembly provider error, does not change the success path. |

This round of implementation model guidance, short result serialization and multiple match rejection of `replace_all=false`; read cache, stale guard, coding fidelity and structural errors will be completed in subsequent stages.

`Edit` is PixCode's core NL-to-code mutation primitive. Verifiability needs to be prioritized during implementation:

- `old_string` Exact matching and uniqueness are core contracts; compatible matcher can only correct format errors when the model copies text from the Read view, but cannot freely guess the modification position for the model.
- Structured patch editing is undertaken by `ApplyPatch`, patch semantics cannot be stuffed into `Edit.old_string`.
- Edit-before-read constraints must be shared with the `Read` cache structure.
- Writeback must maintain the original encoding and original line wrapping style; `Edit` does not directly guess the host system EOL, but consumes `FileSystemPort`'s `lineEndings` metadata.
- File reading, stale verification and writeback must go through `FileSystemPort`, and Node `fs` cannot be called directly in the core handler.
- The permissions UI should show the diff and allow the user to reject or modify the proposal.
- Tests must cover indentation, CRLF, UTF-16LE, GB2312/GBK/GB18030, duplicate matching, quote normalization, stale edit, unencodable character failures, and settings file protection.
