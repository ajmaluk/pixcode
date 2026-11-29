# Embedded Search Native Build Spec

## Objective

PixCode The Bash embedded branch eventually needs to consume original search programs distributed with distribution packages, rather than relying on pre-assembled user machines. `find`,`grep`,`rg` or retransmit it to the system command through the Node subprocess.

This stage is complete. macOS, Linux and Windows build and execute access:`bfs`,`ugrep` Build from fixed version source code, all targets `rg` Unique use of Microsoft `ripgrep-prebuilt v14.1.1-1`.macOS, Linux and Windows x64 provide real Bash embedded-search E2E Independent validation portal, but official desktop pack is not operational E2E; Windows arm64 currently only maintains existing x64 runner cross-build and executes PE static doorbars, not impersonating target structures when running E2E. Tool exposure and provider-visible Prompt does not change due to the execution of the backgap.

The cross-platform target capability must be managed separately from the current launch status:

| Platform        | Tools in the Target Package                            | Current Release Enabled |
| --------------- | ------------------------------------------------------ | ----------------------- |
| macOS arm64     | `bfs`,`ugrep`,`rg`                                     | Yes.                    |
| macOS x64       | `bfs`,`ugrep`,`rg`                                     | Yes.                    |
| Linux x64/arm64 | `bfs`,`ugrep`,`rg`                                     | Yes.                    |
| Windows x64     | `ugrep.exe`,`rg.exe`;`find` Back off, Git. Bash/system | Yes.                    |
| Windows arm64   | `ugrep.exe`,`rg.exe`;`find` Back off, Git. Bash/system | Yes.                    |

Windows doesn't provide raw. `bfs`: PixCode No self-porting Windows `bfs`Not upstream, Unix. `bfs` Packed into pseudo-producer products.

Linux desktop/SEA Share with Linux remote native-search release plan:`bfs` Continuing consumption `v4.1.1-2`,`ugrep` Harmonization of consumption with other platforms `v7.8.4-1`,`rg` Consumption Microsoft `v14.1.1-1`. Darwin remote continues to deploy history only `rg 13.x`, cannot be rewrited by Linux replease plan.

## User Switches and Session Life cycle

Sets the terminal setting area of the page General `nativeSearchEnhancementsEnabled` Switches, default enabled. The switch only controls whether Bashir startsup prelude `find` / `grep` Map to `bfs` / `ugrep`, does not control the preparation of the original product,`rg` fallback, Glob/Grep Tool exposure or provider-visible tool matrix. After Close Bash Use the current shell's system naturally `find` / `grep`; Windows is still not available `bfs`.

Set value to root Session Runtime startup preference, not turn metadata, and not write Session History, queue, runtime snapshot or shell init snapshot:

- New Root Session with the real cold resume during runtime materialization, by `session/requestRuntimePreferences` Reads the current value once to its host.
- There already exists an active resize of runtime that does not read again and maintains the current runtime value.
- Fork, self-side Chad and subagent inherit the value of the parent runtime, do not read Host again.
- Active or still active if the concern is not updated Session; New or real cold result Session Use new value only.
- `rowsRange`,`plans`,`fileChanges`,`fileRewindPreview`,`attachmentBegin` and `subscribe` Just a trigger entry for cold resume, all into the same singleflight situation, without setting fields.

Sets the authority and remote links to:

```text
Desktop-local SettingService
        ^
        | typed blocking runtime-preferences request
Desktop shared Host
        ^
        | service-scoped Agent RPC, correlated by requestId
desktop-attached remote Host
        ^
        | PixCode Protocol reverse request
Agent root runtime materialization
```

Local workspace and standalone server read their authority directly from the host `SettingService`.desktop-attached SSH/WSL/Docker Workspace received the requested bridge by remote Host, then read the desktop local settings; Cell phone. `/remote` Reuse the same shared-host Attachment, do not create independent runtime or set a copy. Relay does not save this business state with datatop main only passing through.

`session/requestRuntimePreferences` Use strict schema, and by `scope` Distinction `runtime-materialization` and `user-execution`. This section only consumes the former. `nativeSearchEnhancementsEnabled`.(a) A maximum of 15 seconds per request; Host stops this runtime object while keeping connected but unresponsive. Old Host returns `-32601`or Agent Host returns not yet connected `-32020`, which is enabled by default to accommodate the old version; Neither the illegal response nor the setting of a resolver anomaly, overtime nor any other transmission error can be changed to active silently.

## Version baseline and security deviations

The version of the embedded search tool and the construction baseline:

- `bfs 4.1.1`.
- `bfs` Use in the following order:`--enable-release --with-oniguruma --without-libselinux --without-libacl --without-liburing --without-libcap`, and support the fixing of preparameters `-S dfs -regextype findutils-default`.
- The early baseline is `ugrep 7.5.0`; PixCode With intent to upgrade to... `ugrep 7.8.4`♪ Got ♪ DFA state/edge and position-set Maximum complexity and avoidance of malicious or accidental complications would exhaust the memory at the compilation stage. This is a security deviation and cannot be expressed as a continuation of the earlier binary version.
- `ugrep --version` Must be exposed. `-z:zlib,bzip2,zstd,brotli,7z,tar/pax/cpio/zip`; macOS Use `-P:pcre2`, Linux and Windows use `-P:pcre2jit`.
- PCRE2 JIT Configure by Platform Branch: macOS Turns off, Linux and Windows on.`win32-x64` / `win32-arm64` Both Windows branches must be included.
- All desktop/SEA Platform. `rg` Unified fixed to Microsoft `ripgrep-prebuilt v14.1.1-1`, run-time version must be `ripgrep 14.1.1`And must be exposed. `features:+pcre2` and PCRE2 10.43; JIT Availability continues to be determined by the capacity of the target platform. Except for Linux arm64 musl archive not exposed review, the rest of the target must be exported upstream `4649aa9700`. Archive content identity fixed SHA-256 Ensures that a string packaging or modification binary cannot be displayed for completion.
- The end product cannot rely on Homebrew or build a dynamic library in the directory.macOS Let's go. `bfs` Only link systems are allowed `libSystem`;`ugrep` Only link systems are allowed `libSystem` and `libc++`.
- This post is part of our special coverage Global Voices 2011.macOS The product must not be higher than Electron 41. macOS 12.0; Linux `bfs` / `ugrep` Highest GLIBC symbol version fixed to `GLIBC_2.28`Node 24, glibc 2.28, GCC 12 with G++ 12; Windows x64/arm64 The product must not be dynamically dependent on the construction contract expressly requiring static links. CRT, PCRE2 And the compressor.

