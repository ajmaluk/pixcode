# Deep Link Trust Border with Project Configuration

> Status: Implemented (2026-08-06) Associated Specifications:`docs/specs/workspace-hook-trust.md`

## Background

PixCode Desktop support `pixcode://workspace/open?path=...` Open the local workspace and read it in the project discovery. `pixcode.json`,`.pixcode/config.json` The Hook Statement, and `.pixcode/agents/*.md` The subagent program. External Deep Link, Repository file and remote workspace are not part of the user-level credible configuration: Confirming Open Directory does not mean confirming " Code in Executing Directory ".

## Secure borders

- Windows `pixcode://` The protocol order has to be external. URL Put it on. `--` After: in the production mode `"<PixCode.exe>" "--" "%1"`, developed as `"<electron.exe>" "<entry>" "--" "%1"`. `registerDeepLinkProtocol` Is registered owner; Every normal start covers old registrations and avoids the retention of unsafe templates.
- Windows, close the package before you sign. `enableNodeCliInspectArguments`, to update the old registrations `--inspect` / `--inspect-brk` Nor can you start the main process debugger. This setting does not modify unpackaged developments Electron or close Agent Required for startup `runAsNode`.
- Parameter separation must take place before the original Electron starts the resolution. Applying JavaScript URL The checksum example lock cannot replace this boundary; OAuth, pay, workspace, and share call still keep the original route and check.
- `pixcode://workspace/open` is an external input, which cannot be equal to the user ' s selection of the directory in the application.
- Deep link imported workspace path has to be rejected before any filesystem program UNC / Web path.
- A user confirmation is required before opening a local directory; No workspace path can be saved or delivered when the user cancels.
- deep-link Confirm that only open path is authorized, not created Workspace Hook Trust.
- The project configuration only accepts extension statements and start-ups:`mcp`,`hooks`,`plugins.enabledPlugins`,`plugins.dirs`(Only a candidate for trust) `skill`,`command`and compatible settings `skills[absolute path]` Switches. It's automatic. `pixcode.json`, `.pixcode/config.json` And visible `projectConfigPath` Use the same white list.
- In project configuration `network`(inclusive of agent, CA, No Proxy, timeout)`storage`(with root directory and session DB), `permission`,`features`,`memory`,`modelStream`,`logging`,`ui`,`toolConcurrency`, `modelAnomalyGuard`,`skills` Operational parameters, as well as a global switch, market and offloading record for plugins, are not valid;`plugins.dirs` Do not enter the executable configuration. These fields are excluded prior to the schema verification, and the illegal value does not invalidate a valid extension declaration of the same document. The new field is not opened to items by default.
- in the project document `plugins.options` Strip it all. Plugin `userConfig` Accessible MCP commands, parameters, environment variables and URL, the value provided in the repository cannot be trusted because the plugin has been installed; Plugin initiation, including interpreter detection, may be earlier than tool call approval. Set pages or CLI The visible save item options can still overwrite the user default, but only write to the host user's private `plugin-secrets.json`, press workspace root to isolate, re-use existing locks and atoms to write. The normal option applies equally. The value in the old project document does not automatically migrate and does not return to read back; The user must save on the settings page. Clears the item value and backslides to a credible outer layer or user value.
- User configuration, settings page injection of environmental variables and credible start-up parameters continue to control operational parameters; Custom certificate still allows the user to specify an arbitrary path. The user store and plugin root directory cannot be redirected from the project file, including a separate workspace source query entry.
- Project level `pixcode.json` and `.pixcode/config.json` The Hook declaration is considered untrusted code and default cannot enter an enforceable path.
- Only generate immutable `WorkspaceHookBundleSnapshot`; Runtime admission must be completed before Hook Lifecycle and the process is started.
- Last Trust only `workspaceIdentity + hookDeclarationDigest` Hit; Bundle digest is used to ensure consistency in audit and execution.
- Trust can only be trusted Host `set up → hook → workspace` Audit, or visible `pixcode hooks trust` (a) The order is established; Neither repository nor environmental variables, nor ordinary missions answer.
- managed `deny` Higher than the persistent Trust and effective at the next dispatch date.
- The user-level Hook and the enabled plugin Hook continue to operate according to their existing credible source rules. Hook, which has enabled plugins (including third-party markets), is currently being implemented as usual, and the plugins themselves are not isolated; Down there. `permissionMode` The rules cannot defend against malicious plugs.
- I'm sorry to hear that, but I'm sorry. `permissionMode` By source. Any source when father talks to guarded `bypassPermissions`,`dontAsk` All tighten up to guarded.
  - User level (under user storage root) `agents/`Default `~/.pixcode/agents`) Entered into force by declaration.
  - Project level `.pixcode/agents/*.md`(includes an additional directory): Ignore, child session inherits parent session mode.
  - Plugin Agent (default) `agents/` Directory and Manual `agents` (a) Catalogue of declarations; The official rule is the same as that of third parties: it is only effective when it is more stringent than that of the father, otherwise it is inherited from the father. The degree of rigour ranges from plan, bueld, edit, guarded, yolo;`bypassPermissions`,`dontAsk` Corresponds to yolo, so it will not take effect;`auto` Not achieved, not involved in comparison, treated as inheritance. This order follows the default policy of each mode. Exceptions: Guarded approval of hazardous commands precedes the allow rules, and build and edit may release orders that are still asked.
  - Plugin rules guard against the fact that, after the model assigns the task to the plugin angent, the easy mode of the plugin declaration exempts the order generated by the model in the sub-conference from approval.

