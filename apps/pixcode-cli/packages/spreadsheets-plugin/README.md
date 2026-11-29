# Spreadsheets for PixCode

Create, analyze, recalculate formulas, and preview `.xlsx` / CSV spreadsheets in the workspace using the `xlsx` skill and built-in `spreadsheets` viewer panel.

## Components

- Skills: `xlsx` and `xlsx-viewer`.
- Viewer runtime: built-in MCP UI panel (`dist/server.mjs`, `dist/ui/panel.html`) powered by `@pixcode/office-runtime`.
- LibreOffice formula recalculation helper (`scripts/pixcode_libreoffice.py`).