Compatibility of Linux closed door check to end ELF It's... `readelf --version-info`, compare all by digital version `GLIBC_x.y[.z]` Reference.`bfs` / `ugrep` Must contain at least one that can be deciphered. GLIBC Quoted with maximum value not higher `2.28`; Microsoft musl `rg` It's not allowed. GLIBC Reference. Check only those building containers `getconf GNU_LIBC_VERSION` It's not enough to prove that the end product is compatible, and the product gate cannot be omitted.

## Distribution of pre-authorization resources

Normal desktop/SEA Prepare and local development processes are not compiled live after download failure. Self-employed `bfs` / `ugrep` Archive and Microsoft `ripgrep-prebuilt v14.1.1-1` Original Archive Unified From `${PIXCODE_DEPS_BASE_URL}/native-search-tools` Download. Platform pack CI can run once before execution prepare deps adequate: it is based on the same copy `platform-arch` Release plan directly check the shared deps file system for the runner map; When the producer archive is missing, the trusted streaming line is built, validated, and packaged on the current target toolchain, and published with a temporary file and directory rename to share deps. All producer archives must be configured in rebase plan `archiveSha256`, and rigorous verification prior to reuse, publication and download; The summary fails immediately if it is missing or not matched, and cannot continue packing. By default refuse to replace, only provided ref or visible settings `PIXCODE_NATIVE_SEARCH_ALLOW_PUBLISH=1` the trusted entry point into the writing branch; In the warehouse. macOSThe three platforms, Linux, Windows, are the authorized shared deps write access. The same. `platform-arch` The package job must use GitLab `resource_group` Cross pipeline lines to avoid two producers publishing the same fixed version simultaneously; Different goals can still be pursued in parallel. Existing version of the archive is not covered; If a target is observed during a manual call, it can only be accepted when the summary is identical.

Not downloader fallback: Microsoft `rg` The missing must fail immediately and cannot be converted to homemade or repackaged; HTTP Timeout, non-200, SHA-256 Missing or mismatched, depressed or binary verification failed must also terminate the current build and not trigger the producer. Microsoft `rg` And homemade. `bfs` / `ugrep` All official archives must be fixed in rease plan SHA-256and check it before it's unpacked. Unprepared and untrusted CI producer resource, default URL It must be 404, it cannot be filled with the products of other platforms. Intranet `rg` Mirror only the original bytes of Microsoft releasing, without renaming, without repackaging.

Downloader Default Direct Connection `${PIXCODE_DEPS_BASE_URL}` Inside mirrors. Just... `github.com` Instead of `githubusercontent.com` Releasing host allows reading of built environments `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`; The other hosts are not hidden into the agent. All downloads must clearly fail when the connection has been unresponsive for a long time, so that the builder, which cannot be connected to GitHub, cannot wait indefinitely, nor can the Intranet rely on the address to be hijacked by an outside agent.

Additional resources are centrally placed `${PIXCODE_DEPS_BASE_URL}/native-search-tools`, and independently version by tool:

```text
native-search-tools/
  bfs-v4.1.1-1/
    bfs-v4.1.1-1-aarch64-apple-darwin.tar.gz
    bfs-v4.1.1-1-x86_64-apple-darwin.tar.gz
  bfs-v4.1.1-2/
    bfs-v4.1.1-2-aarch64-unknown-linux-gnu.tar.gz
    bfs-v4.1.1-2-x86_64-unknown-linux-gnu.tar.gz
  ugrep-v7.8.4-1/
    ugrep-v7.8.4-1-aarch64-apple-darwin.tar.gz
    ugrep-v7.8.4-1-x86_64-apple-darwin.tar.gz
    ugrep-v7.8.4-1-aarch64-unknown-linux-gnu.tar.gz
    ugrep-v7.8.4-1-x86_64-unknown-linux-gnu.tar.gz
    ugrep-v7.8.4-1-x86_64-pc-windows-msvc.zip
    ugrep-v7.8.4-1-aarch64-pc-windows-msvc.zip
  ripgrep-v14.1.1-1/
    ripgrep-v14.1.1-1-aarch64-apple-darwin.tar.gz
    ripgrep-v14.1.1-1-x86_64-apple-darwin.tar.gz
    ripgrep-v14.1.1-1-aarch64-unknown-linux-musl.tar.gz
    ripgrep-v14.1.1-1-x86_64-unknown-linux-musl.tar.gz
    ripgrep-v14.1.1-1-aarch64-pc-windows-msvc.zip
    ripgrep-v14.1.1-1-x86_64-pc-windows-msvc.zip
```

The upstream download address of the pre-compiled archive is: `https://github.com/microsoft/ripgrep-prebuilt/releases/download/v14.1.1-1/`. The target directory for intranet static services is fixed as follows:

```text
/Users/dev/shared/pixcode/deps/native-search-tools/ripgrep-v14.1.1-1/
```

