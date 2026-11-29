# Windows Computer Control Settings Design

> 2026-08-17 Update: macOS The settings are closed (see `2026-08-17-cua-settings-surface-minimization.md`) - Painting/backstage mode/Helper status/Input controller line down all lines, macOS With Windows, now read "General Switch" + macOS "The power line" is a streamlined form.

## Objective

Set up page on Windows desktop end to display the computer control partition and reuse it macOS Existing official `pixcode-cua` Plugin total switch. Windows partitions display only the total switch and do not display the system authorization content (Windows None) macOS TCC The rights model.

## Product boundary

- macOS Desktopend displays two permission lines (2026-08-17 no longer containing painting, backstage mode, Helper status or Input controll) for the master switch.
- Windows desktop end displays the same " computer control" navigation portal, but only the total switch is included.
- Windows Total Switches and macOS (a) Shared plugin management status and activation logic; Enable or disable official synchronisation when switching `pixcode-cua` Plugin and its MCP, Skill.
- Linux, regular Web and mobile phones are far from showing the "computer control" navigation portal.
- Do not add Windows-specific settings for fields, scripts, protocols or runtime life cycles.
- Do not change remote workspace, cell phone `/remote`, replayable stream, owner, queue, snapshot or `workspaceIdentity` Semantics.

## Page & State Border

Sets the page Navigator to create a clear desktop platform by props, avoiding simply relying on user angent to allow the Windows browser to display desktop capabilities by error. `ComputerUseSection` Components continue to be shared as two ends, with "plug-in switch capacity" and "macOS Advanced setup capability.

```text
SettingsPage(isMacDesktop, isWindowsDesktop)
  |
  +-- macOS Desktop ------> Computer control navigation ------> Share pixcode-cua master switch
  |                                                |
  | +--> macOS permission line (Accessibility / Screen Recording)
  |
  +-- Windows Desktop ----> Computer controlled navigation ------> Share pixcode-cua master switch
  |
  +-- Linux / Web / Mobile -> Do not generate computer-controlled navigation

Shared master switch
  -> pluginManagementStore.setEnabled(pixcode-cua, next)
     -> Success: The store confirms the new status, and the plug-in's MCP and Skill are started and stopped simultaneously.
     -> Failure: retain the original status and use the existing toast error message
```

Local Windows workspace allows initialization of plugin management and switch to the total switch, but does not start macOS TCC Permissions to query or authorize guidance. Remote workspace continues to be rejected by existing local capacity boundaries.

## Scope of achievement

### Set Page Configuration

Change the partition configuration to a desktop platform capability that is brought in by the caller: macOS Or Windows desktopend contains `computerUse`, the other end filters the partition. Sets the first drop point of the page and the navigational intent at the time of running must be returned to the current platform. `computerUse` Prefer to render blank pages.

### Computer control section

`ComputerUseSection` Receive Windows desktop endmarks:

- macOS Local workspace: Rendering the total switch + permission line (using the existing permission capacity to judge).
- Windows local workspace: Initialize official plugins and only render the total switch card.
- Non-local or unsupported platforms: do not render content.

Windows can't pass CSS Hide advanced settings; The retrofitting and side effects of the components themselves must be bound by the Platform ' s capabilities and avoid being implemented in vain. macOS Permissions to refresh.

## Interactive and error-processing

- Keep the switch disabled when there is no workspace, and macOS Existing behaviour is consistent.
- Plugin is being disabled while switching to avoid and release.
- Plugin management service failed by following the existing stock error and toast, without adding the Windows bin.
- Windows does not display empty advanced setting containers or place descriptions.
- Reuse Existing `SettingsGroupCard`,`SettingsRow` and `Switch`, no new visual style or file.

## Testing and acceptance

Automation tests cover at least:

1. macOS and Windows desktop configuration contains `computerUse`, Linux/Web/Cell phone configuration does not contain.
2. Windows `ComputerUseSection` Rendering only the total switch and not the authorized content; macOS Do not render delineated painting/backstage mode/Helper/controller All right.
3. Windows General Switch to Official `pixcode-cua` Existing plugins `setEnabled` Process.
4. macOS The conditions for rendering the permission line remain unchanged.
5. The invisible partition's initial preference or navigational intent to retreat to `general`, the settings page does not appear blank.
6. Unit testing, `pnpm typecheck` and `pnpm lint` All through.

## Non-target

- Add UI or any authority to Windows CUA Custom settings rows.
- Modify Windows CUA Runtime, installation, signature, broker or tool capability.
- Open for Linux or Web CUA Settings.
- Change in plugin page `pixcode-cua` Management behaviour.
