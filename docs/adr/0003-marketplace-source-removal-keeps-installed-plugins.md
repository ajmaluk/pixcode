# Removing a Marketplace Source keeps installed plugins

- Status: Accepted
- Date: 2026-07-15

## Context

A Personal Source serves both as a "discoverable catalog" and as a "future update source", but an installed plugin has already been copied into user-level plugin storage and may have configuration, enable/disable state, and data. If removing a source implicitly cascaded into uninstalling, an operation that appears to manage only the catalog would become destructive data deletion; if the plugin were hidden entirely, a valid installation on disk would lose its management entry point.

## Decision

Removing a Personal Source deletes only the marketplace record and the catalog projection; it does not delete the installation, configuration, enable/disable state, cache, or plugin data. A remaining installation enters the `Orphaned Installed Plugin` state:

```text
source present + installed
           |
           | remove source
           v
orphaned installed -------------------+
  | use/configure/enable/disable       |
  | uninstall                          | re-add same source
  | update unavailable                 |
  +------------------------------------+
                       source-associated installed
```

Orphaned plugins continue to appear in the Installed Strip, details, and Manage Installed View. The UI must honestly show that the source is missing, and must not perform updates before the source is re-added. Re-adding the same marketplace id/source re-associates the current installation and restores listing and update capability; it must not automatically rewrite user configuration or the enabled state.

## Consequences

- Source removal becomes a reversible catalog-management operation and causes no implicit data loss.
- Installation state and source state must be modeled independently; the UI must not infer "not installed" from "not in the catalog".
- Update detection requires the source to exist; in the orphaned state only the currently installed version can be used.
- Users can still explicitly uninstall an orphaned plugin from the manage page, with data cleaned up under the ordinary uninstall rules.
- Lifecycle E2E must cover source removal, the orphaned state, continued use, re-association, and the explicit uninstall path.
