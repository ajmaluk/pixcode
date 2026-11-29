# Desktop process naming

## Goal

So that desktop-related processes can be found faster in both development and runtime, the app uniformly adopts the `pixcode-*` naming convention.

## Naming rules

- main process: `pixcode-main`
- renderer processes:
  - main window: `pixcode-renderer-main`
  - remote window: `pixcode-renderer-remote-<host>`
  - Resource Manager: `pixcode-renderer-resource-manager`
- host utility process: `pixcode-host-<label>`
- Agent child process: `pixcode-agent-<provider>-<workspace>`

The unified string-assembly logic is centralized in `packages/shared/src/process-names.ts`, avoiding scattered hard-coding across main / host / preload / services.

## Implementation entry points

- `process.title`
  - main / host / renderer preload all set it, improving the `ps` / `pgrep` search experience
- `utilityProcess.fork({ serviceName })`
  - lets `app.getAppMetrics()` and the Resource Manager obtain a stable host name
- `spawn({ argv0 })`
  - gives Agent child processes a unified searchable entry

## Boundaries

- In development, the "outer executable name" in macOS Activity Monitor or the system process manager may still show as `Electron` / `Electron Helper`
- `process.title` suits search scenarios such as `ps` / `pgrep` and the in-app Resource Manager; it does not guarantee that every system GUI displays exactly this name
- For Electron built-in child processes such as GPU / Network Service, the in-app Resource Manager uniformly maps them to `pixcode-*`, but system-level display remains controlled by Electron / Chromium
