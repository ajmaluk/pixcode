# Store listing metadata lives at the marketplace catalog level; display prefers the catalog and falls back to the manifest

The plugin store redesign needs display metadata such as icons, hero images, example prompts, and privacy/terms links. We decided to put these fields in the **marketplace catalog** (marketplace.json entries) rather than in the plugin package's plugin.json: the official CDN can adjust store presentation (including the featured list) by changing only the catalog JSON, without repackaging and republishing a zip; the built-in plugin catalog is generated from the in-repo `official-plugin-definitions.ts`, where the fields are likewise filled in within the repository. At display time, catalog listing fields take precedence, and missing fields fall back to the author/homepage already present in plugin.json — this lets personal-source plugins that never wrote a listing still get a developer/website info line for free.

## Considered Options

- **Embedded in the manifest** (listing written into plugin.json): changing an author name or swapping an image would require republishing the zip and updating the sha256, an unacceptable operations cost; personal-source plugins would still have no icon, so the problem would remain unsolved.
- **A separate listing service/API**: adds a network dependency and failure mode; the catalog JSON is already the place that describes each plugin, so this is unnecessary.

## Consequences

- The CDN marketplace.json and the built-in seed generation logic become the source of truth for store presentation; wire types (AvailablePluginSummary and the like) must pass the listing fields and manifest fallback fields all the way through to the UI.
- The same information may exist in two places and disagree (the catalog says the author is A, the manifest says B) — under this decision, the UI always trusts the catalog.
