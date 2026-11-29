# Root Startup Render Block Desktop Boundary

## Background

`isStartupRenderBlocked` is the desktop startup protection: React takes over root and waits for tab to be restored, initial workspace injected, or an assurance status settled, before displaying the official interface. Cell phone, Web, remote access is... shared-host (a) Attachment link, paired load pages already covering the workspace bridge creation process; Enter `Root` The desktop should no longer be used to activate the blocking branch.

## Design

- Use `RootProps.isDesktop` As the only running end of the border.
- `Root.tsx` Only `isDesktop === true` Time Call `shouldBlockRootRender(...)` And enter. `isStartupRenderBlocked` Branch.
- Webend, Webphone, remote control not used `isStartupRenderBlocked`.
- Cell phone Web Remote Access `Root` After that, if the initial workspace tab has not been completed by effect injection, `Root` Imported with Web Entry `initialWorkspaceLoadingFallback` Continue displaying the same page "Systems are being loaded..." until `workspaceShellPath` Come on.
- Desktopend and normal Webserver entrance are not passed `initialWorkspaceLoadingFallback` It's not going to be affected by the cell phone transition page.
- `RootStartupLoading` Keeps the desktop startup shell function and does not include a view or user ant judgement.

## Authentication

- Add Root SSR Test to overwhelm desktop blocking rendering on startup `data-testid="root-startup-loading"`.
- Add Root SSR Test overwrite Webend not called `shouldBlockRootRender(...)`.
- Add Root SSR Test to overwhelm the incoming load fallback of Web's initial workspace injection.
- Implementation `pnpm typecheck` and `pnpm lint`.
