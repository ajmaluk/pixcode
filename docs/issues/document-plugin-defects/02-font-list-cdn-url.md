# 02 - Document Plugin: The font list is absolute path, CDN Downloading address may be misspelled

Status: needs-triage

## phenomena

- `apps/pixcode-cli/packages/documents-plugin/skills/docx/env_setup/font_list.txt` Every line is an absolute path, for example `/usr/share/fonts/truetype/chinese/SarasaMonoSC-Regular.ttf`.
- `apps/pixcode-cli/packages/documents-plugin/skills/docx/env_setup/setup_mac_linux.sh:186` Settings CDN The root address, `:221` Put each line directly behind the root address. The spelling of the address is like: `<CDN root>//usr/share/fonts/...`.
- setup.md The sample address is: `<CDN root>/chinese/...` The two are not consistent.

Insumption: With the current script, all font downloads may fail. No network validation. pdf plugins need to be checked with the font list and script of xlsx plugins.

## Related issues

- setup.md 78 fonts and lists emoji, Calibri, Papanese Gothic; List is actually 80 rows, 77 different filenames, no three fonts. pdf The list of plugins is 82 rows with 2 duplicates.

## Background

I found it when combing the pre-load dependence. The preloading of the current period does not preload a separate font resource and the font installation process of the plugins remains unchanged, so problems here will still affect users. Time to fix it.
