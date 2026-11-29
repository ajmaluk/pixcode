# 06 -pdf Plugin: "No problem" for missing PyMuPDF

Status: needs-triage

## phenomena

- `apps/pixcode-cli/packages/pdf-plugin/skills/pdf/scripts/pdf.py:2538` It's... `check_missing_glyphs` When importing PyMuPDF failed, only stderr was given a warning, and then returned to the empty list. `:2544-2548`).
- Caller `font.check`(`:2602`) Report empty list as `"status": "ok"`.

So when PyMuPDF is missing, the missing word check is not executed and the results are shown to be passed.

## Impact

PyMuPDF does not pre-assemble (legal failure to pass). When the user does not install PyMuPDF, this error occurs in all settings, including pre-loading the Python-ready desktop end.

## To be confirmed

- Whether "no implementation" or non-zero exit codes should be reported in the absence of reliance, rather than "adopted".

## Background

I found it when combing the pre-load dependence. Time to fix it.
