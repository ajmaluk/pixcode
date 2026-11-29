# Grep Tool

Implementation status (2026-05-08): L1 has been implemented. core handler only passes
`FileSystemPort.searchText` initiates a content search and propagates `traceId` / abort signal; Node
The adapter uses the packed ripgrep WASM by default, and falls back to the JS fallback when WASM is unavailable.
Failure paths now contain stable `cancelled` FileSystemPort error codes and
`grep_cancelled` tool contract code, the handler will unmap the search to `tool_cancelled` to avoid
Falsely report user cancellation as a normal I/O failure.

## ability

`Grep` is used to search file contents. It is semantically equivalent to controlled ripgrep capabilities: regex matching, qualifying files by glob/type, returning a list of files by output pattern, matching lines or counts.

The model visible description and input schema description use the short copy of the direct fallback branch;
The embedded branch does not expose the direct `Grep` tool. input schema does not add `minLength`, `minimum`,
`integer` and other additional restrictions.

Currently, PixCode does not dynamically switch between `Grep` descriptions according to model, and all models use the same short copy.

`Grep` was originally designed as an Explore-only built-in tool. Currently used by default
The embedded search branch, the main agent and the `Explore` child runtime do not expose direct `Grep`;
Searching the repository contents is taken over via the `grep` function in Bash. Windows CMD or legacy shell fallback
When the Bash function cannot be injected, we fall back to the non-embedded/direct branch and expose `Grep`.

Model hints should be clear:

- Under the embedded branch, Bash `grep` should be used to search content in the main agent and Explore.
- Under the direct fallback branch, `Grep` can be used to search content in the main agent and Explore.
- The master agent should not pretend that `Glob/Grep` is available that does not exist in the current provider-visible tool pool.

## Input

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `pattern` | `string` | Yes | `The regular expression pattern to search for in file contents` |
| `path` | `string` | No | `File or directory to search in (rg PATH). Defaults to current working directory.` |
| `glob` | `string` | No | `Glob pattern to filter files (e.g. "*.js", "*.{ts,tsx}") - maps to rg --glob` |
| `output_mode` | `"content" \| "files_with_matches" \| "count"` | No | `Output mode: "content" shows matching lines (supports -A/-B/-C context, -n line numbers, head_limit), "files_with_matches" shows file paths (supports head_limit), "count" shows match counts (supports head_limit). Defaults to "files_with_matches".` |
| `-B` | `number` | No | `Number of lines to show before each match (rg -B). Requires output_mode: "content", ignored otherwise.` |
| `-A` | `number` | No | `Number of lines to show after each match (rg -A). Requires output_mode: "content", ignored otherwise.` |
| `-C` | `number` | no | `Alias for context.` |
| `context` | `number` | No | `Number of lines to show before and after each match (rg -C). Requires output_mode: "content", ignored otherwise.` |
| `-n` | `boolean` | No | `Show line numbers in output (rg -n). Requires output_mode: "content", ignored otherwise. Defaults to true.` |
| `-i` | `boolean` | No | `Case insensitive search (rg -i)` |
| `-o` | `boolean` | No | `Print only the matched (non-empty) parts of each matching line, one match per output line (rg -o / --only-matching). Requires output_mode: "content", ignored otherwise. Defaults to false.` |
| `type` | `string` | No | `File type to search (rg --type). Common types: js, py, rust, go, java, etc. More efficient than include for standard file types.` |
| `head_limit` | `number` | No | `Limit output to first N lines/entries, equivalent to "| head -N". Works across all output modes: content (limits output lines), files_with_matches (limits file paths), count (limits count entries). Defaults to 250 when unspecified. Pass 0 for unlimited (use sparingly — large result sets waste context).` |
| `offset` | `number` | No | `Skip first N lines/entries before applying head_limit, equivalent to "| tail -n +N | head -N". Works across all output modes. Defaults to 0.` |
| `multiline` | `boolean` | No | `Enable multiline mode where . matches newlines and patterns can span lines (rg -U --multiline-dotall). Default: false.` |

`-o` only takes effect in `output_mode: "content"`; `files_with_matches` and `count` modes must be ignored
`onlyMatching`. When `multiline: true` matches across lines, the adapter must press `rg -n -o`
The semantics expand the matched text into multiple non-empty line entries and increment `lineNumber`. Inline line breaks cannot be retained in
In a single provider-visible entry. If `-A` / `-B` / `-C` / `context` are requested at the same time, the context line should still
Returned as the complete row entry with `matched: false`. provider-visible runtime with `--json`
The parsing path shall prevail: LF/CRLF is the line terminator, a newline at the end does not produce additional blank lines, and a single `\r` is retained as matching text;
Zero-length regex match still preserves empty string entries as native ripgrep results.

## Output

| Field | Type | Description |
| --- | --- | --- |
| `mode` | `"content" \| "files_with_matches" \| "count"` | Actual output mode. |
| `durationMs` | `number` | Search time. |
| `numFiles` | `number` | Returns the number of files. |
| `filenames` | `string[]` | List of files in `files_with_matches` mode. |
| `content` | `string` | Text result in `content` or `count` mode. |
| `numLines` | `number` | content mode returns the number of lines. |
| `numMatches` | `number` | The number of matches searched. |
| `truncated` | `boolean` | Whether truncated by `head_limit` or the result budget. |
| `appliedLimit` | `number` | The actual number of triggered items. Omitted if not truncated. |
| `appliedOffset` | `number` | Actual offset. Omitted if not set. |

## Permissions and Side Effects

- `readOnly: true`
- `destructive: false`
- `sideEffectScope: "none"`
- `concurrentSafe: true`
- `needsApproval: false`

`Grep` can only access the file system through `FileSystemPort.searchText`. core must not call `fs`, `child_process`, or the shell directly.

The Node adapter performs content searches by default using the ripgrep WASM capability distributed with the package. WASM ripgrep is an infrastructure layer detail: it is not exposed to core, does not require `rg` to be installed on the user's system, and does not execute external commands via a shell. The adapter must retain a controlled JS fallback for WASM initialization failure, packaging environment does not support WASI or test injection; the behavior of the fallback should be consistent with the ripgrep output contract.

The first version does not add the `PIXCODE_` environment variable switch. Both ordinary npm packages and SEA packaging must include the ripgrep WASM runtime code into the release product. For details, see `docs/design/v2/tool/11-ripgrep-wasm-packaging.md`.

## Result budget

The default `head_limit` is 250 to avoid polluting the context with broad searches. `head_limit: 0` is an explicit unlimited output request, but the executor must still apply the `resultBudget` and store it in artifact/storage if necessary.

## Failure path

- `invalid_path`: `path` is not a file/directory, does not exist, or was rejected by a subsequent filesystem permission adapter.
- `invalid_pattern`: ripgrep reports failure to parse the regular pattern, or JS fallback cannot compile the regular pattern.
- `permission_denied`: Path permission denied.
- `too_large`: Single file, total result or WASM output exceeds the adapter's capacity limit and cannot be downgraded.
- `io_error`: underlying file system error.
- `cancelled`: When calling cancellation, the adapter should check the cancellation status before entering the search and after the search returns; the JS fallback must also continuously check the cancellation status during traversal and reading.

## Trace

The unified execution context must be propagated when the handler calls `FileSystemPort.searchText`. Searched adapter I/O, truncation status, errors and result budget serialization should all belong to the same `traceId`.
