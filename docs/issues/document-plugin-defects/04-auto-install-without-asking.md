# 04 —pdf plugin: Auto-install without asking the user if there is a lack of dependence

Status: needs-triage

## phenomena

The agreement for the plugin is to ask the user first and then install the bulk or optional dependencies. Directly installed in two places:

- `apps/pixcode-cli/packages/pdf-plugin/skills/pdf/scripts/html2pdf-next.js:89`: Execute when Chromium is not found `npx playwright install chromium`. Settings Only `PDF_SKIP_BROWSER_INSTALL=1` I'm just skipping. `:562`).
- `apps/pixcode-cli/packages/pdf-plugin/skills/pdf/scripts/pdf.py:1909-1912`:`_pdf_stats` Try in turn when pypdf is missing `pip install`,`--break-system-packages` and `--user`.

## Impact

- Chromium downloads are large and users do not have the opportunity to refuse.
- `--break-system-packages` Will bypass the system Python protection. When pre-assessing Python, this code will be loaded into the pre-assessed Python additional area (pypdf is pre-positioned and will not be activated in its normal course).

## Background

I found it when combing the pre-load dependence. Time to fix it.
