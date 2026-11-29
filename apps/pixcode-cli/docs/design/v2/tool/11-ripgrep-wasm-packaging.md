# Ripgrep WASM Packaging

## background

`Grep` is one of the most commonly used exploration tools in NL->Code. The previous Node adapter used TypeScript file traversal and regular matching to implement content search, which could meet the basic contract, but in large warehouses, performance, glob/type semantics, and multiline/context behavior were all prone to deviating from mature ripgrep.

Starting with v2, the Node adapter for `FileSystemPort.searchText` uses by default the ripgrep WASM distributed with the npm package. In this way, ordinary Node CLI, SEA single file package and cross-platform distribution do not rely on the `rg` native command pre-installed on the user's machine.

## Target

- `Grep` uses bundled ripgrep WASM by default, and its semantics are aligned with ripgrep.
- core still only relies on `FileSystemPort.searchText` and does not know about the existence of ripgrep.
- No new `PIXCODE_` environment variable is added; search capabilities are determined by the adapter and release product.
- Both normal npm package releases and SEA packages contain the ripgrep WASM runtime code.
- Retain JS fallback when WASM is unavailable to ensure that the tool can be downgraded.

## non-target

- Do not call `rg` in the user system through the shell.
- Does not require users to install the Rust ripgrep native command.
- Do not introduce `fs`, `child_process` or WASI details in core/tool ​​handler.
- Large volume search results are not poured directly into the model context; still constrained by `head_limit` and result budget.

## Dependencies and boundaries

Node adapter depends on `ripgrep@0.3.1`. This package exports the WASM ripgrep API in ESM form. The WASM bytecode is embedded with the package and does not rely on the platform's native binary.

Dependency boundaries:

- `@pixcode/adapters` is responsible for importing and calling WASM ripgrep.
- `@pixcode/contracts` only defines the `FileSystemPort.searchText` input, output and error contracts.
- `@pixcode/core` only adjusts the port and does not rely on ripgrep parameters, WASI, package paths or packaging details.

## Search parameter mapping

| `FileSystemSearchTextRequest` | ripgrep WASM parameters |
| --- | --- |
| `pattern` | `-e <pattern>`, to prevent patterns starting with `-` from being parsed as flags. |
| `path` | As the search target under WASI preopen root. |
| `glob` | `--glob <glob>`. |
| `type` | adapter is converted to ripgrep `--glob` extension filtering, and is verified again by `matchesFileType` after parsing the results to avoid differences in ripgrep's built-in type aliases from affecting the contract. |
| `ignoreCase` | `-i`. |
| `multiline` | `--multiline --multiline-dotall`. |
| `outputMode: "content"` | `--json`, parse match/context event. |
| `outputMode: "files_with_matches"` | `--count`, then derive the file list and match count from non-zero count. |
| `outputMode: "count"` | `--count`. |
| `beforeContext` / `afterContext` / `context` | `-B` / `-A` / `-C`. |
| VCS directory | adapter additionally excludes `.git`, `.svn`, `.hg`, `.bzr`, `.jj`, `.sl` globs. |

`headLimit` and `offset` are still applied on the adapter side to ensure consistent truncation semantics for the three output modes.

## Pack

The normal bundling path must allow the bundler to parse `ripgrep` and its internal WASM ESM module. Build validation should override the `packages/cli` bundle.

The SEA packaging path must continue to build single-file packages from the standard Node CLI product. Because ripgrep WASM has been embedded as a JavaScript module, SEA does not need to additionally copy the platform's native binary; if you subsequently change the dependency to an external `.wasm` file, you must first update this spec to clarify asset copying, runtime positioning and cross-platform testing.

## Error behavior

- ripgrep exit code `1` means no match, returns an empty result, and is not considered an error.
- ripgrep regular parsing error is mapped to `invalid_pattern`.
- ripgrep path, permission or WASI I/O errors mapped to `not_found`, `permission_denied` or `io_error`.
- When WASM is not supported during initialization, loading or runtime, the adapter can downgrade to JS fallback; if the downgrade fails, it will be classified according to the original error.
- Cancel signals are checked at least before and after searching; JS fallback also needs to be checked between traversing and reading files.

## Test coverage

- Adapter single test covers `content`, `files_with_matches`, `count`.
- Override patterns starting with `-` to certify implementations using `-e`.
- Override `glob`, `type`, `ignoreCase`, `context`, `multiline`.
- Override ripgrep invalid regex mapping to `invalid_pattern`.
- Covers normal CLI bundle builds; SEA script tests continue to verify build parameters and asset behavior.
