# Set up search

Provides setting item search entry and setting row positioning. For behavioral specifications, see [Settings page sidebar layout](../../../../docs/ui/settings-sidebar-layout.md#Setting item fuzzy search).

- SettingsSearch only holds the current dialog box and query draft, projects results from existing categories, translations and platform visibility, and does not mount unselected settings pages.
- SettingsPage receives SettingsSearchResult, uses the original navigation, and holds the unique positioning target. Sets rows to scroll, focus, and highlight by stable id when actually mounted; highlight automatically disappears after ~2 seconds on each hit, without changing focus or scroll position. Expiration of old rounds does not affect subsequent hits.
- Positioning does not operate controls, does not save configurations, and does not change Host or workspace. Querying and closing the dialog box have no persistence side effects.
- The new fixed settings row registers the translation id, category, description and visibility conditions in settingsSearchIndex, and passes the same id to SettingsRow. Dynamic user resources and conditional authorization operations are managed by the original page.
- Expose components, positioning contexts and hooks through index.ts; contract.ts exposes navigation results and positioning id types. Internal matching and indexing are not used as business status sources for other modules.
