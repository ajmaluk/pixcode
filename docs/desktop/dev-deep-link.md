# Desktop Dev deep link

## Status

- Current-facts spec, dated 2026-09-09.
- Target scenario: first run `pnpm dev:desktop:test`, then click "Continue in PixCode" on the online test Share page.
- The online Share page and the `pixcode://share/import` protocol remain unchanged.

## Problem boundary

The online Share CTA can generate only a stable `pixcode://share/import?code=...`. Protocol handling on macOS is decided by LaunchServices, which cannot tell which terminal started the project through pnpm.

Currently `pnpm dev:desktop:test` launches `node_modules/electron/dist/Electron.app` directly. That raw Electron bundle's `Info.plist` has no `CFBundleURLTypes`, so the handler obtained after system registration is `com.github.electron`, and a cold start or external URL entry may show only the Electron default page.

## Plan

Prepare a local `PixCode Dev.app` bundle only in the macOS Dev launch script:

1. Using the current checkout's Electron runtime as the source, prepare a copy under `.codex-runtime/desktop-dev/`.
2. Modify only the copy's `Info.plist`, writing:
   - `CFBundleIdentifier=dev.pixcode.app.development`;
   - `CFBundleName/CFBundleDisplayName=PixCode Dev`;
   - the `pixcode` scheme in `CFBundleURLTypes`.
3. Still launch the copy with the `packages/desktop` directory as Electron's development entry, retaining Vite, HMR, `ELECTRON_RENDERER_URL`, `PIXCODE_ENV`, and the existing single-instance lock semantics.
4. The existing main process continues to call `registerDeepLinkProtocol`; because the current process already comes from the Dev bundle carrying the `pixcode` declaration, LaunchServices registers the Dev bundle rather than raw Electron.
5. `open-url`, `second-instance`, ShareImport delivery, and import persistence logic are unchanged.

## Event order

```text
pnpm dev:desktop:test
  -> dev.mjs waits for main/host/preload/Vite to be ready
  -> prepares PixCode Dev.app + Info.plist(pixcode)
  -> launches Electron packages/desktop from Dev.app
  -> main registers the pixcode default handler
  -> the browser clicks pixcode://share/import?code=...
  -> macOS open-url / second-instance
  -> the existing Desktop ShareImport route
```

## Runtime boundaries

- Only the unpackaged macOS Dev runtime changes; Windows/Linux keep the current launch path.
- `pnpm dev:desktop:test` continues to use the test-environment endpoint; the production endpoint semantics of `pnpm dev:desktop` do not change.
- This fix guarantees the "Dev already started, then click the online page" scenario. A macOS cold start with Dev not running still needs a separate packaged launcher, outside this minimal fix's scope.
- `node_modules/electron` is not deleted or overwritten; the generated `.codex-runtime/` is only a rebuildable local artifact.

## Acceptance criteria

1. The `pnpm dev:desktop:test` startup log records the Dev bundle path and successful `pixcode` registration.
2. The macOS LaunchServices `pixcode` handler points to `dev.pixcode.app.development`, not `com.github.electron`.
3. The online Share page still shows the original CTA and the original `pixcode://share/import` href.
4. Clicking the CTA while Dev is running shows no Electron default page, and the existing Dev window receives the `ShareImport`.
5. The Dev endpoint is `https://pixcode.uthakkan.in`, and the import request matches the page environment.
6. The existing deep-link parser/route unit tests continue to pass.
