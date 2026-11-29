# evidence directory notes (real-device evidence JSON, not committed)

This directory formerly held 17 desensitized real-device probe / regression evidence JSON files from the Windows app frame surface fix period (2026-10-24 / 10-25), about 135,000 lines in total. They are too large and are process artifacts (referenced by no code, tests, or scripts, only mentioned in spec documents), so since 2026-10-25 they are no longer committed to git and exist only in the local `.tmp/windows-app-frame-surface/evidence/` (the same location as the original materials described in spec §7.7).

The file sha256 values are identical before and after the migration commit; to recover an original file, obtain it from the git history before the removal commit: locate the commit with `git log --oneline -- docs/cua/evidence/`, then `git show <commit>:docs/cua/evidence/<filename>`.

In the specs that reference these files (`../2026-10-23-windows-app-frame-surface-spec.md`, `../2026-10-13-windows-harness-fixture-matrix.md`), the links have been changed to filename notes. E-number facts follow the spec text; the desensitized JSON is only the trajectory record of that run, and the HWND/PID/TID values in it **must not be frozen into later test selectors**.

## List of migrated files

| File                                                       | Contents                                          |
| ---------------------------------------------------------- | ------------------------------------------------- |
| `2026-10-24-windows-surface-independent-probes.json`       | Independent probe round (P numbers)               |
| `2026-10-24-windows-surface-followup-probes.json`          | Follow-up test round (R numbers)                  |
| `2026-10-24-wgc-secondary-window-probes.json`              | WGC comparison round                              |
| `2026-10-25-windows-frame-harness.json`                    | Step 2 capture-pipeline real-device evidence      |
| `2026-10-25-windows-panel-harness.json`                    | Step 3 panel real-device evidence                 |
| `2026-10-25-windows-menu-harness.json`                     | Step 4 menu real-device evidence                  |
| `2026-10-25-windows-operation-harness.json`                | Step 5 operation-association real-device evidence |
| `2026-10-25-windows-receipt-boundary-harness.json`         | Step 6 receipt-boundary real-device evidence      |
| `2026-10-25-windows-real-notepad.json`                     | Real app: Notepad                                 |
| `2026-10-25-windows-real-explorer.json`                    | Real app: Explorer                                |
| `2026-10-25-windows-real-shotcut.json`                     | Real app: Shotcut                                 |
| `2026-10-25-windows-real-zotero.json`                      | Real app: Zotero                                  |
| `2026-10-25-windows-real-notion.json`                      | Real app: Notion                                  |
| `2026-10-25-windows-real-wps.json`                         | Real app: WPS (including stop points)             |
| `2026-10-25-windows-real-followup-regression.json`         | Real-path fix regression                          |
| `2026-10-25-windows-real-chain-regression.json`            | Real-path fix regression (48 groups)              |
| `2026-10-25-windows-native-classification-regression.json` | Native classification fix regression (49 groups)  |
