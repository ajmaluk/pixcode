# Glob Tool

## ability

`Glob` is used to find files by filename or path glob pattern. It only answers "which file paths match this pattern" and does not read the file content and does not assume content search responsibilities.

`Glob` was originally designed as an Explore-only built-in tool. Currently used by default
The embedded search branch, the main agent and the `Explore` child runtime do not expose direct `Glob`;
Repository path search is taken over by the `find` function in Bash. Windows CMD or legacy shell fallback
When the Bash function cannot be injected, return to the non-embedded/direct branch and expose `Glob`.

Model hints should clearly differentiate between:

- Under the embedded branch, Bash `find` should be used when searching for file names, extensions, and directory structures in the main agent and Explore.
- Under the direct fallback branch, you can use `Glob` when searching for file names, extensions, and directory structures in the main agent and Explore.
- The master agent should not pretend that `Glob/Grep` is available that does not exist in the current provider-visible tool pool.

Model visible description uses short copy: provider-visible of `Glob` in direct fallback branch
description is fixed to:

`Fast file pattern matching. Supports glob patterns like "**/*.js" or "src/**/*.ts". Returns matching file paths sorted by modification time.`

Currently, PixCode does not dynamically switch the `Glob` description according to the model. All models use the same short copy.

Open multi-round searches are not bootstrapped in the `Glob` description. PixCode currently switches provider-visible by branch
search surface: embedded branch is taken over by Bash `find` / `grep`; only reserved for direct fallback branch
`Glob`, `Grep`, `Read` are combined to complete multiple rounds of searches.

## Input

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `pattern` | `string` | Yes | `The glob pattern to match files against` |
| `path` | `string` | No | `The directory to search in. If not specified, the current working directory will be used. IMPORTANT: Omit this field to use the default directory. DO NOT enter "undefined" or "null" - simply omit it for the default behavior. Must be a valid directory path if provided.` |

Provider-visible input schema does not add additional restrictions such as `minLength`; runtime path resolution is still the responsibility of the tool layer and `FileSystemPort`.

## Output

| Field | Type | Description |
| --- | --- | --- |
| `durationMs` | `number` | Search time. |
| `numFiles` | `number` | Returns the number of files. |
| `filenames` | `string[]` | Match file paths. The path should be relative to the session cwd as much as possible to save tokens. |
| `truncated` | `boolean` | Whether the result is truncated by the upper limit. |

## Permissions and Side Effects

- `readOnly: true`
- `destructive: false`
- `sideEffectScope: "none"`
- `concurrentSafe: true`
- `needsApproval: false`
- Permission rules match `path` and `pattern`, deny takes precedence over ask.

`Glob` can only access the file system through `FileSystemPort.searchFiles`. The core handler must not call `fs`, `child_process`, or the shell directly.

## Result budget

By default a maximum of 100 paths are returned. Results exceeding the model budget must be truncated via `resultBudget` or entered into artifact/storage.

## Failure path

- `invalid_path`: `path` is empty, not a directory, or rejected by subsequent filesystem permission adapter.
- `invalid_pattern`: glob pattern is empty or cannot be parsed.
- `permission_denied`: Path permission denied.
- `io_error`: underlying file system error.
- `cancelled`: The adapter should stop traversal when cancel is called.

## Trace

The handler must propagate `traceId`, `spanId`, `parentSpanId`, `sessionId` and `turnId` when calling `FileSystemPort.searchFiles`.