Correspond to Defaults HTTP base URL Yes. `http://intranet.example.invalid:12345/pixcode/deps/native-search-tools/ripgrep-v14.1.1-1/`. The archive that requires the original mirror is:

| Objective     | Microsoft Archive                                     | SHA-256                                                            |
| ------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| macOS arm64   | `ripgrep-v14.1.1-1-aarch64-apple-darwin.tar.gz`       | `84ff9b227b9aad651be0ac4cf7802a190015bfba3dfa6b015cc7aa89dd8c5c2b` |
| macOS x64     | `ripgrep-v14.1.1-1-x86_64-apple-darwin.tar.gz`        | `cfedd7993342bc5f90310ce73a00cbf5d3b5237654c9bfc18b383f0e829f3b11` |
| Linux arm64   | `ripgrep-v14.1.1-1-aarch64-unknown-linux-musl.tar.gz` | `98c0371366a9db920ed6c196083e8030511055e5f128b3bde2ca56bbddf85b9a` |
| Linux x64     | `ripgrep-v14.1.1-1-x86_64-unknown-linux-musl.tar.gz`  | `1154dd91f7b144cee490b91f1ab27ce04f8f01d8876cde2d9c0eff845c8ab012` |
| Windows x64   | `ripgrep-v14.1.1-1-x86_64-pc-windows-msvc.zip`        | `ede1d7f533f30d7e2870f77139d0fb9d7591daad5260b80d6a525e0bb5bd440e` |
| Windows arm64 | `ripgrep-v14.1.1-1-aarch64-pc-windows-msvc.zip`       | `88660d96f822d2e0329e254031068e82028f9c13efcec9b2d78c5a19d3f9ac47` |

The self-generated archive has been fixed or has yet to be completed by producer's summary as follows:

| Objective     | Self-generated archives                           | SHA-256                                                            |
| ------------- | ------------------------------------------------- | ------------------------------------------------------------------ |
| macOS arm64   | `bfs-v4.1.1-1-aarch64-apple-darwin.tar.gz`        | `696f73eaff50d3c3de8a8ee36746a89693dd6ff0d010b05cd3b4b3eb2a369781` |
| macOS arm64   | `ugrep-v7.8.4-1-aarch64-apple-darwin.tar.gz`      | `01ea803e3fc3b94e796a9376e4d062a5490fe08e5760c6173e72b8f31546a4f3` |
| macOS x64     | `bfs-v4.1.1-1-x86_64-apple-darwin.tar.gz`         | `d993d72530749fa777339a7546f03338499abf235e2147d4adcd086641c6376f` |
| macOS x64     | `ugrep-v7.8.4-1-x86_64-apple-darwin.tar.gz`       | `6a2bedd9ccf53a2ac574d2fa498a36dcbe21e957b40442f9493180c6dad4dea9` |
| Linux arm64   | `bfs-v4.1.1-2-aarch64-unknown-linux-gnu.tar.gz`   | `dabdde935a02f89dd0c48c5cd0ec756a87d300fd5ace85a78e6a9eb51d771118` |
| Linux arm64   | `ugrep-v7.8.4-1-aarch64-unknown-linux-gnu.tar.gz` | `bf3b99c0af41f50c0ec3031b32ab8f67fa95b5581add18fad5163ece978d31ba` |
| Linux x64     | `bfs-v4.1.1-2-x86_64-unknown-linux-gnu.tar.gz`    | `9adf5759000021dd8fcd99670461cc43863f9172fb16f2f9a3e49c700311e7a0` |
| Linux x64     | `ugrep-v7.8.4-1-x86_64-unknown-linux-gnu.tar.gz`  | `13732f50fe63da07f3472f627f611b75359153163d07a0eb01e7c54125ae930e` |
| Windows arm64 | `ugrep-v7.8.4-1-aarch64-pc-windows-msvc.zip`      | `e9de73f1b542105203d586b19b4d57b8ecf2bf780f23e86c66a0fb7f56d51024` |
| Windows x64   | `ugrep-v7.8.4-1-x86_64-pc-windows-msvc.zip`       | `7bbd8e56540d2019a343688f1fc0ddb2ff5f0988090c577d2b9d6f4a8a86be21` |

`<tool>-v<version>-<revision>` in which viewing only increases under the same upstream version due to changes in compilation or binary content, without PixCode CLI Version change.`bfs 4.1.1` Linux Production Cause GLIBC Build baseline changes to be retained `-2`;`ugrep` All platforms are updated from the upstream version `v7.8.4-1` Namespace Starts, Linux does not inherit the old version `v7.5.0-2` The visit. History `rg` Resource is still consumed alone `${PIXCODE_DEPS_BASE_URL}/ripgrep-v13.0.0-10`; This compatible resource is not new desktop/SEA embedded-search Please plan, not as a version of the fallback.

(b) A fixed archive summary is used to confirm the identity of the downloaded content; The downloaded binary still has to pass the version, feature, architecture, dynamically dependent verification, Linux producer products have to pass GLIBC 2.28 checking.`.bundle-meta.json` Simultaneously record the archived summary and the actual binary summary: the former invalidates the old cache after the summary changes, while the latter is used for local cache consistency; There is no substitute for one another.

After downloading or producer construction has been successful, each tool directory has been written to pre-compiled rebase `.bundle-meta.json`. Follow-up prepare exists only in binary, actual SHA-256 Same as metadata and only skips when tools, versions, releases, target platforms and filenames in metadata are matched; The target binary on the Unix host must also retain an enforceable permission to be reused if only the permission is lost and not duplicated. History RG 13 etc. without metada, content verification failure or metada mismatches must be redownsized on the current releasing path and cannot be reused on the mere existence of a fixed output path.

