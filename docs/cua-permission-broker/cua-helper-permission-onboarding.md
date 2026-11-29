# PixCode Computer Use permission settings entry

## Goal

PixCode CUA's macOS product permission subject must be the external `PixCode Computer Use.app`. The settings page retains a user-initiated permission entry; a local desktop continuous official `request_access` live result can reuse the same onboarding after trusted Host confirmation. Chat errors, tool card text, and PermissionDialog carry no CUA permission side effects. After a plugin is enabled successfully, status is only refreshed; the permission UI does not open automatically.

## Interaction

- The Computer Use settings page provides two permission entries: Accessibility and Screen Recording.
- After the 2026-08-17 settings-surface consolidation, the settings page no longer shows the Helper runtime/identity row or the Input controller row; the section contains only the master switch + the two permission rows (see `docs/superpowers/specs/2026-08-17-cua-settings-surface-minimization.md`).
- The legacy draggable Helper tile IPC chain (Prepare/StartCuaHelperPermissionDrag) was deleted in the 2026-08-16 audit — zero renderer calls; authorization onboarding uniformly goes through `openCuaPermissionOnboarding`.
- The Accessibility entry launches the Helper so the Helper itself triggers the macOS Accessibility prompt. Screen Recording has no equivalent prompt API and only opens the corresponding system settings page.
- When a background task's official `request_access` clearly reports a permission gap, the window-level listener first re-checks Helper status read-only, then shows the PixCode ConfirmDialog. After user confirmation it re-checks again and opens the still-missing items in Accessibility → Screen Recording order; cancellation, a repeated result in the same turn, recovered status, unknown, or unavailable never open system settings.

## Boundaries

- The authorization target is fixed as `${PIXCODE_HOME:-$HOME/.pixcode}/computer-use/PixCode Computer Use.app`.
- Python, Terminal, `uvx`, a local checkout, or the legacy `PixCode.app` broker must not show product onboarding.
- `pixcode-cua` provides a minimal permission snapshot through the namespaced `_meta["pixcode.cua/request-access-status-v1"]`; it adds no MCP tool and puts no broker token, socket token, argv, or config args into UI metadata. The Consumer accepts only authority-verified official `request_access`; ordinary text parsing cannot trigger onboarding.
- Web/non-macOS clients implement no authorization onboarding, retaining only ordinary diagnostics or not showing the action.
- Mobile replayable, cold snapshot/recovery, and SSH/WSL/Docker workspaces receive no live permission observation. After authorization completes, the original task is not automatically resumed or replayed.
- The onboarding request sent by the Renderer contains only `operationId`, `initialPermission`, and `requiredPermissions`; the early `prepareAllRequired` / `missingPermissions` inputs no longer belong to the IPC contract.
- Main internally continues to hold the Helper path, signing identity, and `openedPermissions` as signature-verification and session-coordination facts, but across IPC it returns only `success/canceled/sessionId/returnedFromSettings/restartHelperAfterReturn/error`. The Renderer receives no Helper filesystem path or identity diagnostic fields.
- After returning from system settings and successfully restarting the Helper, Settings explicitly requests one real screenshot probe; ordinary polling and focus refresh are always read-only.

## Verification

- Unit: the desktop main opener, Settings, and live request_access reuse the same onboarding; after plugin enablement only a refresh occurs; ordinary error/history/mobile/remote have no side effects.
- Product manual test: open Accessibility/Screen Recording from the Computer Use settings page; after authorization returns, the settings page status should refresh; a background task's live request_access shows the confirmation dialog first, cancellation opens no settings, and confirmation handles only fresh permission gaps.
