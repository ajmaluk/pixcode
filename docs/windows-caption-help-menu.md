# Desktop Help Menu (Top-Right Question-Mark Menu)

## Background

The Windows/Linux desktop previously placed an arrow combined menu in the custom title bar at the top right, serving as the window-level and help entry point; when it coexisted with the workspace header's question-mark menu, the top-right entries were duplicated. From 2026-09 (`ab48cad0bd` and others), the Windows/Linux settings page, task page, and draft state all switched back to the shared question-mark help menu `WorkspaceHelpMenuButton`, and the arrow menu `WindowsCaptionMenuButton` is no longer mounted.

This creates a gap: "Resource Manager" from the original arrow menu now only has the macOS native Help menu path, and Windows/Linux have no native menu bar, so there is no entry point at all.

## Product Semantics

- All three desktop platforms and Web show only the question-mark help menu at the top right; the question-mark button's mount position is controlled by `WorkspaceHeaderActionSection` / `SettingsPage`.
- First group: product documentation, user community, report an issue, submit a product request.
- After a divider comes the desktop-only group: export logs, resource manager, check for updates, about PixCode. Check for updates is shown only in production and hidden in Preview; About is the last item. The original commands are reused; when a download completes, "Restart to update" and a separate version pill are shown.
- Export logs reuses the system menu's main-process export implementation, and the UI shows exporting and failure prompts through the shared help action; issue reporting still keeps `includeLogs=true`. Web has no desktop group and no divider.

## Implementation Constraints

- Issue feedback, product documentation, and export logs reuse `createHelpMenuActionHandlers`; no new desktop command is added.
- Platform determination does not sniff `window` or UA inside `WorkspaceHelpMenuButton`; instead, the mount point injects `isDesktop` (`WorkspaceHeaderActionSection` and `SettingsPage` already hold this value), ensuring Web is not harmed by mistake. Web's `IPlatformService` stub also implements `executeDesktopCommand` (no-op), so it cannot be used as the desktop determination.
- Test ids: the trigger button is `TID_WORKSPACE_HELP_MENU_TRIGGER`, and the resource manager item is `TID_WORKSPACE_HELP_MENU_RESOURCE_MANAGER`.

## Tests

- Unit test: `packages/ui/test/workspaceHelpMenuButton.test.ts` — when `isDesktop` is true it renders the resource manager item and calls `OpenResourceManager`; when false it does not render it.
- E2E: `packages/desktop/test/e2e/resource-manager/processes/resource-manager.test.ts` — opens the resource manager window from the question-mark menu.

- Formal About-entry E2E: `packages/desktop/test/e2e/feedback/help/help-menu-about.test.ts` — really clicks the question-mark menu and verifies the About window is visible and contains the app name and version; the check-for-updates item is shown according to product identity, and under production it verifies the click forwards the existing IPC command without downloading or installing. No model request is needed; the user has confirmed promotion, and it is included in the default desktop E2E collection.

### E2E Additions for Unpushed Changes

| Scenario                                               | Acceptance                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| English draft state, Chinese settings page             | The About menu copy and order are correct; a real click opens the About window with the version                                                                                                                                                                                                                         |
| English draft state, Chinese settings page export logs | The first desktop-group item is export logs; a real click generates a ZIP, requests system location, and ends the export prompt; reuses the original export implementation                                                                                                                                              |
| production initial state                               | Shows check for updates; a real click receives the development package `dev-skipped` receipt through the existing command                                                                                                                                                                                               |
| production state events                                | checking is disabled; available version and download progress show the corresponding copy; on download completion, the action copy and version pill are asserted separately (not depending on parentheses or child-node whitespace concatenation); after closing and reopening, the version pill keeps the latest state |
| Preview                                                | Neither the draft state nor the settings page has an update item, and injecting an update event does not make one appear                                                                                                                                                                                                |

State events use a synthetic `UpdateStatePayload` inside the case, verifying only main→preload→menu display, without modifying the real updater or downloading/installing. The tests no longer depend on the Node-side `PIXCODE_PRODUCT_FLAVOR` (it falls back to preview when the define is not compiled); the default expectation is Preview; production must explicitly pass the expected identity and assert against the real menu.

```bash
PIXCODE_ENV=production PIXCODE_PREVIEW_IDENTITY=0 PIXCODE_E2E_HELP_MENU_FLAVOR=production pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/feedback/help/help-menu-about.test.ts
PIXCODE_ENV=test PIXCODE_PREVIEW_IDENTITY=1 PIXCODE_E2E_HELP_MENU_FLAVOR=preview pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/feedback/help/help-menu-about.test.ts
```

Both identity switches must rebuild; do not set skip build. Mobile Web entry hiding is still covered by the existing component unit tests; this round does not claim new mobile browser E2E.

2026-09-16 macOS arm64 verification: production / Preview each passed 4/4. After the full production build, due to a host interruption and test-location fixes, the same artifact was finally rerun; Preview rebuilt the App after the identity switch and reused the unchanged Agent artifact.

- production: `packages/desktop/.e2e-artifacts/desktop-e2e-20260916015817140-p11108-40c450981f4adf75/summary.json`
- Preview: `packages/desktop/.e2e-artifacts/desktop-e2e-20260916015910292-p13512-0267b1fc0528ad0b/summary.json`
- `pnpm typecheck`, `pnpm --filter @pixcode/desktop typecheck:e2e`, `pnpm lint`, and `pnpm architecture:check --changed` passed; lint retains 43 existing warnings and 0 errors.
- Windows/Linux real devices, mobile browsers, and formal installer download/install were not verified; the case has been promoted; Docker suite admission is out of scope this time.

Promotion verification (2026-09-16): the formal path sets no manual-review or expected-identity parameters, and the default Preview passed 4/4; the previous round's verified Preview App/Agent build was reused. Artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260916020532683-p21897-d5394bfcb8f7a780/summary.json`. The production explicit branch is unchanged and reuses the 4/4 evidence above.
