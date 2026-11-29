# SEA Cross-Target Packaging

## background

The default release form of PixCode is still the standard Node.js CLI package: `dist/pixcode.cjs` plus `bin.pixcode`. SEA is just an optional single-file distribution path to provide standalone binaries for environments that don't have Node.js pre-installed.

Currently the SEA script only copies `process.execPath`, so on macOS arm64 only `pixcode-darwin-arm64` can be generated. This is inconsistent with the project's release goals for Windows, macOS, and Linux.

## Target

- Supports generating multiple SEA target products from one host machine.
- The default target keeps the current host to avoid breaking the existing `npm run sea` behavior.
- Explicitly select the target through CLI parameters without adding environment variables.
- Download the target platform Node binary from the official Node.js release. The version must be equal to the Node.js version currently running the script.
- Reuse the same bundled CommonJS entry to avoid duplicating business construction for each platform.
- Release signature, notarization and certificate management are not included in this round of scope. macOS development ad-hoc signatures are post-Mach-O injection executability fixes and are not considered release signatures.

## non-target

- Does not implement full release pipeline, uploads, compressed archives or package manager releases.
- Does not implement Windows Authenticode, macOS Developer ID, Notarization, or Linux package formats.
- Alpine/musl is not supported as the first SEA target.
- Do not configure target as `PIXCODE_` environment variable.

## Target Contract

The first batch of targets:

- `darwin-arm64`
- `darwin-x64`
- `linux-arm64`
- `linux-x64`
- `win-arm64`
- `win-x64`

Product naming:

- Unix-like: `dist/pixcode-<platform>-<arch>`
- Windows: `dist/pixcode-windows-<arch>.exe`

User interface:

- `pnpm run build:sea`: First execute `build:sea:prepare` at the root of the warehouse, and then build the first batch of all targets.
  To prepare the entry, first forcibly compile the root `shared`, and then use the root pnpm workspace to build the CLI package and its contents in dependency order.
  Transitive dependencies (including root `model-option-map`, `session-control`), and finally rebuild the CLI bundle separately.
  The Turbo graph of the CLI sub-workspace cannot see the package in the root directory and cannot just build with it. Not used during preparation phase
  Turbo cache does not cache existing SEA products.
- `pnpm run build:sea --darwin`, `--linux`, `--win` (can be superimposed, such as `--darwin --linux`): the same entry,
  Only build all targets for the selected platform. pnpm appends the parameters after the script name to `build-sea.mjs --all` layer by layer.
  The three-layer package script remains unchanged.
- Root directory `pnpm build:sea:all`: forward to the same all-target `build:sea` entry after installing dependencies.
- `pnpm run sea -- <target parameter>`: Only encapsulate currently existing `dist/pixcode.cjs` and runtime
  assets and is not responsible for recompiling the workspace.
- `node scripts/build-sea.mjs`: Build the current host target.
- `node scripts/build-sea.mjs --target linux-x64 --target win-x64`: Build the specified target.
- `node scripts/build-sea.mjs --targets linux-x64,win-x64`: Build comma separated targets.
- `node scripts/build-sea.mjs --all`: Build the first batch of all targets.
- `node scripts/build-sea.mjs --node-binary linux-x64=/abs/path/node`: Use the target Node binary provided by the user and skip the download and parsing of the target.

Platform parameters `--darwin`, `--linux`, `--win` only filter: in `--all`, `--target`, `--targets` or
Keep the selected platform among the targets selected by `--node-binary`; filter from the first batch of all targets when there are no other target parameters.
The result remains unchanged without platform parameters. If there is no target after filtering (for example, `--target darwin-x64 --linux`), an error will be reported and will not fall back to the host.
Cannot narrow down `build:sea` with `--target`: it is the union of `--all`.

The target parameter uses the platform name in the release name; Windows input uses `win-x64` / `win-arm64`. The Windows product release file name uses `windows`, which is aligned with the old GLM agent download contract; the internal platform key and host judgment still use Node.js `process.platform` style `win32`.

