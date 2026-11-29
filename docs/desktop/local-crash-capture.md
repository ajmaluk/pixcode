# Desktop local Crash archiving

The Desktop main process configures the crash dump path early at startup and keeps two paths in parallel:

- ARMS receives native crashes and Electron main exceptions for online monitoring (`appARMSBootstrap.ts`)
- A local extra archive of the raw minidump is kept for user or developer troubleshooting (`desktopCrashCapture.ts`)

The ARMS crash collector scans all dumps in the `live` directory. To prevent dumps from descendants or external programs that inherited
Crashpad — such as `hdc`, `plugin-container`, and `chrome-headless-shell` — from mixing into PixCode
health metrics, `beforeReport` first keeps events whose `binary_images` contain the current PixCode product executable; but a
binary hit alone cannot prove a main-process crash. Dumps without an explicit `native_dump_process_role=main` are marked
`native_dump_unattributed`, keeping the raw diagnostic event but not entering App Crash / Crash-Free, avoiding
helper/utility crash loops sharing an executable on Linux/Windows from polluting product stability metrics.
The role source must be the Crashpad dump's structured annotations: `@arms/rum-electron`'s crash collector
must locate the Crashpad info from the minidump stream directory and read `process_type` / `ptype` along the annotation's RVA references, passing them through as the event `meta.process_type`, after which the app side normalizes `browser` to
`main`. Scanning the whole dump to guess adjacent key/value bytes is prohibited; same-name bytes not referenced by the Crashpad annotation structure are always ignored.
The event's `meta.process` is only the app name and cannot serve as a process-role fallback; when the role is missing or unparseable it must remain
`native_dump_unattributed`.
Trusted executable names take both the product app name and `basename(process.execPath)`: production builds usually have both the same;
local development runs actually use `Electron`, and Linux Preview uses `pixcode-preview`, so `app.getName()` alone cannot be compared against dump module names.
The local `archive` still keeps the raw files; filtering online metrics does not change the local diagnostic path.

## Directory structure

```
<appConfigDir>/crash/
  ├── live/        ← Electron / Crashpad realtime write directory (`app.setPath("crashDumps")`)
  └── archive/     ← local copies additionally kept by PixCode
```

`appConfigDir` defaults to `~/.pixcode/v2/`; when the user configures a custom `dataBaseDir`, the path is `<dataBaseDir>/.pixcode/v2/crash/` (relying on `desktopEarlyDataBaseDirBootstrap` injecting `dataBaseDir` before crash initialization).

## Local archive retention policy

`archive/` only keeps raw minidumps for offline troubleshooting when online events are insufficient to locate a problem; it does not participate in
Crashpad collection or ARMS reporting. To prevent historical dumps from occupying user disk without bound, the local archive follows these rules:

- Keep at most the 5 most recent `.dmp` files
- Except for the newest one, total archive size must not exceed 100 MiB
- The newest `.dmp` is always kept, even if it alone exceeds 100 MiB
- When deleting an old `.dmp`, delete the same-name `.dmp.json` metadata with it; if metadata deletion temporarily fails, later cleanup identifies and retries deleting orphaned metadata with no same-name ordinary `.dmp`, and does not touch other JSON files
- Cleanup acts only on `archive/`; `live/` remains entirely managed by Electron Crashpad / ARMS

Cleanup runs after each archive completes, retaining by `.dmp` modification time from newest to oldest. This both limits historical file accumulation
and guarantees the most recent native crash still has a local raw scene for analysis. If the newest single dump is itself abnormally large, the directory may
temporarily exceed 100 MiB; this is a deliberate exception to preserve recent-crash diagnostic ability, not a strict disk quota.

## Startup order

1. `desktopEarlyDataBaseDirBootstrap`: synchronously reads `dataBaseDir` from `setting.json`
2. `appCrashCaptureBootstrap`: configures `crashDumps`, archives leftover `.dmp` files from the previous round
3. `appARMSBootstrap`: initializes ARMS (`collectors.crash: true`)
4. `index.ts`: `app.setPath("userData")` / `sessionData`, etc.
5. `registerCrashEventMonitor`: delayed archiving after renderer / subprocess crashes (avoiding no local copy after the SDK cleans the live directory)

## Related files

- `packages/desktop/src/main/desktopDataBaseDirBootstrap.ts`
- `packages/desktop/src/main/desktopEarlyDataBaseDirBootstrap.ts`
- `packages/desktop/src/main/appCrashCaptureBootstrap.ts`
- `packages/desktop/src/main/desktopCrashCapture.ts`
- `packages/desktop/src/main/appARMSBootstrap.ts`
- `packages/desktop/src/main/index.ts`
