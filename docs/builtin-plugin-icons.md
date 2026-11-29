# Built-in Plugin Icons

Built-in plugins' store information is defined in
`apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-definitions.ts`. Each
`listing.icon` uses the official plugin asset CDN:

```
https://pixcode.uthakkan.in/plugins/assets/<plugin-name>/icon.png
```

Exception: some official plugins' icons are bundled with the client and do not use the CDN—`OFFICIAL_PLUGIN_ICON_BY_ID` in `packages/ui/src/lib/pluginIconSource.ts` matches by full stable ID to `packages/ui/src/assets/plugin-icons/<name>.png`
(currently plugin creator, PDF, documents, presentations, spreadsheets, image search, design, and Visualize). The built-in "Design" plugin
(`design@pixcode-plugins-official`) has no `listing.icon`, and the CDN also has no `design/icon.png`; it relies only on this local asset (2026-11-06).

Visualize (`visualize@pixcode-plugins-official`) uses local `visualize.png`: blue-cyan rounded columns and a rising curve, with the image itself carrying an opaque light-blue background and the outer rounded corners still clipped by the shared container.
Store lists, details, and other shared icon entries use the same asset by full official identity; personal-source plugins with the same name do not match.
Keep existing icon sizes and containers, retain original image colors in both light and dark themes, and do not invert. Acceptance checks image loading, detail icons, and small-size recognizability at 390px / 1200px and PixCode Light / PixCode Dark.

`computer-use` reuses the published `assets/pixcode-cua/icon.png`. After the plugin identifier changed from `pixcode-cua`
to `computer-use`, the CDN asset directory still retains the original name; it must not be concatenated from the plugin identifier into the unpublished
`computer-use/icon.png` (which would return 404). Icon paths and plugin identifiers can be maintained independently.

Asset files are provided by `assets/<plugin-name>/icon.png` in the `pixcode-plugins` repository; that repository's
`main` branch release pipeline syncs the assets directory to the CDN. Icons use HTTPS URLs to satisfy client
trusted image-address validation. PNGs must use transparent backgrounds and retain original Figma colors; the store uses a semantic
`bg-hover` container to carry icons and no longer inverts the whole image for dark theme, avoiding distortion of brand colors such as Android, iOS, and PixCode in dark theme. Installed Strip also must not apply overall opacity to avatars based on plugin enabled state;
enabled state is expressed by the management view. If an asset request fails or no icon is configured, the plugin store continues to show the default icon.

Figma node `5080:5352`'s Installed Strip defines the visual contract for built-in icons: a 24px graphic centered in a 36px rounded container. Built-in plugin definition order and icon order must remain consistent:

1. `android-emulator` → `android`
2. `document-skills` → `dotpoints-01`
3. `ios-simulator` → `ios`
4. `restore-legacy-sessions` → `Frame` (archive box with up arrow)
5. `skill-creator` → `Frame` (cube)
6. `pixcode-guide` → PixCode logo
7. `design` → not in that Figma node (exception): the graphic is a color-card image separately provided by the designer and bundled with the client at
   `packages/ui/src/assets/plugin-icons/design.png`; see the "bundled with the client" exception above

When sorting Installed Strip, built-in/inline plugins must all come before marketplace-installed plugins and be stably sorted by display name in the current language; remaining marketplace-installed plugins continue in reverse installation-time order. Sorting uses runtime
`source` and does not indirectly judge built-in identity by whether `installedAt` is missing.

Current built-in plugins: `android-emulator`, `document-skills`, `ios-simulator`,
`restore-legacy-sessions`, `skill-creator`, `pixcode-guide`, `design` (icon is a client local asset; see the exception above).
