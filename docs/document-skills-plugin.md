# Official Document Plugins

The original `document-skills` is split by format into four independent content plugins, with a built-in independent `image-search` image search plugin, enabled by default with the client:

| Plugin        | Skill | Source Directory                                 |
| ------------- | ----- | ------------------------------------------------ |
| documents     | docx  | `apps/pixcode-cli/packages/documents-plugin`     |
| pdf           | pdf   | `apps/pixcode-cli/packages/pdf-plugin`           |
| presentations | pptx  | `apps/pixcode-cli/packages/presentations-plugin` |
| spreadsheets  | xlsx  | `apps/pixcode-cli/packages/spreadsheets-plugin`  |

## Sources

From 2026-10-29, the four document plugins use this repository as the sole source of truth: plugin changes are made directly in this repository and versioned per version rules, no longer modifying the plugin main repository first then importing.

Previous production content came from the plugin main repository, with the last LibreOffice increment imported from local upstream commit `583d3759112d8350d93f58cb4848600da590d6b5` (TREE `970a9044e75d27355913f5cf01b1a43b8cfc70b6`). Sources and 63 per-file records are in [08-source-import.json](issues/document-tool-preinstall/08-source-import.json), for historical record only.

Viewer artifacts are still built by this repository's [office-runtime](../apps/pixcode-cli/packages/office-runtime/CONTRACT.md), following the [Built-in Viewer Panel Specification](plugins/2026-10-15-office-viewer-builtin-panels-spec.md).

Unmanaged environments retain existing program discovery and installation semantics; system programs have no minimum version threshold.

Current versions: documents, presentations, spreadsheets are `0.2.10`, pdf is `0.2.11`. From this version, visual acceptance subagents are no longer provided (see below), with content differing from previous `0.2.9`, `0.2.10`, hence another version bump; new versions use new cache directories, so old users after upgrading no longer load subagents from old caches. System programs retain symlink invocation names, avoiding multi-entry dispatch failures.

Licenses: all four document plugins and the image search plugin are Apache-2.0. Existing license files are retained this round, without importing different license texts from old upstreams or changing any license grants.

Display name correspondences: Documents / Word Documents, Presentations / Presentation Documents, PDF / PDF, Spreadsheets / Spreadsheets, Image Search / Image Search.

## Discovery, Enablement, and Upgrades

Bootstrap official definitions are the authoritative source for built-in catalogs and default enablement; Settings default lists must match them.
Startup -> seed four independent caches -> rebuild built-in marketplace shards -> existing plugin discovery reads shards -> expose skills and viewer panels.
Caches are respectively `~/.pixcode/cli/plugins/cache/pixcode-plugins-official/<plugin-name>/<plugin-version>/`, with versions taken from consistent package/manifest and Bootstrap declarations.
Each plugin can be independently enabled/disabled, uninstalled, and restored, no longer publishing built-in `document-skills` entries.
Old aggregated plugin caches and user configs are not deleted; rebuilt built-in shards no longer reference old directories.
Marketplace plugins separately installed by users still follow existing installation and enablement configs, without automatic rewriting or uninstallation.

The four plugins provide no subagents: from documents/presentations/spreadsheets `0.2.10` and pdf `0.2.11`, `agents/visual-judge.md` is deleted, manifests no longer declare `agents`, and Settings subagent lists no longer show
`<plugin-name>:visual-judge`. Document generation does not dispatch subagents for visual acceptance; when visual checks are needed, Agents render artifacts into images and
inspect them once themselves, without calling external VLMs. No separate switches for plugin subagents are provided.
The original `judge` name is likewise no longer provided. Each plugin carries only its own format skill; the four plugins themselves no longer declare
`image_search` MCP, with image search provided by the default-enabled `image-search` plugin (version `0.1.2`), running a local stdio MCP server (`dist/mcp/server.js`) backed by Wikimedia Commons and Openverse APIs without requiring legacy cloud JWT authentication.
The `image-search` cache path is `~/.pixcode/cli/plugins/cache/pixcode-plugins-official/image-search/0.1.2/`.

