# Computer Use for PixCode

Automate native desktop GUI workflows on macOS and Windows using screen capture, accessibility element inspection, keyboard shortcuts, and pointer control.

## Components

- Skill `computer-use` (`skills/computer-use/SKILL.md`).
- Docs & client script (`docs/computer-use.md`, `scripts/computer-use-client.mjs`), executed via the shared `node_repl` host.

## Platform Notes

- **macOS**: Requires macOS 12.0+ plus **Accessibility** and **Screen Recording** permissions for PixCode. Open-source builds without an external signed CUA helper binary use the stub helper, which reports permission checks honestly without full native automation.
- **Windows / Linux**: Windows uses UI Automation / SendInput via the CUA bridge; unsupported or unavailable helpers return clear English diagnostics.
