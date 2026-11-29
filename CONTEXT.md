# PixCode Plugin Store

The domain glossary for the plugin settings page and its marketplace browsing/install experience. The 2026-07 store redesign introduced a batch of easily confused terms, and this document is the sole authority for them.

## Language

### Marketplaces & Sources

**Official Marketplace**:
The sole distribution channel officially operated by PixCode, with marketplace id `pixcode-plugins-official`; its contents are built-in plugins plus CDN plugins. It is a "distribution channel", not "author ownership" — community-authored plugins can be carried in it.
_Avoid_: calling claude-plugins-official the "official marketplace"; using "official" generically for any trusted marketplace

**Builtin Plugin**:
A plugin distributed with the app package and seeded into the official marketplace at startup. It is a subset of official plugins.
_Avoid_: preinstalled plugin; "bundled plugin" (acceptable colloquially, but documentation uniformly uses "builtin")

**CDN Plugin**:
A plugin in the official marketplace distributed through the official CDN as a sha256-verified zip package and downloaded and installed on demand.
_Avoid_: network plugin, online plugin

**Personal Source**:
Every plugin source added by the user: claude-plugins-official, git/GitHub/URL/local-directory marketplaces, and inline plugins.
_Avoid_: third-party marketplace (claude-plugins-official also belongs to this category, so "third-party" is a misnomer)

**Catalog Auto-Refresh**:
A throttled background refresh of the Official Marketplace catalog when entering the store page, imperceptible to the user; it covers only the official marketplace.
_Avoid_: conflating it with Manual Refresh; calling it "check for updates" (the update badge is only a byproduct of the refresh)

**Manual Refresh**:
A full-marketplace refresh triggered by the refresh button in the store page's top bar, unaffected by auto-refresh throttling.
_Avoid_: refresh, check for updates (acceptable colloquially, but documentation uniformly uses "manual refresh")

**Session Reload**: Rebuilding the runtime instance of the same task while preserving task identity and history. Automatic reload after install waits for current work to end safely; it does not replay the previous request. Phrase it separately from refreshing the marketplace catalog.

**Plugin Readiness**: The current session can actually use the plugin's capabilities. Install success, being enabled, and a ready session instance cannot independently prove plugin readiness.

### Store Page Structure

**Public Segment**:
One of the store list page's segments, showing entries in the official marketplace maintained by the product team; the publishing field `publisherType` is `official`, and old catalogs that do not provide it default to public.
_Avoid_: official tab, store tab

**Community Segment**:
Externally maintained plugins carried by the official marketplace; published from `external_plugins/` as `publisherType: community`, independent of purpose classification.

**Personal Segment**:
Another segment of the store list page, showing all personal-source catalogs grouped by marketplace.
_Avoid_: third-party tab, my tab

**Featured**:
The curated area at the top of the public segment, whose list is remotely controlled by the official CDN catalog's `featured` field. It exists only in the public segment.
_Avoid_: conflating it with Recommended

**Recommended**:
The curated area at the top of the personal segment, whose list is maintained by the in-repository `recommendedPlugins.json` (currently promoting selected claude-plugins-official plugins). It exists only in the personal segment.
_Avoid_: conflating it with Featured

**Manage Installed View**:
"Plugin Management" at the top right of the marketplace enters the management view within the same page; it retains global defaults and project overrides and can return to browsing while preserving search, source, and management scope. The more-actions menu contains only Pause/Enable and Uninstall; updates and restore-inheritance use separate operations.

**UI Plugin**:
The manifest declares valid `ui.surfaces`, and the published catalog carries `componentTypes: ["ui", …]`. Before install, catalog capability is used; after install, the actual manifest governs; pausing does not change classification. Ownership, purpose, and UI capability are independent dimensions. The UI zone and search are both constrained to the current source segment.

**Default UI Recommendations**:
The Side Pane's standalone curated list, delivered through the client configuration interface's `uiPluginRecommendations` and displayed in association with the full marketplace catalog; uninstalled and not-yet-enabled plugins can also be recommended, and clicks install, enable, or open the real panel respectively. Development installs and user installs are not added automatically, and this differs from the full UI zone inside the marketplace.

### Metadata

**Store Listing**:
Display metadata carried by a catalog entry: display name, icon, category, developer, website/privacy-policy/terms links, hero image, and example prompts. It describes "how the plugin is presented in the store" and does not affect plugin functionality.
_Avoid_: plugin metadata (ambiguous; may refer to the manifest)

**Plugin Manifest**:
The functional definition in the plugin package's `plugin.json` (commands/agents/skills/hooks/mcpServers/userConfig…). It describes "what the plugin is and does".
_Avoid_: marketplace.json (that is the catalog, not the manifest)

**Example Prompt**:
A clickable prompt provided by the Store Listing; clicking it creates a new session and prefills it (without auto-sending). It is the detail page's only "new session" entry (the former "Try now" button was removed on 2026-07-14).
_Avoid_: shortcut command, prompt template, try now

### Lifecycle States

**Plugin Lifecycle**:
The complete product path from a user discovering a plugin through viewing, installing, configuring, enabling/disabling, using, checking for updates, upgrading, and persistence recovery, until uninstalling or restoring a built-in plugin. Every stage must verify both the visible UI state and the corresponding persisted or runtime result.
_Avoid_: calling only "install success" the complete lifecycle

**Restorable Builtin**:
A Builtin Plugin the user uninstalled, now in a persisted suppressed state. An app restart must not reseed it automatically; it continues to appear in the Public Segment and performs a clean restore through the "Install" entry.
_Avoid_: uninstalled CDN plugin, temporarily disabled built-in plugin

**Orphaned Installed Plugin**:
A plugin whose corresponding Personal Source was deleted while its install directory and user data remain. It can still be used, configured, enabled/disabled, and uninstalled; it cannot update until the source is re-added, and re-adding the same source restores the catalog association.
_Avoid_: broken install, missing manifest, uninstalled plugin