Producer still works as a visible manual process: on the corresponding platform's producer runner `pnpm run pack:native-search`Default to build, validate and package current host from lock source `platform-arch` It's self-generated, then in... `dist/native-search-tools-deps/native-search-tools` Generates a file tree that is fully consistent with the static directory mentioned above. Platform packed, CI passed. `pnpm run ci:ensure-native-search-deps` Re-use the same producer; It is built only when the current target is missing in the shared tabs archive, and is exported to the job temporary directory before the missing files are released. Follow-up official prepare has to be reconnected from the inside. HTTP Path downloads the archive that has just been released, so that the first recharge line also covers the real distribution and unpacking path, and does not skip downloads directly from the producer local binary output.

All producers are processed only `bfs` / `ugrep`, do not build or repackage Microsoft `rg`. Linux must be built in the target structure.macOS It has to be. macOS (a) Upbuilding; Windows, follow existing x64. MSVC Runner, pass CMake `-A x64` / `-A ARM64` Generation of a corresponding structure `ugrep.exe`. Visible targets supported can be adopted `pnpm run pack:native-search -- --platform <platform> --arch <arch>` Select. Download from an Intranet mirror before release `rg` And execute all Windows targets machine/import (a) Static verification; Only host/target Complete running time on the same structure E2E. Normal `prepare:native-search` Only downloads, which cannot be called producer or write shared deps.

`rg` The source is fixed by target and does not run-time detection: macOS arm64/x64 Use Microsoft Archive, which relies only on the System Library, and Deployment Target, which is 11.0/10.12; Linux arm64/x64 Use Microsoft musl static archive without glibc dynamic dependency; Windows x64/arm64 Use Through PE machine/import gate's Microsoft MSVC Archive.`rg` and `find` / `grep` The shell strategy is different:`find` / `grep` Unconditional shadow in embedded lanch `bfs` / `ugrep`,`rg` Only currently shell could not find executionable `rg` Time catch-up with the package and do not cover the existing system of the user `rg`.

### Archiving source: Intranet mirrors and repository built-in archive

`scripts/prepare-native-search-tools.mjs` It's dsktop. `prepare:native-search`, SEA, server-cli Stagging and remote assets are ready to be shared as the only entry. Source `resolveNativeSearchArtifactSource(env)` One decision, the caller does not judge:

| Conditions                                                                                                  | Source       | Behaviour                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It's set. `NATIVE_SEARCH_TOOLS_ARTIFACT_SOURCE=intranet` or `=repository`                                   | By value     | (a) The obvious choice takes precedence over the inferences in the following two rows; Only these two values are accepted. Other values (with spelling errors) fail directly and do not fall back to the extrapolation result                                                    |
| It's set. `NATIVE_SEARCH_TOOLS_DOWNLOAD_BASE_URL`or `resolveIntranetDepsBaseUrl(env)` Can parse the address | `intranet`   | Original Call `downloadNativeSearchTools`: URL, agents,, SHA-256There is no change in the semantics of the "bundle meta" and "cachel skips".remote Linux/macOS We'll do what we already have. `download-native-search-tools.mjs` With Legacy RG13 `download-ripgrep.mjs` Command |
| Internal network dependent source unconfigured (resolve error or empty)                                     | `repository` | Validation first `apps/pixcode-cli/dependencies/native-search` This time the plan is all archived SHA-256, unpacked, target structure verified and written bookle meta; Do not download, do not return mirrors                                                                   |

- It's from this warehouse. `intranetDefaults.mjs` With default Intranet address, so default always `intranet`, the built-in network does not change the behaviour of the CI; Repository archiving is only effective if it relies on an environment where the source is indeed not configured (e.g. an open source tree after export).
- Default Intranet address parsable but unattainable builder (e.g. desktop preview in isolation network) settings `NATIVE_SEARCH_TOOLS_ARTIFACT_SOURCE=repository`, use the same repository archive for rebase plan without changing the Intranet default; Visible `repository`. The plan does not resolve the download address.
- Store archive with the same name, same name as the interior mirror SHA-256, release plan `downloadUrl`(only) `intranet`) and `archivePath`; Both sources cannot be mixed or failed each other, and any path verification failure is terminated directly.
- Remote asset usage `resolveRemoteNativeSearchPrebuiltPlan`: Linux with desktop/SEA The same plan, macOS Retain rg13; The version and summary of Legacy RG13 is still from `native-search-tools-config.mjs` The only hold.
- Both sources pass before they return. `stageNativeSearchNotices` Write in each tool directory `THIRD-PARTY-NOTICES.txt` and `SOURCES.json`(`binary.origin` Separately. `intranet-mirror` / `repository-archive`) is also refreshed in the case of cache life; Remote components are written before the calculation of the content Hashi, so the components are archived with their own materials.
- Unpacking, positioning, and filing are the only ones. `prebuilt-binary-extract.mjs` One realization, downloading the link to reuse it; Windows on tar parameters to use a straight slash and prioritize the archive path relative to cwd, avoid GNU tar treats the disc as a remote host.
- Producer Packing`pack:native-search` / `ci:ensure-native-search-deps`It's still only binary, and it's fixed. SHA-256. The archive can be reproduced by bytes.

## Source code and dependency

Build access must be submitted with a fixed source or release version and verified before unpacking SHA-256. The three platforms build to share the following versions:

| Component | Fixed Version                                      | Purpose                        |
| --------- | -------------------------------------------------- | ------------------------------ |
| bfs       | 4.1.1 / `f220fb5afd8dd7f46b1d1a2ae9c36261eaccf3cd` | `find` backend                 |
| ugrep     | 7.8.4 / `550599a6434fc5315fb6ecd415a5d859e6d846a8` | `grep` backend                 |
| Oniguruma | 6.9.10                                             | bfs GNU Find regex syntax      |
| PCRE2     | 10.43                                              | ugrep `-P`                     |
| zlib      | 1.3.1                                              | ugrep gzip/zip/archive Support |
| bzip2     | 1.0.8                                              | grep bzip2 support             |
| zstd      | 1.5.6                                              | grep zstd support              |
| Brotli    | 1.1.0                                              | grep Brotli support            |

