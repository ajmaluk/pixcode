# 01-pdf plugin: convert.html and convert.blueprint No rendering script found

Status: needs-triage

## phenomena

`pdf.py` It's... `convert.html`(`convert_html`) and `convert.blueprint`(`convert_blueprint`♪ We're all asking ♪ `scripts/html2pdf.js`:

- `apps/pixcode-cli/packages/pdf-plugin/skills/pdf/scripts/pdf.py:1838`: The Times cannot be found `DependencyMissing`.
- `apps/pixcode-cli/packages/pdf-plugin/skills/pdf/scripts/pdf.py:2044`: Usage same `html2pdf.js`.

`scripts/` Only `html2pdf-next.js` and `html2poster.js`No, I don't. `html2pdf.js`. So these two orders must have failed.

The evidence is from the read code and column directory, without the actual running order.

## Background

I found it when I was combing the pre-package dependency. See? [Preloading tool](../../preinstalled-tools/README.md). As agreed, repairs were not made during pre-assembly and at a later date.

## To be confirmed

- These two orders should be replaced. `html2pdf-next.js` Or is it abandoned? SKILL.md and remove the command sheet.