## Target Runtime Assets

SEA can download and inject the official Node.js binary of other targets on a host. `bfs` and `ugrep` must first be built, verified and published to the unified dependency source by the producer of the corresponding target platform; `rg` of macOS x64/arm64, Linux x64/arm64 and Windows x64/arm64 all use Microsoft `ripgrep-prebuilt v14.1.1-1` original archive with fixed SHA-256, and depend on the source from the same intranet `native-search-tools/ripgrep-v14.1.1-1` mirror directory download. The deployment target of the selected macOS archive must not be higher than the existing macOS 12.0 lower limit; Linux `rg` must use the musl archive that does not introduce glibc dependencies, `bfs` / `ugrep` producers fixed Node 24, glibc 2.28, GCC 12 and G++ 12, and pass GLIBC 2.28 of the final ELF ceiling, version, feature, architecture and dynamic dependency verification; both Windows architectures must reject dynamic CRT, PCRE2 and compression library dependencies that the build contract requires static linking. The SEA build reuses the same native-search release plan and downloader by target, and verifies and prepares the two types of precompiled products to `packages/desktop/bundled-tools/<platform>-<arch>/`. SEA does not cross-compile, switch sources, or downgrade omitted tools during foreign target builds.

Public `build:sea` is always all-target without platform parameters, and cannot be downgraded to host-only because the native search of a certain platform has not yet been connected; the platform parameters are the range explicitly selected by the user, not a downgrade of the build script. The build will automatically prepare and collect the corresponding runtime assets for each target; when the precompiled archive is missing, the download fails, or the target format and architecture verification fails, it must be terminated before generating the target SEA. It cannot produce a formal binary with provider-visible embedded search enabled and an execution layer lacking in-package tools.

current macOS,Linux,Windows of x64/arm64 native-search release plan are enabled.macOS/Linux target Prepare `bfs`,`ugrep`,`rg`,Windows target Prepare `ugrep.exe`,`rg.exe`,Windows `find` Continue to roll back Git Bash/system. The final layout of the tool is SEA manifest not exposed producer/Microsoft source differences;SEA asset collector Just press unify release plan Get the target tool.host-only develop and E2E use `sea` or explicitly `--target`.

## Node binary source

Obtained from `https://nodejs.org/dist/v<process.versions.node>/` by default:

- macOS: `node-v<version>-darwin-<arch>.tar.gz`
- Linux: `node-v<version>-linux-<arch>.tar.xz`
- Windows: `win-<arch>/node.exe`

The downloaded file must use the same version of `SHASUMS256.txt` to verify sha256. When the verification fails, the build is aborted and the injection is not continued.

The cache location is `packages/cli/dist/sea-node-cache/v<version>/...`. The cache is a build product and does not participate in source code submission.

## Node 24 SEA Baseline

PixCode uses Node.js `24.14.0` as the development, construction and release baseline of this repository. The native `node --build-sea` path of Node 26 is not compatible with old production equipment, and this cycle falls back to the Node 24 LTS compatible path; the warehouse `engines.node` requires `>=24.14.0 <25`, and SEA released products must embed the same version of the Node 24 runtime.

The SEA build path is `node --experimental-sea-config <config>` to generate a preparation blob, and then use `postject` to inject the blob into the official Node.js binary of the target platform. The script must continue to download target binaries of the same version from the official Node release, or accept binaries explicitly provided by the user with `--node-binary <target>=<path>`.

SEA config must be written explicitly:

