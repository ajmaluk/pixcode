# Count Lint Script

`pnpm lint:count` is a code volume observation script during development, used to count the length of `.ts` and `.tsx` files in the warehouse. It does not change the lint rules, nor does it write to the workspace file. It only provides input to the maintainer when later splitting large files or setting lint thresholds.

## Target

- Count non-test `.ts` and `.tsx` files recursively from the repository root directory.
- Output the number of lines, bytes and relative path of each file.
- By default, the files are sorted from large to small by number of lines, making it easier to find the largest files first.
- No new environment variables are added; run through the `lint:count` script in the root `package.json`.
- Implemented using the Node.js standard library, avoiding reliance on POSIX shell, `wc`, `find` or platform-specific commands.

## Scan the contract

The script starts scanning from the current working directory by default. To avoid contaminating statistics with spawns and dependencies, skip recursion:

- `.git`
- `.next`
- `.turbo`
- `build`
- `coverage`
- `dist`
- `node_modules`
- `out`

In order to prevent the development and debugging package from interfering with the production code volume observation, skip the following during recursion:

- `packages/debug`

Test files are not counted in statistics to prevent fixtures, fake adapters, and integrated scene volumes from interfering with production code splitting priorities. Script skips:

- A file whose path segment is `tests` or `__tests__`
- Files whose file names end with `.test.ts`, `.test.tsx`, `.spec.ts` or `.spec.tsx`

Scripts do not follow symlinks, avoiding cross-platform symlink permission differences and directory loops. Paths are uniformly displayed in the output as warehouse relative paths separated by `/`.

## Output contract

The output contains:

- Title: `TypeScript file lengths (.ts, .tsx)`
-Total number of files
- total number of rows
-Total number of bytes
- Table columns: `Lines`, `Bytes`, `File`

Empty files count as `0` lines; files with only one newline character count as `1` lines; regular files with trailing newlines do not count an extra line.

## Error behavior

File system errors bubble up to the script entry and are output by the CLI boundary as `lint:count failed: <message>` with exit code `1`. The script does not swallow underlying errors, nor does it convert errors into normal stat lines.

## Test coverage

- Line count covers empty files, no trailing newline, CRLF and trailing newline.
- File discovery covers `.ts`, `.tsx`, test file skipping, non-TypeScript files, build directory skipping, and `packages/debug` skipping.
- Format covers total, total rows and sort by rows descending order.
