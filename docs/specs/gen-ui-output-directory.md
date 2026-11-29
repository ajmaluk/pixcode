# Gen UI Fixed Output Directory

## Contents compacts

Generate file using a fixed output root directory provided by the Executing Host, default on the application data directory `visualizations/` (a) Under; Agent Synchronising folder failed:%s:%s Workspace information (using workspace path when default) and session ID jointly determine the session subdirectories under the root directory.

A "fixed directory" is an output location agreement and is not a workspace containing relationship restrictions. Host provides an output root directory that is still valid when the user opens Home, the filesystem root directory, or another working area containing the applied data directory. The code shall not refuse to initialize or read because the output root directory is equal to or is located within the working area. Skill . The guidance on generation is not modified.

The session subdirectories only organise the generation of files, not the reading of authorized boundaries. Do not require path to be current when reading a file in a fixed Host output root directory workspace/session; Inheritance of father session fork HTML After the path you can load directly, you do not need to copy the file or rewrite the history message. Keep pressing the current workspace/session Save.

Continue rejecting path outside the Host output root directory, sub-directorial or file symbol link under the root directory, non-ordinary file, illegal HTML Snippets and files exceeding the size limit. The Host output root directory itself can be parsed by a symbol link and, after this, the same root directory check is still required.

## Call Chain and Impact

```text
Host provides a fixed root directory → derive the output directory according to workspace/session → Agent initialization/generation
                                                           ↓
Interface read request (parent session path can be referenced) → Execution end Host verifies the root directory and file → Original desktop sandbox
```

The original verification misreads "not generated in the current directory" as "must be located outside the workspace" leading to an initialization error by Gen UI of Home Workspace and the associated blocking of skills catalogues and messages that rely on initialization of the same context.

Another misconception is to use the generated directory group as a reading isolation, which results in the message fork leaving the parent session path unpresentable.

Remove the workspace contains relationship limitations and boundaries session/workspace File read limits without changing the skill, fixed root directory selection or fork copy rules.

SSH / WSL / Docker / Server HTML Read must go through the remote `gen-ui` RPC Channels. Forward registration with Desktop Host RPC The contract must include that passage; Legacy mixed services must also be visiblely selected for remote `genUiService`, the remote path cannot be verified with the output root directory because of the extension of the machine service. Read failed returns as is, does not return to this machine for reading, and does not delete the output root directory verification.

```text
Gen UI card → workspace services → Desktop Host forwarding → Source gen-ui.readDocument
                                                         ↓
                                              Execution end output root directory verification/reading
Gen UI card → desktop base services → widget state / prepareSandbox → desktop sandbox
```

Workspace information, session ID and file path follow the original request; Do not add caches, retry or copy files. Desktop continuous maintains its original boundary with a mobile phone replayable link. Keep displaying the existing desktop-specific alert when the cell phone does not have Gen UI Sandbox; Do not expand the cell phone RPC allowlist. HTML Still read by the executive Host, widget state is still the desktop host.

## Position in the hint

Session output directory changes with session ID, so do not write system, only environment bulletins ` - Visualization directory for this session: <path>`See. `apps/pixcode-cli/docs/design/v2/loop/meta-user-context.md`). App assembles a valid active state for the direct reuse of the official visualize plugin; Do not supply the root directory to runtime when disableing or unmounting. So the new session is not injected into the directory, nor is it injected into the entire Desktop section `Interactive views`(includes a statement of the control status) and no alternative " not available " is issued. Enables and maintains the current description when a directory is available; The rest of the Desktop context remains unchanged. Press on promotion [Visualize Load Border](visualize-cli-loading.md) Turns the old switch off once and then allows it to be reopened. Starts to use runtime assembly times, history tips are not deleted, and the existing environment difference is allowed to undo the old directory when the old session is restored. This change controls only context injections and does not change the status of the skill, file reading, rendering or status return.

```text
Parent session system (snapshot, without directory) + # Environment … Visualization directory: <parent directory>
  │ fork: Copy the history and prompt snapshot, and write an environment update after the copied history
  ▼
Child session system bytes are the same as parent session
        # Environment update
         - Visualization directory for this session: <subdirectory> (was <parent directory>)
```

Reason: System is frozen by prompt snapshot, copying to child session while fork. When the directory is left in the Disktop section of the system, the child session will continue to send a directory of parent sessions and generate a file to the parent session directory. The change to the Environment Bulletin allows the whole of the system to freeze, and the directory changes are declared in an up-to-date environment. The environment update writes a sub-session fork, which does not wait for the next collection of attachments: the first request for a sub-session may be a new round notification, the new round notification does not collect attachments, and the model will write a file by the parent session directory. The most recent environmental bulletin in the baseline extraction sub-session model view (after the last compression); The view does not write when there is no environment announcement, and the next sub-session will release a complete block; It is not written when there is an announcement without a directory, and fork does not have a target work catalogue.

Fork to another job directory (managed worktree, see `docs/git/worktree.md`) At the time, the sub-session directory is based on the working directory of the sub-session: The directory is determined by the workspace identity (workspace path when no identity exists) and the session id. Local workspace session does not have a workspace identity, and its workspace path is the work directory, with the same key as the sub-session's own announcement. The same environment is updated and new. `Primary working directory`; This update is also written in the Fathers' Conference Bulletin when there is no directory. The updated version is the same as the General Environment Bulletin: complete blocks are written when the baseline is not complete, and new scripts are added to the databasetop paragraph changes.

## Return Authentication

- CLI (a) The assembly test captures the actual model request: the plugin is closed by default and the directory and description are kept when visible access is enabled; No visible configuration, disablement, unmounting and global closure plugins are not injected, and other Desktops are reserved.
- CLI Single-scale coverage: system does not contain Desktop segments and directories; (a) The complete environment block contains directories and Desktop segments; The system byte of the fork session, which is updated with a directory after the copying of the message, forrk hint, and which is only not written before compression; (a) A row of directories is added to the old environment metadata when they do not have a directory; When you go to another job directory, the updated directory is the same as the directory calculated by sub-session runtime itself, and you write a new job directory.
- The path-covered output root directory is in the working area, equal to the working area, the working area is the root directory of the file system, and local/ SSH workspace identity; The relative path is still rejected.
- File reading test covers workspaces including output directories, crosses session/workspace Read, root directory aliases, and have root directories crossed borders, symbolic links, file types and volume limits.
- Existing Electron Gen UI E2E Sets the workspace as the ancestral of the output root directory to verify that the real file is read, rendered and page interactive; Toggle sessions by using the same parent session file to validate the loading syntax of the fork history. It's a remote identity local. It doesn't mean it's real. SSH Transfer or complete fork command authentication.
- Remote service back through Source Desktop Host Renderer RPC, Overwrite SSH / WSL / Docker / Server, Legacy Merge, Original Identity Passage and Read Error Passage; Cellular access is still denied to Gen Ui.
- Electron plugins use different units and the executive end-out root directory, and combine functions for the production of Renderer services. Validate remote HTML Rendering, inter-session remounting, widget state saving on desktop, and no Sandbox cell phone tips. The package of authentication services and real Electron sandboxes, not a substitute for real. SSH Network or cross-operator system validation.