These depend only on participating in the construction and static link to the target, and are not distributed separately as the final runtime sidecar.

GitHub part armed `.git`, bfs 4.1.1 `build/version.sh` That's why they're going back. `4.1`. Producer has to build an environment `VERSION=4.1.1` Fixed Patch version, not passable `./configure --version=4.1.1`; The latter can contaminate. `bfs --version` It's... `CONFFLAGS` Output.

TODO: native build with all platforms E2E Synchronize the lock source archive to the above after access. PixCode Internal dependence source and additional dedicated mirror addresses for source downloader; Continue to use official data until mirror products are ready. URL and SHA-256 Verify that the source file name cannot be assumed to be current `PIXCODE_DEPS_BASE_URL` Resources under that.

Observable baseline coverage only `bfs` / `ugrep` Top-level version, Oniguruma switch,`ugrep` And, uh, you know, you're gonna have to take a look at this, and, uh... ripgrep/PCRE2 Capability. Microsoft Archiving from the same upstream version of ripgrep 14.1.1, does not require byte consistency; The current target is the same version, feature set, parameter behaviour and dynamic dependence on borders. The transmission-dependent version in the table is a fixed compatible version that can be replicated.

## Build Borders

- source manifest, SHA-256 Verify, download/pressure, CLI Parameter Parsing, Output Plan and Behaviour E2E It's a cross-platform shared layer.
- `bfs`,`ugrep`,`rg` The version number can only be declared once in the shared community; Platforms builder, Microsoft archive map, verifier and platform source plan must be reused and cannot maintain mutually drifted version constants.
- macOS/Linux It's a static dependency.`bfs` and `ugrep` Builds on the Unix shared layer; The platform provides only compiler toolchain, pre-processing flags and birth-dependent verifications.
- Microsoft `rg` Do not participate in any producer, and do not use grep PCRE2 build. Linux continues to use fixed SHA-256. The musl archive.
- Windows `ugrep.exe` Use Independence MSVC/CMake builder, pass `-A x64` / `-A ARM64` Selection of objectives; Fixed grep source is nil BOM UTF-8, MSVC It has to be visible `/utf-8`, cannot rely on the current user code page to interpret the source code.`rg.exe` Directly from Fixed SHA-256 Microsoft counterpart structure MSVC Archive. Both are used to download plan and PE static verifier; x64 Acts of targeted retention of independence E2E, arm64 targets follow the existing x64 Windows cross-build chain.
- Windows Build Fixed-Use Static MSVC Runtime, and static link PCRE2, zlib, bzip2, zstd, Brotli and ugrep carry their own 7zip decoder. In the end, the PE must refuse. `VCRUNTIME*.dll`,`MSVCP*.dll` and `ucrtbase.dll` And so on and so forth. CRT, and the construction dependencies of the above-mentioned otherwise static link.
- Linux programr is released on the basis of actual tool chain capability, not specific mirror identity: node major must be checked before downloading source 24, builder glibc 2.28,`CC` It's... GCC \_Other Organiser `CXX` G++ major is 12, the final product is re-approved. GLIBC symbol gate.macOS Apple Silicon Runner allows use of system clang `-arch x86_64` Build x64 sidecar and execute configure program through Rosetta; Independence E2E The entry can also be verified by Rosetta for x64 products, but not embedded in a formal package job.grep configure must be used visibly `x86_64-apple-darwin` host, avoid writing the arm64 runner identity into x64 products.x64 Continue upstream copiller program enabled baseline SSE2 Disable AVX2. Other unverified UNIX cross-compilations continue to be rejected.
- Linux seed/rebuild By Developer Local Docker `--platform linux/arm64` / `--platform linux/amd64` Activate the target structure container and use the unified entrance inside the container `pnpm pack:native-search -- --platform linux --arch <arm64|x64>`; Current recoverable baseline is glibc 2.28, Node 24 and GCC Toolset 12.macOS With Windows, the aircraft is still chartered from their respective platforms.`ci:ensure-native-search-deps` Current Runner satisfies Node 24 / glibc 2.28 / GCC 12 / G++ 12 repeats the same package when the door is closed for replacement, without requiring the warehouse to provide additional Dockerfile or platform-specific wrapper; The mirror name itself does not replace the above-mentioned run-time door disabled and fixed archive SHA-256.
- macOS Self-employed `bfs` / `ugrep` The device target for sidecar fixed to `12.0`; Microsoft `rg`................................................................................................................................ `12.0`. Build validation must be read simultaneously Mach-O `LC_BUILD_VERSION.minos` With old `LC_VERSION_MIN_MACOSX.version`forbids any tool to raise the threshold of Electron 41 macOS Version.
- macOS `bfs` It must be shielded. macOS 26 SDK Added Standard `posix_spawn_file_actions_addfchdir()`, let's continue the upstream selection from macOS 10.15 Available `posix_spawn_file_actions_addfchdir_np()`; It's also infusion. `-Dfdclosedir=__bfs_poison_fdclosedir_macos_26_4`. Both are used to prevent new editions. SDK. The symbol that makes the deloyment target 12.0 weak is imported into a higher system version.
- Linux `ugrep` It must be static. GCC/C++ runtime; It's not acceptable to end up on a white list. `libstdc++.so`,`libgcc_s.so`,`libc++.so` or `libc++abi.so`avoid the re-entry of construction parameters through the verifier, and GLIBCXX/CXXABI Compatibility risks are brought into distribution packages.
- x64 `ugrep` Use baseline CPU Configure, Disable AVX2/AVX512; Arm64 with target compiler NEON Path.
- macOS Build Xcode Company Line Tools, System `make`,`curl` and `tar`No, no, no. Cargo/Rust Or homebrew library. Linux Build Dependence Binutils,`make`,`curl`,`file` and `tar`I'm not asking either. Cargo/Rust;`CC` / `CXX` Visible coverage, but scripts must perform the actual copiller version detection separately, and both major must be 12. Windows projecter only `ugrep.exe`, relying on VS 2022 Build Tools, CMake,`curl` and `tar`; Arm64 target also requires a match. MSVC ARM64 toolset.
- Use the default output position to follow the structure of desktop runtime asset:
  - `packages/desktop/bundled-tools/darwin-<arch>/{bfs,ugrep,ripgrep}` By pre-edited download links prepared by native search.
  - `packages/desktop/bundled-tools/linux-<arch>/{bfs,ugrep,ripgrep}` By pre-edited download links prepared by native search.
  - `packages/desktop/bundled-tools/win32-<arch>/{ugrep,ripgrep}` By pre-edited download links prepared by native search.