## Rollout and Roll Back

```text
Project JSON → Extended field whitelist → MCP trust / Hook admission / Start and stop of installed plug-ins
Settings page or CLI explicit save project option → Host user private storage → Overlay by workspace root → Plugin MCP
User configuration + Trusted boot input → Network, CA, storage and other operating parameters → Agent adapter
```

```text
External URL → Windows protocol registration owner written exe [entry] -- URL
         → Electron uses the content after -- as data → existing Deep Link routing and confirmation
Old registration → Inspector fuse for new Windows products rejects debugging parameters → rewrites security registration after normal startup
```

```text
trusted embedder / Host
  ├─ workspaceHookTrustEnabled = false
  │    -> project Hook hard block
  │ -> Do not read Trust store
  │ -> Do not create review request
  │ -> Preserve Trust records on disk
  └─ workspaceHookTrustEnabled = true
       -> discovery snapshot
       -> managed policy
       -> persistent Trust evaluation
       -> pending review or admitted dispatch
```

`PixCodeAppOptions.workspaceHookTrustEnabled` is the Trusted Bootstream input, not from workspace/project Configure or decrypt the environment variable. Universal App Plant Default closes; PixCode Protocol Desktop/Web/Mobile Workspace Host is visible opening at the recognized boundary. When a security problem arises, Host can close the field to restore hard block without deleting user records. The flag only decides whether to enter Trust admission, which in no way represents automatic trust.

## Observations and privacy

Workspace Hook Trust records low-frequency structured events through existing Logger Port, including reported crime, trust secured, timeout, supported, snapshot mismatch, policy block, Trust store safe and toggle/rebuild failure. Logs contain only stable files, files, files, and files. SHA-256 Summary, and bundle/declaration A brief summary of the digest; The original text of the command, the content of the script, source path, Trust payload or interaction review body should not be recorded.

## Validation Elements

- Two automatic discovery files, subdirectories and visible project configurations do not cover user networks, certificates, storage, privileges or other operational parameters.
- When no user network configuration is available, the project agent cannot receive the request and the project CA is not read; The same CA can still be used with the user configuration of the visible settings.
- Project documents with invalid running parameters or plugin options can still provide valid MCP, Hook candidate, plugin release and skill/command switch.
- Repository plugin options do not cover interpreter paths, environment variables, URL or a user key; Start reading not to move these values. The repository configuration does not contain this value when running after the visible saving of normal items options; Reloading, removal, embedding and different projects remain isolated.
- Item MCP There is still a need for the existing connection trust, and the Hook statement still goes into the unenforceable snapshot; Fake installation directories are not accessible to detections.
- Item `plugins.dirs` Only a candidate for trust is created: the directory plugin that did not hit "Trust education + root + summary of statements" in the domain record is disabled and does not solve Hook, MCP Skill, command, Agent; The same name log file in the warehouse will not be read. See the rules. [Manual Trust for Project Directory Plugin](../plugins/workspace-plugin-dir-trust.md).

- Windows Production and Development State Registers will `--` Put it on. URL Repeated registrations are maintained with a security template; macOS/Linux The act of registration remained unchanged and the failure of registration was recorded in the original warning.
- Add `--` Later, Oouth, Pay, Workspace, Share URL remains unchanged in the cold start parameter resolution and in the delivery of the single example.
- When the real Electron starts,`--` After `--inspect`,`--inspect-brk`,`--remote-debugging-port` Debuggers shall not be activated; Windows release packages are also required to verify that Inspector use has been closed to cover the old registration upgrade scene.
- Windows issues acceptance coverage for new installation, old registration upgrades, cold startup and already available examples, as well as the path to the browser to actually open the protocol.
- UNC Deep link without calling fieldStet, and no delivery `OpenWorkspacePath`.
- Do not open the directory when the user cancels the Deep Link confirmation.
- Untrusted project Hook cannot be executed after the user has confirmed the local directory.
- When flag closes, return even if Trust store already exists exact record `workspace_hooks_feature_disabled`, do not read records, do not send reports.
- When flag opens, only the actual declaration digest hit; Re-approval of the statement of impact after the configuration changes.
- Managed deny can overwhelm already record and stop follow-up dispatch.
- stale task/run/remoteSession/generation/snapshot Response refused before the story was stopped.
- The user-level Hook, plug-in, and project subagent permission borders are not subject to this rollout gate extension.
