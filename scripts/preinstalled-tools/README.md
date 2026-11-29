# Preinstalled Tool Resource Packaging

Contracts are defined in [General Spec](../../docs/preinstalled-tools/README.md) and [LibreOffice Spec](../../docs/preinstalled-tools/libreoffice.md). These tools only build resources and catalog entries; they do not install system software, upload to CDN, or modify the App catalog.

## Common Layer

`common/` is the shared packaging boundary used by all converters:

| Module                           | Responsibility                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `inputs.mjs`                     | Download cache pinned by URL, size, and SHA-256; isolated GPG verification; external command runner   |
| `archive.mjs`                    | Safe relative symlinks, deterministic order/permissions/mtime, streaming tar.gz and digest            |
| `schema.mjs`                     | Loads the App's public resource contract without duplicating a separate schema                        |
| `structures.mjs`, `binaries.mjs` | Mach-O, ELF, and PE structures; macOS ≤ 13.0, GLIBC ≤ 2.28, binary architecture                       |
| `provenance.mjs`                 | Digest snapshot of verified-source raw files, `LICENSES/`, and `SOURCES.json` aggregation             |
| `paths.mjs`                      | Current packaging paths, undeclared relocation placeholders, per-file upstream path exemptions        |
| `package.mjs`                    | Generates archive and unpublished descriptor after checking on-disk identity, required files, & gates |
| `publish.mjs`                    | Accepts two sets of publish base URLs and generates a catalog tool entry                              |
| `conda*.mjs`                     | Pinned conda inputs, safe unpacking, prefix metadata, raw provenance, import closure, and pruning     |
| `source-member.mjs`              | Extracts only specified upstream files from ZIP or tar.gz while enforcing boundaries and size limits  |

Converters first complete input validation and platform conversion, write `pixcode-tool-resource.json` matching the recipe, collect licenses/provenance, and then call `packageResource`. `resource` uses `platforms`, `binaryArch`, `entries`, `runtimeChecks`, and nested `archive`. Unpublished descriptors have no download URL, and `validation.runtime` is fixed to `not-run`; passing binary structure checks does not imply passing execution on the target platform.

`SOURCES.json` is a list of components, each storing `component`, pinned source `url`, `sha256`, and in-package `licenses` path. LibreOffice records the official installer, full verification fingerprint `signingFingerprint`, and official source archive; unmodified fonts record the raw fonts from a pinned commit; VC++ runtimes inside the MSI retain their official distribution source, with an additional `provenance.runtime.origin` distinguishing the MSI from explicit supplemental inputs. CDN archiving of GPL source archives is part of the publishing step.

### Build Path Gates

- The current resource tree, build working directory, input cache, output directory, user home directory, and username path segments are always forbidden. Raw paths, JSON-escaped paths, POSIX representations, and file URLs are all checked.
- All declared `rewrite` placeholders and known conda placeholders may only appear in their corresponding declared files. Scanning preserves cross-chunk prefixes and does not truncate on NUL bytes or UTF-8 paths in binaries.
- Each `upstreamBuildPaths` entry in a recipe is `{prefix, source}`; `prefix` is a non-root absolute upstream build path prefix, and `source` is the corresponding verified-source input URL. Source verification accepts official signatures or recipe-pinned digests. Both common build roots and these explicit prefixes are scanned.
- Converters must call `captureVerifiedFiles` after source verification succeeds and before the raw tree is modified, recording the digest and input source of every raw file. An upstream prefix is exempted only when the file's current location, current bytes, and source all match.
- Generated or newly added files such as resource views, configs, constraint files, and `LICENSES/` do not enter the raw file snapshot. Upstream exemptions cannot cover local machine paths or undeclared relocation placeholders.
- Generated `.pyc` files are audited separately only when they need to inherit declared upstream prefixes. Converters pass an in-package relative `pycInterpreter`; the common layer verifies the corresponding `.py`'s raw source, digest, and prefix, then independently recompiles it using the resource interpreter, fixed optimization level, `unchecked-hash`, and effective `PYTHONHASHSEED=0`, comparing full bytes. Any mismatch lists the files and fails. Other generated files are not eligible; unmodified upstream `.pyc` files continue to be verified by raw bytes.
- Static scanning does not prove relocatable execution; it must also pass runtime checks and installation acceptance tests in directories containing spaces and CJK characters.

