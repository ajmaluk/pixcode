# Sidebar Primary Navigation Order

## Background

The WorkspaceSidebar top primary navigation carries New Task, Command Center Search, Automations, and Plugins settings entries. The Automations entry belongs to task-type capabilities that users view frequently and should be adjacent to Search on ends supporting that capability, with the Plugins entry fixed below Automations. Mobile `/remote` does not carry Automations and only retains the Plugins entry.

## Specification

The fixed top primary navigation order for desktop and ordinary Web is:

```text
New Task
  |
  v
Search / Command Center
  |
  v
Automations
  |
  v
Plugins (locates to the `plugins` settings section)
  |
  v
Workspace task view switcher
```

The mobile `/remote` top primary navigation order is:

```text
New Task
  |
  v
Search / Command Center
  |
  v
Plugins (locates to the `plugins` settings section)
  |
  v
Workspace task view switcher
```

The entry visual styles, theme tokens, and button sizes of both layouts remain consistent with the existing `WorkspaceSidebar` primary navigation buttons.
