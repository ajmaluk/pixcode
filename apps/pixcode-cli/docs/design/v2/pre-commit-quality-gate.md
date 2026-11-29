# Pre-commit Quality Gate

## Document positioning

This article defines a warehouse-level Git pre-commit quality gate with a maturity level of `L1 Local Workflow Contract`. It serves as a quick line of defense before development commits and does not change the runtime agent loop, tool runtime, permission system or release path.

## Target

- Automatically run root directory `pnpm lint` before local commit.
- Automatically run root directory `pnpm test` after lint passes.
- Reuse existing npm scripts without duplicating lint or test rules in Git hooks.
- Use Husky to manage Git hooks, maintaining the installation experience of a standard Node.js CLI repository.
- Do not add `PIXCODE_` environment variable, do not read external configuration, and do not touch the database structure.

## non-target

- Does not replace CI. CI should still perform lint, test, typecheck, and release-related verification independently.
- Do not run build, coverage or end-to-end tests in pre-commit to avoid overloading the normal commit path.
- Does not bypass user explicit Git operations; maintainers can still use native Git commands to temporarily skip hooks.

## Execute contract

The pre-commit hook is located in `.husky/pre-commit`, and the execution order is fixed as:

1. `pnpm lint`
2. `pnpm test`

When any command returns a non-zero exit code, the submission fails, and the corresponding command outputs error details. The hook does not swallow errors, does not rewrite exit codes, and does not generate additional files.

## Installation contract

The root `package.json` uses the `prepare` script to run `husky` to ensure that the Git hook shims are initialized after the dependencies are installed. Husky is installed as the root devDependency to avoid repeated declarations of each workspace package.

## Cross-platform constraints

- The hook script only calls `pnpm` and existing npm scripts, without using POSIX-specific pipes, redirects, path concatenation or shell string combinations.
- Git for Windows executes Husky hook through its own shell; the script content is kept minimized to reduce Windows shell differences.
- Actual lint/test logic continues to be handled cross-platform by repository scripts and Turbo.

## Error behavior

- `pnpm lint` failed: execution stopped, test was not run, submission failed.
- `pnpm test` failed: Commit failed.
- Husky is not installed or Git hooks are not initialized: `prepare` is responsible for repairing when installing dependencies; if the user disables Git hooks, it is a local Git configuration behavior and is not covered in the code.

## Test coverage

- `npm run lint`
- `npm test`
- Manually verify that `.husky/pre-commit` is executable and call `pnpm lint` and `pnpm test` in order.
