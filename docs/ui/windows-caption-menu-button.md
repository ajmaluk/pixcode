# Windows Caption Menu Button

- Only Windows desktop ends with a self-drawn menu button on the left of the original minimization/maximization/closure button.
- This button does not replace the original Caption buttons, but only supplements the application-level shortcut.
- The horizontal boundary of the self-painting button with the original Caption buttons is exposed by Windows Controls Overlay `titlebar-area-x` / `titlebar-area-width` CSS (a) Environmental variables are factual sources; Window width minus the available titlebar area is the right-hand primary control area security margin. `136px / zoomFactor` Only as compatible with old electron, test environment or environment variables when not available fallback does not override a real system/DPI Geometry.
- Windows draws the width of the self-drawing Terminal, sidebar and lower drop-down menu buttons by dividing the width of the primary control area on the right by three, keeping the page zoom in the same width as the minimization, maximization and closing of the three primary buttons; Don't fix it. `46px` As the final visual width after scaling.
- Workspace task header, new task draft titlebar and Settings titlebar must be recalculated in the same safe zone; In Default Zoom, Min `-3` Series, Max. `+5` Windows. DPI Down, drop buttons are not allowed to enter the primary minimum button area.
- Menu entries prioritize existing platform commands and workspace actions to avoid maintaining a parallel set of logic.
- Menu sequences by working area action, help action, development of diagnostic action, window action grouping; Helps groups to insert additional dividing lines between " check updates " and " problem feedback ", which allows for a distinction between system updates and user support actions.
- Help to re-use with diagnostic type entrances `DesktopCommandIds`, avoids the ability to drift from the Windows caption menu and the desktop main menu.
