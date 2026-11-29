# Opening Remote Workspace Files with Local Applications

## Background

A WSL remote workspace's `workspacePath` represents a Linux path inside WSL, such as `/home/user/repo`. That path must continue to be given to the remote host / agent / terminal and cannot be rewritten in advance into a UNC path for Windows desktop applications; otherwise it would pollute remote execution semantics and workspace identity.

But the desktop title bar's "Open in Editor" entry runs in the Windows main process. If `/home/user/repo` is passed directly to Windows-side VS Code or File Explorer, the host will treat it as a local path, causing opening to fail or open the wrong location.

## Design

- When a WSL remote workspace opens VS Code / VS Code Insiders, the main process constructs a VS Code Remote-WSL URI: directories use `--folder-uri`, files use `--file-uri`.
- When a WSL remote workspace opens Windows File Explorer, the main process temporarily converts the Linux path to a UNC candidate path only at the platform boundary: prefer `\\wsl.localhost\<distro>\...`, and fall back to `\\wsl$\<distro>\...` on failure; files use `/select,` to reveal, directories open directly.
- Passing a WSL Linux path directly to other local editors is not supported. The UI shows only VS Code / VS Code Insiders / File Explorer, avoiding local applications such as Cursor, JetBrains, and Terminal misusing Linux paths.
- If the WSL target lacks a distro, the main process resolves the default distribution through `wsl.exe -l -v --all`; only when resolution fails does it return a clear error, and it no longer falls back to passing the Linux path bare.
- SSH remote files show only VS Code / VS Code Insiders, which support Remote-SSH URIs; targets without a local path mapping, such as Docker, do not show local editors, avoiding treating a Linux path as a local path.
- Conversation Markdown links, Assistant Preview Card, change summaries, and Diff previews must simultaneously carry `workspacePath`, `workspaceIdentity`, and `workspaceRemoteSessionId`. Remote target matching uses identity/session to eliminate ambiguity from multiple remotes with the same path, while path display and execution still use `workspacePath`.
- A Markdown link can use only an explicit trailing `/` as a directory display hint and cannot guess filesystem type from the extension. The "Open With" action must first execute `stat` through the current workspace scope's file service, then pass the real `file/directory` as `pathKind` to the main process; when the type cannot be confirmed, it must not call a local editor. Directories use `--folder-uri` or open Explorer directly; files use `--file-uri` or Explorer `/select,`.
- File-manager actions in the workspace file tree, review-area changed files, and project/task menus must reuse the same remote target resolution result. Only when a WSL target is precisely matched is calling Windows Explorer allowed; the review area and project menu keep "open directory" semantics and pass `pathKind: "directory"`. SSH and Docker do not open local file-manager entries.
- Editor fallback produced by remote capability filtering is used only for the current UI and must not overwrite the user's global editor preference; persistence is allowed only when the user explicitly selects an editor.

## Impact Surface

- Platform path conversion occurs only on desktop: WSL uses Remote-WSL URI/UNC, SSH uses Remote-SSH URI; Web and mobile still do not directly launch local applications.
- UI capability filtering and workspace scope threading simultaneously cover WSL, SSH, Docker, and ordinary local workspaces. Docker fails closed because it has no reliable host path mapping.
- Ordinary local workspaces continue to open by local path and do not require `workspaceIdentity`.
- Native Windows, macOS, and Linux file-manager actions continue through existing local platform implementations; the WSL branch takes effect only when remote identity precisely resolves to WSL.
- Remote host, agent, terminal, Web remote control, task realtime, and workspace identity semantics are unchanged.