## Packaging and Acceptance

Filesystem seed, SEA, Electron Node bundle, remote prebuild, server remote deployment, and container evaluation
must use five directories. The four document plugins must also retain `scripts/pixcode_libreoffice.py` and complete `scripts/libreoffice-profile/`; all four copies must be byte-identical, checked by engineering gates. Each release unit must validate its own `skills/<format>/SKILL.md`
and `skills/<format>-viewer/SKILL.md`; missing any required asset must not be marked as a complete cache. The four document plugins no longer carry `agents/`, nor list subagent files as required assets.
All version authorities (package, manifest, Bootstrap, SEA) and cache paths must agree, with content changes requiring version bumps.

Acceptance covers: four plugins discovered by default and independently closable; old aggregated entries no longer built-in; four skill types separately discoverable;
Settings subagent lists show none of the four `<plugin-name>:visual-judge`; filesystem/SEA integrity rejects missing skills or panel assets;
desktop and remote packaging manifests omit no plugin.
This round changes only plugin content and distribution manifests, without changing desktop continuous or mobile replayable session semantics.

## Dependency Boundaries

Built-in Skills and viewer panels being available does not mean document conversion and recalculation environments are ready.

Contracts from 2026-10-29 are in [Preinstalled Tools](preinstalled-tools/README.md); below is the plugin-side summary. Preinstallation chains and plugin calls are implemented; formal catalog resource publishing and some platform acceptance remain incomplete, without yet delivering complete preinstalled environments to users.

Local desktop preinstalls five tools: Python (including packages used by plugin main flows), qpdf, Pandoc, Poppler, LibreOffice. Plugins do not replace depended tools and libraries, only changing "where to find tools" and guidance when missing:

| Tool                  | Plugin Invocation Method                                                                                                                                                                      | When Not Ready or Switch Off                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Poppler, Pandoc, qpdf | Original command names, e.g., `pdftoppm`. Preinstalled entries rank first in Agent PATH                                                                                                       | Finds user-installed programs                          |
| Python                | First find `pixcode-python`, otherwise use `python3`; running scripts and installing packages both write this way, see [Python Specification](preinstalled-tools/python.md#plugin-call-rules) | Falls to user's `python3`                              |
| LibreOffice           | Unified entry `scripts/pixcode_libreoffice.py`, which first finds `pixcode-soffice`                                                                                                           | Uses system versions (no version limit, including Dev) |

- Packages installed under preinstalled Python are written to its add-on area, without modifying preinstalled packages. When installation fails or preinstalled Python cannot run, Agents first explain reasons, then users choose whether to switch to their own Python.
- When preinstalled LibreOffice versions fail to start or run, the unified entry first cleans up, then reruns once with system versions; system failures report directly, cancellations do not rerun. Each call uses independent profiles; recalculation uses this run's macro receipts; user default configs are unchanged.
- When all tools are unavailable (consistent across five tools): desktops with `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE` first explain preinstalled versions are not ready or are off, prompting "Help -> Preinstalled Tools", letting users choose to wait, turn on switches, or continue per plugins' original methods (e.g., install per setup.md); other environments retain original installation guidance.
- Not preinstalled: Node.js and npm packages, tectonic, Chromium, Ghostscript, tesseract, pytesseract, markitdown, adjustText, PyMuPDF. They still follow plugins' existing environment checks and installation instructions.
- Web servers, standalone CLIs, containers, and remote environments have no entry directories or variables, behaving as now. Preinstallation is local only, not deployed to SSH, WSL, Docker, or other remote workspaces.

Script relative paths follow base directories returned by Skill tools. The four format Skills are in `skills/<format>/`, with unified entries located from that directory as `../../scripts/pixcode_libreoffice.py`, and config templates in `libreoffice-profile/` under the same script directory.
