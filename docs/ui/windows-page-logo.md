# Windows Page Top Left corner Logo

## Scope

- Windows Desktopend `SettingsPage` The upper left corner supplement applies logo.
- Only brand names are added, no new clicks are added, and no interaction between existing returns, opening of workspaces, partitioning etc. is altered.

## Achieved

- UI Usage `packages/ui/src/WindowsTopLeftLogo.tsx`, Unanimously reuse static `PixCodeStartupLogoBadge`.
- `SettingsPage` Only `isWindowsDesktop` Render the component under conditions and keep top `app-region:drag`.

## Desktop Logo Style Migration

- Windows/Linux Top left corner of the workspace and Windows settings `PixCodeStartupLogoBadge` Appearance of compact: 20px gradient, 4px round corner, 1px white/20 Scratch, 13px wide interconnectivity. SVG, maintain height proportionally and close the respiratory animation.
- Retains the existing 28px click area, navigation position, sidebar switchbacks, and hover icons; Keyboard Focus also shows the sidebar icon. Sets the page to keep the original semantics and displays, without adding a new click.
- Logo's outside position is 20px; Keep 28px click area, set the outside top left corner of the page 17 px/19px, keep the center. Default 96px Logo, macOS/Web/The cell phone entrances remain visible.
- Do not move a separate title bar, raw window control, panel button, round corner or white. The status is still managed by the existing Sidebar owner without adding a status, protocol or remote message link.
- Return: Component test to verify static SVG, size and default hero; SPT-E2E-000 Validation of the Logo dimensions, hover and click switching; UP-00 Validate settings page Logo and two-thematic positioning. Run results are recorded in the corresponding overlay matrix.
- E2E Prefix local account controls mock to avoid simulating 401 on the proof trigger line and blocking the screenshot; Workspaces use standard start-up preparation, helper, waiting for front screens and skipping career guidance, and do not replace validation with changes in product login status or hidden bullet windows.

Final size validation: 20px base, 13px SVG, 4px roundabout, 28px workspace area click area. 8 Component Test, typecheck, typecheck: e2e, lint, structural check passed; Windows SPT-E2E-000 run desktop-e2e-20261009074039183-p26228-1224c47db4432985, UP-00 run desktop-e2e-20261009074139434-p10168-0faa703391ebcbc2 All adopted. Linux's real.