## LibreOffice Converter

Recipes live in `libreoffice/recipes/`, pinning installers, detached signatures, fonts, licenses, and source archive digests. Existing inputs are verified for size and digest first; missing inputs use size-capped downloads, and the cache is published atomically via same-directory hardlinks without overwriting previously completed inputs. The tool has no switch to skip signature verification.

```sh
node scripts/preinstalled-tools/libreoffice/convert.mjs \
  --recipe scripts/preinstalled-tools/libreoffice/recipes/libreoffice-26.8.1-darwin-arm64.json \
  --input-dir inputs --output-dir artifacts --public-key release-key.asc
```

`inputs` and `artifacts` should be placed outside the repository. GPG verifies the pinned full fingerprint `C2839ECAD9408FBE9531C3E9F434A1EFAFEEAEA3` in an isolated temporary keyring without modifying the user's GPG configuration. Fingerprint source: [Official Release Engineering Note](https://lists.freedesktop.org/archives/libreoffice/2015-February/066756.html).

- macOS uses system `hdiutil`, `codesign`, and `lipo`. The original `.app` is signature-verified before and after copying to keep its seal intact; standalone `resource-base` provides bundled fonts via relative in-package symlinks. The entrypoint sets the brand resource URL and default `osx` backend per resource definition.
- Windows uses `msiextract`, `msiinfo`, and `gcab`. VC++ DLLs are extracted from CAB by the signed MSI's File/Media identity and verified for PE architecture and regular/delay-load import closure; architecture is never guessed from `System64` directories, and differing original files are never overwritten. Selected DLLs are registered into the raw file snapshot with their MSI URL and digest at selection time, while Microsoft build machine PDB paths must still be declared in the recipe and verified byte-for-byte.
- Linux only extracts the `deb` data archive and does not run maintainer scripts. Entrypoints must be architecture-matching ELFs; GLIBC gates for all ELFs are enforced by the common layer. System shared libraries and target-platform execution still require separate verification.

Use a new output directory for each build. Comparing the byte counts and SHA-256 of two `.tar.gz` runs proves determinism; the tool refuses to overwrite existing archives or descriptors. Formal catalog inclusion still requires legal review, CDN publishing, and real runtime acceptance.

## Publish Entries

```sh
node scripts/preinstalled-tools/common/publish.mjs \
  --artifact artifacts/resource.artifact.json --display-name LibreOffice \
  --out catalog-entry.json
```

The command writes `archive.path` (`<toolId>/<resourceId>/<resourceId>.tar.gz`) from the resource identity and does not accept download URL arguments. Download base URLs are decided by the App (see "Download URLs" in the spec); when uploading, place the archive at the same path under each base URL. Output is only the entry file; nothing is uploaded.

Engineering verification:

```sh
pnpm test:engineering scripts/preinstalled-tools/common scripts/preinstalled-tools/libreoffice
```

Small fixtures verify gates and determinism, but do not replace real acceptance testing for official signatures, fonts, document conversion, macros, install paths, and other operating systems.

## conda Common Boundary & qpdf

```text
Pinned package name / version / build / URL / SHA-256
  → prepareCondaPackages (verify then unpack .conda or tar.bz2 without running scripts)
  → assembleCondaPrefix (unique candidate prefix & raw provenance snapshot)
  → resolveCondaClosure (entrypoints → import tables → libraries & symlinks)
  → recipe.files (solve once, write into reviewed lock)
  → writeCondaPayload (keep only locked contents, matching rewrites, licenses, and provenance)
  → packageResource (all common gates → archive)
```

