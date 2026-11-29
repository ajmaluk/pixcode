# Bootstrap Commands

`pnpm bootstrap` is the default local initialization entry. It first pulls the `apps/pixcode-cli` submodule, then installs dependencies, prepares desktop local runtime resources, and runs the bootstrap build; by default it does not prepare remote `mock-cdn` resources.

`pnpm bootstrap:with-remote` retains the complete initialization flow needed for remote debugging. It first pulls the `apps/pixcode-cli` submodule, then installs dependencies, prepares desktop local runtime resources, and runs the bootstrap build, and finally generates `source-server-release.json` and the four platform archives through `@pixcode/server-cli stage:remote-assets`. It no longer generates legacy manifest/components.

If only Source Server resources need to be prepared separately, run `pnpm prepare:remote-assets`.

Linux SSH development verification uses `pnpm prepare:remote-assets:linux`, building only `linux-x64` and
`linux-arm64`, without running submodule initialization, dependency installation, or other workspaces' bootstrap builds.
That command reuses Source Server staging: it builds the Server CLI/Core once, the first target builds the Agent and required
plugin runtimes, and the second target reuses the same round's Agent; each target still carries complete Node, tool, dependency, and plugin resources.
The prerequisite is that the workspace has dependencies installed. It does not start Desktop, nor automatically connect to or update a remote.

The Linux-specific entry generates only the two complete archives needed for SSH whole-package installation, and does not generate standalone component archives.
Staging still computes each component's `paths`, `sha256`, and `sizeBytes` and writes them into the in-package manifest, only omitting
the component `archivePath` and skipping component re-hashing, temporary copying, and compression. The original all-platform entry continues to generate component archives.
On re-staging, the target's old component archives are cleaned up, avoiding historical files being mistaken for this round's artifacts; complete resource assembly,
plugin runtime and license declaration validation, whole-package SHA/size, and descriptor publication rules all keep their original behavior.

When the new command's `PIXCODE_ENV` is unset or blank, it defaults to `production`, consistent with `pnpm dev:desktop`;
explicit values are trimmed and lowercased, accepting only `test` / `production`, and illegal values fail before build and artifact changes.
For the test environment use `PIXCODE_ENV=test pnpm prepare:remote-assets:linux`, then start
`pnpm dev:desktop:test`. The original `prepare:remote-assets` and `bootstrap:with-remote` still build four platforms.

```text
Revoke old descriptor -> build Server CLI/Core -> Linux x64 (build Agent)
                  -> Linux arm64 (reuse Agent) -> publish Linux dual-architecture descriptor
Each target: resource assembly and validation -> one component hashing -> manifest -> whole-package compression (no standalone component archives)
```

The two archives are written to the current version's `packages/desktop/mock-cdn/releases/<version>/`, and
`source-server-release.json` contains only this round's two Linux targets and their SHA/size, without merging old macOS entries.
If either target fails, no new descriptor is published; existing macOS archive files are not actively deleted, but are not referenced by that descriptor.
To restore macOS verification, re-run the all-platform entry. Build commands must not concurrently write the same workspace's release directory.
Regression tests cover the real CLI's target selection, Agent reuse parameters, environment passing, failure abort, and dual-architecture
archive/descriptor publication and old-entry elimination; these tests are not replaced by complete remote builds or SSH real-machine verification.
The component archive optimization must also cover: the Linux entry passing the skip parameter, the all-platform entry retaining original behavior, the complete package being installable,
component hashes matching the default packaging, old component archives being cleaned up, and still failing when required resources are missing.

When `bootstrap:with-remote` prepares desktop official plugin runtimes, it must first clean that plugin's old
`dist`; when the plugin root has a `tsconfig.json`, TypeScript compilation runs first, then runtime packaging and artifact validation.
The document plugin's source lives in the shared `office-runtime`; with no tsconfig of its own, it directly runs the declared build script. The filesystem API used for cleaning
must be explicitly imported; on cleaning or build failure, the error continues to propagate to the entry, and old artifacts must not be reused. Regression acceptance executes
the real cleaning function, covering plugins with and without tsconfig, and old `dist` present and absent, confirming cleaning happens before the build command.

## Product environment for remote initialization

`bootstrap:with-remote` uniformly selects the product environment at the entry: an unset or blank `PIXCODE_ENV` defaults to
`production`, consistent with the subsequently run `pnpm dev:desktop`; explicit `test` / `production`, after trimming
and lowercasing, is passed to all build subprocesses. Illegal values must error before dependency installation, cleaning, or building.
The local runtime, Source Server Core, and remote Agent must use the same selection and must not fall back to the
test environment again in sub-builds.

```text
Before fix: bootstrap:with-remote -> environment unspecified -> remote package test
        dev:desktop           -> production -> production credentials sent to test model addresses -> 401
After fix: bootstrap:with-remote -> entry selects production -> local and remote artifacts in the same environment
        dev:desktop           -> production -> production credentials match model addresses
```

For test-environment integration, first run `bootstrap:with-remote` with `PIXCODE_ENV=test`, then run
`pnpm dev:desktop:test`. After explicitly selecting the test environment, ordinary `dev:desktop` still means production
and does not automatically rebuild or convert the remote installer package. Existing test-environment archives need to be rebuilt and the remote updated to change to the production environment.

Ordinary `bootstrap`, standalone `prepare:remote-assets`, and the general builder retain the original environment selection rules;
this entry constraint does not change Provider Provisioning's built-in configuration authority, runtime protocol, or task recovery semantics.
Regression acceptance covers default/blank values, both explicit environments, illegal values failing early, and ordinary bootstrap's original behavior;
it intercepts build subcommands and verifies the environment actually passed out by the real entry and the actually selected Built-in Provider model addresses.

## Build boundary of the Agent shared migration module

The CLI, Desktop agent, and SEA reuse the alias configuration of `apps/pixcode-cli/packages/cli/scripts/build.mjs`.
`@pixcode/shared/sqlite-migrations` must resolve precisely to
`packages/shared/src/node/sqliteMigrations.ts` and be bundled into the Agent bundle; otherwise the generic
`@pixcode/shared` alias would append the subpath after `src/index.ts`, causing bootstrap packaging to fail.
Build regression tests use the real session migration entry and esbuild to verify the shared implementation is inlined with no
leftover external dependency on that subpath. This fix only adjusts build resolution and does not change migration SQL, checksums, the ledger, or execution order.
