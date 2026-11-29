# 01 - Legal confirmation: obligation to distribute pre-assessed resources

Status: needs-info

## Parent

[Preloading tool](../../preinstalled-tools/README.md)

## Matters to be identified

Preloading of resources by PixCode It's... CDN Distribution and download from App to the user computer. The following matters require a legal conclusion before resources enter the official catalog. Develop and test the local loopback resource service, free from promissory notes.

1. **GPL Component**: Popperper()GPL-2.0-or-later), poppler-data(includes) GPL In particular, it is not possible to find out about the situation. GPL-2.0-or-later) In binary format.
   - Proposed approach: the resource kit is attached `LICENSES/`(The full licence and NOTICE) and `SOURCES.json`(upstream source address and summary of each component); The corresponding version of the source compression package is also uploaded to PixCode CDN Archiving.
   - GPL-2.0 Article 3 requires the provision of a complete counterpart source code along with the binary or the provision of a written offer valid for at least three years. Please confirm whether the proposed practice is satisfactory and whether written offers or other material are required.
2. **Other third-party components**: OpenSSL, SQLite, libffi, Tcl/Tk etc.; conda-forge Cairo() dependent LGPL-2.1 or MPL-1.1), nss(MPL-2.0), freetype(FTL or GPL-2.0(b) The same rights as the right to life; LibreOffice and Windows VC++ running library; Package Noto CJK Fonts (%1)OFL-1.1). Please confirm whether the summary of the licence text is sufficient.
3. ** Users install packages**: PyMuPDF()AGPL-3.0 No preloading. Photo by Flickr user @scmcccs.com Agent Python installs it from PyPI by preloading it by plug-in process, and packs it in PixCode Managed own directory (addition to pre-assess Python) `tools/python/versions/<resourceId>/overlay/`), PixCode Don't distribute it. This is different from the location where the plugin was installed when the user loaded its own Python. Please confirm that there is no duty to do so.
4. **GPL Scope of binding obligations**PixCode It's... Agent and plugins to call the command line programs of Poppler, Pandoc in an independent process, without linking to them or modifying them. Please confirm. GPL The obligation is directed only at these proceedings themselves and does not extend to PixCode Your own code.

## Conclusions reached

- 2026-10-29: PyMuPDF pre-loading is not passed through the law and does not enter the Python resources.

## Acceptance criteria

- [ ] Divisions 1 to 4 have written conclusions and are recorded in this vote, in Comments.
- [ ] The material requested in the conclusions has been included [Preloading tool](../../preinstalled-tools/README.md) "Resource production and dissemination" and specifications for related tools.
- [ ] When no one is passed, the counterpart resources do not enter the official catalog and alternative practices are documented in the tool specifications.

## Blocked by

None (can start immediately)
