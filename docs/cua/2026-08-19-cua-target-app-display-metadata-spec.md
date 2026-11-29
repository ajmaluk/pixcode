# CUA Target App Display Metadata Spec

## Goal

CUA tool cards need to show the actual target app icon, but the model does not need to, and is not guaranteed to, repeatedly submit `bundle_id`. The target app must be resolved by the official CUA runtime from the already-validated `state_id`, `frame_id`, `app_ref`, or Helper response of this call, then projected to the PixCode UI through host-specific result metadata.

This capability changes only display projection; it does not change the 30 CUA tools' names, input schemas, model-visible results, permissions, side effects, owner/stale protection, or delivery-state semantics.

At release, PixCode's catalog pin, official plugin wrapper, plugin manifest, and official plugin definition must all align to `pixcode-cua@0.5.8`, which includes this capability. Updating only the dependency SHA while keeping the old wrapper version would make the development bundle work while the production plugin cache path still lands on the old version; version consistency checks must block this half-upgraded state.

When `open_application(activate=false)` uses the neutral shortcut for an already-running app, it must also complete the authoritative display identity through Helper `application_info({pid})`; it must not fall back to the bundle id in model input just because the action was not redispatched.

## Authoritative Resolution and Trust Boundary

```text
model input
  state_id / frame_id / app_ref(pid|bundle_id|name)
        |
        v
official pixcode-cua invocation context
  session / frame registry / Helper application_info / capture result
        |
        v
MCP CallToolResult._meta["pixcode.cua/target-app-display-v1"]
        |
        v
official CUA authority gate in Core
        |
        v
CuaToolResultDisplay.targetApp -> Desktop platform icon adapter
```

- The Renderer and Desktop main must not reverse-lookup apps by PID. The PID belongs to the Helper/runtime executing CUA, and in remote/shared-host scenarios it cannot be assumed to share a host or namespace with the UI process.
- Core accepts only MCP result metadata that has passed official CUA authority validation. Third-party same-named servers or tools do not gain this display capability.
- The `bundle_id` in model input can serve only as a to-be-validated Helper reference and cannot directly become the display identity.
- The authoritative app identity first obtained in the same call locks the display context. Later settle observations may supplement only the same app; on identity conflict, no target app is projected and the UI falls back to the generic CUA icon.

## Producer Metadata Contract

`pixcode-cua` attaches the following after the unified tool wrapper completes:

```ts
type CuaTargetAppDisplayMetaV1 = {
  schemaVersion: 1;
  displayName?: string;
  iconLocators: Array<
    | { kind: "darwin-bundle-id"; value: string }
    | { kind: "windows-executable-path"; value: string }
    | { kind: "windows-aumid"; value: string }
  >;
};
```

- `iconLocators` are ordered by priority, at most three; on identity conflict, the first authoritative name may be retained but locators must be cleared so the UI uses the generic icon.
- macOS uses the bundle id captured by the Helper.
- Ordinary Windows apps use the canonical exe absolute path. When the window has a valid AUMID, prefer the AUMID; `ApplicationFrameHost.exe` must not serve as the icon locator after AUMID failure.
- Linux produces no locator in this phase.
- Global tools (access, list_apps cards, display, cursor, clipboard, wait, stop, and full-screen screenshots without an app owner) produce no target metadata.
- When an app-scoped frame generates a child frame through `zoom`, it must inherit the complete app identity (name, PID, bundle id, AUMID, and icon locator) and continue projecting the same target metadata in this `zoom` result and later coordinate tools; global frames without an app owner and their child frames must remain targetless.
- `_meta` does not enter the provider-visible tool result; existing frame-integrity metadata must be retained.

## Core, Persistence, and UI

- `CuaToolResultDisplayPayload` keeps `schemaVersion: 1` and adds optional `targetApp: { displayName?: string; iconLocators: ApplicationIconLocator[] }`. Old records need no migration.
- Live `tool_call_result` and completed tool part metadata use the same bounded display; resume/cold hydration consumes the persisted fields directly and does not parse model-visible text.
- Desktop continuous and Web Remote replayable reuse the same V4 row; relay/main adds no task, queue, snapshot, or recovery state.
- The CUA card icon order is structured `display.targetApp`, old input, old JSON result, generic CUA icon. No parsing of ordinary `app:` text lines is added.
- `IPlatformService.getApplicationIcon` accepts structured locator requests while retaining the string compatibility entry. macOS continues to resolve bundles; Windows exe uses Electron `app.getFileIcon`, and AUMID is read by Desktop through the Windows Shell `AppsFolder` identity.
- Web, phone, and Linux return `null` and show the generic icon when no native resolver exists.