Both `info/paths.json` and legacy `info/files` / `info/has_prefix` are supported. When both prefix sources exist, they are checked for consistency; all prefixes of retained files enter `rewrite`, and pruned files such as pkgconfig leave no dangling declarations. Rendered `rendered_recipe.yaml` or `meta.yaml` inside the package provides source URLs and digests; newer rattler's `finalized_sources` and `finalized_cache_sources` are merged to record final sources, falling back to the recipe's `source` field only when no final sources exist; license texts are aggregated from `info/licenses/` (or `info/license.txt` for legacy packages). `licenseFiles` may explicitly list payload licenses such as `share/licenses/` inside the package; `extraLicenses` may supplement complete license inputs with pinned official URL, size, and SHA-256. Both enter `LICENSES/`, and extra inputs are retained alongside recipe and artifact provenance. Missing licenses are still rejected; build-script licenses in `info/recipe/LICENSE` cannot substitute for runtime library licenses.

Official conda v2 inputs such as NSS may place regular license files under `info/licenses/` in the payload split. The common unpacker allows regular files to span splits only under this path; path safety, size limits, and no-overwrite rules remain unchanged. Other metadata such as indexes, recipes, and links in the payload split are still rejected. Licenses do not become runtime payload because of this; they are still pruned per the package's file manifest and aggregated separately into `LICENSES/`.

Conda package inputs may use `sourceArchives` to explicitly supplement HTTPS assets for originally HTTP sources, each still using pinned `filename`, `url`, `sizeBytes`, and `sha256`. URLs only allow scheme upgrades for the same host/path/query as the original address, and the SHA must match the original in-package recipe; `prepareCondaPackages` actually verifies the cache or download. Unknown, unverified, or digest-mismatched replacements are rejected. `writeCondaPayload` returns `sourceArchiveVerifications`, and the converter writes both the original HTTP address and the verified HTTPS asset into artifact provenance, while `SOURCES.json` uses only the latter.

Input caches are partitioned by package digest so same-named packages across different platforms do not overwrite each other. `.inputs.json` is only a pinned source manifest, **not a built resource**. Resolve the closure from actual binaries first, then review upstream diagnostic prefix declarations; missing libraries, files omitted from the lock, or mismatched runtime library architectures are all rejected. System libraries are identified only by each target system's explicit boundary, without patching gaps using libraries installed on the build machine.

```sh
node scripts/preinstalled-tools/qpdf/resolve.mjs \
  --inputs scripts/preinstalled-tools/qpdf/recipes/qpdf-12.4.2-linux-x64.inputs.json \
  --input-dir inputs --out qpdf-linux.recipe.json
node scripts/preinstalled-tools/qpdf/convert.mjs \
  --recipe qpdf-linux.recipe.json --input-dir inputs --output-dir artifacts
```

`resolve` only generates new files and does not overwrite reviewed recipes; closure locking does not equate to structural or runtime acceptance. The qpdf converter requires `files` to match the actual transitive closure, without pulling headers, static libraries, docs, or extra commands into the resource.

## Pandoc Converter

Each platform's recipe pins the official binary archive and matching-version Hackage source archive, extracting only `pandoc` and `COPYRIGHT`. macOS requires Apple-anchored signing with a Team ID matching the recipe, and the binary is not rewritten. Other platforms only check structure and are not executed via host emulation. `platforms` for the Windows x64 resource also includes Windows arm64.

```sh
node scripts/preinstalled-tools/pandoc/convert.mjs \
  --recipe scripts/preinstalled-tools/pandoc/recipes/pandoc-3.1.12.2-darwin-arm64.json \
  --input-dir inputs --output-dir artifacts
```

`provenance.sourceArchives` on the unpublished descriptor stores source inputs that must be archived alongside GPL resources; publishing uploads still belong to the publishing phase. When an older release asset is first found to lack a public SHA-256, fetch the input by pinned official URL and size and verify its origin/signature to establish the digest before writing it into the recipe; production conversion entrypoints have no digest-skipping mode.

Pandoc body comparison samples are generated by `pandoc/fixtures/create_samples.py` (`python-docx`) with pinned document properties and ZIP timestamps. `Heading1` is used for body headings. Word's `Title` style is read by Pandoc as `meta.title`, and default non-standalone `plain`/`markdown` does not render that metadata; this known boundary and body completeness are recorded separately, and body samples must not be used to infer that all Word styles are complete.

### Non-Runtime Binary Templates

