# Documents for PixCode

Create, edit, inspect, and preview `.docx` Word documents in the workspace using the `docx` skill and built-in `documents` viewer panel.

## Components

- Skills: `docx` and `docx-viewer`.
- Viewer runtime: built-in MCP UI panel (`dist/server.mjs`, `dist/ui/panel.html`) powered by `@pixcode/office-runtime`.
- LibreOffice recalculation & verification helper (`scripts/pixcode_libreoffice.py`).

## Platform Notes

- Creating and previewing `.docx` files works across macOS, Windows, and Linux.
- Visual page rendering/PDF conversion uses LibreOffice and Python helpers (`setup_windows.ps1` / `setup.sh`) when present.
