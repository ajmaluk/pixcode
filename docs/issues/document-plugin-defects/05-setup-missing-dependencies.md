# 05 - Document Plugin: Dependence on installing script leak codes

Status: needs-triage

## phenomena

The code uses the following dependencies, but the installation scripts of the plugins are not installed:

| Dependency        | Use Location                                                                                                          | Install Script                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| python-docx, lxml | `documents-plugin/skills/docx/scripts/add_toc_placeholders.py:49`,`:453`; Always executes when generating directories | `docx/env_setup/setup_mac_linux.sh:156-158` Only deusedxml |
| pdf-lib(npm)      | `pdf-plugin/skills/pdf/scripts/html2pdf-next.js:58` Every time you run, require                                       | No Script Install                                          |
| pdfplumber        | xlsx plugin `scenes/convert.md` Use                                                                                   | Install scripts for xlsx are not loaded                    |

Questions in reverse direction: Xlsx install and check XlsxWriter, code not used; Photo by Flickr user pic.twitter.com/Juves/PhPkwright, used under a Creative Commons license. SKILL.md \_Other Organiser

## Impact

After setting up Python, the desktop of this machine is pre-filled. python-docx, lxml, pdfplumber is provided by pre-assembled resources, and the desktop end is not affected. Remote, Web Service, Independent CLI The container environment remains affected. pdf-lib Node packages, all of which were affected prior to the next issue.

## Background

I found it when combing the pre-load dependence. Time to fix it.