- `main`: bundled CLI entry, currently `dist/pixcode.cjs`, perform directory parsing relative to `packages/cli`.
- `output`: preparation blob, currently `dist/pixcode.sea.blob`.
- `disableExperimentalSEAWarning`: `true`.
- `assets`: OpenTUI runtime assets, bundled official plugin assets and the
  bundled skill pack. Official plugins are stored as raw files in the SEA blob,
  then extracted on startup into
  `~/.pixcode/cli/plugins/cache/pixcode-plugins-official/<plugin>/<version>/`.
  They must not be imported into the PixCode main bundle. Seeded official plugin
  manifests are rewritten to use the hidden `__pixcode-plugin-host` entrypoint so
  the cached MCP server runs on the SEA-embedded Node.js runtime. Third-party
  plugins are not automatically rewritten and keep their own declared command.
  The bundled skill pack (`packages/bundled-skills/skills/**`, collected by
  `scripts/sea-bundled-skill-assets.mjs` under the `pixcode-bundled-skills/`
  prefix) is not a plugin: its manifest hash names the extraction directory
  `~/.pixcode/cli/bundled-skills/<hash>/`, every required file must be present or
  the build aborts, and a runtime hash mismatch refuses the pack.
- `useCodeCache`: `false`.
- `useSnapshot`: `false`.

The SEA blob is generated by Node.js currently running the script, and the target Node version must be consistent with the current Node version. Must be turned off when building cross-platform:

- `useCodeCache`
- `useSnapshot`

The reason is that V8 code cache and snapshot can only be loaded on the same platform; they may crash at startup after cross-platform injection.

Image processing adapters must avoid relying on the platform's native `.node` addon by default. By default, SEA uses the Jimp pure JS adapter for resize-to-fit of PNG/JPEG/GIF and other formats; WebP is temporarily transparently transmitted as it is, and does not introduce sharp, NAPI addon or external `.wasm` resources into the SEA package. If you switch to WASM/native image processor in the future, you must first add asset injection, runtime positioning, temporary file strategy and cross-platform smoke test.

## Zod runtime version and deduplication

The JS builds shared by CLI, desktop built-in Agent and SEA must use Zod v4 `4.6.5`.
To avoid the old version creating all method closures in advance for each schema at startup. The exact version of `packages/shared/package.json` is the source of truth from which gatekeepers are built,
The rest of the direct dependency declarations and root lockfile must be consistent with it; the global override, which overrides the double-major peer scope, is not used. instrumental contract
`@pixcode/contracts` also uses this version and no longer relies on Zod v3 and `zod-to-json-schema`; third-party dependencies on Zod v3 that come with it remain unchanged.

Deduplication is handled by the CLI's esbuild build entry: first select the package according to the consumer's original parsing rules
version and export, and then merge different installation directories of the same version into one implementation. Keep sub-entries and
Actual target files for ESM/CommonJS, cannot use global `zod` alias to redirect v3 to v4.
Check the metafile at the end of the build: multiple actual package roots appear in the same version, or v4 does not comply with the unified
version, the build fails with source paths listed. The normal CLI, desktop-agent and SEA use the same gate.

Acceptance includes: nested duplicate installation deduplication, v3/v4 coexistence, import/require export conditions unchanged,
Subentry parsing correctly, and existing parsing of shared/provider/CLI/MCP regressed. memory verification in
Post-GC comparison for the same runtime vs. the same module/launch scenario; module experiments are not a substitute for the full CLI
Snapshots do not treat bundle file size directly as heap memory or RSS.

## CLI version source

Normal Node CLI bundles and SEA binary must inject `__CLI_VERSION__` using the `version` of the repository root `package.json`. `packages/cli/package.json` is workspace subpackage metadata only and cannot be used as a source for `pixcode --version`, `pixcode version`, `pixcode doctor --json`, PixCode app-server initialize version field, MCP client initialize `version`, or `session.version`.

When the build script fails to read the root `package.json`, or `version` is not a non-empty string, the build should be aborted and a root version metadata exception reported. When the source code test environment has not been bundle injected, the `0.0.0` fallback is still retained at runtime to facilitate direct testing of `packages/cli/src/run.ts`.

## Injection and signing contract

The injection tool uses the `postject` repo installed. The script must add parameters based on the target binary format:

- Mach-O: Add `--macho-segment-name NODE_SEA`
- ELF: No additional section parameters
- PE: No additional section parameters

