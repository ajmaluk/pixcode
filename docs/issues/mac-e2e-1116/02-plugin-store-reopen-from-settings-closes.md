# 02 — When the plugin store is open, the dialogue will be returned from the settings page after the browsing plugin

Status: needs-triage

## phenomena

`plugins/marketplace/plugin-localization-creator.test.ts` Second case: The main view at the end of the previous case is the plugin store. Open Settings Zoom Plugin Zooming Plugin `plugin-store-browse` After successful clicking), 30 s inside `plugin-store-root` It never existed.

## Static analysis (not confirmed by running-time log)

- Set Pages `onOpenPluginStore`(`packages/ui/src/SettingsPage.tsx:2100-2103` First `requestPluginStoreOpen` Again. `onBack()`.
- `packages/ui/src/App.tsx:992-1000` It's... `handleOpenPluginStoreForScope` Already in Main View `plugin-store` Only incrementally `pluginStoreOpenVersion`, do not call `preserveNextSettingsExit()`♪ Only `handleNavigateToPluginStoreMain`,`:935-939`, will call)
- `useWorkspaceMainViewSettingsExit` When you see the exit settings, the main view is equal to the main view before the settings are set, then the main view is: `onExitSettings` Back to the conversation, the shop was closed.

## Direction of disposal (undetermined)

♪ In the "Yes" plugin-store The branch also marks the visible navigation (or unites the label with a "visible navigation to the store"). Add UI logs to the Mac before the change, confirming that this path is followed.

## Source

mac conversation job `ci-conversation-341152-1138993`(ff3ec47) Failed referral.
