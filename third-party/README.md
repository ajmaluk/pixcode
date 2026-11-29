# Third-Party Material Maintenance

Releases use the root [`THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md). It preserves the LICENSE, COPYING, NOTICE, and README license sections inside npm packages, plus license texts for copied source and native components; copyright lines are not generated from npm author fields.

Entry points where users can obtain the notices:

- Desktop: `resources/THIRD-PARTY-NOTICES.md` in the installation directory; on macOS `PixCode.app/Contents/Resources/THIRD-PARTY-NOTICES.md`. `Resources/licenses/electron/` additionally stores the original Electron text for the target platform, the Chromium summary, and a checksum manifest.
- Web: `THIRD-PARTY-NOTICES.md` at the deployment root; the built HTML carries a `rel="license"` link.
- Released CLI: `dist/THIRD-PARTY-NOTICES.md` ships as a companion file produced by the build; the unified distribution package from `pnpm build:pixcode` copies it to `agent/THIRD-PARTY-NOTICES.md`. The `pixcode --licenses` entry point and the exact Node version license embedded in SEA are not wired up yet: the SEA baseline takes the build machine's Node version, while `runtime/sources.json` only registers 22.16.0 and 24.14.0, so a floating Node 24 in CI cannot build due to the missing corresponding text. Development `tsx src/main.ts` does not go through release entry points.
- Search tools: each prepared tool directory contains `THIRD-PARTY-NOTICES.txt` and `SOURCES.json` (written by both preparation paths, intranet mirror download and repository archive, and refreshed even on cache hits). SEA embeds these materials as well. The tar/zip produced by the producer still contains only binaries, staying byte-identical to the archive with a fixed SHA-256.
- Remote Node and standalone Server node-runtime components: `LICENSE.node.txt` and `NODE-SOURCES.json`. Materials are refreshed even on cache hits. Standalone components for Server, Agent, plugins, and search tools each carry applicable notices, copied before computing component hashes.

## Generation State of the Current Dependency Tree

`THIRD-PARTY-NOTICES.md` and `inventory.json` have been regenerated from the current lockfile after a frozen install; base license classification, notice input hashes, and freshness checks pass. OFL-1.1 participates in classification as a standard open font license, but the full text must still enter the notices with the corresponding font package; the open-source export flow regenerates against the open-source tree's actual dependencies, and the two trees do not share generated output.

Passing base checks does not mean material gaps are closed: `reviewRequired` in `inventory.json` still holds missing license texts and source evidence. Current covered exact package versions, copied components, and pending verification counts are defined by the generated inventory; do not mistake historical counts in documentation for the current state.

## After Updating Dependencies

```sh
pnpm install --frozen-lockfile
node scripts/licenses.mjs notices
node scripts/licenses.mjs check
# Pre-release material integrity check: fail when registered gaps exist; do not bypass by refreshing hashes.
node scripts/licenses.mjs check --strict
```

The strict check currently runs only as an explicit command and is not yet wired into SEA's CI release and manual SMB upload entry points: the current inventory still has registered gaps, so these two release paths would fail immediately once wired in. Local builds can still be used to verify fixes; base checks report the unresolved count explicitly.

The generator uses the production dependency graph of the root lockfile as its coverage set, and first normalizes both sides' line endings to LF before strictly comparing `pnpm-lock.yaml` with pnpm's installation snapshot at `node_modules/.pnpm/lock.yaml` (CRLF in a Windows autocrlf workspace does not count as dependency-graph drift); an old installation graph must be frozen-installed first and cannot be regenerated directly. Recursive `pnpm list` exceeds the file-handle limit on Windows, so the generator fixes the root lockfile and reads the lockfile-only graph per unique workspace name, avoiding missed transitive dependencies from cross-workspace dedupe. The identifier gate and notice generation share that lock graph, then recursively scan installed packages by real directories with cycle protection. Identical texts are deduplicated by SHA-256; different versions under the same name are recorded separately. Optional packages for supported platforms must be installed. The three uninstalled Canvas targets (Android, Linux armv7, Linux riscv64) are not current desktop release targets.

Review and commit the notices and `inventory.json`. The inventory records hashes of lockfiles, manifests, patches, copied files, and supplementary materials; version changes or truncated notices make the explicit check fail; builds only read existing notices and are not interrupted by this. The check confirms material freshness and license identifiers; it does not automatically prove all release obligations are fulfilled.

The workspace input freshness hash normalizes CRLF to LF for Windows checkouts; upstream text snapshots, archives, and final release notices are still verified against raw bytes.

`npm-overrides.json` stores the fixed upstream sources and text SHA-256 values used when a published package lacks materials. When upgrading these packages, re-check the corresponding version; do not reuse old-version materials and do not invent copyright holders. `upstream/` and `native-search/licenses/` are raw-text snapshots; do not run formatting tools that rewrite them.

## Native Search

`native-search/sources.json` corresponds to the current 18 archives: desktop/SEA bfs 4.1.1, ugrep 7.8.4, ripgrep 14.1.1, and remote macOS ripgrep 13.0.0. Linked dependencies include Oniguruma, PCRE2, compression libraries, Rust crates, and runtime library materials. Cargo.lock collection conservatively includes optional, build, and test dependencies; this does not mean every library is linked into every platform.

ugrep's BSD-3-Clause copyright, conditions, and disclaimer are preserved in full. ripgrep keeps both MIT/Unlicense texts, zstd uses the BSD option; the GCC runtime keeps the GPL text and Runtime Library Exception 3.1, without misrepresenting that exception as requiring the whole application to adopt GPL. Sharp/libvips are introduced by the real Computer Use package; notices keep LGPL-3.0-or-later materials, and the missing texts of their bundled libraries remain registered in the pending-verification list.

When upgrading native tools, first verify the build configuration and source package, update the component version, upstream URL, source checksum, and actual license files; then update the configuration hash in `sources.json`. Producer packaging verifies component versions, and the archives it produces also carry license materials. The final SHA-256 of an archive is maintained outside the package; a file containing its own hash must not be placed back into the same archive. After updating repository archives and configuration pins, update the binary input archive records in the materials, regenerate the root notices, and verify each platform's prepared artifacts.

The 18 existing input archives in the repository keep their original checksums, and their license materials are stored here together with the source repository; do not forward old input archives separately from their notices. Prepared and repackaged directories/archives carry notices themselves, and `SOURCES.json` additionally records actual binary hashes.

## Known Material Boundaries

- ARMS enters the notices according to the current production dependency graph; some original materials are still missing. Do not reuse the conclusion from other branches that removed it. `@dukelib/sheets-wasm@0.1.21` has obtained the original LICENSE from the commit corresponding to `wasm-v0.1.21`.
- Currently 21 packages lack the complete LICENSE file for their corresponding version; they keep the publisher's license identifier, obtainable README license sections, and standard terms, recorded item by item in the `evidenceKind` field of `npm-overrides.json`. `reviewEvidence` stores this npm archive hash and the obtainable fixed upstream tree evidence. Standard terms must not masquerade as the upstream original copyright notice; they continue to appear in the inventory's `reviewRequired`, and the strict check fails. Six of these are sharp prebuilt `@img/sharp-libvips-*` packages (introduced only by the real Computer Use package): the publisher declares only LGPL-3.0-or-later and lists about 28 bundled libraries such as aom, cairo, and glib in the README license section; original texts for each bundled library's corresponding version have not been collected; standard terms come from SPDX license-list-data v3.27.0 (whose LGPL-3.0 text already contains the full GPL-3.0 text).
- `embedded-components.json` records the fixed revisions and full texts of the Skia submodule for Canvas 0.1.100 and the QuickJS-NG submodule for quickjs-wasi 2.2.0. Materials for fonts, images, and compression libraries in the fixed Skia DEPS have now been added, along with QuickJS's WASI libc, LLVM runtime, Mbed TLS, Project Everest, and Ada URL parser materials; `buildEvidence` stores build scripts and SDK submodule sources, verified against raw bytes. Mbed TLS uses the Apache-2.0 option, and FreeType uses the FTL option. The mapping between each platform's final binary, Rust/C++ runtime libraries, and all nested dependencies is still unverified, and the two reviewRequired items remain.
- The Rust standard library revision `6a6eaca656978778f7c1c750ee0c3db87f8bffb2` in the native sources inventory has no raw-text snapshot yet. This round re-extracted the same revision from PE files in two Windows ripgrep input archives, but rust-lang/rust has no corresponding public commit; materials from other Rust versions were not used as a substitute. Together with the npm packages, copied source, embedded components, and linked-source issues above, `reviewRequired` in `inventory.json` currently totals 25 items.
- The current files and verified licenses of shadcn, AI Elements, the Fig registry, and Material Icon Theme are all recorded. The current checkout has no original copy revision, so `importRevision` is null; the fixed license reference commit does not pretend to be the original copy version.
- Compiler/PCRE2 strings and build inputs for prebuilt native tools are recorded. The exact musl patch version could not be recovered from the existing binaries; the upstream COPYRIGHT reference is kept and explicitly marked. Source configuration and the material inventory are not equivalent to a complete link audit of each platform's final installer.

Final installers should still be actually produced through the release flow and verified; this directory does not treat passing type checks, dynamic loading, or "unmodified" as a general exemption from LGPL/MPL and similar license obligations.

`runtime/sources.json` stores fixed version source URLs and SHA-256 values for Node 22.16.0 (remote) and 24.14.0 (current SEA). Upgrading Node requires updating the corresponding materials first. Electron texts come from the target platform archive actually downloaded and unpacked during the build; do not substitute the host's `node_modules/electron/dist`. The desktop configuration's `afterExtract` copies materials before macOS cleanup; `afterPack` does not perform license verification. Verification should cover that configuration hook.

## Supplementary Attribution for Copied Source, Skills, and Docs

`copied-components.json` is the registration entry for copied content; `inventory.json` stores the corresponding files, fixed upstream references, and SHA-256 values, and the root `THIRD-PARTY-NOTICES.md` outputs original copyright and license texts from the generator. When the originally introduced commit is not recorded, `importRevision: null` is kept; do not treat the version verified this round as the original version.

Knip doc mirrors are now registered: the original imported 169 files match the fixed reference commit of upstream Knip 6.0.6 one by one, with the ISC text added; Source Sans Pro and Hack fonts copied with the mirror are registered separately by font version with their original licenses. Sources, versions, and local changes are documented in the [mirror README](../docs/knip/docs/README.md).

The 147 confirmed adapted files in Apache-2.0 copied content include in-file provenance and a `Modified by PixCode:` statement, and are registered in `modifiedFiles`; generation verifies that the statement still exists. Markdown frontmatter, script shebangs, and JavaScript directives remain valid. Owned files not confirmed to originate upstream do not get upstream attribution appended.

| Content                        | Local scope                                                                                                                    | Upstream license and modification notes                                                                                                                                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shadcn/ui                      | `packages/ui/src/components/ui/`, upstream-derived parts of `packages/ui/src/styles.css`                                       | MIT; local changes include styles, i18n, and component composition; owned components are not attributed upstream.                                                                                                                                                                         |
| AI Elements                    | `packages/ui/src/components/ai-elements/`, `.agents/skills/ai-elements/` (including references, scripts)                       | Apache-2.0, Copyright 2023 Vercel, Inc.; local changes include styles, import paths, component extensions, and skill usage docs; the reference commit includes the skill body.                                                                                                            |
| agent-browser, dogfood skills  | the two corresponding directories under `.agents/skills/`                                                                      | Apache-2.0, Copyright 2025 Vercel Inc.; the actual commit pinned at v0.20.0 was checked against the original skills and LICENSE; local docs and usage conventions have been modified.                                                                                                     |
| VS Code IPC and base utilities | derived parts of `packages/rpc/src/`, `packages/rpc/examples/`, and the adaptation of that transport format in `wire-codec.ts` | MIT, retaining Microsoft's original copyright line; local changes include module splitting, transport extensions, comments, and wrapper changes; not all local implementations are attributed upstream.                                                                                   |
| Superpowers skill descriptions | Superpowers descriptions and translations in `packages/ui/src/lib/builtinSkillI18n.ts`                                         | MIT, Copyright (c) 2025 Jesse Vincent; corresponds to upstream v5.1.0. The original plugin directory now contains only LICENSE; no claim is made that the removed full package implementation is still distributed. Other skill descriptions in that file are outside this license scope. |

Checked the actual installed package of `@pierre/diffs@1.1.22`: its production dependency notices already include its Apache-2.0 identifier and original LICENSE, so no duplicate notice is created.

### Entries That Cannot Be Closed by Adding Notices Alone

- React Best Practices: in the fixed reference `063bee94c3f4df8453406c830b0a7df0f2860278` of upstream `vercel-labs/agent-skills`, the root README and skill frontmatter declare MIT, but the tree has no complete LICENSE file. Local Shu Ding / Vercel attribution is retained; upstream copyright years or license text were not invented. It is now registered in `copied-components.json` and participates in input hashing and the strict gate. Sources: [README](https://github.com/vercel-labs/agent-skills/blob/063bee94c3f4df8453406c830b0a7df0f2860278/README.md), [skill declaration](https://github.com/vercel-labs/agent-skills/blob/063bee94c3f4df8453406c830b0a7df0f2860278/skills/react-best-practices/SKILL.md).
- The inventory note for `webfetch-processing.ts` says its prompt comes from Gemini CLI, but the identified sentence was not found in `web-fetch.ts` of the upstream `cfbcaa8df13ea4610bb379b377b56d62980c0032` obtained this round; Google attribution cannot be added on that basis and the issue cannot be declared resolved.
- Authorization/provenance questions for the decryption implementation in the Windows browser import, mixed-source skill descriptions, trademark assets, and the compatibility layer each need their own evidence and cannot be closed by appending a generic NOTICE.
- The original inventory mentioned skills under `apps/pixcode-cli/.agents/skills/`, but that directory does not exist in the current checkout; residual source info in the lockfile does not mean those files are still distributed.

Pending-verification items are defined by `reviewRequired` in the current `inventory.json`. Other source doubts are not yet proven to be third-party copies; do not infer rights holders from similarity; separate verification is needed. Passing base notice freshness checks does not mean these boundary issues are resolved. See [SPEC.md](SPEC.md) for specific rules and acceptance.

## Legacy npm License Identifier Review (2026-10-15)

The base identifier check accepts the original publisher's `MIT/X11` identifier only for the exact versions below; it does not expand a general allowlist,
and does not treat identifiers as complete upstream license texts. Upgrading versions or changing license fields blocks again.

- `buffers@0.1.1`: the npm package lacks a license field. The original author added
  `license: MIT/X11` for the same version in a
  [fixed commit](https://github.com/bitpay/node-buffers/commit/1b745ee35d33eb166e15ef1866073a07c6d7de87).
  That commit's `index.js` is byte-identical to the currently frozen-installed published package;
  the SHA-256 is `97801e296ba5f3c32242f647e1daac5917e300367fed7935ab1e62f40adb1b8a`.
  The original metadata snapshot is stored at `upstream/buffers-0.1.1-package.json`, SHA-256
  `eb42a43d5b685e6de2f2f4a5e18a70255be72349def7eedf504b912dd908913e`.
- `chainsaw@0.1.0`: the frozen-installed npm package itself declares `MIT/X11`; the original metadata snapshot
  `upstream/chainsaw-0.1.0-package.json` is retained without overwriting publisher fields.

These two packages were introduced as table-parsing build dependencies; the current production dependency graph does not include them. If they later enter release artifacts,
the complete license text for that version must still be collected. Existing `reviewRequired` material gaps remain, and the strict check must not be bypassed.