- Disktop host and Linux remote servicer find the active products of each platform by using the existing runtime tool resource and project the absolute path `PIXCODE_BFS_BINARY`,`PIXCODE_UGREP_BINARY`,`PIXCODE_RG_BINARY`. Windows doesn't generate or project. `PIXCODE_BFS_BINARY`,`find` Keep moving, Git. Bash/system; Add found directory to Agent Runtime's. `PATH`, keep the user command priority.
- SEA Still deliver a single enforceable document as taget. `bfs`,`ugrep`,`rg` As the same directory typecar delivery. Write current raw tools and humans to the current target when constructing SEA assets; Run-time first read anset and unpressure to `PIXCODE_STORAGE_DIR`(Default `~/.pixcode`♪ Under the `cache/runtime_tools`.
- `pnpm build:sea` Keep it in place. all-target Concord and Visible Entry `--all`. Producer of each target platform must first build, validate and publish pre-compiled archives; SEA Build and press the same request plan to download, verify and prepare for each target `packages/desktop/bundled-tools/<platform>-<arch>` It's then uniform consumption. If a tool is missing, must fail-closedYou can't downgrade a public order. host-only.host E2E Use Bottom `sea --target <host-target>`, do not change the distribution portal.
- SEA Runtime tool the cache must be pressed `<target>/<tool>/<tool-version>-<binary-sha256>` Positioning, not including CLI Version. Multiple CLI The version must be used for the same cache when carrying exactly the same tool version and binary content; An individual tool cannot be upgraded to force other unchanged tools to repeat the decompression.
- SEA The decompression must be verified by file SHA-256, replace atoms after writing to a temporary table of equivalents and restore enforceable permissions. The initial launch must be constricted to the same cache directory; Completed and marker, file size, actual SHA-256 Caches that are valid for executing permissions are directly reused.
- SEA Runtime tool description only for target platforms, tools id, tool versions, binary names, sizes and SHA-256. Cache Paths and Menifest cannot be relied upon PixCode/CLI Version; Not SEA, source code CLI And remote runtime continues to follow their existing discovery links.
- Windows x64/arm64 SEA Internal `ugrep 7.8.4` and `ripgrep 14.1.1`;`find` Keep coming back, Git. Bash/system. Both structures are subject to PE target format and static dependent verification, x 64, and independent real run times E2E; Arm64 completes the same on the available target machine. E2E It's still clear to be verified, not because SEA Supporting any decompression tool claims to have completed the validation of the target architecture.
- Runtime tool acceptent env must pass the visible binary path, server runtime root and PATH Find, cannot read parameters in part, and invisible in part, global `process.env`.
- Disktop Local Two-Info and Remote Resource Package are deployed in two categories of metadata. Linux remote manifest duplicates the same native-search Please plan, release. `bfs-v4.1.1-2`,`ugrep-v7.8.4-1` and Microsoft `ripgrep-v14.1.1-1`; Darwin remote continues to publish history `ripgrep-v13.0.0-10`. Remote producer has to select these two dependencies in the visible way of the target platform, and cannot be allowed to rewrite Darwin remote implicitly or delete historical releasing assets.
- Agent Default embedded-search Backend directly held `bfs` / `ugrep` / `rg` Three original program paths. Bash prelude no longer passes `__internal-search` Starts the Node forwarding layer;`bfs` / `ugrep` Revert separately if not enforceable `find` / `grep`; Shell is already enforceable `rg`, and only when missing will the immediate execution be completed `rg`.
- `find` Fixed parameters must be pressed `-S dfs -regextype findutils-default "$@"` Arrange.
- `grep` Fixed parameters must be pressed `-G --ignore-files --hidden -I --exclude-dir=.git --exclude-dir=.svn --exclude-dir=.hg --exclude-dir=.bzr --exclude-dir=.jj --exclude-dir=.sl "$@"` Arranged; Default parameter is in front and user parameter is in the back.
- `grep` Yes, I did. `-*-filter*`,`-*-pager*`,`-*-view*`,`-*-format-open*`,`-*-config*`,`---*`,`-@*`,`-*-save-config*`,`-[Zz]*`,`-[!-]*[Zz]*`,`--null` or `--null-data` Clock around. `ugrep`Direct to the system. `grep`; The last four groups will be used to keep GNU grep's. null-data/short option semantics, different from the compression option for ugrep.
- Need to pass embedded `grep` Use when trigger grep depression `--decompress`;`-z` / `-Z` and `--null` / `--null-data` Keeps the system grep compatible path.
- Among Bash `rg` Fallback does not add default flags, only users `"$@"` Give it to the package as it is. Search for internal files to use `--no-config`, and so on, does not belong to the rash shell operation contract.
- E2E It's possible. `--output-dir` Writes a temporary directory, which does not pollute the official runtime ast.
- Downloading, compiling and relying on intermediate work are located in the independent temporary work catalogue; Default cleanup after success or failure. The reliance on writing binary metadata flags must use a stable relative path and cannot record random ad hoc directories, otherwise the same target, the same tool version SHA-256 It's going to drift. Only visible debug parameters can be kept in the work directory.
- Build products are not submitted to Git. Development State `pre-dev` By building the same versions, features, structures, ABI verifier judge local native-search Whether sidecar is effective; Repreparation of the product when the file is missing or the verification failed cannot be determined only by the existence of the path.(a) the process of desktop preparation of products in the construction phase; The applied runtime does not do source download or on-site compilation.
- Disktop prepare, missing asset detection and `extraResources` We have to read the same. `platform-arch` release plan. New targets are usually only built and independent. E2E Only after validation can the launch enablers be added to the release enabler pool, and not as a whole because another structure of the same OS is enabled through; Do not repeat behaviour every formal package of the enabled target E2E. Windows arm64 is an established cross-publishing branch that has been clearly restored to this round. Its PE static door is not recorded as having been run. E2EFollow-up still needs to be completed in the target machine.
- The pre-compiled product must pass through the temporary package path. Mach-O / ELF / PE format and target structure static verification, then overwrite the official path and write to the bookle metadata. Bundle metadata only verifies whether local files have changed since then and cannot be calculated by the downloaded files themselves SHA-256 (a) Credibility as a source; The existing metadata cache must also be re-checked to skip the download.
- Need plan to distinguish prominently between active build output and Electron dynamic wrapper typecar; desktop/SEA The caller can no longer collage the platform-specific legacy ripgrep download branch.
- macOS arm64/x64 Disktop distribution packages are passed `extraResources` The one with the corresponding structure. `bfs` / `ugrep` / `rg` Sidecar, and reset. bundled-tools Signature and notarized link. Two. macOS Outsourcing job only executes assets verifier, signature and notarization and does not run Bash toolcall before signing E2E. Third party license notice remains on the pre-official compliance list; Temporary E2E The product does not enter the distribution package.
- All platforms prepare must be downloaded and fixed SHA-256 Microsoft. `rg 14.1.1` Archiving; Producer cannot output `rg`. Disktop prepare and missing asset fixes cannot be called legacy `prepare:rg` Download the link.
- Linux x64/arm64 CI job must have access to an implementation environment that is consistent with the target structure; It could be natural runner, or it could be. `docker --platform` Clear choice of target framework environment. Runner tag or mirror name per se does not serve as the basis for release, arc, actual Node/glibc/CC/CXX Door closures and, ultimately, ELF Structure/ABI Validation must be all matched.
- Formal `build:windows:x64` / `build:windows:arm64` Keep using the existing ones. `windows` runner; Current x64 runner cross-generated arm64 Electron/NSIS and native-search The product. Both targets must read directly PE header and Import table to verify Machine and static runtime, but package job without full running E2E.

## Linux remote with WSL Resource boundary

Linux x64/arm64...................................................................................... WSL, Linux SSH, Linux Docker) and desktop/SEA Use the same copy again native-search release plan:

