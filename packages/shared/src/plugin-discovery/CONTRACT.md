# Plugin Installation Interaction

The shared protocol defines official identities, card display fields, and enable scopes. Desktop and mobile only display cards and submit install or skip; the first valid reply, persistent writes, and tool results belong to CLI. Connections that do not support cards can only read the compatible session projection.

The plugin auto-recommendation toggle reuses app settings and runtime preference sync and is disabled by default; the settings row only submits the preference and holds no independent business state. When disabled, search and recommendation tools are not exposed to the next conversation input and cannot be invoked even on explicit request; manual installation on the settings page and confirmation of already-shown cards are unaffected.

Translation tables are constrained by the same trimmer for entry count, key/text length, and serialized byte size during catalog reads and interaction publishing; protocol validation rejects oversized payloads. All UI languages and default texts are preserved, and events and snapshots share the trimmed fields.

New installations default to `action=install, scope=workspace`: the card explicitly authorizes installation and enables it in the current workspace. Package installation still reuses user storage; already-disabled plugins are only enabled in the current workspace. Legacy `user` cards retain their original semantics, and CLI re-validates the scope without silently expanding the confirmed scope.

[Behavior Spec](../../../../docs/plugins/agent-plugin-discovery.md)
