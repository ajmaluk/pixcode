# Web Remote Control Browser Tag Icon Design

## Background

Cell phoneend open via browser Web Remote The tab displays the browser's default icon when you are on the Control page.♪ Gene ♪ `packages/web/index.html` Only page titles are set, and no favicon is declared; `packages/web/public` Not even in the middle. PixCode Brand Favicon.

Local `pnpm dev:web-remote-control` There is an additional problem: Chrome will not launch an independent web request for favicon in part dev scenario, relying only on the portal HTML .............. Provide only `/favicon.ico` or `/remote/favicon.ico` Static resources cannot cover this situation.

## Objective

- Web Remote Control Page displays desktop App in common desktop and mobile browser tabs PixCode icon.
- Reuses the existing desktop App icon directly and does not re-engineer brand assets.
- Do not change the desktop-end continuous link, mobile phone-end replayable link or any remote-controlled business status.

## Non-target

- No increase PWA manifest.
- No additional Apple Touch Icon or Android icon for " Add to Main Screen ".
- Do not change the page title, start-up page, theme or other UI.

## Design

Multi-dimensional icon for the desktop `packages/desktop/build/icon.ico` Copy As `packages/web/public/favicon.ico`, reserved for the use of traditional favicon paths and construction products. At the same time, `packages/web/index.html` It's... `<head>` Embedded Existing App Small Dimensions PNG Icon:

```html
<link rel="icon" type="image/png" href="data:image/png;base64,..." sizes="32x32" />
```

Selection ICO Because the existing file already contains multiple dimensions, the browser can select the appropriate layer by displaying density on the tab page; Copy to Web `public` The directory allows Vite to provide the static resource in the development and production construction. Access. HTML Use data URL To overwrite the Chrome dev without the favicon-requested scene, allowing the browser to parse HTML , and then get the icon. data URL From `public/logo/icons/32x32.png`, the icon set `icon.ico` With Desktopend `packages/desktop/build/icon.ico` Binary is the same.

`dev:web-remote-control` Local scripts continue to use Vite root base to keep existing `/remote` SPA (a) Route behaviour; Otherwise, Vite would have... `/remote` Intercept into base URL tab page.

## Authentication

- Existing `packages/web/test/webRemoteControlBootstrapShell.test.ts` We'll add the return claim. Confirm the entrance. HTML Embedded `public/logo/icons/32x32.png` \_Other Organiser URL favicon.
- Confirm Web Favicon and Desktop App ICO , and prevent the misuse of the General Icons icon, which is the same name.
- In the root build scripts test `dev:web-remote-control` Continues to start Vite with root base, overwrites the local copy link scene.
- Run Web Orientation Tests, `pnpm typecheck` and `pnpm lint`.
- Execute web construction with non-root base, confirm output HTML Keep base irrelevant data URL Favicon, traditional `favicon.ico` The file enters the construction product.

## Compatibility and risks

Changes only relate to Web Static Resources HTML Metadata, does not touch react components, services, protocols, workspace information or remote-controlled streaming. The business behaviour of the desktop and mobile phones remains the same. Browser may cache old favicon; For the first time after publication, the cache impact can be excluded by using an unearthed window or by force-up.