```text
Linux x64/arm64 producer
        |
        v
bfs 4.1.1-2 / ugrep 7.8.4-1 immutable archives + Microsoft rg 14 musl archive
        |
        +-------------------------+
        |                         |
        v                         v
Linux desktop / SEA       Linux remote asset manifest
                                  |
                                  v
                         bfs / ugrep / ripgrep components
        |
        v
WSL / Linux SSH / Linux Docker
  -> find: bfs 4.1.1
  -> grep: ugrep 7.8.4
  -> rg: system rg takes precedence, bundled rg 14.1.1 is used when missing

Darwin remote asset manifest
        |
        v
legacy ripgrep 13 component
```

Remote resource id, Best Mount white list, deployment cycle and runtime decriptor must be connected to the same change, and not just Bash prelude can see the non-existent path. This access is reused with existing shared host and Agent Runtime, do not create new WSL Agent Runtime, don't change workspace awareness and don't touch the desktop `desktop-continuous` With a cell phone. `web-remote-replayable` The delivery boundary.

## E2E Contracts

macOS/Linux/Windows x64 E2E is the independent authentication portal, which defaults to call real prepare from an empty temporary directory. Runner on the outer layer is only responsible for building producer collections and downloading Microsoft `rg`Executive version/feature/ABI Verify and start a real rash toolcall E2EA set of repeated fixtures and behavioural assertions must no longer be upheld. Linux Validation can be generated and validated in the corresponding structure program `bfs` / `ugrep`, with prepare completed Microsoft musl `rg`♪ Final pass ♪ `PIXCODE_BFS_BINARY` / `PIXCODE_UGREP_BINARY` / `PIXCODE_RG_BINARY` Hand over the same group of official products to run. E2E; The same tool cannot be compiled again in two phases. Windows own production `ugrep` With Microsoft `rg`, and let `find` Come on, Git. Bash/system. Windowsarm64 crossarget fixure and PE verifier only prove the compilation, collection and static dependencies, not impersonating the target structure when running E2E.toolcall E2E Must press from root workspace `@pixcode/bootstrap` The real dependencies build up the pre-package, not the pre-sets in the workspace `dist`. The complete link covers at least:

`pnpm test:sea-runtime-tools:e2e` Yes. SEA Post delivered by single file E2E: it constructs the current target SEA, copy the product to a quarantine directory without sidecar to verify first decompression, secondary reuse, version/SHA/Execute permissions and hand over the decompression path to the same real Bash toolcall E2E. The command should not be left at the user's default store root runtime-tool Cache or temporary directories may not be used as pre-packaged steps for desktop Electron.

