# File association application

System correlation is the single source of truth. The module only accepts real local files; directories, remote identities, and error paths are closed on failure.
Queries do not write to system state; default tags come from the system and are not inferred from order. Opaque app IDs do not contain commands and are queried again when opened and matched.
Native adaptation is responsible for query and startup; Windows native query parses resource paths and signed indexes in batches and returns bounded PNGs. If it fails, it explicitly returns no image, and does not use ordinary EXE file icons to impersonate application resources. macOS/Linux still has the ability to inject existing app icons by IPC callers. Icon failure does not hide valid applications.
Each call is independent, with no persistent cache across workspaces, files, or installation states; no sessions, hosts, or agents are created.

The suite AppID of the shared WPS launcher is kept separately from the current ProgID; all formats use the real suite entrance icon registered in the AppsFolder with the AppID, retaining an independent icon identity, and cannot fall back to the Writer icon. The name and public launch ID remain unchanged, and the image retrieval priority of other applications remains unchanged.

A combination of files that will be executed when opened through system association (the executable class suffix of the current platform, or macOS terminal/Script applications) ask the user by the injected confirmer before starting; cancel and return `{ success: true, cancelled: true }`, not considered a failure. By default, the entry is enabled to reuse the same judgment. For rules, see `docs/file-preview-open-apps.md`.
