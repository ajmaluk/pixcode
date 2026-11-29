# Force Update Client Config

## Background

PixCode Desktop needs to support remote version gating. When remote configuration explicitly delivers a force-upgrade requirement, Desktop clients below the minimum version must be blocked before the main window is created and guided to update; when the remote does not deliver that configuration, no local version comparison is performed and the existing startup flow is unchanged.

## Configuration Field

Remote `GET {activePixCodeEndpointOrigin}/api/v1/client/configs` `data.configs` may add:

```json
{
  "forceUpdate": {
    "minimalVersion": "4.0.0"
  }
}
```

The Desktop main pre-start guard reads the active PixCode endpoint resolved from current `PIXCODE_ENV` / endpoint override: `pnpm dev:desktop` defaults to the same as `dev:desktop:prod`, so it requests the formal server; test environments must explicitly run `pnpm dev:desktop:test`. The same-name field shape in static `https://cdn.pixcode-ai.com/pixcode/config/default.json` is only parsing compatibility and is no longer the fixed read address for the Desktop pre-start guard. Client config parsing in business services continues to reuse the same field semantics.

## Determination Rules

- Enter comparison only when `forceUpdate.minimalVersion` is a non-empty string.
- When `forceUpdate` is not delivered, or `minimalVersion` is missing, empty, or not valid semver, force upgrade is not triggered.
- The local version uses compile-time `PIXCODE_VERSION`.
- Compare the local version with `minimalVersion` using semver semantics; when the local version is lower than the minimum version, force upgrade is required.
- Prerelease versions follow semver rules: for example, `4.0.0-beta.1` is lower than `4.0.0`.
- When reading both remote and local configuration fails, do not gate; reserve an interface for skipping update validation and entering the UI in a fully offline state. If an explicit offline policy is needed later, it should be integrated in the Desktop main guard and not sunk into UI Root.

## Product Behavior

- When Desktop requires force upgrade, the main process displays an independent small window/system dialog before creating the main window; it does not open the main UI or enter the workspace or settings page.
- Prompt content only states the current version and minimum available version, avoiding repeated descriptions.
- Desktop provides two upgrade guides:
  - Automatic upgrade: trigger the existing automatic update check/download flow; if the update has been downloaded, enter restart installation directly.
  - Manual upgrade: open the official website download page, routed by app language to the Chinese or English page.
- After the user closes or handles the force-upgrade prompt, the old client does not continue into the main UI.
- Web / mobile remote control do not participate in this force-update change; mobile retains the existing semantics that it can be used only after a project is opened and does not add a force-update fallback page or manual upgrade entry.

## Multi-Platform Boundary

This capability reads `client/configs` from the current active PixCode endpoint and blocks startup only before Desktop main creates the main window; it does not modify session, task stream, snapshot, queue, owner command, or replayable/continuous message chains. Mobile Web remote control still enters existing Root through shared-host attachment; this Desktop force-update logic does not spread replayable recovery semantics to the desktop continuous main chain and does not change the mobile remote-control boundary.