Recipe `architectureExceptions` entries specify `path`, `sha256`, `source`, and `purpose`. Paths must be exact (wildcards are not accepted) and only declare PE data files that do not match `binaryArch`. Packaging fails if the file does not exist, digest mismatches, source mismatches, no exception is needed, or the file is an entrypoint, runtime check, rewrite target, or reachable via import tables.

Converters must capture raw file digests after official signature or recipe-pinned digest verification succeeds and pass them to the common layer via `checkedSourceFiles`. Diagnostic build paths and architecture templates use the same raw file source and digest snapshot rather than maintaining two sets of provenance facts. Generated files are not in this snapshot. Architecture exceptions only skip PE architecture consistency; license, provenance, path, relocation, and binary structure checks continue to run.

Dependency protection reads PE regular and delay-load imports, Mach-O dylib commands, and ELF `DT_NEEDED`, conservatively treating all same-named local candidates as reachable. Dynamic-loading purposes still require reviewing the recipe's source and purpose declarations. Current LibreOffice macOS arm64 and Linux x64 recipes each list only the ten verified mismatched templates; other targets must verify their upstream inputs item by item when reproduced rather than copying architecture exceptions verbatim.

## Poppler Converter

Input locking for Poppler and `poppler-data` reuses the conda common tools. The four entrypoints are `pdftoppm`, `pdftotext`, `pdfimages`, and `pdfinfo`; a complete recipe's `files` must exactly equal the transitive library closure of the four entrypoints plus the `poppler-data` `share/poppler/` file tree—any missing file or extra command is rejected. The same Windows x64 resource may declare Windows arm64; other platforms must use their native architecture.

```sh
node scripts/preinstalled-tools/poppler/resolve.mjs \
  --inputs scripts/preinstalled-tools/poppler/recipes/poppler-26.10.0-darwin-arm64.inputs.json \
  --input-dir inputs --out poppler-mac.recipe.json
node scripts/preinstalled-tools/poppler/convert.mjs \
  --recipe poppler-mac.recipe.json --input-dir inputs --output-dir artifacts
```

The converter generates `etc/fonts/fonts.conf` without copying conda's host configuration or extra includes. Fonts come only from system and user directories; Windows uses fontconfig's `WINDOWSFONTDIR` and `WINDOWSUSERFONTDIR` resolution; caches use `prefix="xdg"`. All four entrypoints set `FONTCONFIG_FILE`. File rewrites still come from the conda metadata of actually retained files, and generated configs do not inherit upstream path exemptions. Both version checks use `-v`, and the generic installer checks combined stdout and stderr output.

`provenance.sourceArchives` stores upstream source URLs, digests, and license references for all retained components for archiving during the publishing phase; the converter does not upload. The PP-01 fixed sample can be generated with `poppler/fixtures/create_cid_sample.py`. The generator uses `pypdf` to inspect actual fonts, content streams, and character encodings, confirming it is an unembedded-font, no-ToUnicode `UniGB-UCS2-H` PDF; its structural proof does not replace Poppler text and visual acceptance executed through the installed entrypoints.

### Fixed Byte Slots for Directory Prefixes

Resource `rewrite` modes are `text`, `binary`, and `binary-dir-prefix`. The first two keep their existing semantics. Directory prefixes that must preserve compile-time string length are listed individually by exact relative file path in the recipe's `binaryDirPrefixFiles`; wildcards are not accepted. Conda metadata does not automatically upgrade the mode; `selectDirectoryPrefixRewrites` only changes an existing single `binary` declaration on listed files to the new mode; missing entries, `text` declarations, or duplicate selections are rejected.

`packageResource` / `validateResource` also receive `binaryDirPrefixFiles`, verifying one-to-one correspondence with new-mode files, that it is not a Windows resource, and that every placeholder is followed by `/`, NUL, or EOF. Packaging gates and the installer share the same pure-Node byte algorithm. The new mode only replaces the placeholder slot with the install directory and pads the remaining width with `/`, without shifting suffixes or writing NUL; overlong UTF-8 paths remain `unsupported`, while regular `binary` mode still appends NUL at the end of the string. The App's file IO, cancellation, re-signing, and publish transactions retain their original owners and are not moved into engineering tools.