## Failure and Safety

- Locators must pass the runtime schema. Darwin bundle, Windows AUMID, and Windows absolute exe paths are validated separately; Windows exe allows only local fixed-drive absolute paths, and UNC paths, device paths, relative paths, and legacy strings must not enter `app.getFileIcon`. Illegal, overlong, or non-official sources are ignored.
- Icon read failure does not change tool success state and does not feed errors back to the model; Desktop records only bounded warnings, and the same locator uses a cache to avoid high-frequency logs and repeated I/O.
- Asynchronous icon results must not write back after the component unmounts or the locator has changed.

## Tests

- Producer: PID-only, state_id, frame_id, return_state=none, conflicts, concurrency isolation, global tools, app-scoped/global frame zoom identity inheritance, frame-integrity metadata coexistence, and unchanged model content.
- Core/contracts: official authority projection, third-party rejection, new/old display schemas, persistence/V4 round-trip.
- UI/Desktop: structured metadata priority, legacy fallback, unmount safety, cache, locator validation, macOS bundle, Windows exe, and AUMID adapters.
- Windows real-device smoke covers ordinary Win32 apps and the Calculator store app; macOS smoke covers Calculator. Windows native smoke that cannot run on the current host must be listed in the commit description.

## 2026-09-17 Revision: Producer Key Change + node_repl Consumption Path

The `pixcode.cua/target-app-display-v1` described above was replaced by the producer on 2026-08-20 (`pixcode-cua@2796e8736 feat(cua): own application presentation metadata`) with `pixcode.cua/app-associations-v1`:

```ts
type CuaAppAssociationsV1 = {
  schemaVersion: 1;
  /** Single-target actions and observations (tools declaring "primary" in APP_ASSOCIATION_MODE_BY_TOOL). */
  primary?: {
    appKey: string;
    displayName?: string;
    icon?: { mimeType: "image/png"; data: string };
  };
  /** list_apps (declaring "items"): associated by result index, carrying at most 128 entries. */
  items?: Array<{ resultIndex: number; application: /* same as primary */ unknown }>;
};
```

- `appKey` replaces `iconLocators`, in the forms `darwin:<bundleId>` / `windows-aumid:<aumid>` / `windows-exe:<canonical path>` / `linux-exe:<path>`; locators are derived by the consumer from the prefix.
- The producer now carries the ≤32×32 PNG captured by the Helper itself. **PixCode does not project this `icon`**: the convention that the conversation protocol carries no data URLs is unchanged, and icons are still resolved by `IPlatformService.getApplicationIcon(locator)`.
- The PixCode side never implemented consumption of `target-app-display-v1`; `CuaToolResultDisplay.targetApp` and `iconLocators` have obtained no values since 2026-08-20, and tool card icons have relied on the legacy `readBundleId(input) ?? readCuaResultBundleId(result)` fallback. That fallback is retained only for historical sessions.

After Computer Use moved to `node_repl`, the "official CUA authority gate in Core" hop no longer holds (the tool name is always `mcp__node_repl__js`, and `readCuaToolName` does not match). The new chain moves the trust point forward to the host:

```text
producer _meta["pixcode.cua/app-associations-v1"].primary
      |
      v  broker response, invisible to the sandbox
node-repl-host CUA bridge (the only trusted recording point)
      |
      v  NodeReplRunResult.cuaApp
node_repl result _meta["pixcode/nodeReplCuaApp"] (host-exclusive write)
      |
      v
Core `node_repl_images.app` -> UI leading icon
```

- `pixcode.cua/app-associations-v1` arriving through sandbox-writable channels (`nodeRepl.setResponseMeta`, `nodeRepl.emitStructuredResult`) is always discarded: those two APIs hang on model-visible globals, and otherwise the model could make a tool card claim it operated a different app. Handling matches `pixcode/nodeReplBrowserScreenshotContentIndices`.
- The `node_repl` server identity is generated by the host and merged last (`resolveAppRuntimeConfig` retains the built-in identity), so users and third parties cannot hijack it with same-named configuration; Core consuming the host key by that server name is therefore safe.
- For the complete projection and display contract, see "Identity sources in the node_repl era" in [`cua-tool-app-identity-summary.md`](cua-tool-app-identity-summary.md).