Official macOS Node binaries are usually signed; the script must first remove the signature when building the macOS target on the macOS host so that it can be injected. `postject` must be executed immediately after modifying Mach-O to perform ad-hoc signing using `codesign --force --sign - <binary>`, otherwise other development machines may directly terminate the process due to inconsistent signature status when loading the executable page. This signature is not bound to a Developer ID, is not notarized, and does not represent an official release signature.

The official Windows `node.exe` is usually signed with Authenticode. When the script builds the Windows target, the original Authenticode signature must be removed before `postject` is injected. Otherwise, PE's Security Directory will point to the signature data before modification, and the subsequent official signature service may report `0x800700c1` or determine that the product is not a valid Win32 application. This removal logic must be cross-platform executable and cannot rely on Windows-only `signtool`: parse the `IMAGE_DIRECTORY_ENTRY_SECURITY` of the PE optional header, note that the `VirtualAddress` of the entry is the file offset rather than the RVA; clear the directory entry, and truncate the certificate table data when the certificate table is at the end of the file. Unsigned Windows binaries are no-op; abort the build and report a PE signed directory exception when directory points outside the file scope. Formal Authenticode signing still does not belong to the scope of this script and must occur after SEA injection is completed.

## Verify contract

- Run `--version` smoke test after the host target is built.
- The foreign target is not executed on the host, it only checks that the binary has been generated and the injection process has been completed.
- OpenTUI SEA asset manifest must contain the complete runtime dependency of `@pixcode/tui`
  closure, including `package.json` and `dist` of workspace package; see the specific contract
  `tui-opentui-sea-packaging.md`.
- When macOS host builds macOS target, ad-hoc signing is completed before smoke test.
- Windows target completes Authenticode signature removal before injection; the final formal signature is processed by the release/signing pipeline after injection.
- CI can later use matrix to perform smoke test on the corresponding products on each OS.

## Error behavior

- `dist/pixcode.cjs` not found: prompt to run `pnpm build` first.
- `postject` not found: prompt to run `pnpm install` first.
- target not supported: lists supported targets.
- Missing target runtime tool: Abort, and prompt the corresponding platform to prepare and aggregate runtime assets first.
- Download failed or checksum mismatch: abort, specifying URL or filename.
- Unable to unpack macOS/Linux Node archive due to missing `tar`: aborted with prompt to use `--node-binary <target>=<path>`.
- Target Node binary does not have SEA fuse marker: abort and prompt to use official Node with SEA support.
- The Windows PE signature directory is damaged or out of bounds: Abort, do not continue to inject or generate signatureable products.

## Test coverage

- Target parameter parsing, including repeated target, CSV target, `--all` and illegal target.
- Platform parameters: `--all --linux`, stacking multiple platforms, using alone, passing through `--`, and combining with `--target` will report an error if it is empty.
- package scripts ensure that `build:sea` is always passed in `--all` explicitly, and the root directory `build:sea:all` is forwarded to the existing entry.
- Mapping of target to release artifact, download URL, and product name.
- The postject parameter is generated based on the target platform.
- The host target smoke judgment only matches the current platform and arch.
- macOS ad-hoc signing is only performed when building the macOS target on macOS host with `codesign --force --sign -`.
- Windows Authenticode removes coverage of PE32/PE32+, unsigned no-op, tail certificate table truncate and out-of-bounds directory errors.
- OpenTUI runtime asset manifest covers `@pixcode/tui`, `@pixcode/i18n`,
  workspace runtime closure of `@pixcode/contracts` and exclude workspace source files.
- CLI bundle version injection reads the repository root `package.json` and does not change the build-time version of `pixcode --version` even if the `packages/cli/package.json` version is different.
- The `build:sea` script must first call the root `build:sea:prepare`; the regression test needs to prove the root pnpm of the prepared entry
  The dependency graph contains `@pixcode/session-control` and does not contain the separately built `@pixcode/cli`.
- SEA only requires the `dist` directory to exist when checking workspace packages; only packages exported by sub-paths (such as
  `session-control`) does not have `dist/index.js`, and regression testing needs to prove that its product is pushed into SEA.
