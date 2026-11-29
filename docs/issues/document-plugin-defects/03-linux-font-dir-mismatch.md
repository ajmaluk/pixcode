# 03 - Document plugin: Linux FONT_DIR Inconsistent with actual installation directory

Status: needs-triage

## phenomena

- `apps/pixcode-cli/packages/documents-plugin/skills/docx/env_setup/env_check.sh:25-29`: Non macOS The system's on. `FONT_DIR` Set as `/usr/share/fonts`.
- `apps/pixcode-cli/packages/documents-plugin/skills/docx/env_setup/setup_mac_linux.sh:192`: Linux font actually installed `~/.local/share/fonts`.

The two directories are not consistent. Also, no plugin code readable `FONT_DIR`; The code is written by the absolute path of death. `fc-list` or the font name.

## To be confirmed

- `FONT_DIR` Whether there are uses; Delete if there is no use and change to conform to the installation directory if there is a use.
- pdf needs to be checked with env_check for xlsx plugins.

## Background

I found it when combing the pre-load dependence. Time to fix it.