SEA A single measurement of cross-border fixture only validates the contract of collection of manise and asset; It's not a substitute for the real nature of the target platforms. SEA E2E or cross-platform product polymer doors are closed.package-script Return must be proven. `build:sea` Always in. `--all`; Subsequent additions of uncompleted targets can clearly fail the distribution structure, but cannot change the behaviour of an existing command.

Formal desktop pack only `prepare:desktop-runtime` Generate `bundled-tools/<platform>-<arch>` Production and implementation of version, version, structure, ABII'm not sure what I'm talking about, but I'm not sure what I'm doing.macOS, Linux, Windows package template not called `pnpm test:native-search:e2e` or `pnpm test:sea-runtime-tools:e2e`. If the act needs to be verified, independent E2E The entrance consumes the same product generated by the same rebase plan by absolute path.

1. macOS/Linux Verify `bfs --version`, Windows validates systems `find --version`; Validation of all platforms `ugrep --version` It's the version and the ability string.
2. `file` Additional platform check tool to verify final package distribution `bfs`,`ugrep`,`rg` Target structure and dynamics depend on borders: macOS Use `otool -L` / `vtool -show-build`, Linux uses `readelf -d` Verify Dynamic Dependence and Use `readelf --version-info` The assertion. `bfs` / `ugrep` Max GLIBC Quote not higher than 2.28, Windows directly read PE header / Import table to verify Machine and reject dynamic CRT It's supposed to be static PCRE2, compressor library.
3. `bfs -S dfs -regextype findutils-default` table of contents, depth, type, name and regex query.
4. `ugrep -G --ignore-files --hidden -I` Add VCS Excludes the recursive search of parameters.
5. hidden file searchable, ignore file VCS Directory excluded, binary file excluded `-I` Excluded.
6. stdin-only Search, no matching exit codes, illegal regex exit codes and conduits are being used `head` Close early.
7. among user parameters `-E`,`-F`,`-P` Override Defaults `-G`, and verify PCRE2 And gzip, bzip2, zstd, Brotli, zip/archive Unpressure search capability.
8. Default backend from `PIXCODE_BFS_BINARY` / `PIXCODE_UGREP_BINARY` / `PIXCODE_RG_BINARY` Parsing three originals and entering from the real Bash tool entry handler `NodeExecutionAdapter`, cannot be constructed manually by testing `ExecutionRequest` Skip the toolcall border.
9. At least one complete rash toolcall must prove the actual hit. `bfs 4.1.1`(Windows for system find)/ `ugrep 7.8.4` / `ripgrep 14.1.1`, and overwrite PixCode For the full integration capacity promised by embeddedsearch:`bfs`, depth, type, name and GNU find regex;`ugrep` And those who return, hidden/ignore/VCS/binary Filter, stdin,`-E` / `-F` / `-P`, special parameter system grep bypass, compress file and archive, exit code and early closing of the conduit;`rg` /glob, hidden, stdin, fixed string, PCRE2, exit code and early closure of the pipe.
10. Shell is already enforceable `rg` Don't let it go with you. `rg` Coverage; Shell is missing `rg` Direct execution from now on `PIXCODE_RG_BINARY`Node can't be returned. WASM Or international CLI Forward layer.
11. toolcall E2E To be visible closeexecupter, delete fixture/output Temporary directory, and enable Vitast async-leak Testing; Neither the construction of the portal nor its failure shall be left behind. build/E2E Workdir, Child Process, timer or unfinished business.

It's a complete integration capability. PixCode Parameters actually injected and their responsiveness as boundaries do not require exhaustiveness `bfs`,`ugrep`,`rg` Upstream CLI. All stand-alone parameters.`ugrep --version` It is still necessary to complete the compilation; Behaviour tests perform at least gzip, bzip2, zstd, Brotli, and search paths with zip and tar for archive.

Upstream tests are used only as additional evidence when the source version is upgraded or chain adjustments are constructed and run through visible construction parameters `ugrep make test` and `bfs` unit tests, not a mandatory date for each rebase build. Formally packed doors are closed to fixed source/archive SHA and version/feature/Structure/ABI verifier is the norm; The real nature of the target structure. PixCode Bash toolcall E2E As independent validation evidence, implementation is not repeated with each installation package construction. Current Windows arm64 cross-build is only verified through PE static verification, pending release after code submission, not completed E2E Evidence.macOS Bash 3.2 does not support the use of bfs integration tests `coproc`# So the warehouse # E2E You can't rely on that Harness, but you should cover it directly. PixCode A combination of the parameters that are actually used.

## Follow-up access

macOS arm64/x64 Accessed desktop local runtime asset and each provided an independent response structure Bash toolcall E2E. Linux's. `bfs` / `ugrep` By Node 24 / glibc 2.28 / GCC 12 / G++ 12 Producer construction, two structures `rg` Both use Microsoft musl static archives; Combination in desktop/SEA and Linux remote to implement, implement, structure, dynamic dependency and GLIBC 2.28 measuring check, complete Bash toolcall E2E Run independently. Windows x64/arm64 C. I., pass. MSVC/CMake Builder Generation `ugrep.exe`, download the corresponding structure from Microsoft release `rg.exe`; Both targets must be checked through PE Static Dependence, x 64 Git Bash toolcall and SEA E2E Keeps as independent validation, arm64 follows the existing cross-structured distribution chain. Darwin remote temporarily retains its history rg13 component, and subsequent migration must be completed as an independent change.

Platforms without original production continue to be returned from the Bash prelude system `find` / `grep`, cannot retreat to the Node forwarding layer. No change in subsequent platform access provider-visible Embedded Branch's established contract.
