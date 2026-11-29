# v4 Conversation Detail Parity

This document records the legacy PixCode detail regressions that v4 conversation rendering needs to restore after the refactor. The scope is limited to the renderer/adapter layer and does not change protocol, runtime, host process, relay, or session stream semantics.

## P0 Behavior Contract

### Tool Failure Errors Are Visible

Before a v4 `ToolCallRow` enters the old `ToolCallBlock` rendering, it must preserve enough failure information:

```text
ToolCallRow(status=error)
  -> toolCallRowToLegacyNode
  -> TaskChatToolCall(status=failed, error=readable error)
  -> getToolCallErrorText
  -> ToolCallBlock / ToolOutput(error)
```

Error text normalization priority:

1. `row.error.message`
2. A complete `<tool_use_error>...</tool_use_error>` wrapper in `row.output.text`
3. Non-empty `row.output.text`
4. `row.error.code`

At the same time, preserve `rawOutput`, `status=failed`, `v4Status`, and the `output.truncated` reference on the legacy `raw`, avoiding later tool rendering or diagnostics losing the root cause again. `cancelled` should not be displayed as a failure error.

### Right-Side Details for File Links

Local file links in assistant markdown continue to use the legacy PixCode host split:

```text
MessageResponse file link
  -> onOpenFileLink
  -> WorkspaceShellLayout.handleOpenMarkdownFileLink
      file      -> PreviewPane code viewer
      directory -> WorkspaceFileTree reveal
```

The v4 prop chain must pass from the shell to each row renderer: `V4ChatPane` / `V4WorkspaceChatArea` -> `SessionPane` -> `ConversationRowRenderContext` -> `AssistantTextRowView` / `AssistantPreviewCards`. `MessageResponse` still owns hover underline, context menu, and `Open With`; v4 does not reimplement visual styling.

### Windows Local File Reveal

Right-clicking "File Explorer" enters main through the existing platform/preload IPC; for a local file, call `shell.showItemInFolder(path)` only once (open the containing directory and select the file), and no longer run `explorer.exe /select` and then open a second time based on the exit code. Explorer may have delegated the open request yet exit with a non-zero code; that exit code cannot be used as a basis for opening again. A successful return only means the reveal request was issued and does not guarantee that the system window is displayed.
Windows directories still use `shell.openPath`; macOS Finder, WSL UNC branches, and mobile remote control keep their existing behavior.
Acceptance: file paths containing Chinese characters and spaces issue only one reveal request and do not start an Explorer subprocess; after right-clicking on a real Windows machine, only the target directory window appears with the file selected, and no extra desktop window appears.

Automated regression: `openInEditor.test.ts` checks that there are no subprocess calls; `test/e2e/workspace/files/manual-review/pending/windows-file-reveal.test.ts` checks the number of calls from real preload/main IPC to shell (Windows only, mock shell, does not prove the real window count).

## P1 Audit List

The following details come from the legacy PixCode comparison; this pass only records them and does not implement them in P0:

- The file target preview priority for Assistant Preview Card still needs separate auditing to avoid directory cards bypassing the shell `stat` split.
- Legacy low-noise tool diagnostics can be used to investigate "task ended but tool still shows running".
- The suppression logic for thinking shimmer by a foreground active tool call needs confirmation that v4 is equivalent.
- Mobile `/remote` has no hover, so assistant action visibility needs separate auditing.
- The entry for loading complete tool output from v4 `output.truncated.ref` has not yet been restored.
- The `Error` / `Result` titles in `ToolOutput` are still English text and need i18n convergence later.

## Verification Standard

This pass first uses UI unit tests to prove the projection and callback chain:

- `v4ToolCallRowAdapter.test.ts` covers output-only error, tagged error, code fallback, and non-failure states.
- `toolCallBlocks.test.ts` covers that an adapted failed node can display the error body in the tool card.
- v4 row / session wiring unit tests cover the three file/code/browser open callbacks entering `MessageResponse` and tool rows.

Formal WDIO E2E can later add a `VDP` group, using replay fixtures to construct a failed tool row and a markdown local file link, and assert that the right-side pane / file tree actually opens.
